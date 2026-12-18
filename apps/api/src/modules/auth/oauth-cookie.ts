import type { CookieOptions } from 'express';

export const OAUTH_BINDING_COOKIE_NAME = 'oauth_state_binding';

const OAUTH_BINDING_MAX_AGE_MS = 10 * 60 * 1_000; // 10 phut

function oauthBindingCookieBaseOptions(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/auth/oauth',
  };
}

export function oauthBindingCookieOptions(secure: boolean): CookieOptions {
  return {
    ...oauthBindingCookieBaseOptions(secure),
    maxAge: OAUTH_BINDING_MAX_AGE_MS,
  };
}

export function clearOAuthBindingCookieOptions(secure: boolean): CookieOptions {
  return oauthBindingCookieBaseOptions(secure);
}

export function oauthBindingFromCookieHeader(cookieHeader: string | undefined): string | undefined {
  const cookie = cookieHeader
    ?.split(/;\s*/u)
    .find((value) => value.startsWith(`${OAUTH_BINDING_COOKIE_NAME}=`));
  const binding = cookie?.slice(OAUTH_BINDING_COOKIE_NAME.length + 1);
  return binding || undefined;
}
