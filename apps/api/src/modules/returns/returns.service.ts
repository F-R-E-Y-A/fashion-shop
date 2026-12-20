import { Injectable } from '@nestjs/common';

import type { PageQuery } from '../../common/pagination/page.query.js';
import { type Page, skipOf, toPage } from '../../common/pagination/page.response.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CheckoutService, refundSummary } from '../checkout/index.js';
import { NotificationsService } from '../notifications/index.js';
import type { OrderDetails } from '../orders/index.js';
import { type ResolvedMedia, UploadsService } from '../uploads/index.js';
import type {
  ReturnBlocker,
  ReturnEligibilityResponse,
  ReturnResponse,
} from './dto/return.response.js';
import type { CreateReturnRequest } from './dto/return-input.dto.js';
import { RefundAccountService, wipeAccount } from './refund-account.service.js';
import {
  invalidReturnItems,
  nothingToRefund,
  photoRequiredError,
  refundAccountRequired,
  returnExists,
  returnNotAllowed,
  returnNotFound,
  returnRefundPending,
  returnWindowClosed,
  wrongReturnState,
} from './return-errors.js';
import {
  ACTIVE_RETURN_STATUSES,
  photoRequired,
  refundBreakdown,
  RETURN_MEDIA_MAX,
  RETURN_WINDOW_DAYS,
  returnDeadline,
  withinReturnWindow,
} from './return-policy.js';
import {
  type AutoRefund,
  paymentOf,
  refundItemRows,
  refundMethodOf,
  returnInclude,
  snapshotOf,
  toReturnResponse,
  wipeRefundAccount,
} from './return-rows.js';
import { vietQrBanks } from './vietqr-banks.js';

/** Lan don chuyen DELIVERED moi nhat; lich su nap kem don theo thu tu tang dan. */
function deliveredAtOf(order: OrderDetails): Date | null {
  const delivered = order.statusHistory.filter((row) => row.status === 'DELIVERED');
  return delivered.at(-1)?.createdAt ?? null;
}

