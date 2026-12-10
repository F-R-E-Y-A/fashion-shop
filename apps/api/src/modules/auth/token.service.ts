import { createHash, createHmac, randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import type { Env } from '../../infra/config/env.js';
import { durationToMilliseconds } from './auth-timing.js';

export interface AccessTokenPayload {
  sub: string;
  /**
   * User.authVersion luc cap token. VANG o token cap truoc PH3.4: AuthGuard coi la 0, khop voi
   * authVersion mac dinh 0 nen trien khai khong lam ai bi dang xuat; token cu chi mat hieu luc
   * khi nguoi do doi/dat lai mat khau (authVersion len 1).
   */
  ver?: number;
  iat?: number;
  exp?: number;
}

/** Signs short-lived access tokens and prepares secure refresh-token persistence. */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  signAccessToken(userId: string, authVersion: number): Promise<string> {
    const expiresIn =
      durationToMilliseconds(this.config.get('JWT_ACCESS_TTL', { infer: true })) / 1_000;
    return this.jwt.signAsync({ sub: userId, ver: authVersion }, { expiresIn });
  }

  async verifyAccessToken(accessToken: string): Promise<AccessTokenPayload> {
    const decoded = await this.jwt.verifyAsync<AccessTokenPayload & { purpose?: unknown }>(
      accessToken,
    );
    // Phong thu chieu sau: tu choi moi token mang claim `purpose` (challenge 2FA, setup 2FA, OAuth state).
    if (decoded.purpose !== undefined) {
      throw new Error('Unexpected purpose claim on access token');
    }
    return decoded;
  }

  private purposeSecret(purpose: string): string {
    const accessSecret = this.config.get('JWT_ACCESS_SECRET', { infer: true });
    return createHmac('sha256', accessSecret).update(`purpose:${purpose}`).digest('hex');
  }

  signPurposeToken<T extends Record<string, unknown>>(
    purpose: string,
    payload: T,
    expiresInSeconds: number,
  ): Promise<string> {
    return this.jwt.signAsync(
      { ...payload, purpose },
      { secret: this.purposeSecret(purpose), expiresIn: expiresInSeconds },
    );
  }

  async verifyPurposeToken<T extends Record<string, unknown>>(
    purpose: string,
    token: string,
  ): Promise<T | null> {
    try {
      const decoded = await this.jwt.verifyAsync<T & { purpose?: string }>(token, {
        secret: this.purposeSecret(purpose),
      });
      if (decoded.purpose !== purpose) return null;
      return decoded;
    } catch {
      return null;
    }
  }

  generateRefreshToken(): string {
    return randomBytes(48).toString('base64url');
  }

  hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken).digest('hex');
  }

  refreshTokenExpiresAt(now = new Date()): Date {
    const ttl = durationToMilliseconds(this.config.get('REFRESH_TOKEN_TTL', { infer: true }));
    return new Date(now.getTime() + ttl);
  }
}
