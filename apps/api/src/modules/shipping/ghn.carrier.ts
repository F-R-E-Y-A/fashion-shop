import {
  ConflictException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { classifyGhnFailure, type GhnRejection } from './ghn-rejection.js';
import { mapGhnStatus } from './ghn-status.map.js';
import type {
  CarrierCodInfo,
  CarrierFeeQuoteInput,
  CarrierFeeQuoteResult,
  CarrierStatusEvent,
  CreateCarrierShipmentInput,
  CreateCarrierShipmentResult,
  ShippingCarrierGateway,
} from './shipping-carrier.js';

interface GhnEnvelope<T> {
  code?: number;
  message?: string;
  code_message?: string;
  code_message_value?: string;
  data?: T;
}

export type GhnSwitchAction = 'cancel' | 'storing' | 'return';
const GHN_SWITCH_LABEL: Record<GhnSwitchAction, string> = {
  cancel: 'huỷ vận đơn',
  storing: 'giao lại',
  return: 'hoàn hàng về shop',
};

const GHN_NOT_FOUND_CODES = new Set(['ORDER_NOT_FOUND', 'NOT_FOUND', 'ORDER_CODE_NOT_FOUND']);

/**
 * GHN tu choi yeu cau. Loi noi ro o nao cua nguoi nhan sai (ADR-239) thi cau chinh la cau cho admin,
 * nguyen van GHN chuyen sang `detail`; loi khac giu cau co ly do de log va du phong van doc duoc.
 */
export class GhnApiRejectedError extends ServiceUnavailableException {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly ghnCode?: number,
    readonly codeMessage?: string,
    readonly rawMessage?: string,
  ) {
    const rejection = classifyGhnFailure({ httpStatus, ghnCode, codeMessage, rawMessage });
    super({
      message: rejection?.adminMessage ?? message,
      error: 'Service Unavailable',
      ...(rejection ? { detail: rejection.detail } : {}),
    });
  }

  /** O nguoi nhan GHN bao sai; null khi GHN khong noi ro (khong du can cu chan khach). */
  get rejection(): GhnRejection | null {
    return classifyGhnFailure(this);
  }
}

/** Mau kiem dia chi bang GHN Preview: nguoi nhan that, goi hang theo gio hoac goi mau. */
export interface GhnDestinationProbe {
  administrativeAreaId: string;
  recipientName: string;
  phone: string;
  detailAddress: string;
  weightGrams: number;
  insuranceValue: number;
}

export function isGhnNotFoundError(err: unknown): boolean {
  if (!(err instanceof GhnApiRejectedError)) return false;
  const normalizedCode = err.codeMessage?.trim().toUpperCase();
  if (normalizedCode) {
    return GHN_NOT_FOUND_CODES.has(normalizedCode);
  }
  // Chỉ coi 404 là xác nhận không tìm thấy đơn khi GHN trả envelope JSON hợp lệ (có ghnCode=404 hoặc rawMessage),
  // tránh nhận nhầm trang HTML 404 từ proxy/gateway/sai URL là xác nhận chưa có đơn.
  if (err.ghnCode === 404) return true;
  if (err.httpStatus === 404 && Boolean(err.rawMessage)) return true;
  if (err.httpStatus !== 400 && err.ghnCode !== 400) return false;
  if (!err.rawMessage) return false;
  const msg = err.rawMessage
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/giu, 'd')
    .replace(/[_-]+/gu, ' ')
    .toLowerCase();
  return (
    msg.includes('order not found') ||
    msg.includes('order code not found') ||
    msg.includes('don hang khong ton tai') ||
    msg.includes('khong tim thay don hang') ||
    msg.includes('khong tim thay thong tin don hang')
  );
}

