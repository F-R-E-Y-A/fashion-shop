import type { Prisma } from '../../generated/prisma/client.js';
import { type PaidRow, paymentsHoldingMoney, REFUND_INTENT } from '../checkout/index.js';
import type { RefundMethod, ReturnLineResponse, ReturnResponse } from './dto/return.response.js';
import type { AdminReturnResponse } from './dto/return.response.js';
import { isShopFault, refundBreakdown, type ReturnReasonCode } from './return-policy.js';

/** Moi cho doc mot yeu cau deu nap cung hinh dang nay, de tien hoan tinh mot cach o moi man. */
export const returnInclude = {
  items: { orderBy: { createdAt: 'asc' as const } },
  media: { orderBy: { createdAt: 'asc' as const } },
  refunds: { orderBy: { createdAt: 'desc' as const }, take: 1 },
  order: {
    select: {
      id: true,
      orderCode: true,
      userId: true,
      customerEmail: true,
      subtotalAmount: true,
      discountAmount: true,
      shippingFeeAmount: true,
      items: {
        select: { id: true, quantity: true, unitPrice: true, productSnapshot: true },
      },
      // Moi luot da thu kem so hoan: don tung thu thua co hai luot SUCCEEDED (ADR-165), xem paymentOf.
      payments: {
        where: { status: 'SUCCEEDED' as const },
        orderBy: { createdAt: 'desc' as const },
        select: {
          id: true,
          gateway: true,
          status: true,
          amount: true,
          transactions: {
            where: {
              OR: [
                { externalTransactionId: { startsWith: 'REFUND:' } },
                {
                  status: 'RECEIVED' as const,
                  externalTransactionId: { startsWith: REFUND_INTENT },
                },
              ],
            },
            select: { externalTransactionId: true, payload: true },
          },
        },
      },
    },
  },
} satisfies Prisma.ReturnInclude;

export type ReturnRow = Prisma.ReturnGetPayload<{ include: typeof returnInclude }>;

/**
 * Luot thanh toan ma tien hoan cua yeu cau di ra: luot con giu tien. Don tung thu thua giu ca luot
 * da hoan het o SUCCEEDED (ADR-165), lay theo vi tri thi lenh hoan bi tu choi "da hoan du".
 */
