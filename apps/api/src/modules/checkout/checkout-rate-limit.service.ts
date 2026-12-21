import { createHmac } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RateLimitedException } from '../../common/rate-limit/rate-limited.exception.js';
import type { Env } from '../../infra/config/env.js';
import { RateLimiter, type RateLimitResult } from '../../infra/rate-limit/rate-limiter.js';

/**
 * Gioi han theo doi tuong: tai khoan, gio khach (`guest:`), dia chi IP (`ip:`) hoac email (`email:`).
 * Khach that tao don vai lan; retry cung idempotency key van dem. Tra cuu don khach (ADR-236): moi email
 * 5 lan xin ma / 15 phut, moi IP 20 lan xin ma va 30 lan nhap ma / 15 phut; OTP con tu chan 5 lan sai.
 */
const LIMITS = {
  order: { limit: 10, window: 60 },
  payment: { limit: 20, window: 60 },
  'guest-order-ip': { limit: 30, window: 60 },
  'lookup-request': { limit: 5, window: 900 },
  'lookup-request-ip': { limit: 20, window: 900 },
  'lookup-verify-ip': { limit: 30, window: 900 },
} as const;
export type CheckoutRateAction = keyof typeof LIMITS;
const STORE_ERROR_LOG_INTERVAL_MS = 30_000;

/**
 * Chan mot tai khoan ban lien tuc tao don hay tao lan thanh toan, de khong chiem ket noi DB va
 * khoa gio cua khach khac. Kho dem (Redis) loi thi CHO QUA: transaction checkout da tu chan don
 * trung va ban vuot, con chan mua hang vi su co ha tang gay hai hon.
 */
@Injectable()
export class CheckoutRateLimitService {
  private readonly logger = new Logger(CheckoutRateLimitService.name);
  private lastErrorLogAt = 0;

  constructor(
    private readonly limiter: RateLimiter,
    private readonly config: ConfigService<Env, true>,
  ) {}

  enforce(userId: string, action: CheckoutRateAction): Promise<void> {
    return this.enforceSubject(`user:${userId}`, action);
  }

  /** `subject` co tien to loai (`user:`, `guest:`, `ip:`, `email:`); khoa chi giu ban HMAC. */
  async enforceSubject(subject: string, action: CheckoutRateAction): Promise<void> {
    const result = await this.consume(subject, action);
    if (result && !result.allowed) {
      throw new RateLimitedException(result.retryAfterSeconds);
    }
  }

  /** null khi kho dem loi: khi do cho di qua. */
  private async consume(
    subject: string,
    action: CheckoutRateAction,
  ): Promise<RateLimitResult | null> {
    const { limit, window } = LIMITS[action];
    try {
      return await this.limiter.consume(this.key(subject, action), limit, window);
    } catch {
      this.logStoreError();
      return null;
    }
  }

  private key(subject: string, action: string): string {
    const kind = subject.slice(0, subject.indexOf(':'));
    const digest = createHmac('sha256', this.config.get('RATE_LIMIT_PEPPER', { infer: true }))
      .update(subject)
      .digest('hex');
    return `checkout-${action}:${kind}:${digest}`;
  }

  // Han che de khong ngap nhat ky khi Redis chet; khong ghi khoa hay id.
  private logStoreError(): void {
    const now = Date.now();
    if (now - this.lastErrorLogAt < STORE_ERROR_LOG_INTERVAL_MS) return;
    this.lastErrorLogAt = now;
    this.logger.error('Kho gioi han toc do loi (checkout), cho di qua');
  }
}
