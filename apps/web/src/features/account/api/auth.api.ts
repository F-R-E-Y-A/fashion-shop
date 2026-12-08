import { apiRequest } from '@/core';

import type {
  AuthenticatedUser,
  AuthResponse,
  Credentials,
  ForgotPasswordResponse,
  LoginResponse,
  OAuthCallbackResponse,
  OAuthProviders,
  OAuthProviderSlug,
  OAuthUrlResponse,
  RegisterResponse,
  ResendVerificationResponse,
  ResetPasswordResponse,
  VerifyEmailResponse,
  VerifyPasswordResetOtpResponse,
} from '../types.js';

const cookieRequest = { credentials: 'include' as const };

export const register = (credentials: Credentials): Promise<RegisterResponse> =>
  apiRequest<RegisterResponse>('/auth/register', { method: 'POST', body: credentials });

export const verifyEmail = (email: string, code: string): Promise<VerifyEmailResponse> =>
  apiRequest<VerifyEmailResponse>('/auth/verify-email', { method: 'POST', body: { email, code } });

export const resendVerification = (email: string): Promise<ResendVerificationResponse> =>
  apiRequest<ResendVerificationResponse>('/auth/resend-verification', {
    method: 'POST',
    body: { email },
  });

export const forgotPassword = (email: string): Promise<ForgotPasswordResponse> =>
  apiRequest<ForgotPasswordResponse>('/auth/forgot-password', { method: 'POST', body: { email } });

export const verifyPasswordResetOtp = (
  email: string,
  code: string,
): Promise<VerifyPasswordResetOtpResponse> =>
  apiRequest<VerifyPasswordResetOtpResponse>('/auth/verify-password-reset-otp', {
    method: 'POST',
    body: { email, code },
  });

export function resetPassword(
  resetToken: string,
  newPassword: string,
): Promise<ResetPasswordResponse>;
export function resetPassword(
  email: string,
  code: string,
  newPassword: string,
): Promise<ResetPasswordResponse>;
export function resetPassword(
  tokenOrEmail: string,
  codeOrPassword: string,
  maybePassword?: string,
): Promise<ResetPasswordResponse> {
  const body =
    maybePassword !== undefined
      ? { email: tokenOrEmail, code: codeOrPassword, newPassword: maybePassword }
      : { resetToken: tokenOrEmail, newPassword: codeOrPassword };
  return apiRequest<ResetPasswordResponse>('/auth/reset-password', {
    method: 'POST',
    body,
  });
}

export const login = (credentials: Credentials, signal?: AbortSignal): Promise<LoginResponse> =>
  apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: credentials,
    signal,
    ...cookieRequest,
  });

export const verifyTwoFactorLogin = (
  challengeToken: string,
  code: string,
  signal?: AbortSignal,
): Promise<AuthResponse> =>
  apiRequest<AuthResponse>('/auth/2fa/verify-login', {
    method: 'POST',
    body: { challengeToken, code },
    signal,
    ...cookieRequest,
  });

export const getOAuthProviders = (signal?: AbortSignal): Promise<OAuthProviders> =>
  apiRequest<OAuthProviders>('/auth/oauth/providers', { signal });

export const getOAuthUrl = (
  provider: OAuthProviderSlug,
  redirect?: string,
): Promise<OAuthUrlResponse> => {
  const query = redirect ? `?redirect=${encodeURIComponent(redirect)}` : '';
  return apiRequest<OAuthUrlResponse>(`/auth/oauth/${provider}/url${query}`, cookieRequest);
};

export const completeOAuthCallback = (
  provider: OAuthProviderSlug,
  code: string,
  state: string,
  signal?: AbortSignal,
): Promise<OAuthCallbackResponse> =>
  apiRequest<OAuthCallbackResponse>(`/auth/oauth/${provider}/callback`, {
    method: 'POST',
    body: { code, state },
    signal,
    ...cookieRequest,
  });

export const refresh = (signal?: AbortSignal): Promise<AuthResponse> =>
  apiRequest<AuthResponse>('/auth/refresh', { method: 'POST', signal, ...cookieRequest });

export const logout = (signal?: AbortSignal): Promise<void> =>
  apiRequest<void>('/auth/logout', { method: 'POST', signal, ...cookieRequest });

export const getCurrentUser = (accessToken: string): Promise<AuthenticatedUser> =>
  apiRequest<AuthenticatedUser>('/auth/me', { accessToken });
