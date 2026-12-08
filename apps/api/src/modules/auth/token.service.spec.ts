import { JwtService } from '@nestjs/jwt';
import { describe, expect, it } from 'vitest';

import type { Env } from '../../infra/config/env.js';
import { TokenService } from './token.service.js';

const config = {
  get(key: keyof Env): string {
    const values = {
      JWT_ACCESS_SECRET: 'test-access-secret-with-at-least-thirty-two-characters',
      JWT_ACCESS_TTL: '15m',
      REFRESH_TOKEN_TTL: '30d',
    };
    return values[key as keyof typeof values] ?? '';
  },
};

function createService(): TokenService {
  return new TokenService(
    new JwtService({ secret: config.get('JWT_ACCESS_SECRET') }),
    config as never,
  );
}

describe('TokenService', () => {
  it('signs an access token carrying only the subject and the credential version', async () => {
    const service = createService();

    const token = await service.signAccessToken('user-123', 7);
    const payload = await service.verifyAccessToken(token);

    expect(payload.sub).toBe('user-123');
    expect(payload.ver).toBe(7);
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub', 'ver']);
    expect(payload).not.toHaveProperty('password');
    expect(payload).not.toHaveProperty('roles');
    expect(payload).not.toHaveProperty('email');
  });

  it('records version 0 explicitly rather than omitting the claim', async () => {
    const service = createService();

    const payload = await service.verifyAccessToken(await service.signAccessToken('user-123', 0));

    expect(payload.ver).toBe(0);
  });

  it('generates a raw refresh token and hashes it deterministically', () => {
    const service = createService();
    const refreshToken = service.generateRefreshToken();

    expect(refreshToken).not.toBe('');
    expect(service.hashRefreshToken(refreshToken)).not.toBe(refreshToken);
    expect(service.hashRefreshToken(refreshToken)).toBe(service.hashRefreshToken(refreshToken));
  });

  it('calculates refresh expiry from configured TTL', () => {
    const service = createService();
    const now = new Date('2026-09-26T00:00:00.000Z');

    expect(service.refreshTokenExpiresAt(now)).toEqual(new Date('2026-10-26T00:00:00.000Z'));
  });

  it('isolates purpose tokens from access tokens and from other purposes', async () => {
    const service = createService();

    const challengeToken = await service.signPurposeToken(
      '2fa_login',
      { sub: 'admin-1', ver: 0, jti: 'jti-1' },
      300,
    );
    const setupToken = await service.signPurposeToken(
      '2fa_setup',
      { sub: 'admin-1', secretEncrypted: 'v1:a:b:c' },
      600,
    );

    await expect(service.verifyAccessToken(challengeToken)).rejects.toThrow();
    await expect(service.verifyAccessToken(setupToken)).rejects.toThrow();
    await expect(service.verifyPurposeToken('2fa_login', setupToken)).resolves.toBeNull();
    await expect(service.verifyPurposeToken('2fa_login', challengeToken)).resolves.toMatchObject({
      sub: 'admin-1',
      purpose: '2fa_login',
    });

    // Defense in depth: even a token signed directly with JWT_ACCESS_SECRET carrying `purpose` is rejected.
    const rawJwt = new JwtService({ secret: config.get('JWT_ACCESS_SECRET') });
    const forgedWithPurpose = await rawJwt.signAsync({ sub: 'admin-1', purpose: '2fa_login' });
    await expect(service.verifyAccessToken(forgedWithPurpose)).rejects.toThrow();
  });
});
