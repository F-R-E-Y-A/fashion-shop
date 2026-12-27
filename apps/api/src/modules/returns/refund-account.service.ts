import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Refund } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { RefundAccountInput } from './dto/return-input.dto.js';
import { vietQrBanks } from './vietqr-banks.js';

export const REFUND_COMPLAINT_DAYS = 30;
const DAY = 86_400_000;
export const eraseDate = () => new Date(Date.now() + REFUND_COMPLAINT_DAYS * DAY);
export const wipeAccount = {
  accountCipher: null,
  accountTag: null,
  accountIv: null,
  accountLast4: null,
  accountHolder: null,
  bankBin: null,
  eraseAfter: null,
};

@Injectable()
export class RefundAccountService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}
  private key() {
    const raw = this.config.get<string>('REFUND_ACCOUNT_KEY');
    if (!raw) return null;
    const key = Buffer.from(raw, 'base64');
    return key.length === 32 && key.toString('base64') === raw ? key : null;
  }
  get enabled() {
    return !!this.key();
  }
  encrypt(context: string, account: RefundAccountInput) {
    const key = this.key();
    if (!key) throw new ServiceUnavailableException('Kênh hoàn chuyển khoản đang tắt.');
    if (!account.consent || !vietQrBanks.some((bank) => bank.bin === account.bankName))
      throw new BadRequestException(
        'Chọn ngân hàng hỗ trợ VietQR và đồng ý dùng tài khoản cho lần hoàn này.',
      );
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([
      cipher.update(account.accountNumber, 'utf8'),
      cipher.final(),
    ]);
    return {
      bankBin: account.bankName,
      accountCipher: ciphertext.toString('base64'),
      accountIv: iv.toString('base64'),
      accountTag: cipher.getAuthTag().toString('base64'),
      accountHolder: account.accountHolder,
      accountLast4: account.accountNumber.slice(-4),
      consentAt: new Date(),
      eraseAfter: eraseDate(),
    };
  }
  decrypt(
    row: Pick<
      Refund,
      'accountCipher' | 'accountIv' | 'accountTag' | 'idempotencyKey' | 'eraseAfter'
    >,
  ) {
    const key = this.key();
    if (
      !key ||
      !row.accountCipher ||
      !row.accountIv ||
      !row.accountTag ||
      !row.eraseAfter ||
      row.eraseAfter <= new Date()
    )
      throw new ServiceUnavailableException('Thông tin nhận tiền không khả dụng.');
    try {
      const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(row.accountIv, 'base64'));
      cipher.setAAD(Buffer.from(row.idempotencyKey));
      cipher.setAuthTag(Buffer.from(row.accountTag, 'base64'));
      return Buffer.concat([
        cipher.update(Buffer.from(row.accountCipher, 'base64')),
        cipher.final(),
      ]).toString('utf8');
    } catch {
      throw new ServiceUnavailableException('Không đọc được thông tin nhận tiền.');
    }
  }
  async reveal(id: string, actor: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM refunds WHERE id=${id}::uuid FOR UPDATE`;
      const refund = await tx.refund.findUnique({
        where: { id },
        include: {
          returnRequest: { select: { status: true } },
          payment: { select: { order: { select: { orderCode: true } } } },
        },
      });
      if (!refund) throw new NotFoundException('Không tìm thấy khoản hoàn tiền.');
      if (
        refund.channel !== 'BANK_TRANSFER' ||
        refund.status !== 'PENDING' ||
        (refund.returnRequest && refund.returnRequest.status !== 'RECEIVED')
      )
        throw new BadRequestException('Chỉ xem tài khoản khi khoản hoàn chờ chuyển tiền.');
      const number = this.decrypt(refund);
      await tx.auditLog.create({
        data: {
          actorUserId: actor,
          action: 'VIEW_REFUND_ACCOUNT',
          entityType: 'REFUND',
          entityId: id,
          metadata: {
            orderCode: refund.payment.order.orderCode,
            returnId: refund.returnId,
            bankBin: refund.bankBin,
            accountLast4: refund.accountLast4,
          },
        },
      });
      const params = new URLSearchParams({
        amount: refund.amount.toFixed(0),
        addInfo: 'Hoan ' + refund.payment.order.orderCode,
        accountName: refund.accountHolder!,
      });
      return {
        accountNumber: number,
        qrUrl: `https://img.vietqr.io/image/${refund.bankBin}-${number}-compact2.png?${params}`,
      };
    });
  }
  async purge() {
    // Xóa cả tài khoản của yêu cầu cũ sau cùng thời hạn lưu.
    await this.prisma.return.updateMany({
      where: {
        refundAccountNumber: { not: null },
        updatedAt: { lte: new Date(Date.now() - REFUND_COMPLAINT_DAYS * DAY) },
      },
      data: { refundAccountNumber: null, refundBankName: null, refundAccountHolder: null },
    });
    await this.prisma.refund.updateMany({
      where: { eraseAfter: { lte: new Date() } },
      data: wipeAccount,
    });
  }
  onModuleInit() {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    const sweep = () => {
      void this.purge().catch(() =>
        Logger.error('Chưa xóa được tài khoản hoàn đến hạn.', RefundAccountService.name),
      );
    };
    sweep();
    this.timer = setInterval(sweep, 3_600_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
