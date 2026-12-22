import { createHash, randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Decimal } from 'decimal.js';

import { type OrderStatus, Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { type CartOwner, CartService } from '../cart/index.js';
import { InventoryService, StockShortageError } from '../inventory/index.js';
import {
  attachPostCommitHooks,
  type OrderDetails,
  OrdersService,
  type PostCommitHook,
  runPostCommitHooks,
} from '../orders/index.js';
import {
  type GatewayCode,
  gatewayCodes,
  PaymentsService,
  SETTLEMENT_BUFFER_MINUTES,
} from '../payments/index.js';
import { ProductsService } from '../products/index.js';
import { type EvaluatePromotionsDto, PromotionsService } from '../promotions/index.js';
import {
  DEFAULT_ITEM_WEIGHT_GRAMS,
  type DestinationCheck,
  estimatePackageWeightGrams,
  mapGhnStatus,
  type ResolvedCarrierQuote,
  ShippingDestinationService,
  ShippingService,
} from '../shipping/index.js';
import { CheckoutAddressService, type InlineAddressInput } from '../users/index.js';
import { codPhoneLockKey, normalizeCodPhone } from './cod-phone.js';
import { hashGuestOrderToken, newGuestOrderToken } from './guest-access.js';
import {
  humanizeGatewayError,
  paymentsHoldingMoney,
  REFUND_IN_FLIGHT_MS,
  REFUND_INTENT,
  refundedAmountOf,
  refundSummary,
  reviewSurplus,
} from './refund-ledger.js';

export const AUTO_REFUND_ACTOR = 'SYSTEM';
const HOLD_MINUTES = 15;
/** COD khong co han thanh toan: giu hang cho cua so van hanh, qua han nay worker tu huy. */
const COD_HOLD_DAYS = 3;
/**
 * Don da thu tien, ke ca da hoan mot phan, moi duoc hoan tiep. CANCELLED: khach tu huy don da tra
 * (ADR-038); refundPayment van doi payment SUCCEEDED nen don huy chua thu tien khong lot vao.
 */
export const REFUNDABLE: OrderStatus[] = [
  'PAYMENT_REVIEW',
  'DELIVERED',
  'PARTIALLY_REFUNDED',
  'CANCELLED',
];

/**
 * Kiểm tra vận đơn đang giữ chỗ khởi tạo (`creating#...`) hoặc chờ đối soát (`create_uncertain...`)
 * hoặc chưa có mã vận đơn thật. Dùng để chặn hoàn tiền trực tiếp đua với luồng tạo vận đơn GHN.
 */
export function isShipmentCreatingOrReconciling(
  shipment:
    | {
        isMock?: boolean;
        trackingNumber?: string | null;
        carrierStatus?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!shipment) return false;
  if (!shipment.trackingNumber) return true;
  const cs = shipment.carrierStatus ?? '';
  return (
    cs.startsWith('creating') || cs.startsWith('create_uncertain') || cs.startsWith('uncertain_ghn')
  );
}

type ShipmentRow = NonNullable<OrderDetails['shipment']>;
/** Ma GHN co ghi chu mac dinh la viec cua shop ("can shop doi soat"), khong phai tin cho khach. */
const SHOP_ONLY_GHN_CODES = new Set(['cancel', 'exception', 'scrap']);
const CUSTOMER_CREATING_NOTE =
  'Shop đang tạo vận đơn với đơn vị vận chuyển; mã vận đơn sẽ sớm được cập nhật.';
const CUSTOMER_CARRIER_ISSUE_NOTE = 'Vận đơn gặp sự cố; shop sẽ liên hệ với bạn.';

/**
 * Ghi chu van don cho khach (ADR-122). Khong bao gio tra `statusNote` da luu: cot nay chua ca huong
 * dan noi bo (doi soat, bam nut tao lai) va ghi chu admin go tay. Chi suy ra tu ma GHN da biet va
 * khop `status` hien tai; mock, ma la hoac ma cu sau khi admin cap nhat tay thi tra null, web hien
 * dong trang thai van chuyen theo `status`.
 */
export function customerShipmentNote(shipment: ShipmentRow): string | null {
  if (isShipmentCreatingOrReconciling(shipment)) return CUSTOMER_CREATING_NOTE;
  const mapped = mapGhnStatus(shipment.carrierStatus);
  if (!mapped || mapped.status !== shipment.status) return null;
  return SHOP_ONLY_GHN_CODES.has(mapped.carrierStatus)
    ? CUSTOMER_CARRIER_ISSUE_NOTE
    : mapped.defaultNote;
}

/** Van don trong OrderResponse: khach chi thay ghi chu suy ra, admin thay ma va ghi chu goc. */
export function shipmentView(shipment: OrderDetails['shipment'], audience: 'customer' | 'admin') {
  if (!shipment) return null;
  const internal = audience === 'admin';
  return {
    id: shipment.id,
    carrierName: shipment.carrierName,
    trackingNumber: shipment.trackingNumber,
    status: shipment.status,
    isMock: shipment.isMock,
    carrierStatus: internal ? (shipment.carrierStatus ?? null) : null,
    statusNote: internal ? (shipment.statusNote ?? null) : customerShipmentNote(shipment),
    expectedDeliveryAt: shipment.expectedDeliveryAt?.toISOString() ?? null,
    createdAt: shipment.createdAt.toISOString(),
    updatedAt: shipment.updatedAt.toISOString(),
  };
}
const CUSTOMER_CANCEL_REASON = 'Khách hủy đơn trước khi shop xử lý.';

/** Lenh hoan qua cong da chot thanh cong; phan he goi (returns) nghe de dong viec cua minh. */
export interface RefundSettled {
  intentId: string;
  paymentId: string;
  orderId: string;
  receipt: string;
}
export type RefundSettledListener = (
  event: RefundSettled,
  tx: Prisma.TransactionClient,
) => Promise<void>;
/**
 * Chay duoi khoa don truoc khi trang don hoan tien (qua cong hoac hoan tay). Nem loi thi khong hoan;
 * phan he tra hang dung de buoc hoan qua yeu cau tra con mo, tranh don het tien ma yeu cau van ket.
 */
export type OrderRefundGuard = (orderId: string, tx: Prisma.TransactionClient) => Promise<void>;
/** Trang thai mot lenh hoan theo so cong; MISSING: lenh chua tung duoc ghi. */
export type RefundIntentState = 'MISSING' | 'RECEIVED' | 'PROCESSED' | 'FAILED';
/** Lenh hoan da ghi RECEIVED duoi khoa don (claimRefund), cho gui ra cong (sendRefund). */
export interface RefundClaim {
  orderId: string;
  /** Chu don de khoa gio khi chot hoan: id tai khoan, hoac gio khach vang lai (ADR-236). */
  owner: CartOwner;
  gateway: string;
  intentId: string;
  payload: {
    amount: string;
    actor: string;
    reason: string | null;
    full: boolean;
    gatewayRefundId?: string;
  };
  reference: string;
  checkoutUrl: string;
  transactionNo?: string;
}

/**
 * Nguoi mua o buoc thanh toan (ADR-236): thanh vien chon dia chi trong so; khach vang lai nhap email va
 * dia chi ngay tai trang, dinh danh bang gio khach (`x-guest-token`).
 */
export type CheckoutBuyer =
  | { userId: string; addressId: string }
  | { guestToken: string; email: string; address: InlineAddressInput };

/** Khach vang lai dat don: lien he, dia chi va lua chon nhan khuyen mai (o dong y du lieu da bat buoc o DTO). */
export interface GuestBuyer {
  guestToken: string;
  email: string;
  address: InlineAddressInput;
  marketingOptIn: boolean;
}

/** Phan chung cua lenh dat don, ca thanh vien lan khach vang lai. */
export type CreateInput = {
  fingerprint: string;
  idempotencyKey: string;
  gateway?: GatewayCode;
  items?: { variantId: string; quantity: number }[];
} & DiscountInput;

function ownerOfBuyer(buyer: CheckoutBuyer): CartOwner {
  return 'userId' in buyer ? buyer.userId : { guestToken: buyer.guestToken };
}

/** Id tai khoan ghi vao lich su don; khach vang lai khong co nen de trong. */
function accountOf(owner: CartOwner): string | undefined {
  return typeof owner === 'string' ? owner : undefined;
}

/** Nguoi bam huy khi khach vang lai tu huy don da tra: ghi vao lenh hoan gui cong, khong phai id tai khoan. */
const GUEST_ACTOR = 'guest';
/**
 * Lich su don chi nhan id tai khoan (cot uuid, khoa ngoai toi users): he thong va khach vang lai ghi
 * null. Truyen nguyen nhan ky hieu thi ca transaction chot so hoan bi rollback sau khi cong da hoan.
 */
const accountActor = (actor: string): string | undefined =>
  actor === AUTO_REFUND_ACTOR || actor === GUEST_ACTOR ? undefined : actor;

/** Khach chon toi da mot uu dai cho mot don (UC-07.2). */
export interface DiscountInput {
  voucherCode?: string;
  promotionId?: string;
}
export interface AppliedDiscount {
  kind: 'VOUCHER' | 'PROMOTION';
  id: string;
  code?: string;
  name: string;
  amount: string;
}
const discountInvalid = (message: string) =>
  new UnprocessableEntityException({ error: 'DISCOUNT_INVALID', message });

interface ShortLine {
  variantId: string;
  name: string;
  variantLabel: string;
  available: number;
}
/**
 * Ai tao don truoc giu hang truoc (ADR-120): khach den sau nhan 409 OUT_OF_STOCK neu ro mon.
 * Chi khi thua duoi khoa ton moi biet chac la khach khac vua giu; con lai co the do quan tri
 * dieu chinh ton nen khong neu nguyen nhan. Mang variantIds de xet don cho cua chinh khach.
 */
class OutOfStockConflict extends ConflictException {
  readonly variantIds: string[];
  constructor(lines: ShortLine[], raced = false) {
    super({
      error: 'OUT_OF_STOCK',
      message: `${lines
        .map(
          (line) =>
            `${line.name}${line.variantLabel ? ` (${line.variantLabel})` : ''} ${
              line.available > 0 ? `chỉ còn ${line.available}` : 'vừa hết hàng'
            }`,
        )
        .join(
          '; ',
        )}${raced ? ' do khách khác vừa đặt giữ trước' : ''}. Bỏ chọn hoặc giảm số lượng trong giỏ rồi đặt lại.`,
    });
    this.variantIds = lines.map((line) => line.variantId);
  }
}
/**
 * Khoa da gan voi don khac noi dung (cong, dia chi, fingerprint). Co ma rieng de web bo khoa cu va
 * gui lai bang khoa moi; truoc day la CONFLICT chung, trung ma voi "don cho dang dung cong khac" (BUG-075).
 */
const keyReused = () =>
  new ConflictException({
    error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
    message: 'Mã yêu cầu đã sử dụng cho nội dung khác.',
  });
const isSelectionRequired = (error: unknown) =>
  error instanceof UnprocessableEntityException &&
  (error.getResponse() as { error?: string }).error === 'SELECTION_REQUIRED';

const intentKey = (gateway: string, externalTransactionId: string) => ({
  gateway_externalTransactionId: { gateway, externalTransactionId },
});
/** Dieu kien hoan tay doc duoc tu trang thai don va cong: dung cho kiem som va kiem duoi khoa. */
function assertManualRefundState(status: string, gateway: string) {
  // COD hoan tay qua luong tra hang (co dong refunds va tai khoan khach), khong qua day.
  if (gateway === 'COD') throw new ConflictException('Đơn COD hoàn tiền qua yêu cầu trả hàng.');
  if (status === 'CONFIRMED')
    throw new ConflictException(
      'Đơn chưa rời kho: dùng Hủy và hoàn tiền thay vì hoàn tay từng phần.',
    );
}
const pendingRefund = () =>
  new ConflictException({
    error: 'REFUND_PENDING',
    message: 'Có lệnh hoàn chưa rõ kết quả từ cổng. Đối soát và chốt lệnh đó trước khi hoàn tiếp.',
  });

/** Bao gia GHN va ket qua kiem nguoi nhan doc ngoai transaction (ADR-239). */
interface PreparedCarrier {
  areaId: string;
  weightGrams: number;
  quote: ResolvedCarrierQuote;
  destination?: DestinationCheck;
  /** Nguoi nhan luc kiem, de buoc trong transaction bo qua ket qua cu khi dia chi vua bi sua. */
  recipient: string;
}

/** Ma 422 cua chinh bao gia, khong do don cho gay ra. */
const QUOTE_OWN_ERRORS = new Set([
  'DISCOUNT_INVALID',
  'INVALID_ORDER_TOTAL',
  'ADDRESS_PHONE_REJECTED',
  'ADDRESS_AREA_REJECTED',
  'ADDRESS_DETAIL_REJECTED',
]);

const recipientOf = (address: { recipientName: string; phone: string; detailAddress: string }) =>
  JSON.stringify([address.recipientName, address.phone, address.detailAddress]);

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);
  private readonly refundListeners: RefundSettledListener[] = [];
  private readonly refundGuards: OrderRefundGuard[] = [];
  constructor(
    private readonly prisma: PrismaService,
    readonly cart: CartService,
    readonly inventory: InventoryService,
    readonly orders: OrdersService,
    readonly payments: PaymentsService,
    private readonly addresses: CheckoutAddressService,
    readonly shipping: ShippingService,
    private readonly config: ConfigService<Env, true>,
    readonly promotions: PromotionsService,
    private readonly products: ProductsService,
    // Khong @Optional: CheckoutModule da import ShippingModule; test tu dung service thi bo qua tham so nay.
    private readonly destination?: ShippingDestinationService,
  ) {}

  /**
   * Tinh lai uu dai tren server tu ma/id khach gui, khong tin so tien web gui (UC-07.2).
   * Loi nghiep vu cua module promotions (400/404) doi thanh 422 DISCOUNT_INVALID de web hien ly do.
   */
  async discount(
    owner: CartOwner,
    subtotal: string,
    items: NonNullable<EvaluatePromotionsDto['items']>,
    input: DiscountInput,
    recipientPhone?: string,
  ): Promise<AppliedDiscount | null> {
    if (input.voucherCode && input.promotionId)
      throw discountInvalid('Mỗi đơn chỉ áp dụng một ưu đãi.');
    // ADR-236 diem 5: ma giam gia la quyen loi thanh vien; khuyen mai tu dong van ap cho moi nguoi.
    if (input.voucherCode && typeof owner !== 'string')
      throw discountInvalid(
        'Mã giảm giá dành cho thành viên. Đăng nhập để dùng mã, hoặc bỏ mã để mua không cần tài khoản.',
      );
    const userId = accountOf(owner);
    try {
      if (input.voucherCode) {
        const voucher = await this.promotions.validateVoucher(
          input.voucherCode,
          subtotal,
          userId,
          items,
          { recipientPhone },
        );
        return {
          kind: 'VOUCHER',
          id: voucher.voucherId,
          code: voucher.code,
          name: `Mã ${voucher.code}`,
          amount: new Decimal(voucher.discountAmount).toFixed(2),
        };
      }
      const promotionId = input.promotionId?.trim().toLowerCase();
      const promotion = await this.promotions.automaticPromotion(
        { subtotal, items },
        userId,
        promotionId,
      );
      if (!promotion) {
        if (promotionId)
          throw discountInvalid('Chương trình khuyến mãi không còn áp dụng cho giỏ này.');
        return null;
      }
      return {
        kind: 'PROMOTION',
        id: promotion.promotionId,
        name: promotion.name,
        amount: new Decimal(promotion.discountAmount).toFixed(2),
      };
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException)
        throw discountInvalid(error.message);
      throw error;
    }
  }

  /**
   * Chong bom COD (ADR-038, ADR-040, ADR-236): don vuot tran, hoac tai khoan HAY so dien thoai nhan
   * hang da du so lan giao COD that bai / du so don COD cho xac nhan, thi chi nhan tra truoc. Dem
   * rieng theo tai khoan va theo SDT, ben nao cham nguong truoc thi chan: tao tai khoan moi khong lach
   * duoc, va don cua khach vang lai (sau nay) cung bi dem theo SDT. SDT doc tu ban chup dia chi cua
   * don (`shippingAddressSnapshot.phone`), khong them cot vao bang cua Duy (CONTRIBUTING luat 2).
   * SDT rong hay sai dang thi chi dem theo tai khoan (`normalizeCodPhone`).
   * Tra ve ly do de checkout hien cho khach; null la duoc dung COD.
   */
  async codBlock(
    owner: { userId?: string; phone: string },
    total: string,
    db: Prisma.TransactionClient,
  ) {
    const max = this.config.get('COD_MAX_AMOUNT', { infer: true });
    if (new Decimal(total).gt(max))
      return `Đơn trên ${new Intl.NumberFormat('vi-VN').format(max)}đ cần thanh toán trước.`;
    // Khach vang lai khong co tai khoan: chi dem theo SDT (khong truyen userId undefined, Prisma se bo loc).
    const phone = normalizeCodPhone(owner.phone);
    const byAccount: Prisma.OrderWhereInput | null = owner.userId ? { userId: owner.userId } : null;
    const byPhone: Prisma.OrderWhereInput | null = phone
      ? { shippingAddressSnapshot: { path: ['phone'], equals: phone } }
      : null;
    const limit = this.config.get('COD_MAX_FAILED_DELIVERIES', { infer: true });
    const failed = (order: Prisma.OrderWhereInput | null) =>
      order ? db.payment.count({ where: { gateway: 'COD', status: 'FAILED', order } }) : 0;
    const [failedByAccount, failedByPhone] = await Promise.all([
      failed(byAccount),
      failed(byPhone),
    ]);
    if (failedByAccount >= limit)
      return `Tài khoản có ${failedByAccount} đơn COD giao không thành công, vui lòng thanh toán trước.`;
    if (failedByPhone >= limit)
      return `Số điện thoại nhận hàng này có ${failedByPhone} đơn COD giao không thành công, vui lòng thanh toán trước.`;
    // ADR-040: don COD cho xac nhan khong chan don moi nhu don tra truoc, nhung co tran.
    const maxPending = this.config.get('COD_MAX_PENDING_ORDERS', { infer: true });
    const pending = (where: Prisma.OrderWhereInput | null) =>
      where ? db.order.count({ where: { ...where, status: 'PENDING_CONFIRMATION' } }) : 0;
    const [pendingByAccount, pendingByPhone] = await Promise.all([
      pending(byAccount),
      pending(byPhone),
    ]);
    if (pendingByAccount >= maxPending)
      return `Bạn đang có ${pendingByAccount} đơn COD chờ shop xác nhận. Chờ shop xác nhận hoặc thanh toán trước cho đơn mới.`;
    return pendingByPhone >= maxPending
      ? `Số điện thoại nhận hàng này đang có ${pendingByPhone} đơn COD chờ shop xác nhận. Chờ shop xác nhận hoặc thanh toán trước cho đơn mới.`
      : null;
  }

  /**
   * Goi bao gia GHN ngoai transaction de khong giu khoa DB hay ket noi PostgreSQL khi mang cham.
   * Chi doc nhe gio (khong sua isSelected) va dia chi; sai lech giua buoc nay va transaction se bi
   * bo qua an toan de luong trong transaction quyet dinh.
   */
  /** Dia chi giao cua nguoi mua: so dia chi cua thanh vien, hoac dia chi khach vang lai nhap tai cho. */
  private buyerAddress(buyer: CheckoutBuyer, tx?: Prisma.TransactionClient) {
    return 'userId' in buyer
      ? this.addresses.get(buyer.userId, buyer.addressId, tx)
      : this.addresses.fromInput(buyer.address, tx);
  }

  private async prepareCarrierQuote(buyer: CheckoutBuyer): Promise<PreparedCarrier | undefined> {
    if (
      typeof this.shipping.resolveCarrierQuote !== 'function' ||
      typeof this.cart.selectedPackageSnapshot !== 'function' ||
      !this.shipping.getCarrierConfig?.().ghnConfigured
    ) {
      return undefined;
    }
    try {
      const [snapshot, address] = await Promise.all([
        this.cart.selectedPackageSnapshot(ownerOfBuyer(buyer)),
        this.buyerAddress(buyer),
      ]);
      if (snapshot.totalQuantity <= 0) return undefined;
      const weightGrams = Math.max(
        DEFAULT_ITEM_WEIGHT_GRAMS,
        snapshot.totalQuantity * DEFAULT_ITEM_WEIGHT_GRAMS,
      );
      const insuranceValue = Number(snapshot.estimatedValue);
      // ADR-239: phi van lay tu API tinh phi; GHN Preview chay song song chi de biet GHN co nhan nguoi
      // nhan nay khong. Preview loi khong lam mat bao gia.
      const [quote, destination] = await Promise.all([
        this.shipping.resolveCarrierQuote({
          areaId: address.administrativeAreaId,
          weightGrams,
          insuranceValue,
        }),
        this.destination
          ?.check({
            administrativeAreaId: address.administrativeAreaId,
            recipientName: address.recipientName,
            phone: address.phone,
            detailAddress: address.detailAddress,
            weightGrams,
            insuranceValue,
          })
          .catch(() => undefined),
      ]);
      return {
        areaId: address.administrativeAreaId,
        weightGrams,
        quote,
        destination,
        recipient: recipientOf(address),
      };
    } catch {
      return undefined;
    }
  }

  async quote(
    buyer: CheckoutBuyer,
    tx: Prisma.TransactionClient,
    discountInput: DiscountInput = {},
    prefetchedCarrier?: PreparedCarrier,
  ) {
    const owner = ownerOfBuyer(buyer);
    const items = (await this.cart.checkoutSelection(owner, tx)).sort((a, b) =>
      a.variantId.localeCompare(b.variantId),
    );
    const short = items.filter(
      (item) => item.availability === 'OUT_OF_STOCK' || item.availability === 'INSUFFICIENT_STOCK',
    );
    if (short.length)
      throw new OutOfStockConflict(
        short.map((item) => ({
          variantId: item.variantId,
          name: item.name,
          variantLabel: item.variantLabel,
          available: item.availableQuantity ?? 0,
        })),
      );
    // ADR-225: mon doi gia van vao bao gia theo gia hien tai, kem previousPrice de trang thanh toan
    // hien "gia tang/giam tu ..."; gia doi sau luc bao gia thi fingerprint chan o buoc tao don.
    if (!items.length || items.some((item) => !item.canCheckout))
      // Ma rieng de web phan biet voi 422 khac cua preview (vd. dia chi chua co bieu phi), Issue #66.
      throw new UnprocessableEntityException({
        error: 'SELECTION_REQUIRED',
        message: 'Chọn sản phẩm đủ tồn kho trong giỏ trước khi thanh toán.',
      });
    const address = await this.buyerAddress(buyer, tx);
    const destination = prefetchedCarrier?.destination;
    // Chi tin ket qua kiem cua dung dia chi vua doc: khach sua dia chi giua hai buoc thi bo qua.
    if (
      destination?.status === 'REJECTED' &&
      prefetchedCarrier?.areaId === address.administrativeAreaId &&
      prefetchedCarrier.recipient === recipientOf(address)
    ) {
      throw new UnprocessableEntityException({
        error: destination.rejection.errorCode,
        message: destination.rejection.customerMessage,
      });
    }
    const subtotalAmount = items
      .reduce((sum, item) => sum.plus(new Decimal(item.price).times(item.quantity)), new Decimal(0))
      .toFixed(2);
    // ADR-238: SDT nhan hang de ma chao mung chan dung lai qua tai khoan khac.
    const rawAppliedDiscount = await this.discount(
      owner,
      subtotalAmount,
      items,
      discountInput,
      address.phone,
    );
    // BUG-050: kep so tien giam trong [0, subtotal] va chan don tong <= 0 (422) truoc CHECK DB payments_amount_positive_ck.
    const clampedDiscount = rawAppliedDiscount
      ? Decimal.min(
          Decimal.max(new Decimal(rawAppliedDiscount.amount), new Decimal(0)),
          new Decimal(subtotalAmount),
        )
      : new Decimal(0);
    const discountAmount = clampedDiscount.toFixed(2);
    const appliedDiscount = rawAppliedDiscount
      ? { ...rawAppliedDiscount, amount: discountAmount }
      : null;
    // Mien phi ship tinh theo tien hang SAU giam (docs/features/shipping/README.md).
    const afterDiscount = new Decimal(subtotalAmount).minus(clampedDiscount).toFixed(2);
    const weightGrams = estimatePackageWeightGrams(items);
    const carrierQuote =
      prefetchedCarrier &&
      prefetchedCarrier.areaId === address.administrativeAreaId &&
      prefetchedCarrier.weightGrams === weightGrams
        ? prefetchedCarrier.quote
        : undefined;
    // ADR-238 quyen loi 1: don dat bang tai khoan dung nguong freeship thanh vien.
    const shipping = await this.shipping.quote(address.administrativeAreaId, afterDiscount, tx, {
      carrierQuote,
      member: accountOf(owner) !== undefined,
    });
    const totalAmount = new Decimal(afterDiscount).plus(shipping.fee).toFixed(2);
    if (new Decimal(totalAmount).lte(0)) {
      throw new UnprocessableEntityException({
        error: 'INVALID_ORDER_TOTAL',
        message: 'Tổng thanh toán của đơn hàng phải lớn hơn 0đ.',
      });
    }
    const codBlocked = await this.codBlock(
      { userId: accountOf(owner), phone: address.phone },
      totalAmount,
      tx,
    );
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          // Thanh vien giu nguyen khoa `userId` nhu truoc de fingerprint cua don dang cho khong doi.
          ...('userId' in buyer
            ? { userId: buyer.userId }
            : { guestToken: buyer.guestToken, email: buyer.email }),
          address,
          items: items.map(({ variantId, price, quantity }) => ({
            variantId,
            price: new Decimal(price).toFixed(2),
            quantity,
          })),
          subtotalAmount,
          // Giu nguyen cau truc { rateId, fee } trong fingerprint: phi doi tra QUOTE_CHANGED,
          // con lech giay cua ngay giao du kien (ETA) khong lam vo dat hang.
          shipping: { rateId: shipping.rateId, fee: shipping.fee },
          // Doi ma/uu dai hoac so tien giam la doi fingerprint: create tra QUOTE_CHANGED.
          discount: appliedDiscount
            ? { kind: appliedDiscount.kind, id: appliedDiscount.id, amount: discountAmount }
            : '0.00', // giu nhu cu khi khong co uu dai: don dang cho khong doi fingerprint
        }),
      )
      .digest('hex');
    return {
      fingerprint,
      address,
      items,
      subtotalAmount,
      discountAmount,
      appliedDiscount,
      shippingFeeAmount: shipping.fee,
      shippingRateId: shipping.rateId,
      shippingFeeSource: shipping.source,
      carrierShippingFee: shipping.carrierFee,
      estimatedDeliveryAt: shipping.expectedDeliveryAt,
      freeShippingThreshold: shipping.freeShippingThreshold,
      memberFreeShippingThreshold: shipping.memberFreeShippingThreshold,
      totalAmount,
      paymentConfigured: this.payments.gateways.list().some((gateway) => gateway.configured),
      gateways: this.payments.gateways
        .list()
        .map((gateway) =>
          gateway.code === 'COD' && codBlocked
            ? { ...gateway, configured: false, unavailableReason: codBlocked }
            : gateway,
        ),
      holdMinutes: HOLD_MINUTES,
      payMinutes: HOLD_MINUTES - SETTLEMENT_BUFFER_MINUTES,
    };
  }

  preview(userId: string, input: { addressId: string } & DiscountInput) {
    return this.previewFor({ userId, addressId: input.addressId.trim().toLowerCase() }, input);
  }

  /** Bao gia cho khach vang lai (ADR-236): dia chi nhap tai cho, gio theo `x-guest-token`. */
  previewGuest(guest: Omit<GuestBuyer, 'marketingOptIn'>, input: DiscountInput) {
    return this.previewFor(
      { guestToken: guest.guestToken, email: guest.email, address: guest.address },
      input,
    );
  }

  private async previewFor(buyer: CheckoutBuyer, input: DiscountInput) {
    const owner = ownerOfBuyer(buyer);
    const prefetchedCarrier = await this.prepareCarrierQuote(buyer);
    return this.prisma.$transaction(async (tx) => {
      const pending = await this.orders.pending(owner, tx);
      try {
        const quote = await this.quote(buyer, tx, input, prefetchedCarrier);
        const { carrierShippingFee: _carrierShippingFee, ...customerQuote } = quote;
        return {
          ...customerQuote,
          pendingOrder: pending ? { id: pending.id, orderCode: pending.orderCode } : null,
        };
      } catch (error) {
        // Mon het vi chinh don cho cua khach nay giu: chi ra don do, khong noi "khach khac".
        if (error instanceof OutOfStockConflict)
          throw await this.ownHold(owner, pending, error, tx);
        // Don cho dang giu don vi cuoi nen gio thay het hang: chi ra don do, khong bao khach chon lai gio.
        if (!(error instanceof UnprocessableEntityException)) throw error;
        // Loi uu dai, tong don <= 0 hay GHN tu choi dia chi khong lien quan don cho: tra nguyen ly do,
        // khong doi thanh PENDING_ORDER_EXISTS.
        const errCode = (error.getResponse() as { error?: string }).error;
        if (errCode && QUOTE_OWN_ERRORS.has(errCode)) throw error;
        if (pending)
          throw new ConflictException({
            error: 'PENDING_ORDER_EXISTS',
            message: `Bạn còn đơn ${pending.orderCode} đang chờ thanh toán và đang giữ hàng trong giỏ. Tiếp tục hoặc hủy đơn đó trước khi đặt đơn mới.`,
          });
        // Don COD chi bi chi ra khi no giu dung mon gio tu bo chon (het hang, ngung ban) (ADR-120).
        if (!isSelectionRequired(error)) throw error;
        const soldOut = (await this.cart.checkoutItems(owner, tx))
          .filter(
            (item) =>
              !item.isSelected &&
              (item.availability === 'OUT_OF_STOCK' || item.availability === 'INACTIVE'),
          )
          .map((item) => ({
            variantId: item.variantId,
            name: item.name,
            variantLabel: item.variantLabel,
            available: 0,
          }));
        const own = soldOut.length
          ? await this.ownHold(owner, null, new OutOfStockConflict(soldOut), tx)
          : null;
        throw own && !(own instanceof OutOfStockConflict) ? own : error;
      }
    });
  }

  /** Don cho cua chinh khach dang giu mon thieu thi chi ra don do; khong thi giu OUT_OF_STOCK. */
  private async ownHold(
    owner: CartOwner,
    pending: { orderCode: string; items: { productVariantId: string }[] } | null,
    error: OutOfStockConflict,
    tx: Prisma.TransactionClient,
  ) {
    const holds = (order: { items: { productVariantId: string }[] }) =>
      order.items.some((item) => error.variantIds.includes(item.productVariantId));
    if (pending && holds(pending))
      return new ConflictException({
        error: 'PENDING_ORDER_EXISTS',
        message: `Bạn còn đơn ${pending.orderCode} đang chờ thanh toán và đang giữ hàng trong giỏ. Tiếp tục hoặc hủy đơn đó trước khi đặt đơn mới.`,
      });
    const cod = (await this.orders.pendingCod(owner, tx)).find(holds);
    if (cod)
      return new ConflictException({
        error: 'PENDING_ORDER_EXISTS',
        message: `Đơn COD ${cod.orderCode} đang chờ shop xác nhận và giữ hàng trong giỏ. Bỏ chọn món đó trong giỏ để đặt đơn mới, hoặc hủy đơn COD.`,
      });
    return error;
  }

  /**
   * Bao gia doi ma web gui kem dong khach da xac nhan: dong nao gio vua bo chon vi het hang thi bao
   * OUT_OF_STOCK neu ten mon. Dong chi dung de giai thich, khong dung tinh gia (ADR-120).
   */
  private async lostLines(
    owner: CartOwner,
    lines: { variantId: string; quantity: number }[] | undefined,
    tx: Prisma.TransactionClient,
  ) {
    if (!lines?.length) return null;
    const items = await this.cart.checkoutItems(owner, tx);
    // Mon con chon thi quote da tu bao thieu; chi xet mon gio vua tu bo chon vi het hang, de khach
    // tu giam so luong o tab khac van nhan QUOTE_CHANGED thay vi "chi con N".
    const short = lines.flatMap((line) => {
      const item = items.find((candidate) => candidate.variantId === line.variantId);
      if (!item || item.isSelected || item.availability !== 'OUT_OF_STOCK') return [];
      return [
        {
          variantId: item.variantId,
          name: item.name,
          variantLabel: item.variantLabel,
          available: 0,
        },
      ];
    });
    return short.length ? this.ownHold(owner, null, new OutOfStockConflict(short), tx) : null;
  }

  async create(
    user: { id: string; email: string },
    input: { addressId: string } & CreateInput,
    ip: string,
  ) {
    const buyer = { userId: user.id, addressId: input.addressId.trim().toLowerCase() };
    return (await this.createFor(buyer, user.email, input, ip)).view;
  }

  /**
   * Dat don khong can tai khoan (ADR-236). Tra kem `accessToken` mot lan duy nhat: web giu trong
   * sessionStorage de xem, huy, thanh toan lai don; DB chi luu ban bam.
   */
  async createGuest(guest: GuestBuyer, input: CreateInput, ip: string) {
    const buyer = { guestToken: guest.guestToken, email: guest.email, address: guest.address };
    const { view, accessToken } = await this.createFor(buyer, guest.email, input, ip, {
      marketingOptIn: guest.marketingOptIn,
    });
    return { ...view, accessToken: accessToken! };
  }

  private async createFor(
    buyer: CheckoutBuyer,
    email: string,
    input: CreateInput,
    ip: string,
    guest?: { marketingOptIn: boolean },
  ) {
    const owner = ownerOfBuyer(buyer);
    const addressId = 'addressId' in buyer ? buyer.addressId : null;
    const code = input.gateway ?? 'VNPAY';
    const idempotencyKey = input.idempotencyKey.trim().toLowerCase();
    const promotionId = input.promotionId?.trim().toLowerCase();
    const confirmedItems = input.items?.map((item) => ({
      ...item,
      variantId: item.variantId.trim().toLowerCase(),
    }));
    const normalizedInput = { ...input, idempotencyKey, promotionId, items: confirmedItems };
    const prefetchedCarrier = await this.prepareCarrierQuote(buyer);
    const postCommitHooks: PostCommitHook[] = [];
    // Don khach: moi lan tra don (tao moi hay gui lai cung noi dung) cap mot ma truy cap moi.
    const access = async (orderId: string, tx: Prisma.TransactionClient) =>
      typeof owner === 'string' ? undefined : this.grantGuestAccess(orderId, null, tx);
    let result: { view: ReturnType<CheckoutService['view']>; accessToken?: string };
    try {
      result = await this.prisma.$transaction(
        async (tx) => {
          attachPostCommitHooks(tx, postCommitHooks);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`checkout:${idempotencyKey}`}, 0))`;
          await this.cart.lockForCheckout(owner, tx);
          const prior = await this.orders.byKey(idempotencyKey, tx);
          if (prior) {
            if (
              !(await this.ownsOrder(prior, owner, tx)) ||
              prior.checkoutFingerprint !== input.fingerprint ||
              // Don khach: dia chi va email da nam trong fingerprint.
              (addressId !== null &&
                (prior.shippingAddressSnapshot as { id?: string }).id?.toLowerCase() !==
                  addressId) ||
              prior.payments[0]?.gateway !== code
            )
              throw keyReused();
            // Cung noi dung thi tra lai dung don cu, ke ca da huy/het han: web tu nhan ra don da
            // ket thuc va xoay khoa (BUG-075), may chu giu nghia idempotency.
            return { view: this.view(prior), accessToken: await access(prior.id, tx) };
          }
          // Gui lai cung gio voi key moi: tra don dang cho thay vi tao don trung.
          const pending = await this.orders.pending(owner, tx);
          const same = [pending, ...(await this.orders.pendingCod(owner, tx))].find(
            (order) => order?.checkoutFingerprint === input.fingerprint,
          );
          if (same) {
            if (same.payments[0]?.gateway !== code)
              throw new ConflictException(
                'Đơn chờ đang dùng cổng khác. Tiếp tục đơn đó hoặc hủy trước khi đổi cổng.',
              );
            return { view: this.view(same), accessToken: await access(same.id, tx) };
          }
          // Mot don tra truoc moi khach: don thu hai co the bi tra tien cung luc va mua trung. Don
          // COD cho xac nhan khong chan o day; tran so don COD nam trong codBlock (ADR-040).
          if (pending)
            throw new ConflictException({
              error: 'PENDING_ORDER_EXISTS',
              message:
                'Bạn còn một đơn đang chờ thanh toán. Tiếp tục hoặc hủy đơn đó trước khi đặt đơn mới.',
            });
          const quote = await this.quote(buyer, tx, normalizedInput, prefetchedCarrier).catch(
            async (error) => {
              // Gio da tu bo chon mon het (khach mo gio o tab khac): dua vao dong khach da xac nhan.
              if (isSelectionRequired(error))
                throw (await this.lostLines(owner, confirmedItems, tx)) ?? error;
              if (error instanceof OutOfStockConflict)
                throw await this.ownHold(owner, null, error, tx);
              throw error;
            },
          );
          if (quote.fingerprint !== input.fingerprint)
            throw (
              (await this.lostLines(owner, confirmedItems, tx)) ??
              new ConflictException({
                error: 'QUOTE_CHANGED',
                message: 'Giá, giỏ hàng hoặc địa chỉ đã đổi. Kiểm tra và xác nhận lại.',
              })
            );
          const cod = code === 'COD';
          const codGateway = quote.gateways.find((gateway) => gateway.code === 'COD');
          let codUnavailable =
            codGateway && 'unavailableReason' in codGateway ? codGateway.unavailableReason : null;
          // ADR-236: hai tai khoan (hay khach vang lai) khac nhau dat COD cung SDT khong chung khoa gio,
          // nen deu doc duoc "chua toi tran" o bao gia. Khoa theo SDT roi dem lai: ben sau thay don ben
          // truoc da commit.
          const codPhone = cod ? normalizeCodPhone(quote.address.phone) : null;
          if (codPhone && !codUnavailable) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${codPhoneLockKey(codPhone)}, 0))`;
            codUnavailable = await this.codBlock(
              { userId: accountOf(owner), phone: codPhone },
              quote.totalAmount,
              tx,
            );
          }
          if (cod && codUnavailable)
            throw new ConflictException({ error: 'COD_UNAVAILABLE', message: codUnavailable });
          const due = new Date(
            Date.now() + (cod ? COD_HOLD_DAYS * 24 * 60 : HOLD_MINUTES) * 60_000,
          );
          const order = await this.orders.create(
            {
              userId: accountOf(owner) ?? null,
              email,
              key: idempotencyKey,
              fingerprint: quote.fingerprint,
              due,
              status: cod ? 'PENDING_CONFIRMATION' : undefined,
              address: quote.address,
              shippingRateId: quote.shippingRateId,
              subtotal: quote.subtotalAmount,
              discount: quote.discountAmount,
              shipping: quote.shippingFeeAmount,
              carrierShippingFee: quote.carrierShippingFee,
              shippingFeeSource: quote.shippingFeeSource,
              estimatedDeliveryAt: quote.estimatedDeliveryAt
                ? new Date(quote.estimatedDeliveryAt)
                : null,
              total: quote.totalAmount,
              items: quote.items.map((item) => ({
                variantId: item.variantId,
                quantity: item.quantity,
                price: item.price,
                snapshot: {
                  name: item.name,
                  variantLabel: item.variantLabel,
                  imageUrl: item.imageUrl,
                  productSlug: item.productSlug,
                },
              })),
            },
            tx,
          );
          // Ghi luot voucher cung transaction tao don: khoa dong voucher (FOR UPDATE) va dem lai luot.
          // Het luot giua preview va create thi rollback ca don; 409 de web tai lai preview va hien ly do.
          if (quote.appliedDiscount?.kind === 'VOUCHER') {
            try {
              await this.promotions.recordVoucherUsage(
                {
                  voucherId: quote.appliedDiscount.id,
                  orderId: order.id,
                  userId: accountOf(owner),
                  discountAmount: quote.discountAmount,
                  recipientPhone: quote.address.phone,
                },
                tx,
              );
            } catch (error) {
              if (error instanceof BadRequestException || error instanceof NotFoundException)
                throw new ConflictException({ error: 'DISCOUNT_INVALID', message: error.message });
              throw error;
            }
          }
          // Chi validate/ky local; loi cau hinh rollback don va hold. MoMo goi mang sau commit.
          await this.payments.create(
            order.id,
            idempotencyKey,
            quote.totalAmount,
            due,
            ip,
            tx,
            code,
          );
          // Hai khach cung qua quote roi tranh don vi cuoi: khoa ton xep hang, nguoi sau nhan ten mon.
          await this.inventory.reserve(order.id, quote.items, due, tx).catch((error) => {
            if (!(error instanceof StockShortageError)) throw error;
            throw new OutOfStockConflict(
              error.shortages.map((short) => {
                const item = quote.items.find((line) => line.variantId === short.variantId);
                return {
                  variantId: short.variantId,
                  name: item?.name ?? 'Sản phẩm',
                  variantLabel: item?.variantLabel ?? '',
                  available: short.available,
                };
              }),
              true,
            );
          });
          const accessToken =
            typeof owner === 'string'
              ? undefined
              : await this.grantGuestAccess(order.id, { ...owner, ...guest! }, tx);
          return { view: this.view(await this.orders.get(order.id, undefined, tx)), accessToken };
        },
        { timeout: 15_000 },
      );
    } catch (error) {
      if (isCheckoutKeyUniqueViolation(error)) throw keyReused();
      throw error;
    }
    if (code !== 'COD') await this.payments.launchLatest(result.view.id, ip);
    await runPostCommitHooks(postCommitHooks);
    return {
      view: this.view(await this.orders.get(result.view.id)),
      accessToken: result.accessToken,
    };
  }

  /**
   * Ghi quyen truy cap don khach (ADR-236). `guest` co gia tri khi vua tao don: ghi dong `guest_orders`
   * (gio luc dat, moc dong y du lieu, lua chon khuyen mai). Moi lan cap mot ma moi; `expiresAt` trong la
   * ma khong het han (ma luc dat), ma tu tra cuu OTP co han. Tra ma goc, DB chi giu SHA-256.
   */
  async grantGuestAccess(
    orderId: string,
    guest: { guestToken: string; marketingOptIn: boolean } | null,
    tx: Prisma.TransactionClient,
    expiresAt: Date | null = null,
  ) {
    if (guest)
      await tx.guestOrder.create({
        data: {
          orderId,
          guestToken: guest.guestToken,
          dataConsentAt: new Date(),
          marketingOptIn: guest.marketingOptIn,
        },
      });
    const token = newGuestOrderToken();
    await tx.guestOrderToken.create({
      data: { orderId, tokenHash: hashGuestOrderToken(token), expiresAt },
    });
    return token;
  }

  /**
   * Don thuoc chu: tai khoan so userId; khach vang lai so gio luc dat. Khong chan don vua gan tai khoan
   * o day: IPN hay het han da doc chu truoc khi khach gan don van chot duoc. Cua cho khach
   * (GuestOrdersService.ownerByToken) moi tu choi don da gan.
   */
  private async ownsOrder(
    order: { id: string; userId: string | null },
    owner: CartOwner,
    db: Prisma.TransactionClient,
  ) {
    if (typeof owner === 'string') return order.userId === owner;
    const guest = await db.guestOrder.findUnique({
      where: { orderId: order.id },
      select: { guestToken: true },
    });
    return guest?.guestToken === owner.guestToken;
  }

  /** Doc don cua chu; khong phai cua chu thi 404 nhu don khong ton tai (khong lo don co that). */
  async ownedOrder(id: string, owner: CartOwner, tx?: Prisma.TransactionClient) {
    if (typeof owner === 'string') return this.orders.get(id, owner, tx);
    const order = await this.orders.get(id, undefined, tx);
    if (!(await this.ownsOrder(order, owner, tx ?? this.prisma)))
      throw new NotFoundException('Không tìm thấy đơn hàng.');
    return order;
  }

  /**
   * Chu cua don cho luong khong co nguoi mua dang nhap (IPN, het han, admin, hoan tien): tai khoan,
   * hoac gio khach vang lai luc dat (ADR-236). Don khong co ca hai thi 409 nhu truoc.
   */
  async ownerOf(
    order: { id: string; userId: string | null },
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<CartOwner> {
    if (order.userId) return order.userId;
    const guest = await db.guestOrder.findUnique({
      where: { orderId: order.id },
      select: { guestToken: true },
    });
    if (!guest) throw new ConflictException('Đơn không có chủ sở hữu.');
    return { guestToken: guest.guestToken };
  }

  /**
   * Thanh toan online da thu tien, chua hoan dong nao, cong hoan duoc tu dong: khach tu huy don
   * CONFIRMED (shop chua bat dau xu ly) va nhan hoan tu dong (ADR-038). Don tung thu thua con mot
   * luot da hoan het (ADR-165): chi xet luot con giu tien, va chi khi con dung mot luot.
   */
  selfRefundablePayment(order: OrderDetails) {
    if (order.status !== 'CONFIRMED') return null;
    // Khi đơn đang giữ chỗ khởi tạo hoặc chờ đối soát vận đơn (`order.shipment` đã tồn tại),
    // tạm khóa tự hủy/hoàn tiền để tránh đua với yêu cầu tạo vận đơn GHN đang chạy.
    if (order.shipment) return null;
    const [payment, ...others] = paymentsHoldingMoney(order.payments);
    if (others.length || !payment?.gateway || !this.autoRefund(payment.gateway)) return null;
    const ledger = refundSummary(payment.transactions);
    return ledger.refunded.isZero() && !ledger.pending ? payment : null;
  }

  /**
   * Hoan duoc qua API cong luc nay khong (ADR-111): COD va cong bi tat trong REFUND_GATEWAYS thi
   * khong, phan he goi chuyen sang hoan tay bang ma chuyen khoan.
   */
  autoRefund(gateway: string | null): boolean {
    return (
      !!gateway &&
      (gatewayCodes as readonly string[]).includes(gateway) &&
      this.payments.gateways.autoRefund(gateway as GatewayCode)
    );
  }

  /**
   * Gan `productAvailable` cho tung dong don: san pham con mo tren cua hang thi web moi gan link,
   * da ngung ban thi chi hien ban chup (ADR-121). Tach khoi `view()` vi view dong bo va chay trong
   * giao dich; mot truy van cho ca lo don. Chi dung o duong dan cua khach.
   */
  async withProductLinks<T extends OrderView>(views: T[]): Promise<Linked<T>[]> {
    const slugs = views.flatMap((view) => view.items.map((item) => slugOf(item.snapshot)));
    const open = await this.products.visibleProductSlugs(
      slugs.filter((slug): slug is string => slug !== null),
    );
    return views.map((view) => ({
      ...view,
      items: view.items.map((item) => {
        const slug = slugOf(item.snapshot);
        return { ...item, productAvailable: slug !== null && open.has(slug) };
      }),
    }));
  }

  async withProductLink<T extends OrderView>(view: T): Promise<Linked<T>> {
    const [linked] = await this.withProductLinks([view]);
    return linked as Linked<T>;
  }

  view(order: OrderDetails) {
    const ledgers = order.payments.map((payment) => refundSummary(payment.transactions));
    const selfRefund = !!this.selfRefundablePayment(order);
    return {
      id: order.id,
      orderCode: order.orderCode,
      checkoutFingerprint: order.checkoutFingerprint,
      status: order.status,
      paymentDueAt: order.paymentDueAt?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
      address: order.shippingAddressSnapshot,
      subtotalAmount: order.subtotalAmount.toFixed(2),
      discountAmount: order.discountAmount.toFixed(2),
      shippingFeeAmount: order.shippingFeeAmount.toFixed(2),
      shippingFeeSource:
        (order.shippingFeeSource as 'GHN' | 'RATE_TABLE' | null | undefined) ?? null,
      estimatedDeliveryAt: order.estimatedDeliveryAt?.toISOString() ?? null,
      totalAmount: order.totalAmount.toFixed(2),
      items: order.items.map((item) => ({
        variantId: item.productVariantId,
        quantity: item.quantity,
        price: item.unitPrice.toFixed(2),
        snapshot: item.productSnapshot,
      })),
      payments: order.payments.map((payment) => ({
        id: payment.id,
        gateway: payment.gateway,
        reference: payment.reference,
        status: payment.status,
        expiresAt: payment.expiresAt?.toISOString() ?? null,
        checkoutUrl:
          order.status === 'PENDING_PAYMENT' &&
          payment.status === 'PENDING' &&
          payment.expiresAt &&
          payment.expiresAt > new Date()
            ? payment.checkoutUrl
            : null,
      })),
      refundedAmount: ledgers
        .reduce((sum, ledger) => sum.plus(ledger.refunded), new Decimal(0))
        .toFixed(2),
      refundPending: ledgers.some((ledger) => !!ledger.pending),
      canCancel:
        order.status === 'PENDING_PAYMENT' || order.status === 'PENDING_CONFIRMATION' || selfRefund,
      cancelRefunds: selfRefund,
      // Moc trang thai cho trang don cua khach (UC-07.3/AC7); khong lo ai bam (actorUserId).
      history: order.statusHistory.map((row) => ({
        status: row.status,
        at: row.createdAt.toISOString(),
      })),
      shipment: shipmentView(order.shipment, 'customer'),
    };
  }

  async withOrder<T>(
    id: string,
    owner: CartOwner,
    work: (order: OrderDetails, tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    const postCommitHooks: PostCommitHook[] = [];
    const result = await this.prisma.$transaction(
      async (tx) => {
        attachPostCommitHooks(tx, postCommitHooks);
        await this.cart.lockForCheckout(owner, tx);
        await this.orders.lock(id, tx);
        return work(await this.ownedOrder(id, owner, tx), tx);
      },
      { timeout: 15_000 },
    );
    await runPostCommitHooks(postCommitHooks);
    return result;
  }

  stockItems(order: OrderDetails) {
    return order.items.map((item) => ({
      variantId: item.productVariantId,
      quantity: item.quantity,
    }));
  }

  /**
   * Huy don online da tra ma shop chua xu ly (ADR-038), dung chung cho khach va ADMIN: duoi khoa
   * don tra hang ve kho va chuyen CANCELLED, roi goi hoan toan bo ngoai transaction. Cong khong
   * xac nhan thi don van huy, lenh hoan nam o tab "Can xu ly" cho ADMIN doi soat.
   */
  /** `actor` null: khach vang lai tu huy (khong co tai khoan de ghi vao lich su don). */
  async cancelAndRefund(id: string, owner: CartOwner, actor: string | null, reason: string) {
    const paymentId = await this.withOrder(id, owner, async (order, tx) => {
      if (order.shipment)
        throw new ConflictException(
          'Đơn hàng đang trong quá trình khởi tạo hoặc đối soát vận đơn, tạm thời chưa thể hủy. Vui lòng kiểm tra lại sau ít phút.',
        );
      const paid = this.selfRefundablePayment(order);
      if (!paid)
        throw new ConflictException(
          'Đơn không hủy và hoàn tự động được: shop đã xử lý, đơn đã hoàn hoặc cổng chưa hỗ trợ hoàn tự động. Liên hệ shop kèm mã đơn.',
        );
      await this.inventory.restock(id, this.stockItems(order), tx);
      await this.promotions.releaseVoucherUsage(id, tx);
      await this.orders.transition(id, 'CANCELLED', tx, actor ?? undefined, {
        cancelSource: actor === null || actor === owner ? 'CUSTOMER' : 'ADMIN',
        reason,
      });
      return paid.id;
    });
    try {
      await this.refundPayment(paymentId, actor ?? GUEST_ACTOR, { reason });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Order ${id} cancelled, refund not confirmed: ${message}`);
    }
  }

  /** Huy don cua khach. Don cho tra/cho xac nhan COD: nha hang giu; don da tra: cancelAndRefund. */
  async cancel(id: string, owner: CartOwner, expired = false) {
    // Doc trang thai DUOI khoa don: IPN co the chot CONFIRMED ngay truoc khi khach lay duoc khoa;
    // khi do di nhanh huy-va-hoan nhu khach bam huy sau khi da tra (ADR-125).
    const paid = await this.withOrder(id, owner, async (order, tx) => {
      if (!expired && order.status === 'CONFIRMED') return true;
      const cancellable =
        order.status === 'PENDING_PAYMENT' || order.status === 'PENDING_CONFIRMATION';
      if (!cancellable) {
        if (!expired && order.status !== 'CANCELLED')
          throw new ConflictException(
            'Shop đã xử lý đơn, không thể hủy tại đây. Liên hệ shop kèm mã đơn.',
          );
        return false;
      }
      if (expired && order.paymentDueAt && order.paymentDueAt > new Date()) return false;
      const items = this.stockItems(order);
      await this.inventory.release(id, items, tx);
      await this.cart.reselectReleased(
        owner,
        items.map((item) => item.variantId),
        tx,
      );
      await this.payments.expire(id, expired ? 'EXPIRED' : 'CANCELLED', tx);
      await this.promotions.releaseVoucherUsage(id, tx);
      await this.orders.transition(id, 'CANCELLED', tx, expired ? undefined : accountOf(owner), {
        cancelSource: expired ? 'EXPIRED' : 'CUSTOMER',
      });
      return false;
    });
    if (paid)
      await this.cancelAndRefund(id, owner, accountOf(owner) ?? null, CUSTOMER_CANCEL_REASON);
    return this.view(await this.ownedOrder(id, owner));
  }

  /**
   * Hoan tien qua Refund API cua cong, ba buoc de khong hoan trung khi admin bam lap hay hai
   * admin cung thao tac:
   * 1. Duoi khoa don: tinh so con lai va ghi intent RECEIVED. Con intent RECEIVED thi tu choi
   *    lenh moi, vi cong co the da hoan ma app chua biet.
   * 2. Goi cong NGOAI transaction.
   * 3. Duoi khoa don: ghi REFUND:{requestId}, intent PROCESSED, don REFUNDED/PARTIALLY_REFUNDED.
   * Cong khong tra 00 hoac khong toi duoc thi intent giu RECEIVED (fail closed) cho admin doi
   * chieu va chot bang resolveRefund. Hang da ban khong tu tra kho — thuoc luong doi tra (Return).
   */
  async refundPayment(
    paymentId: string,
    actor: string,
    input: { amount?: string; reason?: string; intentId?: string },
  ) {
    const { order, owner } = await this.refundTarget(paymentId);
    const claim = await this.withOrder(order.id, owner, async (_current, tx) => {
      for (const guard of this.refundGuards) await guard(order.id, tx);
      return this.claimRefund(paymentId, actor, input, tx);
    });
    await this.sendRefund(claim);
    return this.view(await this.orders.get(order.id));
  }

  /**
   * Buoc 1 cua refundPayment, goi TRONG withOrder cua caller: kiem cong, don, so con lai roi ghi lenh
   * RECEIVED. Phan he goi (returns) ghi dong `refunds` cua minh CUNG transaction nay, nen khong co
   * khoang ho giua "da nhan viec hoan" va "so cong da co lenh": thao tac hoan khac vao sau khoa don
   * luon thay lenh dang cho va bi 409. Sau khi transaction commit moi goi sendRefund.
   */
  async claimRefund(
    paymentId: string,
    actor: string,
    input: { amount?: string; reason?: string; intentId?: string },
    tx: Prisma.TransactionClient,
  ): Promise<RefundClaim> {
    if (input.intentId !== undefined && !input.intentId.startsWith(REFUND_INTENT))
      throw new Error(`intentId phai bat dau bang ${REFUND_INTENT}`);
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new ConflictException('Không tìm thấy thanh toán.');
    const adapter = this.payments.gateways.get(payment.gateway as GatewayCode);
    if (!adapter.refund || !this.autoRefund(adapter.code))
      throw new ConflictException(
        `Cổng ${adapter.code} không hoàn tự động trên môi trường này. Chuyển khoản cho khách rồi nhập mã giao dịch để ghi hoàn tay.`,
      );
    if (payment.status !== 'SUCCEEDED')
      throw new ConflictException('Chỉ hoàn tiền cho thanh toán đã thành công.');
    const order = await tx.order.findUniqueOrThrow({
      where: { id: payment.orderId },
      include: { shipment: true },
    });
    const owner = await this.ownerOf(order, tx);
    // Hoan thang don chua roi kho thi hang van ghi da ban, voucher khong tra lai (BUG-044).
    if (order.status === 'CONFIRMED')
      throw new ConflictException('Đơn chưa rời kho: dùng Hủy và hoàn tiền.');
    if (!REFUNDABLE.includes(order.status))
      throw new ConflictException('Đơn không ở trạng thái cho phép hoàn tiền.');
    if (isShipmentCreatingOrReconciling(order.shipment))
      throw new ConflictException(
        'Đơn hàng đang trong quá trình khởi tạo hoặc đối soát vận đơn, không thể hoàn tiền lúc này.',
      );
    const ledger = await this.refundLedger(paymentId, tx);
    if (ledger.pending) throw pendingRefund();
    const remaining = payment.amount.minus(ledger.refunded);
    if (remaining.lte(0)) throw new ConflictException('Thanh toán đã được hoàn đủ.');
    const amount = new Decimal(input.amount ?? remaining.toFixed(2));
    if (amount.lte(0) || amount.gt(remaining))
      throw new ConflictException(
        `Số hoàn tối đa là ${remaining.toFixed(2)}. Sử dụng số nhỏ hơn hoặc bằng.`,
      );
    // Cong chac chan tu choi so nay thi bao ngay: de adapter tu choi sau khi lenh da commit la de lai
    // lenh RECEIVED khoa payment o REFUND_PENDING cho toi khi admin chot tay (BUG-048).
    const amountError = adapter.refundAmountError?.(amount.toFixed(2));
    if (amountError)
      throw new UnprocessableEntityException({
        error: 'REFUND_AMOUNT_INVALID',
        message: `${amountError} Hoàn số khác, hoặc chuyển khoản cho khách rồi ghi hoàn tay.`,
      });
    const base = {
      amount: amount.toFixed(2),
      actor,
      reason: input.reason ?? null,
      // Dac ta VNPAY: 02 hoan toan phan giao dich, nen chi dung khi hoan tron so da thu lan dau.
      full: ledger.refunded.isZero() && amount.eq(payment.amount),
    };
    // Receipt thanh cong settle da ghi la so giao dich cua cong (vnp_TransactionNo).
    const transactionNo = (
      await tx.paymentTransaction.findMany({ where: { paymentId, status: 'PROCESSED' } })
    ).find((row) => /^\d+$/u.test(row.externalTransactionId))?.externalTransactionId;
    // Phan he goi (returns) tu dat ma lenh truoc de doi chieu lai khi cong khong tra loi.
    const intentId = input.intentId ?? `${REFUND_INTENT}${randomUUID()}`;
    // Cong tra duoc lenh hoan (MoMo): ma lenh ben cong ghi cung intent TRUOC khi goi (ADR-119).
    const gatewayRefundId = adapter.refundStatus
      ? intentId
          .slice(REFUND_INTENT.length)
          .replace(/[^0-9a-zA-Z-]/gu, '')
          .slice(0, 50)
      : undefined;
    const payload = { ...base, ...(gatewayRefundId ? { gatewayRefundId } : {}) };
    await tx.paymentTransaction.create({
      data: {
        paymentId,
        gateway: payment.gateway!,
        externalTransactionId: intentId,
        status: 'RECEIVED',
        payload,
      },
    });
    return {
      orderId: order.id,
      owner,
      gateway: payment.gateway!,
      intentId,
      payload,
      reference: payment.reference!,
      checkoutUrl: payment.checkoutUrl!,
      transactionNo,
    };
  }

  /**
   * Buoc 2 va 3 cua refundPayment: goi cong NGOAI transaction roi chot so. Chi goi SAU khi transaction
   * cua claimRefund da commit, neu khong loi giua chung se xoa mat dau vet lenh da gui.
   */
  async sendRefund(claim: RefundClaim) {
    const { gateway, intentId, payload } = claim;
    const adapter = this.payments.gateways.get(gateway as GatewayCode);
    let result: Awaited<ReturnType<NonNullable<typeof adapter.refund>>>;
    try {
      result = await adapter.refund!({
        reference: claim.reference,
        checkoutUrl: claim.checkoutUrl,
        amount: payload.amount,
        actor: payload.actor,
        full: payload.full,
        transactionNo: claim.transactionNo,
        refundId: payload.gatewayRefundId,
      });
    } catch (error) {
      // Timeout, phan hoi sai chu ky hay ma loi deu khong chung minh cong chua hoan: giu intent.
      const message = humanizeGatewayError(error);
      await this.prisma.paymentTransaction.update({
        where: intentKey(gateway, intentId),
        data: { payload: { ...payload, lastError: message } },
      });
      throw new ServiceUnavailableException({
        error: 'REFUND_PENDING',
        message: `${message} Lệnh hoàn được giữ chờ đối soát; kiểm tra trên cổng rồi chốt kết quả trước khi hoàn tiếp.`,
      });
    }
    await this.settleRefund(claim.orderId, claim.owner, gateway, intentId, payload.actor, {
      receipt: `REFUND:${result.requestId}`,
      payload: result.payload,
    });
  }

  /**
   * Kiem som, ngoai khoa, cac dieu kien chac chan lam refundManually tu choi: lenh hoan tay se bi 409
   * thi khong ton luot hoi kho anh cho bien lai. refundManually van kiem lai duoi khoa don.
   */
  async assertManualRefundable(paymentId: string) {
    const { order, adapter } = await this.refundTarget(paymentId);
    assertManualRefundState(order.status, adapter.code);
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const ledger = await this.refundLedger(paymentId, this.prisma);
    if (payment.amount.minus(ledger.refunded).lte(0))
      throw new ConflictException('Thanh toán đã được hoàn đủ.');
  }

  /**
   * Hoan tay don tra truoc (ADR-111): shop da chuyen khoan cho khach, ADMIN nhap ma giao dich. Ghi
   * REFUND:MANUAL:{ma} duoi khoa don nhu COD; con lenh qua cong dang cho thi 409, phai chot truoc.
   * Don CONFIRMED (hang chua roi kho) khong hoan tay o day, giong nut hoan qua cong.
   */
  async refundManually(
    paymentId: string,
    actor: string,
    input: { amount?: string; reason?: string; transferReference: string },
    recordProof: (tx: Prisma.TransactionClient, amount: string, receipt: string) => Promise<void>,
  ) {
    const { order, owner, adapter } = await this.refundTarget(paymentId);
    assertManualRefundState(order.status, adapter.code);
    await this.withOrder(order.id, owner, async (current, tx) => {
      assertManualRefundState(current.status, adapter.code);
      for (const guard of this.refundGuards) await guard(order.id, tx);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const ledger = await this.refundLedger(paymentId, tx);
      const remaining = payment.amount.minus(ledger.refunded);
      if (remaining.lte(0)) throw new ConflictException('Thanh toán đã được hoàn đủ.');
      const amount = input.amount ?? remaining.toFixed(2);
      const receipt = await this.recordManualRefund(
        paymentId,
        actor,
        {
          amount,
          reference: input.transferReference,
          reason: input.reason ?? 'Hoàn tay bằng chuyển khoản',
        },
        tx,
      );
      await recordProof(tx, amount, receipt);
    });
    return this.view(await this.orders.get(order.id));
  }

  /**
   * Chot tay lenh hoan RECEIVED sau khi admin doi chieu tren cong: SUCCEEDED ghi so hoan nhu
   * phan hoi 00, FAILED dong intent de duoc hoan lai. Cung khoa don voi refundPayment.
   */
  async resolveRefund(
    paymentId: string,
    actor: string,
    input: { outcome: 'SUCCEEDED' | 'FAILED'; note: string },
  ) {
    const { order, owner } = await this.refundTarget(paymentId);
    const pending = (await this.refundLedger(paymentId, this.prisma)).pending;
    if (!pending) throw new ConflictException('Không có lệnh hoàn nào chờ đối soát.');
    // Lenh chua co lastError va con moi co the van dang cho cong: chot luc nay roi hoan lai la hoan trung.
    const answered =
      !!(pending.payload as { lastError?: string } | null)?.lastError ||
      pending.createdAt.getTime() < Date.now() - REFUND_IN_FLIGHT_MS;
    if (!answered)
      throw new ConflictException({
        error: 'REFUND_IN_FLIGHT',
        message: 'Lệnh hoàn đang chờ cổng trả lời. Thử lại sau ít phút.',
      });
    const resolution = { outcome: input.outcome, note: input.note, resolvedBy: actor };
    if (input.outcome === 'SUCCEEDED')
      await this.settleRefund(
        order.id,
        owner,
        pending.gateway,
        pending.externalTransactionId,
        actor,
        {
          receipt: `REFUND:MANUAL:${pending.id}`,
          payload: { resolution: JSON.stringify(resolution) },
        },
      );
    else
      await this.withOrder(order.id, owner, async (_current, tx) => {
        const changed = await tx.paymentTransaction.updateMany({
          where: { id: pending.id, status: 'RECEIVED' },
          data: {
            status: 'FAILED',
            payload: { ...(pending.payload as Prisma.JsonObject), resolution },
          },
        });
        if (changed.count !== 1) throw new ConflictException('Lệnh hoàn đã được chốt.');
        if (typeof tx.auditLog?.create === 'function') {
          const validActor = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            actor,
          )
            ? actor
            : null;
          await tx.auditLog.create({
            data: {
              actorUserId: validActor,
              action: 'REFUND_FAILED',
              entityType: 'PAYMENT',
              entityId: paymentId,
              metadata: {
                orderId: order.id,
                orderCode: order.orderCode,
                intentId: pending.externalTransactionId,
                note: input.note,
              },
            },
          });
        }
        // Lenh treo vua dong co the la thu cuoi cung giu don thu thua o lai PAYMENT_REVIEW (ADR-165).
        await this.balanceReview(await this.orders.get(order.id, undefined, tx), tx, actor);
      });
    return this.view(await this.orders.get(order.id));
  }

  /**
   * Tra lenh hoan dang cho tren cong (ADR-119): chi cong co refundStatus va intent co gatewayRefundId
   * (ghi tu truoc khi goi). Cong xac nhan thanh cong thi ghi so voi cung receipt nhu phan hoi 0 cua
   * sendRefund; con lai giu RECEIVED va tra loi giai cho admin chot tay, khong tu dong FAILED.
   */
  async checkRefund(paymentId: string, actor: string) {
    const { order, owner, adapter } = await this.refundTarget(paymentId);
    const pending = (await this.refundLedger(paymentId, this.prisma)).pending;
    if (!pending) throw new ConflictException('Không có lệnh hoàn nào chờ đối soát.');
    const claim = pending.payload as {
      amount: string;
      lastError?: string;
      gatewayRefundId?: string;
    };
    if (!adapter.refundStatus || !claim.gatewayRefundId)
      throw new ConflictException(
        'Lệnh hoàn này không tra được trên cổng. Đối chiếu trên trang quản trị của cổng rồi chốt tay.',
      );
    // Cung dieu kien resolveRefund: refund co the con trong 35 giay timeout, tra luc nay de sai.
    if (!claim.lastError && pending.createdAt.getTime() >= Date.now() - REFUND_IN_FLIGHT_MS)
      throw new ConflictException({
        error: 'REFUND_IN_FLIGHT',
        message: 'Lệnh hoàn đang chờ cổng trả lời. Thử lại sau ít phút.',
      });
    const status = await adapter.refundStatus({
      refundId: claim.gatewayRefundId,
      amount: claim.amount,
    });
    let detail: string | null = null;
    if (status.state === 'SUCCEEDED')
      try {
        await this.settleRefund(
          order.id,
          owner,
          pending.gateway,
          pending.externalTransactionId,
          actor,
          {
            receipt: `REFUND:${claim.gatewayRefundId}`,
            payload: status.payload,
          },
        );
      } catch (error) {
        // Bam hai lan hay admin khac vua chot: tra lai trang thai hien tai thay vi 500.
        if (!(error instanceof ConflictException)) throw error;
        detail = error.message;
      }
    else detail = status.detail;
    return {
      settled: status.state === 'SUCCEEDED' && detail === null,
      detail,
      order: this.view(await this.orders.get(order.id)),
    };
  }

  private async refundTarget(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new ConflictException('Không tìm thấy thanh toán.');
    const order = await this.orders.get(payment.orderId);
    const owner = await this.ownerOf(order);
    const adapter = this.payments.gateways.get(payment.gateway as GatewayCode);
    return { order, owner, adapter };
  }

  /** Tong da hoan chi dem REFUND:* (da xac nhan); intent RECEIVED la lenh chua ro ket qua. */
  private async refundLedger(paymentId: string, db: Prisma.TransactionClient) {
    const rows = await db.paymentTransaction.findMany({
      where: {
        paymentId,
        OR: [
          { externalTransactionId: { startsWith: 'REFUND:' } },
          { externalTransactionId: { startsWith: REFUND_INTENT }, status: 'RECEIVED' },
        ],
      },
    });
    const refunded = rows
      .filter((row) => row.externalTransactionId.startsWith('REFUND:'))
      .reduce((sum, row) => sum.plus(refundedAmountOf(row)), new Decimal(0));
    return {
      refunded,
      pending: rows.find((row) => row.externalTransactionId.startsWith(REFUND_INTENT)),
    };
  }

  private settleRefund(
    orderId: string,
    owner: CartOwner,
    gateway: string,
    intentId: string,
    actor: string,
    result: { receipt: string; payload: Record<string, string> },
  ) {
    return this.withOrder(orderId, owner, async (current, tx) => {
      const intent = await tx.paymentTransaction.findUniqueOrThrow({
        where: intentKey(gateway, intentId),
      });
      if (intent.status !== 'RECEIVED') {
        // Cong da xac nhan nhung lenh bi chot truoc do: tien co the da ra hai lan, can doi soat tay.
        this.logger.error(`Refund ${result.receipt} confirmed after ${intentId} was closed.`);
        throw new ConflictException('Lệnh hoàn đã được chốt.');
      }
      const claim = intent.payload as { amount: string; reason: string | null };
      await tx.paymentTransaction.create({
        data: {
          paymentId: intent.paymentId,
          gateway,
          externalTransactionId: result.receipt,
          status: 'PROCESSED',
          payload: {
            ...result.payload,
            reason: claim.reason,
            refundedAmount: claim.amount,
            intentId,
          },
        },
      });
      await tx.paymentTransaction.update({
        where: { id: intent.id },
        data: { status: 'PROCESSED' },
      });
      if (typeof tx.auditLog?.create === 'function') {
        const validActor = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          actor,
        )
          ? actor
          : null;
        await tx.auditLog.create({
          data: {
            actorUserId: validActor,
            action: 'REFUND_COMPLETED',
            entityType: 'PAYMENT',
            entityId: intent.paymentId,
            metadata: {
              orderId: current.id,
              orderCode: current.orderCode,
              gateway,
              amount: claim.amount,
              receipt: result.receipt,
              reason: claim.reason,
              manual: false,
            },
          },
        });
      }
      await this.closeRefund(current.id, tx, actor, claim.amount, claim.reason);
      const event = {
        intentId,
        paymentId: intent.paymentId,
        orderId: current.id,
        receipt: result.receipt,
      };
      for (const listener of this.refundListeners) await listener(event, tx);
    });
  }

  /**
   * Phan he khac dang ky viec chay CUNG transaction voi luc chot lenh hoan (ca phan hoi 00 lan chot tay
   * bang resolveRefund). Listener nem loi thi lenh hoan khong chot, nen listener phai bo qua lenh khong
   * thuoc minh.
   */
  onRefundSettled(listener: RefundSettledListener) {
    this.refundListeners.push(listener);
  }

  /**
   * Phan he khac chan hoan tien tu trang don (refundPayment, refundManually). Khong ap cho
   * claimRefund/recordManualRefund ma phan he goi truc tiep.
   */
  onOrderRefund(guard: OrderRefundGuard) {
    this.refundGuards.push(guard);
  }

  /**
   * Trang thai lenh hoan theo so cong, de phan he goi biet nen cho, hoan lai hay dong viec. Caller dang
   * giu khoa don thi truyen `tx` de doc cung transaction voi viec no sap ghi.
   */
  async refundIntentState(
    paymentId: string,
    intentId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<RefundIntentState> {
    const payment = await db.payment.findUnique({ where: { id: paymentId } });
    if (!payment?.gateway) return 'MISSING';
    const intent = await db.paymentTransaction.findUnique({
      where: intentKey(payment.gateway, intentId),
    });
    if (!intent) return 'MISSING';
    return intent.status === 'RECEIVED' || intent.status === 'PROCESSED' ? intent.status : 'FAILED';
  }

  /**
   * Hoan tay (don COD: shop chuyen khoan cho khach roi nhap ma giao dich). Goi TRONG withOrder cua
   * caller: ghi REFUND:MANUAL:{ma} vao cung so voi hoan qua cong de so da hoan, bao cao va trang
   * thai don khop nhau. Mot ma giao dich chi ghi duoc mot lan tren TOAN so, du khac don hay khac
   * cong (UC-14.2/AC11): mot lan chuyen khoan khong chung minh duoc cho hai lan hoan.
   */
  async recordManualRefund(
    paymentId: string,
    actor: string,
    input: { amount: string; reference: string; reason: string },
    tx: Prisma.TransactionClient,
  ) {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== 'SUCCEEDED')
      throw new ConflictException('Chỉ hoàn tiền cho thanh toán đã thành công.');
    const order = await tx.order.findUniqueOrThrow({
      where: { id: payment.orderId },
      include: { shipment: true },
    });
    if (!REFUNDABLE.includes(order.status))
      throw new ConflictException('Đơn không ở trạng thái cho phép hoàn tiền.');
    if (isShipmentCreatingOrReconciling(order.shipment))
      throw new ConflictException(
        'Đơn hàng đang trong quá trình khởi tạo hoặc đối soát vận đơn, không thể hoàn tiền lúc này.',
      );
    const ledger = await this.refundLedger(paymentId, tx);
    if (ledger.pending) throw pendingRefund();
    const amount = new Decimal(input.amount);
    const remaining = payment.amount.minus(ledger.refunded);
    if (amount.lte(0) || amount.gt(remaining))
      throw new ConflictException(
        `Số hoàn tối đa là ${remaining.toFixed(2)}. Sử dụng số nhỏ hơn hoặc bằng.`,
      );
    const receipt = `REFUND:MANUAL:${input.reference}`;
    // Khoa theo ma, lay SAU khoa gio va khoa don nen khong tao vong cho. Hai don khac chu khong chung
    // khoa nao khac, va unique (gateway, externalTransactionId) khong bat duoc ma trung khac cong.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`refund-transfer:${input.reference}`}, 0))`;
    const duplicate = await tx.paymentTransaction.findFirst({
      where: { externalTransactionId: receipt },
    });
    if (duplicate)
      throw new ConflictException('Mã giao dịch này đã được ghi cho một lần hoàn khác.');
    await tx.paymentTransaction.create({
      data: {
        paymentId,
        gateway: payment.gateway!,
        externalTransactionId: receipt,
        status: 'PROCESSED',
        payload: {
          refundedAmount: amount.toFixed(2),
          reason: input.reason,
          actor,
          manual: true,
        },
      },
    });
    if (typeof tx.auditLog?.create === 'function') {
      const validActor = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        actor,
      )
        ? actor
        : null;
      await tx.auditLog.create({
        data: {
          actorUserId: validActor,
          action: 'REFUND_COMPLETED',
          entityType: 'PAYMENT',
          entityId: paymentId,
          metadata: {
            orderId: order.id,
            orderCode: order.orderCode,
            gateway: payment.gateway,
            amount: amount.toFixed(2),
            reference: input.reference,
            reason: input.reason,
            manual: true,
          },
        },
      });
    }
    await this.closeRefund(order.id, tx, actor, amount.toFixed(2), input.reason);
    return receipt;
  }

  /**
   * Trang thai don sau khi mot lan hoan da ghi so, dung chung cho hoan qua cong va hoan tay. Don
   * dang xet vi thu thua di theo balanceReview (ADR-165); con lai REFUNDED khi khong luot nao con
   * giu tien, PARTIALLY_REFUNDED khi con (don hai luot cung thu: hoan het mot luot chua la het).
   */
  private async closeRefund(
    orderId: string,
    tx: Prisma.TransactionClient,
    actor: string,
    refundedAmount: string,
    reason: string | null,
  ) {
    const order = await this.orders.get(orderId, undefined, tx);
    if (await this.balanceReview(order, tx, actor)) return;
    await this.orders.transition(
      orderId,
      paymentsHoldingMoney(order.payments).length ? 'PARTIALLY_REFUNDED' : 'REFUNDED',
      tx,
      accountActor(actor),
      { refundedAmount, ...(reason ? { reason } : {}) },
    );
  }

  /**
   * Don PAYMENT_REVIEW vi thu thua tren hang da chot (ADR-165): so dang giu vua bang tong don va
   * khong con lenh hoan nao chua ro ket qua thi don tro ve trang thai truoc khi xet. Tra true khi
   * don thuoc truong hop nay va chua hoan qua tay: o lai cho hoan tiep, hoac vua tro ve.
   */
  private async balanceReview(order: OrderDetails, tx: Prisma.TransactionClient, actor: string) {
    const review = reviewSurplus(order);
    if (!review || review.surplus.isNegative()) return false;
    const pending = order.payments.some((row) => refundSummary(row.transactions).pending);
    if (review.surplus.isZero() && !pending)
      await this.orders.resumeAfterReview(order.id, review.resume, tx, accountActor(actor));
    return true;
  }

  async retry(id: string, owner: CartOwner, key: string, ip: string) {
    const normalizedKey = key.trim().toLowerCase();
    await this.withOrder(id, owner, async (order, tx) => {
      if (
        order.status !== 'PENDING_PAYMENT' ||
        !order.paymentDueAt ||
        order.paymentDueAt <= new Date()
      )
        throw new ConflictException('Đơn không còn trong thời hạn thanh toán.');
      const current = await this.payments.latest(id, tx);
      // An uncertain/pending attempt must be reused, never start a second charge after a timeout.
      if (
        !current ||
        current.status === 'FAILED' ||
        (current.expiresAt && current.expiresAt <= new Date())
      )
        await this.payments.create(
          id,
          normalizedKey,
          order.totalAmount.toFixed(2),
          order.paymentDueAt,
          ip,
          tx,
          (current?.gateway ?? 'VNPAY') as GatewayCode,
          true,
        );
      return this.view(await this.ownedOrder(id, owner, tx));
    });
    await this.payments.launchLatest(id, ip);
    return this.view(await this.ownedOrder(id, owner));
  }
}

function isCheckoutKeyUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.some((col) => col === 'checkout_key' || col === 'checkoutKey');
  }
  if (typeof target === 'string') {
    return target.includes('checkout_key') || target.includes('checkoutKey');
  }
  return error.message.includes('checkout_key');
}

type OrderView = { items: readonly { snapshot: unknown }[] };
type Linked<T extends OrderView> = Omit<T, 'items'> & {
  items: (T['items'][number] & { productAvailable: boolean })[];
};

/** Ban chup la JSON: doc `productSlug` phong thu, don cu thieu truong thi coi nhu khong co link. */
function slugOf(snapshot: unknown): string | null {
  if (typeof snapshot !== 'object' || snapshot === null) return null;
  const slug = (snapshot as { productSlug?: unknown }).productSlug;
  return typeof slug === 'string' && slug !== '' ? slug : null;
}
