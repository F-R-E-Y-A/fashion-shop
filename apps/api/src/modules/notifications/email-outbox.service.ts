import { randomUUID } from 'node:crypto';

import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { type EmailOutbox, type Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { type MailMessage, MailService } from '../../infra/mail/mail.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';

const MAX_ATTEMPTS = 5;
const FIRST_RETRY_MS = 30_000;
const TICK_MS = 5_000;
const LEASE_MS = 5 * 60_000;
const BATCH_SIZE = 20;

@Injectable()
export class EmailOutboxService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmailOutboxService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.timer = setInterval(
      () =>
        void this.tick().catch(() => {
          this.logger.error('Không xử lý được hàng đợi email');
        }),
      TICK_MS,
    ).unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearInterval(this.timer);
    await this.running?.catch(() => undefined);
  }

  async enqueue(tx: Prisma.TransactionClient, { to, subject, text, html }: MailMessage) {
    await tx.emailOutbox.create({ data: { recipient: to, subject, text, html } });
  }

  async tick(now = new Date()): Promise<void> {
    if (this.stopping || this.running) return;
    this.running = this.sendBatch(now);
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }

  private async sendBatch(now: Date): Promise<void> {
    await this.prisma.emailOutbox.updateMany({
      where: {
        sentAt: null,
        failedAt: null,
        attempts: { gte: MAX_ATTEMPTS },
        leaseUntil: { lte: now },
      },
      data: { failedAt: now, leaseId: null, leaseUntil: null },
    });
    for (let i = 0; i < BATCH_SIZE && !this.stopping; i++) {
      const leaseId = randomUUID();
      const leasedAt = new Date(Math.max(now.getTime(), Date.now()));
      const row = await this.claimNext(now, leaseId, leasedAt);
      if (!row) return;
      await this.deliver(row, leaseId, leasedAt);
    }
  }

  private async claimNext(now: Date, leaseId: string, leasedAt: Date) {
    const leaseUntil = new Date(leasedAt.getTime() + LEASE_MS);
    const rows = await this.prisma.$queryRaw<
      Pick<EmailOutbox, 'id' | 'recipient' | 'subject' | 'text' | 'html' | 'attempts'>[]
    >`
      UPDATE public.email_outbox
      SET lease_id = ${leaseId}::uuid, lease_until = ${leaseUntil}, attempts = attempts + 1
      WHERE id = (
        SELECT id FROM public.email_outbox
        WHERE sent_at IS NULL AND failed_at IS NULL
          AND attempts < ${MAX_ATTEMPTS} AND available_at <= ${now}
          AND (lease_until IS NULL OR lease_until <= ${now})
        ORDER BY available_at, id
        LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING id, recipient, subject, text, html, attempts
    `;
    return rows[0];
  }

  private async deliver(
    row: NonNullable<Awaited<ReturnType<EmailOutboxService['claimNext']>>>,
    leaseId: string,
    leasedAt: Date,
  ): Promise<void> {
    const where = { id: row.id, leaseId };
    const release = { leaseId: null, leaseUntil: null };
    try {
      await this.mail.send({
        to: row.recipient,
        subject: row.subject,
        text: row.text,
        html: row.html ?? undefined,
      });
    } catch {
      const failedAt = new Date(Math.max(leasedAt.getTime(), Date.now()));
      if (row.attempts >= MAX_ATTEMPTS) {
        await this.prisma.emailOutbox.updateMany({ where, data: { ...release, failedAt } });
        this.logger.warn(`Email outbox ${row.id} đã hết số lần thử`);
        return;
      }
      const availableAt = new Date(failedAt.getTime() + FIRST_RETRY_MS * 2 ** (row.attempts - 1));
      await this.prisma.emailOutbox.updateMany({ where, data: { ...release, availableAt } });
      return;
    }
    const sentAt = new Date(Math.max(leasedAt.getTime(), Date.now()));
    await this.prisma.emailOutbox.updateMany({
      where,
      data: { ...release, sentAt, text: '', html: null },
    });
  }

  /**
   * Xep ca lo bang MOT lenh INSERT. Caller dang giu transaction co han (mac dinh 5 giay cua Prisma)
   * nen so lenh ghi khong duoc tang theo so email.
   */
  async enqueueMany(tx: Prisma.TransactionClient, messages: readonly MailMessage[]): Promise<void> {
    if (messages.length === 0) return;
    await tx.emailOutbox.createMany({
      data: messages.map(({ to, subject, text, html }) => ({ recipient: to, subject, text, html })),
    });
  }
}
