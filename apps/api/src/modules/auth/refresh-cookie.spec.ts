import { describe, expect, it } from 'vitest';

import {
  isSecureCookieEnvironment,
  REFRESH_TOKEN_COOKIE_NAME,
  refreshCookieOptions,
} from './refresh-cookie.js';

describe('refresh cookie contract', () => {
  it('uses an HttpOnly auth-scoped cookie and sets Secure when asked', () => {
    expect(REFRESH_TOKEN_COOKIE_NAME).toBe('refresh_token');
    expect(refreshCookieOptions('30d', false)).toMatchObject({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: 2_592_000_000,
    });
    expect(refreshCookieOptions('30d', true).secure).toBe(true);
  });

  it('BUG-010: Secure on every HTTPS environment (staging, production), off on local HTTP', () => {
    expect(isSecureCookieEnvironment('staging')).toBe(true);
    expect(isSecureCookieEnvironment('production')).toBe(true);
    expect(isSecureCookieEnvironment('development')).toBe(false);
    expect(isSecureCookieEnvironment('test')).toBe(false);
  });
});
