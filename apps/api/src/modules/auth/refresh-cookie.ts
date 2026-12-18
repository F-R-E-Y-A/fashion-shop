import type { CookieOptions } from 'express';

import type { Env } from '../../infra/config/env.js';
import { durationToMilliseconds } from './auth-timing.js';

export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';

/**
 * BUG-010: staging va production deu chay HTTPS (Vercel, Render), nen cookie phien phai co Secure de
 * trinh duyet khong bao gio gui no qua HTTP thuong. Chi may dev va bo kiem thu (HTTP) moi tat.
 */
export function isSecureCookieEnvironment(nodeEnv: Env['NODE_ENV']): boolean {
  return nodeEnv === 'staging' || nodeEnv === 'production';
}

function refreshCookieBaseOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/auth',
  };
}

/** Cookie scope intentionally covers refresh and logout, but no unrelated API endpoints. */
export function refreshCookieOptions(refreshTokenTtl: string, secure: boolean): CookieOptions {
  return {
    ...refreshCookieBaseOptions(secure),
    maxAge: durationToMilliseconds(refreshTokenTtl),
  };
}

/** Uses the same scoped options as issuance so the browser removes the intended cookie. */
export function clearRefreshCookieOptions(secure: boolean): CookieOptions {
  return refreshCookieBaseOptions(secure);
}

/** Reads only the refresh cookie from the raw request header; no body transport is accepted. */
export function refreshTokenFromCookieHeader(cookieHeader: string | undefined): string | undefined {
  const cookie = cookieHeader
    ?.split(/;\s*/u)
    .find((value) => value.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`));
  const refreshToken = cookie?.slice(REFRESH_TOKEN_COOKIE_NAME.length + 1);
  return refreshToken || undefined;
}
