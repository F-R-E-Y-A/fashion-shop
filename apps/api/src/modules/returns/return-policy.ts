import { Decimal } from 'decimal.js';

/**
 * Luat tra hang ban A (ADR-067). Ham thuan, khong doc DB, de unit test va de giao dien hien dung
 * dieu kien truoc khi khach gui.
 */
export const RETURN_WINDOW_DAYS = 15;
export const RETURN_MEDIA_MAX = 3;
export const RETURN_DESCRIPTION_MAX = 1000;
export const RETURN_NOTE_MAX = 500;

/** Nam ly do theo khao sat cau 8.1; DTO va Prisma khai cung thu tu, return-policy.spec.ts doi chieu. */
export const RETURN_REASONS = [
  'SIZE_MISMATCH',
  'NOT_AS_EXPECTED',
  'DEFECTIVE',
  'WRONG_ITEM',
  'CHANGED_MIND',
] as const;
export type ReturnReasonCode = (typeof RETURN_REASONS)[number];

/** Loi cua shop: bat buoc anh, shop chiu phi gui tra, tra ca don thi hoan ca phi giao goc. */
export const SHOP_FAULT_REASONS: readonly ReturnReasonCode[] = ['DEFECTIVE', 'WRONG_ITEM'];

export const isShopFault = (reason: ReturnReasonCode): boolean =>
  SHOP_FAULT_REASONS.includes(reason);

/** Yeu cau con dang xu ly hoac da xong: chan yeu cau thu hai cho cung don (ADR-067 luat 4). */
export const ACTIVE_RETURN_STATUSES = ['REQUESTED', 'APPROVED', 'RECEIVED', 'COMPLETED'] as const;

const DAY_MS = 86_400_000;

export function returnDeadline(deliveredAt: Date): Date {
  return new Date(deliveredAt.getTime() + RETURN_WINDOW_DAYS * DAY_MS);
}

/** Dung moc 15 ngay van gui duoc (UC-14.1/AC2). */
export function withinReturnWindow(deliveredAt: Date, now: Date): boolean {
  return now.getTime() <= returnDeadline(deliveredAt).getTime();
}

/** Anh bat buoc khi loi cua shop, tru khi may chu chua bat kho anh: khi do khach mo ta bang chu. */
export function photoRequired(reason: ReturnReasonCode, uploadsEnabled: boolean): boolean {
  return uploadsEnabled && isShopFault(reason);
}

export interface OrderAmounts {
  subtotalAmount: Decimal.Value;
  discountAmount: Decimal.Value;
  shippingFeeAmount: Decimal.Value;
  items: { id: string; quantity: number; unitPrice: Decimal.Value }[];
}

export interface ReturnedLine {
  orderItemId: string;
  quantity: number;
}

/**
 * Tien khach thuc tra cho tung dong don (ADR-208): giam gia chia theo ti le tien hang, tron dong. Cac
 * dong con thieu duoc bu 1 dong theo phan le lon nhat nen tong luon dung bang giam gia cua don. Phan le
 * bang nhau thi xet theo id, de ket qua khong phu thuoc thu tu dong doc tu DB. Giam gia kep trong
 * [0, tien hang] va phan bu khong vuot phan con lai cua dong, nen khong dong nao am.
 */
function paidPerLine(order: OrderAmounts): Map<string, Decimal> {
  const subtotal = new Decimal(order.subtotalAmount);
  const discount = Decimal.max(0, Decimal.min(subtotal, order.discountAmount));
  const lines = order.items.map((item) => {
    const gross = new Decimal(item.unitPrice).times(item.quantity);
    const exact = subtotal.gt(0) ? discount.times(gross).div(subtotal) : new Decimal(0);
    return { id: item.id, gross, share: exact.floor(), fraction: exact.minus(exact.floor()) };
  });
  let left = lines.reduce((rest, line) => rest.minus(line.share), discount);
  lines.sort((a, b) => b.fraction.cmp(a.fraction) || (a.id === b.id ? 0 : a.id < b.id ? 1 : -1));
  return new Map(
    lines.map((line) => {
      const extra = Decimal.max(0, Decimal.min(1, left, line.gross.minus(line.share)));
      left = left.minus(extra);
      return [line.id, line.gross.minus(line.share).minus(extra)];
    }),
  );
}

/**
 * Tien hoan (UC-14.2/BR1): phan khach thuc tra cua mon tra; tra mot phan so luong thi chia deu, tron
 * dong. Phi giao goc chi hoan khi tra CA don vi loi cua shop.
 */
export function refundBreakdown(
  order: OrderAmounts,
  lines: ReturnedLine[],
  reason: ReturnReasonCode,
) {
  const paid = paidPerLine(order);
  const items = lines.map((line) => {
    const item = order.items.find((row) => row.id === line.orderItemId);
    if (!item) throw new Error(`Dong don ${line.orderItemId} khong thuoc don`);
    const whole = paid.get(item.id)!;
    return {
      orderItemId: line.orderItemId,
      quantity: line.quantity,
      amount:
        line.quantity === item.quantity
          ? whole
          : Decimal.min(whole, whole.times(line.quantity).div(item.quantity).round()),
    };
  });
  const wholeOrder = order.items.every(
    (item) => lines.find((line) => line.orderItemId === item.id)?.quantity === item.quantity,
  );
  const shipping =
    wholeOrder && isShopFault(reason) ? new Decimal(order.shippingFeeAmount) : new Decimal(0);
  const total = items.reduce((sum, item) => sum.plus(item.amount), shipping);
  return { items, shipping, total };
}