/**
 * Phia khach cua tra hang (UC-14.1, ADR-067): xem dieu kien, gui, xem, huy. Moi lan ghi chay duoi
 * khoa don cua checkout (withOrder) nen hai lan bam gui chi tao mot yeu cau.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    private readonly uploads: UploadsService,
    private readonly accounts: RefundAccountService,
    private readonly notifications: NotificationsService,
  ) {}
  private readonly autoRefund: AutoRefund = (gateway) => this.checkout.autoRefund(gateway);

  async eligibility(orderId: string, userId: string): Promise<ReturnEligibilityResponse> {
    const order = await this.checkout.orders.get(orderId, userId);
    const active = await this.prisma.return.findFirst({
      where: { orderId, status: { in: [...ACTIVE_RETURN_STATUSES] } },
      select: { id: true },
    });
    const deliveredAt = deliveredAtOf(order);
    const paid = order.payments.filter((payment) => payment.status === 'SUCCEEDED');
    const blocker = this.blockerOf(order, deliveredAt, active !== null, paid, new Date());
    return {
      eligible: blocker === null,
      blocker,
      deadline: deliveredAt ? returnDeadline(deliveredAt).toISOString() : null,
      existingReturnId: active?.id ?? null,
      refundMethod: refundMethodOf(paid, this.autoRefund),
      banks: this.accounts.enabled
        ? vietQrBanks.map(({ bin, shortName }) => ({ bin, name: shortName }))
        : [],
      uploadsEnabled: this.uploads.enabled,
      windowDays: RETURN_WINDOW_DAYS,
      mediaMax: RETURN_MEDIA_MAX,
      items: order.items.map((item) => ({
        orderItemId: item.id,
        ...snapshotOf(item.productSnapshot),
        unitPrice: item.unitPrice.toFixed(2),
        quantity: item.quantity,
      })),
    };
  }

  async create(
    orderId: string,
    userId: string,
    input: CreateReturnRequest,
  ): Promise<ReturnResponse> {
    const keys = input.mediaKeys ?? [];
    if (photoRequired(input.reasonCode, this.uploads.enabled) && keys.length === 0)
      throw photoRequiredError();
    if (new Set(input.items.map((line) => line.orderItemId)).size !== input.items.length)
      throw invalidReturnItems('Mỗi món chỉ chọn một lần.');
    // Chan don khong tra duoc truoc khi ton lenh hoi kho anh (BUG-056); duoi khoa don kiem lai lan nua.
    await this.assertReturnable(await this.checkout.orders.get(orderId, userId), this.prisma);
    // Hoi kho anh truoc, ngoai khoa don: N anh kiem song song, khong giu khoa trong luc cho mang.
    const media: ResolvedMedia[] = await this.uploads.resolveMedia(userId, 'return', keys);

    const { id, recipients } = await this.checkout.withOrder(orderId, userId, async (order, tx) => {
      const paid = await this.assertReturnable(order, tx);
      for (const line of input.items) {
        const item = order.items.find((row) => row.id === line.orderItemId);
        if (!item) throw invalidReturnItems('Món được chọn không thuộc đơn này.');
        if (line.quantity > item.quantity)
          throw invalidReturnItems(`Chỉ trả được tối đa ${item.quantity} sản phẩm của món này.`);
      }
      // Tinh truoc khi ghi gi: mon giam gia toan bo thi bao 422, khong de DB tu choi thanh 500.
      const breakdown = refundBreakdown(order, input.items, input.reasonCode);
      if (breakdown.total.lte(0)) throw nothingToRefund();
      const cod = refundMethodOf(paid, this.autoRefund) === 'BANK_TRANSFER';
      const channel = input.channel ?? (cod ? 'BANK_TRANSFER' : 'ORIGINAL');
      if (channel === 'ORIGINAL' && cod) throw wrongReturnState('Cổng không hỗ trợ hoàn về nguồn.');
      if (channel === 'BANK_TRANSFER' && !input.refundAccount) throw refundAccountRequired();

      await this.uploads.attach(userId, keys, tx);
      const created = await tx.return.create({
        data: {
          orderId,
          userId,
          reasonCode: input.reasonCode,
          reason: input.description || null,
          items: {
            create: input.items.map((line) => ({
              orderItemId: line.orderItemId,
              quantity: line.quantity,
              resolution: 'REFUND' as const,
            })),
          },
          media: { create: media.map((image) => ({ url: image.url, storageKey: image.key })) },
        },
        include: returnInclude,
      });
      const context = 'return:' + created.id;
      await tx.refund.create({
        data: {
          idempotencyKey: context,
          returnId: created.id,
          paymentId: paymentOf(created)!.id,
          amount: breakdown.total.toFixed(2),
          channel,
          ...(channel === 'BANK_TRANSFER'
            ? this.accounts.encrypt(context, input.refundAccount!)
            : {}),
          items: { create: refundItemRows(created.items, breakdown.items) },
        },
      });
      const recipients = await this.notifications.deliver(
        [
          {
            forAdmin: true,
            type: 'RETURN_REQUESTED',
            title: `Đơn hàng ${order.orderCode} có yêu cầu trả hàng`,
            message: 'Mở yêu cầu trả hàng để xem các món được chọn và lý do khách gửi.',
            link: `/admin/returns/${created.id}`,
            orderId,
          },
        ],
        tx,
      );
      return { id: created.id, recipients };
    });
    await this.notifications.publish(recipients);
    return this.get(id, userId);
  }

  async list(userId: string, query: PageQuery): Promise<Page<ReturnResponse>> {
    const where = { userId };
    const [rows, total] = await Promise.all([
      this.prisma.return.findMany({
        where,
        include: returnInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: skipOf(query),
        take: query.pageSize,
      }),
      this.prisma.return.count({ where }),
    ]);
    return toPage(
      rows.map((row) => toReturnResponse(row, this.autoRefund)),
      total,
      query,
    );
  }

  async get(id: string, userId: string): Promise<ReturnResponse> {
    const row = await this.prisma.return.findFirst({
      where: { id, userId },
      include: returnInclude,
    });
    if (!row) throw returnNotFound();
    return toReturnResponse(row, this.autoRefund);
  }

  /**
   * Chi huy khi shop chua duyet (UC-14.1/AC8); tai khoan nhan tien xoa cung luc. Anh da attach() luc gui
   * khong con dong nao trong so anh: phai dua vao hang xoa o day, khong thi nam mai tren kho (BUG-066).
   */
  async cancel(id: string, userId: string): Promise<ReturnResponse> {
    const row = await this.prisma.return.findFirst({
      where: { id, userId },
      select: { orderId: true },
    });
    if (!row) throw returnNotFound();
    await this.checkout.withOrder(row.orderId, userId, async (_order, tx) => {
      const changed = await tx.return.updateMany({
        where: { id, userId, status: 'REQUESTED' },
        data: { status: 'CANCELLED', ...wipeRefundAccount },
      });
      if (changed.count !== 1)
        throw wrongReturnState('Shop đã xử lý yêu cầu này, không huỷ được nữa.');
      await tx.refund.updateMany({
        where: { returnId: id, status: 'PENDING' },
        data: { ...wipeAccount, status: 'CANCELLED' },
      });
      const media = await tx.returnMedia.findMany({
        where: { returnId: id },
        select: { storageKey: true },
      });
      await this.uploads.release(
        userId,
        media.flatMap((image) => (image.storageKey ? [image.storageKey] : [])),
        tx,
      );
      // Nhu reviews.remove: anh sap bi xoa khoi kho thi yeu cau khong giu URL chet.
      await tx.returnMedia.deleteMany({ where: { returnId: id } });
    });
    return this.get(id, userId);
  }

  /** Nem loi neu don khong tra duoc; tra ve cac luot da thu tien. */
  private async assertReturnable(order: OrderDetails, db: Prisma.TransactionClient) {
    const active = await db.return.findFirst({
      where: { orderId: order.id, status: { in: [...ACTIVE_RETURN_STATUSES] } },
      select: { id: true },
    });
    const paid = order.payments.filter((payment) => payment.status === 'SUCCEEDED');
    const blocker = this.blockerOf(order, deliveredAtOf(order), active !== null, paid, new Date());
    if (blocker === 'RETURN_EXISTS') throw returnExists();
    if (blocker === 'WINDOW_CLOSED') throw returnWindowClosed();
    if (blocker === 'REFUND_PENDING') throw returnRefundPending();
    if (blocker) throw returnNotAllowed();
    return paid;
  }

  private blockerOf(
    order: OrderDetails,
    deliveredAt: Date | null,
    hasActive: boolean,
    paid: OrderDetails['payments'],
    now: Date,
  ): ReturnBlocker | null {
    if (order.status !== 'DELIVERED' || !deliveredAt) return 'NOT_DELIVERED';
    if (hasActive) return 'RETURN_EXISTS';
    if (!withinReturnWindow(deliveredAt, now)) return 'WINDOW_CLOSED';
    if (paid.length === 0) return 'NOT_PAID';
    // Lenh hoan trang don con treo ma cho tao yeu cau: chot SUCCEEDED sau khi hang da ve thi don het
    // tien de hoan, yeu cau ket o RECEIVED (BUG-065, RT-19). Trang don thi da chan chieu nguoc lai.
    if (paid.some((payment) => refundSummary(payment.transactions).pending))
      return 'REFUND_PENDING';
    return null;
  }
}
