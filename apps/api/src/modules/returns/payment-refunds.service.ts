import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Decimal } from 'decimal.js';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  CheckoutService,
  type RefundDto,
  refundSummary,
  reviewSurplus,
} from '../checkout/index.js';
import { UploadsService } from '../uploads/index.js';
import type { FallbackChoiceDto, RefundReturnRequest } from './dto/return-input.dto.js';
import { eraseDate, RefundAccountService, wipeAccount } from './refund-account.service.js';
import {
  nothingToRefund,
  refundAccountRequired,
  refundAwaitingGateway,
  wrongReturnState,
} from './return-errors.js';
import {
  paymentOf,
  refundItemRows,
  refundOf,
  returnInclude,
  wipeRefundAccount,
} from './return-rows.js';
import { vietQrBanks } from './vietqr-banks.js';

@Injectable()
export class PaymentRefundsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checkout: CheckoutService,
    private readonly accounts: RefundAccountService,
    private readonly uploads: UploadsService,
  ) {}
  async adminRefund(paymentId: string, actor: string, input: RefundDto) {
    const { receiptKey, transferReference, ...rest } = input;
    if (!transferReference) return this.checkout.refundPayment(paymentId, actor, rest);
    // Lenh chac chan bi tu choi thi bao 409 truoc, khong ton luot hoi kho anh (review #220).
    await this.checkout.assertManualRefundable(paymentId);
    if (receiptKey) await this.uploads.resolveMedia(actor, 'return', [receiptKey]);
    return this.checkout.refundManually(
      paymentId,
      actor,
      { ...rest, transferReference },
      async (tx, amount, receipt) => {
        if (!this.accounts.enabled || !receiptKey)
          throw wrongReturnState('Chuyển khoản cần bật kênh và có biên lai.');
        await this.uploads.attach(actor, [receiptKey], tx);
        await tx.refund.create({
          data: {
            paymentId,
            amount,
            status: 'SUCCEEDED',
            channel: 'BANK_TRANSFER',
            idempotencyKey: receipt,
            externalRefundId: receipt,
            transferReference,
            receiptKey,
            reason: input.reason,
          },
        });
      },
    );
  }
  async options(orderId: string, owner?: string) {
    const order = await this.checkout.orders.get(orderId, owner);
    const refunds = await this.prisma.refund.findMany({
      where: { returnId: null, payment: { orderId }, idempotencyKey: { startsWith: 'payment:' } },
      select: {
        id: true,
        paymentId: true,
        status: true,
        channel: true,
        voucherCode: true,
        accountLast4: true,
      },
    });
    const banks = this.accounts.enabled
      ? vietQrBanks.map((b) => ({ bin: b.bin, name: b.shortName }))
      : [];
    const items = order.payments.flatMap<{
      paymentId: string;
      amount: string;
      instruction: (typeof refunds)[number] | null;
    }>((p) => {
      const instruction = refunds.find((r) => r.paymentId === p.id);
      if (instruction?.status === 'SUCCEEDED')
        return [{ paymentId: p.id, amount: '0', instruction }];
      const amount = this.available(order, p);
      return amount.gt(0)
        ? [{ paymentId: p.id, amount: amount.toFixed(2), instruction: instruction ?? null }]
        : [];
    });
    return { banks, items };
  }
  private available(
    order: Awaited<ReturnType<CheckoutService['orders']['get']>>,
    p: (typeof order.payments)[number],
  ) {
    const ledger = refundSummary(p.transactions);
    if (
      !['PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'CANCELLED'].includes(order.status) ||
      p.status !== 'SUCCEEDED' ||
      ledger.pending
    )
      return new Decimal(0);
    if (
      order.status === 'PARTIALLY_REFUNDED' &&
      !order.statusHistory.some((h) => h.status === 'PAYMENT_REVIEW')
    )
      return new Decimal(0);
    const left = p.amount.minus(ledger.refunded);
    const review = reviewSurplus(order);
    return review ? Decimal.min(review.surplus, left) : left;
  }
  async choose(orderId: string, paymentId: string, owner: string, input: FallbackChoiceDto) {
    await this.checkout.withOrder(orderId, owner, async (order, tx) => {
      const p = order.payments.find((item) => item.id === paymentId);
      if (!p) throw new NotFoundException();
      if (
        await tx.return.count({
          where: { orderId, status: { in: ['REQUESTED', 'APPROVED', 'RECEIVED'] } },
        })
      )
        throw wrongReturnState('Xử lý yêu cầu tại trang trả hàng.');
      const amount = this.available(order, p);
      if (amount.lte(0)) throw refundAwaitingGateway();
      const context = 'payment:' + paymentId;
      const existing = await tx.refund.findFirst({
        where: {
          OR: [
            { idempotencyKey: context },
            { returnId: null, status: 'PENDING', payment: { orderId } },
          ],
        },
      });
      if (existing) throw new ConflictException('Khoản hoàn đã có kênh nhận.');
      if (input.channel === 'BANK_TRANSFER' && !input.refundAccount) throw refundAccountRequired();
      await tx.refund.create({
        data: {
          idempotencyKey: context,
          paymentId,
          channel: input.channel,
          amount,
          ...(input.channel === 'BANK_TRANSFER'
            ? this.accounts.encrypt(context, input.refundAccount!)
            : {}),
        },
      });
    });
    return this.options(orderId, owner);
  }
  async finish(id: string, actor: string, input: RefundReturnRequest) {
    const r = await this.prisma.refund.findFirst({
      where: { id, returnId: null },
      include: { payment: { select: { orderId: true, order: { select: { userId: true } } } } },
    });
    if (!r?.payment.order.userId) throw new NotFoundException();
    // Bam lai sau khi da hoan van la 409 nhu truoc, khong thanh 422 INVALID_MEDIA vi bien lai da dung.
    if (r.status !== 'PENDING' || r.channel === 'ORIGINAL')
      throw wrongReturnState('Khoản hoàn đã được xử lý.');
    const keys = input.receiptKey ? [input.receiptKey] : [];
    if (r.channel === 'BANK_TRANSFER' && !this.accounts.enabled)
      throw wrongReturnState('Kênh chuyển khoản đang tắt.');
    if (r.channel === 'VOUCHER' && (input.transferReference || input.receiptKey))
      throw wrongReturnState('Khách đã chọn voucher.');
    if (r.channel === 'BANK_TRANSFER' && (!input.transferReference || !keys.length))
      throw wrongReturnState('Cần mã giao dịch và biên lai.');
    await this.uploads.resolveMedia(actor, 'return', keys);
    await this.checkout.withOrder(r.payment.orderId, r.payment.order.userId, async (order, tx) => {
      const current = await tx.refund.findUniqueOrThrow({ where: { id } });
      if (current.status !== 'PENDING' || current.channel === 'ORIGINAL')
        throw wrongReturnState('Khoản hoàn đã được xử lý.');
      const p = order.payments.find((item) => item.id === r.paymentId)!;
      if (this.available(order, p).lt(current.amount))
        throw wrongReturnState('Số dư hoàn đã thay đổi.');
      const voucherCode =
        current.channel === 'VOUCHER'
          ? await this.checkout.promotions.issueRefundVoucher(current.amount.toFixed(2), tx)
          : null;
      const receipt = await this.checkout.recordManualRefund(
        p.id,
        actor,
        {
          amount: current.amount.toFixed(2),
          reference: voucherCode ?? input.transferReference!,
          reason: 'Hoàn tiền ' + order.orderCode,
        },
        tx,
      );
      await this.uploads.attach(actor, keys, tx);
      await tx.refund.update({
        where: { id },
        data: {
          status: 'SUCCEEDED',
          voucherCode,
          externalRefundId: receipt,
          transferReference: input.transferReference,
          receiptKey: input.receiptKey,
          ...(current.bankBin ? { eraseAfter: eraseDate() } : {}),
        },
      });
    });
    return this.options(r.payment.orderId);
  }
  async chooseForReturn(id: string, owner: string, input: FallbackChoiceDto) {
    const r = await this.prisma.return.findFirst({
      where: { id, userId: owner },
      select: { orderId: true },
    });
    if (!r) throw new NotFoundException();
    await this.checkout.withOrder(r.orderId, owner, async (order, tx) => {
      const row = await tx.return.findUniqueOrThrow({ where: { id }, include: returnInclude });
      if (row.status !== 'RECEIVED') throw wrongReturnState('Yêu cầu chưa sẵn sàng đổi kênh.');
      let refund = row.refunds[0];
      const p = paymentOf(row);
      if (!p) throw wrongReturnState('Đơn chưa thu tiền.');
      if (!refund) {
        const breakdown = refundOf(row);
        if (breakdown.total.lte(0)) throw nothingToRefund();
        refund = await tx.refund.create({
          data: {
            returnId: id,
            paymentId: p.id,
            idempotencyKey: 'return:' + id,
            amount: breakdown.total.toFixed(2),
            items: { create: refundItemRows(row.items, breakdown.items) },
          },
        });
      }
      await tx.$queryRaw`SELECT id FROM refunds WHERE id=${refund.id}::uuid FOR UPDATE`;
      if (refund.status === 'SUCCEEDED') throw wrongReturnState('Khoản hoàn đã hoàn tất.');
      const payment = order.payments.find((item) => item.id === refund.paymentId)!;
      if (refundSummary(payment.transactions).pending) throw refundAwaitingGateway();
      if (
        await tx.auditLog.count({ where: { entityId: refund.id, action: 'VIEW_REFUND_ACCOUNT' } })
      )
        throw wrongReturnState('Shop đã mở thông tin chuyển khoản, không thể đổi kênh.');

      if (input.channel === 'BANK_TRANSFER' && !input.refundAccount) throw refundAccountRequired();
      await tx.return.update({ where: { id }, data: wipeRefundAccount });
      await tx.refund.update({
        where: { id: refund.id },
        data: {
          ...wipeAccount,
          consentAt: null,
          externalRefundId: null,
          status: 'PENDING',
          channel: input.channel,
          ...(input.channel === 'BANK_TRANSFER'
            ? this.accounts.encrypt(refund.idempotencyKey, input.refundAccount!)
            : {}),
        },
      });
    });
  }
}
