/**
 * ADR-239: doc loi GHN tra ve thanh "o nao khach can sua", kem hai giong cau: khach (o trang thanh
 * toan, so dia chi) va admin (luc tao van don). Nguyen van GHN chi nam o `detail`, khong vao cau chinh.
 *
 * Chi chan khi GHN noi ro loi o du lieu nguoi nhan. Loi cau hinh shop (CLIENT_NOT_OWNER_OF_SHOP), 5xx,
 * het gio hay USER_ERR_COMMON khong ro o nao deu tra null: chan ca nhung don dung chi vi shop cau hinh
 * sai thi te hon cho don qua roi de admin xu ly luc tao van don.
 */
export type DestinationField = 'phone' | 'area' | 'detail';

export interface GhnRejection {
  field: DestinationField;
  /** Ma loi API tra cho web, de web dat cau loi duoi dung o. */
  errorCode: 'ADDRESS_PHONE_REJECTED' | 'ADDRESS_AREA_REJECTED' | 'ADDRESS_DETAIL_REJECTED';
  customerMessage: string;
  adminMessage: string;
  /** Nguyen van GHN (code_message va message) cho khoi "Chi tiet ky thuat". */
  detail: string;
}

const MESSAGES: Readonly<Record<DestinationField, Omit<GhnRejection, 'field' | 'detail'>>> = {
  phone: {
    errorCode: 'ADDRESS_PHONE_REJECTED',
    customerMessage:
      'Đơn vị vận chuyển không nhận số điện thoại này. Nhập số di động 10 số của người nhận.',
    adminMessage:
      'GHN từ chối số điện thoại người nhận. Liên hệ khách lấy số di động đúng rồi tạo lại vận đơn.',
  },
  area: {
    errorCode: 'ADDRESS_AREA_REJECTED',
    customerMessage:
      'Đơn vị vận chuyển chưa giao tới xã/phường này. Chọn lại xã/phường hoặc dùng địa chỉ khác.',
    adminMessage:
      'GHN không có tuyến giao tới xã/phường của đơn. Kiểm tra lại xã với khách trước khi tạo lại vận đơn.',
  },
  detail: {
    errorCode: 'ADDRESS_DETAIL_REJECTED',
    customerMessage:
      'Đơn vị vận chuyển không nhận địa chỉ chi tiết này. Ghi rõ số nhà, tên đường hoặc thôn, ấp.',
    adminMessage:
      'GHN từ chối địa chỉ chi tiết của đơn. Liên hệ khách bổ sung số nhà, tên đường rồi tạo lại vận đơn.',
  },
};

// Ma loi trong tai lieu GHN (developer.ghn.vn/en/docs/order/preview, doc 21/12/2026).
const AREA_CODES = new Set(['ROUTE_NOT_FOUND_SERVICE', 'SERVICE_NOT_FOUND_CONFIG_FEE']);

/** Bo dau, gach noi va viet thuong de so khop ca cau tieng Viet lan tieng Anh cua GHN. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/giu, 'd')
    .replace(/[_-]+/gu, ' ')
    .toLowerCase();
}

// Loi ve nguoi gui, kho lay hang hay shop (from_*, return_*, pick_*, shop_*) la cau hinh shop sai:
// chan khach thi chan moi don, nen khong chan.
const SENDER_SIDE =
  /\b(from|return|pick) (phone|address|ward|province|district|name)\b|\bpick\b|\bshop\b|nguoi gui|lay hang/u;
const SENDER_CODE = /^(FROM|RETURN|PICK|SHOP)_/u;

function isSenderSide(text: string | undefined): boolean {
  return Boolean(text && SENDER_SIDE.test(normalize(text)));
}

// Loi xac thuc, sai duong dan, sai phuong thuc hay bi gioi han tan suat la loi phia shop hoac GHN.
const SERVICE_STATUSES = new Set([401, 403, 404, 405, 429]);

/** GHN loi may chu, token hay gioi han, o HTTP status hay o `code` trong JSON (GHN hay tra HTTP 200). */
function isServiceFailure(err: GhnFailure, code: string): boolean {
  if (err.httpStatus >= 500 && err.ghnCode !== 400) return true;
  if ((err.ghnCode ?? 0) >= 500) return true;
  if (SERVICE_STATUSES.has(err.httpStatus) || SERVICE_STATUSES.has(err.ghnCode ?? 0)) return true;
  return code.startsWith('SERVER_ERROR');
}

function fieldFromText(text: string): DestinationField | null {
  const msg = normalize(text);
  if (/\b(to phone|phone|so dien thoai|sdt)\b/u.test(msg)) return 'phone';
  if (/route not found|khong tim thay tuyen|\b(to ward|ward|to province|province)\b/u.test(msg)) {
    return 'area';
  }
  if (/\bto address\b|dia chi (nguoi nhan|giao|chi tiet)/u.test(msg)) return 'detail';
  return null;
}

export function rejectionFor(field: DestinationField, detail: string): GhnRejection {
  return { field, ...MESSAGES[field], detail };
}

/** Phan hoi loi GHN da tach truong; khong import lop loi de tranh vong import voi ghn.carrier. */
export interface GhnFailure {
  httpStatus: number;
  ghnCode?: number;
  codeMessage?: string;
  rawMessage?: string;
}

/** Loi GHN noi ro o nao sai thi tra cach sua; con lai tra null (khong du can cu de chan). */
export function classifyGhnFailure(err: GhnFailure): GhnRejection | null {
  const code = err.codeMessage?.trim().toUpperCase() ?? '';
  // GHN loi, khong phai du lieu khach sai: giu nguyen tac fail-open, khong chan khach.
  if (isServiceFailure(err, code)) return null;
  const detail = [code, err.rawMessage].filter(Boolean).join(': ') || `HTTP ${err.httpStatus}`;
  if (SENDER_CODE.test(code) || isSenderSide(err.rawMessage)) return null;
  if (code === 'PHONE_INVALID') return rejectionFor('phone', detail);
  if (AREA_CODES.has(code)) return rejectionFor('area', detail);
  if (code === 'CLIENT_NOT_OWNER_OF_SHOP') return null;
  const field = err.rawMessage ? fieldFromText(err.rawMessage) : null;
  return field ? rejectionFor(field, detail) : null;
}
