export interface AuthenticatedUser {
  id: string;
  email: string;
  roles: string[];
}

export interface AuthResponse {
  accessToken: string;
  user: AuthenticatedUser;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface RegisterResponse {
  verificationRequired: true;
  email: string;
}

export interface VerifyEmailResponse {
  verified: true;
}

export interface ResendVerificationResponse {
  accepted: true;
}

export interface ForgotPasswordResponse {
  accepted: true;
}

export interface ResetPasswordResponse {
  reset: true;
}

export interface VerifyPasswordResetOtpResponse {
  resetToken: string;
}

export interface TwoFactorChallengeResponse {
  requiresTwoFactor: true;
  challengeToken: string;
}

export type LoginResponse = AuthResponse | TwoFactorChallengeResponse;

export type LoginOutcome =
  { requiresTwoFactor: false } | { requiresTwoFactor: true; challengeToken: string };

export interface TwoFactorStatus {
  enabled: boolean;
  enabledAt: string | null;
  remainingRecoveryCodes: number;
}

export interface TwoFactorSetup {
  secret: string;
  otpauthUri: string;
  setupToken: string;
}

export interface TwoFactorEnableResult {
  enabled: true;
  recoveryCodes: string[];
}

export type OAuthProviderSlug = 'google' | 'zalo';

export interface OAuthProviders {
  google: boolean;
  zalo: boolean;
}

export interface OAuthUrlResponse {
  url: string;
  state: string;
}

export interface OAuthCallbackResponse {
  accessToken?: string;
  user?: AuthenticatedUser;
  requiresTwoFactor?: boolean;
  challengeToken?: string;
  isNewUser?: boolean;
  linkedExistingAccount?: boolean;
  redirect?: string | null;
}

export type OAuthLoginOutcome =
  | { requiresTwoFactor: false; redirect?: string | null }
  | { requiresTwoFactor: true; challengeToken: string; redirect?: string | null };