/** Dia chi chua co ma GHN: tra 422 kem cach sua, khong roi ve mo phong de admin biet ma con thieu. */
export class GhnAreaMissingError extends UnprocessableEntityException {
  constructor(place: {
    administrativeAreaId?: string;
    commune?: string;
    province?: string;
    areaCode?: string;
  }) {
    // Ten xa da mang tien to ("Phuong X", "Xa Y"), nen chi them chu "Xa/phuong" khi snapshot thieu ten.
    // ADR-239: cau chinh cho admin khong chua lenh; lenh dong bo nam o `detail` cho nguoi ky thuat.
    const name = [place.commune, place.province].filter(Boolean).join(', ');
    super(
      place.administrativeAreaId
        ? {
            message: `${name || 'Xã/phường của đơn'}${place.areaCode ? ` (mã ${place.areaCode})` : ''} chưa có mã GHN tương ứng nên chưa tạo được vận đơn GHN. Nhờ kỹ thuật đồng bộ lại danh mục xã GHN hoặc thêm hiệu chỉnh tay cho xã này, rồi tạo lại vận đơn.`,
            error: 'Unprocessable Entity',
            detail:
              'Đồng bộ địa giới GHN: npm run ghn:sync-areas -w apps/api (chạy thử: thêm -- --dry-run; hiệu chỉnh tay: -- --overrides=<tệp.json>).',
          }
        : `Địa chỉ ${name || 'của đơn'} được lưu trước khi có mã xã/phường nên không tạo được vận đơn GHN tự động. Cách sửa: tạo vận đơn mô phỏng (Dự phòng) cho đơn này; đơn mới chọn xã/phường từ danh sách sẽ có mã.`,
    );
  }
}

export interface GhnPlace {
  _id: number;
  name: string;
  extension_names?: string[];
  parent_id?: number;
  status: number;
}

const DEFAULT_GHN_URL = 'https://dev-online-gateway.ghn.vn/shiip/public-api';
// Tran limit cua API master-data v3.
const GHN_PAGE_SIZE = 200;