export function paymentOf(row: ReturnRow) {
  return paymentsHoldingMoney(row.order.payments)[0] ?? row.order.payments[0];
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value : null;

/** Ban chup san pham luc mua (JSONB); doc phong thu vi don cu co the thieu truong. */
export function snapshotOf(value: unknown) {
  const snapshot = (value ?? {}) as Record<string, unknown>;
  return {
    name: text(snapshot.name) ?? 'Sản phẩm',
    variantLabel: text(snapshot.variantLabel),
    imageUrl: text(snapshot.imageUrl),
  };
}

/** Cong co hoan qua API tren moi truong nay khong (CheckoutService.autoRefund, ADR-111). */
export type AutoRefund = (gateway: string | null) => boolean;

/** COD va cong tat hoan tu dong: shop chuyen khoan roi nhap ma giao dich (ADR-111). */
export function refundMethodOf(
  payments: readonly (PaidRow & { gateway: string | null })[],
  autoRefund: AutoRefund,
): RefundMethod {
  // Cung luot voi paymentOf: luot con giu tien quyet dinh cach hoan (ADR-165).
  const gateway = (paymentsHoldingMoney(payments)[0] ?? payments[0])?.gateway ?? null;
  return gateway === 'COD' || !autoRefund(gateway) ? 'BANK_TRANSFER' : 'GATEWAY';
}

const iso = (value: Date | null): string | null => value?.toISOString() ?? null;

/**
 * Dong refund_items cho cac mon con tien hoan. Mon duoc giam gia toan bo ra 0 dong; CHECK (amount > 0)
 * cua DB khong nhan dong do nen bo qua, tong khoan hoan van dung (review #220).
 */
export function refundItemRows(
  returnItems: { id: string; orderItemId: string }[],
  lines: ReturnType<typeof refundBreakdown>['items'],
) {
  return lines
    .filter((line) => line.amount.gt(0))
    .map((line) => ({
      returnItemId: returnItems.find((item) => item.orderItemId === line.orderItemId)!.id,
      quantity: line.quantity,
      amount: line.amount.toFixed(2),
    }));
}

export function refundOf(row: ReturnRow) {
  return refundBreakdown(
    row.order,
    row.items.map((item) => ({ orderItemId: item.orderItemId, quantity: item.quantity })),
    row.reasonCode as ReturnReasonCode,
  );
}

export function toReturnResponse(row: ReturnRow, autoRefund: AutoRefund): ReturnResponse {
  const breakdown = refundOf(row);
  const items: ReturnLineResponse[] = row.items.map((item) => {
    const orderItem = row.order.items.find((line) => line.id === item.orderItemId)!;
    return {
      orderItemId: item.orderItemId,
      ...snapshotOf(orderItem.productSnapshot),
      unitPrice: orderItem.unitPrice.toFixed(2),
      quantity: item.quantity,
      refundAmount: breakdown.items
        .find((line) => line.orderItemId === item.orderItemId)!
        .amount.toFixed(2),
    };
  });
  const reasonCode = row.reasonCode as ReturnReasonCode;
  return {
    id: row.id,
    orderId: row.orderId,
    orderCode: row.order.orderCode,
    status: row.status,
    reasonCode,
    description: row.reason,
    decisionNote: row.decisionNote,
    items,
    media: row.media.map((media) => ({ url: media.url })),
    refundAmount: breakdown.total.toFixed(2),
    refundShipping: breakdown.shipping.toFixed(2),
    refundMethod:
      row.refunds[0]?.channel === 'VOUCHER'
        ? 'VOUCHER'
        : row.refunds[0]?.channel === 'BANK_TRANSFER'
          ? 'BANK_TRANSFER'
          : refundMethodOf(row.order.payments, autoRefund),
    refundId: row.refunds[0]?.id ?? null,
    voucherCode: row.refunds[0]?.voucherCode ?? null,
    shopPaysReturnShipping: isShopFault(reasonCode),
    hasRefundAccount: !!row.refunds[0]?.accountLast4 || row.refundAccountNumber !== null,
    canCancel: row.status === 'REQUESTED',
    createdAt: row.createdAt.toISOString(),
    decidedAt: iso(row.decidedAt),
    receivedAt: iso(row.receivedAt),
    completedAt: iso(row.completedAt),
  };
}

export function toAdminReturnResponse(row: ReturnRow, autoRefund: AutoRefund): AdminReturnResponse {
  const refund = row.refunds[0];
  return {
    ...toReturnResponse(row, autoRefund),
    canCancel: false,
    customerEmail: row.order.customerEmail,
    refundAccount:
      ['REQUESTED', 'APPROVED', 'RECEIVED'].includes(row.status) &&
      (refund?.accountLast4 || row.refundAccountNumber)
        ? {
            bankName: refund?.bankBin ?? row.refundBankName ?? '',
            accountNumber: '••••' + (refund?.accountLast4 ?? row.refundAccountNumber!.slice(-4)),
            accountHolder: refund?.accountHolder ?? row.refundAccountHolder ?? '',
          }
        : null,
    refund: refund
      ? {
          status: refund.status,
          amount: refund.amount.toFixed(2),
          reference: refund.status === 'SUCCEEDED' ? refund.externalRefundId : null,
        }
      : null,
    paymentGateway: paymentOf(row)?.gateway ?? null,
    refundPending: !!paymentOf(row)?.transactions.some((t) =>
      t.externalTransactionId.startsWith(REFUND_INTENT),
    ),
  };
}

/** Ba truong tai khoan nhan tien xoa cung luc yeu cau ket thuc (ADR-067 luat 5). */
export const wipeRefundAccount = {
  refundBankName: null,
  refundAccountNumber: null,
  refundAccountHolder: null,
} as const;
