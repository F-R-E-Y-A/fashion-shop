import { createHmac } from 'node:crypto';

import { type CanActivate, type ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

import { RateLimitedException } from '../../common/rate-limit/rate-limited.exception.js';
import { SKIP_GLOBAL_RATE_LIMIT } from '../../common/rate-limit/skip-global-rate-limit.decorator.js';
import type { Env } from '../../infra/config/env.js';
import { RateLimiter, type RateLimitResult } from '../../infra/rate-limit/rate-limiter.js';
import { TokenService } from './token.service.js';

type RateLimitedRequest = {
  method: string;
  ip?: string;
  headers: { authorization?: string };
};

const WINDOW_SECONDS = 60;
const STORE_ERROR_LOG_INTERVAL_MS = 30_000;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Gioi han tan suat chung cho moi route (ADR-128, OWASP API4:2023). La luoi an toan rong tay chong
 * mot tai khoan hay mot may goi lien tuc, KHONG thay cac gioi han rieng chat hon cua Auth, checkout,
 * goi y tim kiem va upload; chong DDoS that la viec cua tang bien (CDN/WAF), khong phai API.
 *
 * Guard toan cuc chay truoc AuthGuard cua route nen chua co `req.user`: doc `sub` tu Bearer JWT
 * hop le (chi kiem chu ky va han, khong truy van DB). Token thieu/sai thi dem theo IP. Kho dem
 * (Redis) loi thi CHO QUA, vi chan ca trang do su co ha tang gay hai hon ke goi nhieu.
 */
@Injectable()
export class GlobalRateLimitGuard implements CanActivate {
  private readonly logger = new Logger(GlobalRateLimitGuard.name);
  private lastStoreErrorLogAt = 0;

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimiter,
    private readonly tokens: TokenService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_GLOBAL_RATE_LIMIT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const request = context.switchToHttp().getRequest<RateLimitedRequest>();
    const kind = READ_METHODS.has(request.method.toUpperCase()) ? 'read' : 'write';
    // Ca hai muc deu tat (kiem thu, e2e) thi khoi kiem JWT.
    if (this.limitFor('user', kind) === 0 && this.limitFor('ip', kind) === 0) return true;
    const userId = await this.userIdFrom(request.headers.authorization);
    const scope = userId ? 'user' : 'ip';
    const limit = this.limitFor(scope, kind);
    if (limit === 0) return true;

    const subject = userId ?? (request.ip ?? 'unknown').trim().toLowerCase();
    const result = await this.consume(
      `global-${kind}:${scope}:${this.digest(scope, subject)}`,
      limit,
    );
    if (result && !result.allowed) throw new RateLimitedException(result.retryAfterSeconds);
    return true;
  }

  private async userIdFrom(authorization: string | undefined): Promise<string | null> {
    const match = /^Bearer ([^\s]+)$/.exec(authorization ?? '');
    if (!match?.[1]) return null;
    try {
      const payload = await this.tokens.verifyAccessToken(match[1]);
      return payload.sub || null;
    } catch {
      return null;
    }
  }

  private limitFor(scope: 'user' | 'ip', kind: 'read' | 'write'): number {
    if (scope === 'user') {
      return kind === 'read'
        ? this.config.get('GLOBAL_RATE_LIMIT_USER_READ', { infer: true })
        : this.config.get('GLOBAL_RATE_LIMIT_USER_WRITE', { infer: true });
    }
    return kind === 'read'
      ? this.config.get('GLOBAL_RATE_LIMIT_IP_READ', { infer: true })
      : this.config.get('GLOBAL_RATE_LIMIT_IP_WRITE', { infer: true });
  }

  /** Khoa Redis chi chua HMAC, khong chua userId hay IP dang tho (cung khuon AuthRateLimitService). */
  private digest(scope: string, value: string): string {
    return createHmac('sha256', this.config.get('RATE_LIMIT_PEPPER', { infer: true }))
      .update(`${scope}:${value}`)
      .digest('hex');
  }

  /** null khi kho dem loi: khi do cho di qua. */
  private async consume(key: string, limit: number): Promise<RateLimitResult | null> {
    try {
      return await this.limiter.consume(key, limit, WINDOW_SECONDS);
    } catch {
      const now = Date.now();
      if (now - this.lastStoreErrorLogAt >= STORE_ERROR_LOG_INTERVAL_MS) {
        this.lastStoreErrorLogAt = now;
        this.logger.warn('Kho dem gioi han tan suat loi; tam cho moi request di qua');
      }
      return null;
    }
  }
}