@Injectable()
export class GhnCarrierGateway implements ShippingCarrierGateway {
  readonly code = 'GHN';
  private readonly logger = new Logger(GhnCarrierGateway.name);
  constructor(
    @Optional() private readonly config?: ConfigService<Env, true>,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  /** Nguon anh xa theo host GHN: staging va production danh ma _id rieng, khong dung chung bang. */
  mappingSource(): string {
    return new URL(this.apiUrl()).host;
  }

  /** Doc danh muc 2 cap (v3) cho lenh dong bo; chi tra muc dang hoat dong (status 1). */
  async listPlaces(provinceId?: number): Promise<GhnPlace[]> {
    const { apiUrl, token, shopId } = this.credentials();
    const path = provinceId ? 'ward/all-by-province-id' : 'province/all';
    const places = new Map<number, GhnPlace>();
    for (let offset = 0; ; offset += GHN_PAGE_SIZE) {
      const query = new URLSearchParams({ limit: String(GHN_PAGE_SIZE), offset: String(offset) });
      if (provinceId) query.set('province_id', String(provinceId));
      const res = await this.requestJson<GhnPlace[]>(`${apiUrl}/v3/master-data/${path}?${query}`, {
        method: 'GET',
        token,
        shopId,
      });
      // GHN tra HTTP 200 kem data null khi sai province_id, nen trang dau rong la loi.
      if (!Array.isArray(res.data) || (offset === 0 && res.data.length === 0)) {
        throw new ServiceUnavailableException(
          `GHN trả về danh mục trống${provinceId ? ` cho tỉnh ${provinceId}` : ''}.`,
        );
      }
      for (const place of res.data) {
        // Trung _id nghia la GHN bo qua offset: dung han thay vi lap vo han.
        if (
          !Number.isSafeInteger(place?._id) ||
          typeof place.name !== 'string' ||
          !place.name.trim() ||
          places.has(place._id)
        ) {
          throw new ServiceUnavailableException('Danh mục GHN không hợp lệ.');
        }
        places.set(place._id, place);
      }
      if (res.data.length < GHN_PAGE_SIZE) {
        return [...places.values()].filter((place) => place.status === 1);
      }
    }
  }

  configured(): boolean {
    const token = this.getConfig('GHN_TOKEN')?.trim();
    const shopId = String(this.getConfig('GHN_SHOP_ID') ?? '').trim();
    return Boolean(token && /^\d+$/u.test(shopId) && Number(shopId) > 0);
  }

  private getConfig<K extends keyof Env>(key: K): Env[K] | undefined {
    return this.config?.get(key, { infer: true });
  }

  private credentials(): { apiUrl: string; token: string; shopId: string } {
    if (!this.configured()) {
      throw new ServiceUnavailableException('Chưa cấu hình GHN (GHN_TOKEN, GHN_SHOP_ID).');
    }
    return {
      apiUrl: this.apiUrl(),
      token: String(this.getConfig('GHN_TOKEN')).trim(),
      shopId: String(this.getConfig('GHN_SHOP_ID')).trim(),
    };
  }

  private apiUrl(): string {
    const rawUrl = String(this.getConfig('GHN_API_URL') || DEFAULT_GHN_URL);
    return this.trustedUrl(rawUrl).replace(/\/+$/u, '');
  }

  /** Tra anh xa da dong bo theo ma xa noi bo; luc tao don khong con khop ten. */
  private async findMappedArea(input: CreateCarrierShipmentInput) {
    const areaId = input.administrativeAreaId;
    if (!areaId) throw new GhnAreaMissingError(input);
    if (!this.prisma) {
      throw new ServiceUnavailableException('Chưa nối được bảng ánh xạ địa giới GHN.');
    }
    const mapping = await this.prisma.ghnAreaMapping.findUnique({
      where: { areaId_source: { areaId, source: this.mappingSource() } },
      select: { provinceName: true, wardName: true },
    });
    if (mapping) return mapping;
    const area = await this.prisma.administrativeArea.findUnique({
      where: { id: areaId },
      select: { code: true },
    });
    throw new GhnAreaMissingError({ ...input, areaCode: area?.code });
  }

  private trustedUrl(value: string): string {
    const parsed = new URL(value);
    const isTestLocal =
      this.getConfig('NODE_ENV') === 'test' && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if (
      !isTestLocal &&
      (parsed.protocol !== 'https:' ||
        !['dev-online-gateway.ghn.vn', 'online-gateway.ghn.vn'].includes(parsed.hostname))
    ) {
      throw new ServiceUnavailableException('URL cổng vận chuyển GHN không hợp lệ.');
    }
    return parsed.toString();
  }

  async quoteFee(
    input: CarrierFeeQuoteInput,
    options?: { timeoutMs?: number },
  ): Promise<CarrierFeeQuoteResult | null> {
    const { apiUrl, token, shopId } = this.credentials();
    if (!this.prisma) {
      throw new ServiceUnavailableException('Chưa nối được bảng ánh xạ địa giới GHN.');
    }
    const mapping = await this.prisma.ghnAreaMapping.findUnique({
      where: {
        areaId_source: { areaId: input.administrativeAreaId, source: this.mappingSource() },
      },
      select: {
        provinceName: true,
        wardId: true,
        wardName: true,
        districtId: true,
        legacyWardCode: true,
      },
    });
    if (!mapping) return null;

    const timeoutMs = options?.timeoutMs ?? Number(this.getConfig('GHN_QUOTE_TIMEOUT_MS') || 2_500);
    const serviceTypeId = Number(this.getConfig('GHN_SERVICE_TYPE_ID') || 2);
    const fromDistrictId = this.getConfig('GHN_FROM_DISTRICT_ID');
    const fromWardCode = String(this.getConfig('GHN_FROM_WARD_CODE') || '').trim();
    const weight = Math.max(200, Math.round(input.weightGrams));
    const insuranceValue = Math.min(5_000_000, Math.max(0, Math.round(input.insuranceValue)));

    const destination =
      mapping.districtId && mapping.legacyWardCode
        ? {
            to_district_id: mapping.districtId,
            to_ward_code: mapping.legacyWardCode,
          }
        : {
            is_new_to_address: true,
            to_ward_id_v2: mapping.wardId,
            to_address_v2: `${mapping.wardName}, ${mapping.provinceName}`,
          };

    const feePayload: Record<string, unknown> = {
      service_type_id: serviceTypeId,
      insurance_value: insuranceValue,
      coupon: null,
      weight,
      length: 30,
      width: 25,
      height: 10,
      ...(fromDistrictId ? { from_district_id: Number(fromDistrictId) } : {}),
      ...(fromWardCode ? { from_ward_code: fromWardCode } : {}),
      ...destination,
    };

    const leadtimePayload: Record<string, unknown> = {
      service_type_id: serviceTypeId,
      ...(fromDistrictId ? { from_district_id: Number(fromDistrictId) } : {}),
      ...(fromWardCode ? { from_ward_code: fromWardCode } : {}),
      ...destination,
    };

    const feePromise = this.requestJson<{ total?: number }>(`${apiUrl}/v2/shipping-order/fee`, {
      method: 'POST',
      token,
      shopId,
      body: feePayload,
      timeoutMs,
    });

    // Thoi gian giao du kien la thong tin bo tro: loi leadtime khong lam mat phi GHN hop le.
    const leadtimePromise = this.requestJson<{
      leadtime?: number | string;
      leadtime_order?: { to_estimate_date?: string };
    }>(`${apiUrl}/v2/shipping-order/leadtime`, {
      method: 'POST',
      token,
      shopId,
      body: leadtimePayload,
      timeoutMs,
    }).catch((err: unknown) => {
      this.logger.warn(
        `Không lấy được ngày giao dự kiến GHN cho xã ${input.administrativeAreaId}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    });

    const [feeRes, leadtimeRes] = await Promise.all([feePromise, leadtimePromise]);
    const rawTotal = feeRes.data?.total;
    if (typeof rawTotal !== 'number' || !Number.isFinite(rawTotal) || rawTotal < 0) {
      throw new ServiceUnavailableException('GHN trả về mức phí vận chuyển không hợp lệ.');
    }

    return {
      fee: Math.round(rawTotal),
      expectedDeliveryAt: parseGhnLeadtime(leadtimeRes?.data),
    };
  }

  /** Phan nguoi gui va dich vu dung chung cho tao don va Preview, de hai than khong lech nhau. */
  private senderPayload(): Record<string, unknown> {
    const fromDistrictId = this.getConfig('GHN_FROM_DISTRICT_ID');
    const fromWardCode = String(this.getConfig('GHN_FROM_WARD_CODE') || '').trim();
    return {
      payment_type_id: 1, // Tổng đơn đã tính gồm phí ship, shop chịu cước GHN và thu hộ cod_amount nếu COD
      required_note: String(this.getConfig('GHN_REQUIRED_NOTE') || 'CHOXEMHANGKHONGTHU'),
      from_name: String(this.getConfig('GHN_FROM_NAME') || 'F.R.E.Y.A. Store'),
      from_phone: String(this.getConfig('GHN_FROM_PHONE') || '0900000000'),
      from_address: String(
        this.getConfig('GHN_FROM_ADDRESS') || '72 Le Thanh Ton, Phuong Ben Nghe',
      ),
      from_ward_name: String(this.getConfig('GHN_FROM_WARD_NAME') || 'Phuong Ben Nghe'),
      from_province_name: String(this.getConfig('GHN_FROM_PROVINCE_NAME') || 'Ho Chi Minh'),
      ...(fromDistrictId ? { from_district_id: Number(fromDistrictId) } : {}),
      ...(fromWardCode ? { from_ward_code: fromWardCode } : {}),
      service_type_id: Number(this.getConfig('GHN_SERVICE_TYPE_ID') || 2),
    };
  }

  /**
   * Nguon anh xa dang dung khi GHN da cau hinh VA da dong bo it nhat mot xa cho host nay. Null thi
   * khong loc danh sach xa va khong kiem dia chi: chua dong bo ma loc thi khong ai nhap duoc dia chi.
   */
  async coverageSource(): Promise<string | null> {
    if (!this.configured() || !this.prisma) return null;
    const source = this.mappingSource();
    const anyMapping = await this.prisma.ghnAreaMapping.findFirst({
      where: { source },
      select: { areaId: true },
    });
    return anyMapping ? source : null;
  }

  /**
   * ADR-239: GHN Preview nhan cung than va cung luat kiem voi tao don nhung khong tao don
   * (developer.ghn.vn/en/docs/order/preview). Xa chua co anh xa thi tra null; GHN tu choi thi nem
   * GhnApiRejectedError, `rejection` cho biet o nao sai.
   */
  async previewOrder(
    probe: GhnDestinationProbe,
    options?: { timeoutMs?: number },
  ): Promise<{ fee: number | null; expectedDeliveryAt: string | null } | null> {
    const { apiUrl, token, shopId } = this.credentials();
    if (!this.prisma) {
      throw new ServiceUnavailableException('Chưa nối được bảng ánh xạ địa giới GHN.');
    }
    const mapping = await this.prisma.ghnAreaMapping.findUnique({
      where: {
        areaId_source: { areaId: probe.administrativeAreaId, source: this.mappingSource() },
      },
      select: { provinceName: true, wardName: true },
    });
    if (!mapping) return null;

    const weight = Math.max(200, Math.round(probe.weightGrams));
    const insuranceValue = Math.min(5_000_000, Math.max(0, Math.round(probe.insuranceValue)));
    const json = await this.requestJson<{ total_fee?: number; expected_delivery_time?: string }>(
      `${apiUrl}/v2/shipping-order/preview`,
      {
        method: 'POST',
        token,
        shopId,
        body: {
          ...this.senderPayload(),
          note: 'Kiểm tra địa chỉ giao - F.R.E.Y.A.',
          to_name: probe.recipientName,
          to_phone: probe.phone,
          to_address: probe.detailAddress,
          to_province_name: mapping.provinceName,
          to_ward_name: mapping.wardName,
          is_new_to_address: true,
          cod_amount: 0,
          content: 'Hàng thời trang',
          weight,
          length: 30,
          width: 25,
          height: 10,
          insurance_value: insuranceValue,
          items: [
            {
              name: 'Hàng thời trang',
              quantity: 1,
              price: insuranceValue,
              length: 25,
              width: 20,
              height: 5,
              weight,
            },
          ],
        },
        timeoutMs: options?.timeoutMs ?? Number(this.getConfig('GHN_QUOTE_TIMEOUT_MS') || 2_500),
      },
    );
    const fee = json.data?.total_fee;
    return {
      fee: typeof fee === 'number' && Number.isFinite(fee) && fee >= 0 ? Math.round(fee) : null,
      expectedDeliveryAt: json.data?.expected_delivery_time ?? null,
    };
  }

  async createOrder(input: CreateCarrierShipmentInput): Promise<CreateCarrierShipmentResult> {
    const { apiUrl, token, shopId } = this.credentials();
    const resolvedArea = await this.findMappedArea(input);

    const totalWeight = Math.max(
      200,
      input.items.reduce(
        (sum, item) => sum + Math.max(100, item.weightGrams) * Math.max(1, item.quantity),
        0,
      ),
    );
    const itemSummary = input.items
      .map((item) => `${item.name} x${item.quantity}`)
      .join(', ')
      .slice(0, 180);

    const payload: Record<string, unknown> = {
      ...this.senderPayload(),
      note: `Đơn hàng ${input.orderCode} - F.R.E.Y.A.`,
      client_order_code: input.orderCode,
      to_name: input.recipientName,
      to_phone: input.phone,
      to_address: input.detailAddress,
      to_province_name: resolvedArea.provinceName,
      to_ward_name: resolvedArea.wardName,
      is_new_to_address: true,
      cod_amount: Math.max(0, Math.round(input.codAmount)),
      content: itemSummary || `Đơn hàng thời trang ${input.orderCode}`,
      weight: totalWeight,
      length: 30,
      width: 25,
      height: 10,
      insurance_value: Math.min(5_000_000, Math.max(0, Math.round(input.insuranceValue))),
      items: input.items.map((item) => ({
        name: item.name.slice(0, 120),
        code: item.code.slice(0, 50),
        quantity: item.quantity,
        price: Math.max(0, Math.round(item.price)),
        length: 25,
        width: 20,
        height: 5,
        weight: Math.max(100, item.weightGrams),
      })),
    };

    const json = await this.requestJson<{
      order_code?: string;
      expected_delivery_time?: string;
    }>(`${apiUrl}/v2/shipping-order/create`, {
      method: 'POST',
      token,
      shopId,
      body: payload,
    });

    const trackingNumber = json.data?.order_code?.trim();
    if (!trackingNumber) {
      throw new ServiceUnavailableException('GHN không trả về mã vận đơn hợp lệ.');
    }

    return {
      carrierName: 'GHN',
      trackingNumber,
      isMock: false,
      status: 'PENDING',
      carrierStatus: 'ready_to_pick',
      statusNote: 'Đã tạo vận đơn thành công trên GHN, chờ lấy hàng.',
      expectedDeliveryAt: json.data?.expected_delivery_time ?? null,
    };
  }

  async queryOrder(trackingNumber: string): Promise<CarrierStatusEvent | null> {
    const { apiUrl, token, shopId } = this.credentials();
    const encodedCode = encodeURIComponent(trackingNumber.trim());

    let detail: Record<string, unknown> | undefined;
    try {
      const res = await this.requestJson<Record<string, unknown>>(
        `${apiUrl}/v2/shipping-order/detail?order_code=${encodedCode}`,
        { method: 'GET', token, shopId },
      );
      detail = res.data;
    } catch {
      const res = await this.requestJson<Record<string, unknown>>(
        `${apiUrl}/v2/shipping-order/detail`,
        { method: 'POST', token, shopId, body: { order_code: trackingNumber.trim() } },
      );
      detail = res.data;
    }

    if (!detail || typeof detail !== 'object' || Array.isArray(detail)) {
      throw new ServiceUnavailableException(
        'GHN trả về dữ liệu chi tiết vận đơn trống hoặc sai định dạng.',
      );
    }
    const rawStatus = readStringField(detail, ['status', 'Status']);
    const mapped = mapGhnStatus(rawStatus);
    if (!mapped) return null;

    const note =
      readStringField(detail, ['reason', 'Reason', 'note', 'Description']) || mapped.defaultNote;

    return {
      trackingNumber: readStringField(detail, ['order_code', 'OrderCode']) || trackingNumber,
      clientOrderCode: readStringField(detail, ['client_order_code', 'ClientOrderCode']),
      status: mapped.status,
      carrierStatus: mapped.carrierStatus,
      note,
      occurredAt: readStringField(detail, ['updated_date', 'UpdatedDate']),
      cod: readCod(detail),
    };
  }

  /** Viec 81: GHN cap token in A5 cho van don; trang in nam o cung host cong GHN. */
  async printLabelUrl(trackingNumber: string): Promise<string> {
    const { apiUrl, token, shopId } = this.credentials();
    const res = await this.requestJson<{ token?: unknown }>(`${apiUrl}/v2/a5/gen-token`, {
      method: 'POST',
      token,
      shopId,
      body: { order_codes: [trackingNumber.trim()] },
    });
    const printToken = typeof res.data?.token === 'string' ? res.data.token.trim() : '';
    if (!printToken) {
      throw new ServiceUnavailableException('GHN không trả mã in nhãn cho vận đơn này.');
    }
    return `${new URL(apiUrl).origin}/a5/public-api/printA5?token=${encodeURIComponent(printToken)}`;
  }

  /**
   * Doi trang thai mot van don tren GHN (ADR-201): `cancel` truoc khi lay hang, `storing` giao lai,
   * `return` hoan ve shop. GHN tra HTTP 200 kem `result:false` tung ma khi trang thai khong cho
   * phep, nen phai doc tung muc trong `data`, khong chi phong bi.
   */
  async switchStatus(action: GhnSwitchAction, trackingNumber: string): Promise<void> {
    const { apiUrl, token, shopId } = this.credentials();
    const code = trackingNumber.trim();
    const res = await this.requestJson<unknown>(`${apiUrl}/v2/switch-status/${action}`, {
      method: 'POST',
      token,
      shopId,
      body: { order_codes: [code] },
    });
    const items = Array.isArray(res.data) ? (res.data as Record<string, unknown>[]) : [];
    const item = items.find((row) => row?.order_code === code) ?? items[0];
    if (!item || item.result !== true) {
      const reason =
        typeof item?.message === 'string' && item.message ? item.message : 'không rõ lý do';
      throw new ConflictException(`GHN từ chối ${GHN_SWITCH_LABEL[action]}: ${reason}`);
    }
  }

  async queryOrderByClientCode(
    clientOrderCode: string,
  ): Promise<CreateCarrierShipmentResult | null> {
    const trimmed = clientOrderCode.trim();
    if (!trimmed) {
      throw new ServiceUnavailableException('Thiếu mã đơn hàng nội bộ để đối soát với GHN.');
    }
    const { apiUrl, token, shopId } = this.credentials();
    const encodedCode = encodeURIComponent(trimmed);

    let detail: Record<string, unknown> | undefined;
    try {
      const res = await this.requestJson<Record<string, unknown>>(
        `${apiUrl}/v2/shipping-order/detail-by-client-code?client_order_code=${encodedCode}`,
        { method: 'GET', token, shopId },
      );
      detail = res.data;
    } catch (err) {
      if (err instanceof GhnApiRejectedError && err.httpStatus === 405) {
        try {
          const res = await this.requestJson<Record<string, unknown>>(
            `${apiUrl}/v2/shipping-order/detail-by-client-code`,
            { method: 'POST', token, shopId, body: { client_order_code: trimmed } },
          );
          detail = res.data;
        } catch (postErr) {
          if (isGhnNotFoundError(postErr)) {
            return null;
          }
          throw postErr;
        }
      } else if (isGhnNotFoundError(err)) {
        return null;
      } else {
        throw err;
      }
    }

    if (!detail || typeof detail !== 'object' || Array.isArray(detail)) {
      throw new ServiceUnavailableException(
        'GHN trả về dữ liệu tra cứu trống hoặc sai định dạng, không đủ căn cứ đối soát.',
      );
    }
    const trackingNumber = readStringField(detail, ['order_code', 'OrderCode']);
    if (!trackingNumber) {
      throw new ServiceUnavailableException(
        'GHN trả về bản ghi tra cứu thiếu mã vận đơn (order_code), không đủ căn cứ đối soát.',
      );
    }

    const rawStatus = readStringField(detail, ['status', 'Status']);
    const mapped = mapGhnStatus(rawStatus);
    const note =
      readStringField(detail, ['reason', 'Reason', 'note', 'Description']) ||
      mapped?.defaultNote ||
      'Đã khôi phục vận đơn thật từ GHN theo mã đơn hàng.';

    return {
      carrierName: 'GHN',
      trackingNumber,
      isMock: false,
      status: mapped?.status ?? 'PENDING',
      carrierStatus: mapped?.carrierStatus ?? 'ready_to_pick',
      statusNote: note,
      expectedDeliveryAt: readStringField(detail, ['leadtime', 'expected_delivery_time']) ?? null,
      occurredAt: readStringField(detail, ['updated_date', 'UpdatedDate']),
    };
  }

  parseWebhook(raw: Record<string, unknown>): CarrierStatusEvent | null {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }
    const expectedShopId = String(this.getConfig('GHN_SHOP_ID') ?? '').trim();
    const incomingShopId = raw.ShopID ?? raw.ShopId ?? raw.shop_id;
    if (
      expectedShopId &&
      incomingShopId !== undefined &&
      incomingShopId !== null &&
      String(incomingShopId).trim() !== expectedShopId
    ) {
      this.logger.warn(`Bỏ qua webhook GHN sai ShopID (${String(incomingShopId)})`);
      return null;
    }

    const trackingNumber = readStringField(raw, ['OrderCode', 'order_code', 'trackingNumber']);
    const rawStatus = readStringField(raw, ['Status', 'status']);
    if (!trackingNumber || !rawStatus) return null;

    const mapped = mapGhnStatus(rawStatus);
    if (!mapped) return null;

    const reason = readStringField(raw, ['Reason', 'reason']);
    const description = readStringField(raw, ['Description', 'description', 'note']);

    return {
      trackingNumber,
      clientOrderCode: readStringField(raw, ['ClientOrderCode', 'client_order_code']),
      status: mapped.status,
      carrierStatus: mapped.carrierStatus,
      note: reason || description || mapped.defaultNote,
      occurredAt: readStringField(raw, ['Time', 'time']),
    };
  }

  private async requestJson<T>(
    url: string,
    options: {
      method: 'GET' | 'POST';
      token: string;
      shopId: string;
      body?: Record<string, unknown>;
      timeoutMs?: number;
    },
  ): Promise<GhnEnvelope<T>> {
    let response: Response;
    try {
      response = await fetch(this.trustedUrl(url), {
        method: options.method,
        headers: {
          'Content-Type': 'application/json',
          Token: options.token,
          ShopId: options.shopId,
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
    } catch (error) {
      throw new ServiceUnavailableException(
        `Không thể kết nối GHN: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const raw = (await response.json().catch(() => null)) as GhnEnvelope<T> | null;
    if (!response.ok || (raw && typeof raw.code === 'number' && raw.code !== 200)) {
      const reason = raw?.message || raw?.code_message_value || `HTTP ${response.status}`;
      const rawCombined =
        [raw?.message, raw?.code_message_value].filter(Boolean).join(' ') || undefined;
      throw new GhnApiRejectedError(
        `GHN từ chối hoặc gặp lỗi: ${reason}`,
        response.status,
        raw?.code,
        raw?.code_message,
        rawCombined,
      );
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ServiceUnavailableException(
        'GHN trả về phản hồi không phải JSON hợp lệ, không đủ căn cứ đối soát.',
      );
    }
    return raw;
  }
}

/**
 * Truong tien thu ho trong chi tiet van don GHN (developer.ghn.vn/en/docs/order/info): `cod_amount`,
 * `is_cod_collected`, `cod_collect_date`, `is_cod_transferred`, `cod_transfer_date`, `cod_failed_amount`.
 * Thieu `cod_amount` thi coi nhu khong co du lieu doi soat. Ngay null, rong hoac ngay 0001-01-01 la chua.
 */
function readCod(detail: Record<string, unknown>): CarrierCodInfo | undefined {
  const amount = readMoney(detail.cod_amount);
  if (amount === undefined) return undefined;
  const collectedAt = readCarrierDate(detail.cod_collect_date);
  const transferredAt = readCarrierDate(detail.cod_transfer_date);
  return {
    amount,
    collected: detail.is_cod_collected === true || collectedAt !== null,
    collectedAt,
    transferred: detail.is_cod_transferred === true || transferredAt !== null,
    transferredAt,
    failedAmount: readMoney(detail.cod_failed_amount) ?? 0,
  };
}

function readMoney(value: unknown): number | undefined {
  const num = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof num === 'number' && Number.isFinite(num) && num >= 0 ? Math.round(num) : undefined;
}

function readCarrierDate(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.startsWith('0001-01-01')) return null;
  return Number.isNaN(Date.parse(value)) ? null : value.trim();
}

function readStringField(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = source[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return undefined;
}

function parseGhnLeadtime(
  data?: { leadtime?: number | string; leadtime_order?: { to_estimate_date?: string } } | null,
): string | null {
  if (!data) return null;
  const estimateRaw = data.leadtime_order?.to_estimate_date;
  if (typeof estimateRaw === 'string' && estimateRaw.trim()) {
    const parsed = new Date(estimateRaw.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const raw = data.leadtime;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw < 1_000_000_000_000 ? raw * 1000 : raw;
    const parsed = new Date(ms);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  if (typeof raw === 'string' && raw.trim()) {
    const asNumber = Number(raw.trim());
    if (Number.isFinite(asNumber) && asNumber > 0) {
      const ms = asNumber < 1_000_000_000_000 ? asNumber * 1000 : asNumber;
      const parsed = new Date(ms);
      if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
    }
    const parsed = new Date(raw.trim());
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return null;
}
