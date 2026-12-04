import { createHash, randomBytes, randomUUID } from 'node:crypto';

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { OAuthProvider, Prisma, UserStatus } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { webPublicOrigin } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import type { AuthenticatedUserResponse } from './dto/auth.response.js';
import type {
  OAuthCallbackDto,
  OAuthLoginResponse,
  OAuthProviderSlug,
  OAuthProvidersResponse,
  OAuthUrlResponse,
} from './dto/oauth.dto.js';
import { normalizeEmail } from './email.js';
import { type OAuthProfile, OAuthProviderGateway } from './oauth-provider.gateway.js';
import { PasswordHasherService } from './password-hasher.service.js';
import { RoleCode } from './role-code.js';
import { TokenService } from './token.service.js';
import { TotpService } from './totp.service.js';
import { lockUserForSession } from './user-session-lock.js';

const PURPOSE_OAUTH_STATE = 'oauth_state';
const OAUTH_STATE_TTL_SECONDS = 600; // 10 phut

interface OAuthStatePayload {
  provider: OAuthProviderSlug;
  nonce: string;
  redirect: string | null;
  [key: string]: unknown;
}

export interface OAuthCallbackResult {
  response: OAuthLoginResponse;
  refreshToken?: string;
}

function toPrismaProvider(slug: OAuthProviderSlug): OAuthProvider {
  return slug === 'google' ? OAuthProvider.GOOGLE : OAuthProvider.ZALO;
}

function sanitizeRedirect(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

@Injectable()
export class OAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly tokens: TokenService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly limits: AuthRateLimitService,
    private readonly totp: TotpService,
    private readonly gateway: OAuthProviderGateway,
  ) {}

  getEnabledProviders(): OAuthProvidersResponse {
    return {
      google: Boolean(this.googleConfig()),
      zalo: Boolean(this.zaloConfig()),
    };
  }

  async createAuthorizationUrl(
    provider: OAuthProviderSlug,
    redirect?: string,
  ): Promise<OAuthUrlResponse> {
    const cfg = this.requireProviderConfig(provider);
    const safeRedirect = sanitizeRedirect(redirect);
    const state = await this.tokens.signPurposeToken<OAuthStatePayload>(
      PURPOSE_OAUTH_STATE,
      {
        provider,
        nonce: randomBytes(16).toString('hex'),
        redirect: safeRedirect,
      },
      OAUTH_STATE_TTL_SECONDS,
    );

    if (provider === 'google') {
      const params = new URLSearchParams({
        client_id: cfg.clientId,
        redirect_uri: cfg.redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
      });
      return {
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        state,
      };
    }

    const params = new URLSearchParams({
      app_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      state,
    });
    return {
      url: `https://oauth.zaloapp.com/v4/permission?${params.toString()}`,
      state,
    };
  }

  async handleCallback(
    provider: OAuthProviderSlug,
    dto: OAuthCallbackDto,
    ip: string | undefined,
  ): Promise<OAuthCallbackResult> {
    await this.limits.enforce('OAUTH_CALLBACK', { ip });
    const cfg = this.requireProviderConfig(provider);

    const statePayload = await this.tokens.verifyPurposeToken<OAuthStatePayload>(
      PURPOSE_OAUTH_STATE,
      dto.state,
    );
    if (!statePayload || statePayload.provider !== provider) {
      throw new BadRequestException({
        error: 'INVALID_OAUTH_STATE',
        message: 'Phiên đăng nhập OAuth không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
      });
    }

    const profile = await this.gateway.exchangeCodeForProfile({
      provider,
      code: dto.code,
      clientId: cfg.clientId,
      clientSecret: cfg.clientSecret,
      redirectUri: cfg.redirectUri,
    });

    if (provider === 'google' && (!profile.email || !profile.emailVerified)) {
      throw new BadRequestException({
        error: 'OAUTH_EMAIL_UNVERIFIED',
        message: 'Tài khoản Google chưa xác thực email nên không thể đăng nhập.',
      });
    }

    const resolved = await this.findOrCreateUser(provider, profile);

    if (resolved.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        error: 'ACCOUNT_NOT_ACTIVE',
        message: 'Tài khoản hiện đã bị khóa hoặc vô hiệu hóa.',
      });
    }

    // Khong cho OAuth vuot qua 2FA cua tai khoan da bat TOTP (vd: ADMIN).
    if (resolved.user.totpEnabled) {
      const challengeToken = await this.totp.issueLoginChallenge(
        resolved.user.id,
        resolved.user.authVersion,
      );
      return {
        response: {
          requiresTwoFactor: true,
          challengeToken,
          isNewUser: resolved.isNewUser,
          linkedExistingAccount: resolved.linkedExistingAccount,
          redirect: statePayload.redirect ?? null,
        },
      };
    }

    const authenticatedUser: AuthenticatedUserResponse = {
      id: resolved.user.id,
      email: resolved.user.email,
      roles: resolved.user.userRoles.map(({ role }) => role.code).sort(),
    };
    const refreshToken = this.tokens.generateRefreshToken();

    const sessionCreated = await this.prisma.$transaction(async (tx) => {
      const locked = await lockUserForSession(tx, resolved.user.id);
      if (
        locked?.status !== UserStatus.ACTIVE ||
        locked.authVersion !== resolved.user.authVersion
      ) {
        return false;
      }
      await tx.refreshToken.create({
        data: {
          userId: resolved.user.id,
          tokenHash: this.tokens.hashRefreshToken(refreshToken),
          familyId: randomUUID(),
          expiresAt: this.tokens.refreshTokenExpiresAt(),
        },
      });
      return true;
    });

    if (!sessionCreated) {
      throw new UnauthorizedException({
        error: 'ACCOUNT_NOT_ACTIVE',
        message: 'Không thể tạo phiên đăng nhập.',
      });
    }

    const accessToken = await this.tokens.signAccessToken(
      resolved.user.id,
      resolved.user.authVersion,
    );

    return {
      refreshToken,
      response: {
        accessToken,
        user: authenticatedUser,
        isNewUser: resolved.isNewUser,
        linkedExistingAccount: resolved.linkedExistingAccount,
        redirect: statePayload.redirect ?? null,
      },
    };
  }

  private async findOrCreateUser(provider: OAuthProviderSlug, profile: OAuthProfile) {
    const prismaProvider = toPrismaProvider(provider);
    const normalizedEmail = profile.email ? normalizeEmail(profile.email) : null;

    // 1. Da lien ket truoc do -> dang nhap dung tai khoan do
    const linked = await this.prisma.userOAuthAccount.findUnique({
      where: {
        provider_providerUserId: {
          provider: prismaProvider,
          providerUserId: profile.providerUserId,
        },
      },
      include: {
        user: {
          include: { userRoles: { include: { role: { select: { code: true } } } } },
        },
      },
    });
    if (linked) {
      return { user: linked.user, isNewUser: false, linkedExistingAccount: false };
    }

    // 2. Neu co email da xac thuc trung voi tai khoan hien co -> gop vao dung tai khoan do (AC2)
    if (normalizedEmail && profile.emailVerified) {
      const existing = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        include: { userRoles: { include: { role: { select: { code: true } } } } },
      });
      if (existing) {
        if (existing.status === UserStatus.LOCKED || existing.status === UserStatus.DISABLED) {
          throw new UnauthorizedException({
            error: 'ACCOUNT_NOT_ACTIVE',
            message: 'Tài khoản hiện đã bị khóa hoặc vô hiệu hóa.',
          });
        }
        const merged = await this.prisma.$transaction(async (tx) => {
          await tx.userOAuthAccount.upsert({
            where: {
              provider_providerUserId: {
                provider: prismaProvider,
                providerUserId: profile.providerUserId,
              },
            },
            create: {
              userId: existing.id,
              provider: prismaProvider,
              providerUserId: profile.providerUserId,
              email: normalizedEmail,
            },
            update: { email: normalizedEmail },
          });
          return tx.user.update({
            where: { id: existing.id },
            data: {
              ...(existing.status === UserStatus.PENDING_VERIFICATION
                ? {
                    status: UserStatus.ACTIVE,
                    emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
                  }
                : {}),
              ...(existing.fullName === null && profile.fullName
                ? { fullName: profile.fullName }
                : {}),
              ...(existing.avatarUrl === null && profile.avatarUrl
                ? { avatarUrl: profile.avatarUrl }
                : {}),
            },
            include: { userRoles: { include: { role: { select: { code: true } } } } },
          });
        });
        return { user: merged, isNewUser: false, linkedExistingAccount: true };
      }
    }

    // 3. Lan dau dang nhap -> tao tai khoan CUSTOMER moi (AC2)
    const customerRole = await this.prisma.role.findUnique({
      where: { code: RoleCode.CUSTOMER },
      select: { id: true },
    });
    if (!customerRole) {
      throw new InternalServerErrorException('Thiếu vai CUSTOMER trong danh mục vai trò.');
    }

    const emailToStore =
      normalizedEmail ??
      `${provider}.${createHash('sha256').update(profile.providerUserId).digest('hex').slice(0, 16)}@oauth.local`;
    const randomPasswordHash = await this.passwordHasher.hash(
      randomBytes(32).toString('base64url'),
    );

    try {
      const created = await this.prisma.$transaction(async (tx) =>
        tx.user.create({
          data: {
            email: emailToStore,
            passwordHash: randomPasswordHash,
            status: UserStatus.ACTIVE,
            emailVerifiedAt: new Date(),
            fullName: profile.fullName,
            avatarUrl: profile.avatarUrl,
            userRoles: { create: { roleId: customerRole.id } },
            oauthAccounts: {
              create: {
                provider: prismaProvider,
                providerUserId: profile.providerUserId,
                email: normalizedEmail,
              },
            },
          },
          include: { userRoles: { include: { role: { select: { code: true } } } } },
        }),
      );
      return { user: created, isNewUser: true, linkedExistingAccount: false };
    } catch (error) {
      // Xu ly race condition neu 2 request callback den cung luc cho cung email/providerUserId
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const retryLinked = await this.prisma.userOAuthAccount.findUnique({
          where: {
            provider_providerUserId: {
              provider: prismaProvider,
              providerUserId: profile.providerUserId,
            },
          },
          include: {
            user: {
              include: { userRoles: { include: { role: { select: { code: true } } } } },
            },
          },
        });
        if (retryLinked) {
          return { user: retryLinked.user, isNewUser: false, linkedExistingAccount: false };
        }
      }
      throw error;
    }
  }

  private googleConfig() {
    const clientId = this.config.get('GOOGLE_CLIENT_ID', { infer: true }).trim();
    const clientSecret = this.config.get('GOOGLE_CLIENT_SECRET', { infer: true }).trim();
    if (!clientId || !clientSecret) return null;
    const explicit = this.config.get('GOOGLE_REDIRECT_URI', { infer: true }).trim();
    const redirectUri =
      explicit ||
      `${webPublicOrigin(this.config.get('CORS_ORIGINS', { infer: true }), this.config.get('WEB_PUBLIC_URL', { infer: true }))}/auth/oauth/google/callback`;
    return { clientId, clientSecret, redirectUri };
  }

  private zaloConfig() {
    const clientId = this.config.get('ZALO_APP_ID', { infer: true }).trim();
    const clientSecret = this.config.get('ZALO_APP_SECRET', { infer: true }).trim();
    if (!clientId || !clientSecret) return null;
    const explicit = this.config.get('ZALO_REDIRECT_URI', { infer: true }).trim();
    const redirectUri =
      explicit ||
      `${webPublicOrigin(this.config.get('CORS_ORIGINS', { infer: true }), this.config.get('WEB_PUBLIC_URL', { infer: true }))}/auth/oauth/zalo/callback`;
    return { clientId, clientSecret, redirectUri };
  }

  private requireProviderConfig(provider: OAuthProviderSlug) {
    const cfg = provider === 'google' ? this.googleConfig() : this.zaloConfig();
    if (!cfg) {
      throw new ServiceUnavailableException({
        error: 'OAUTH_PROVIDER_DISABLED',
        message: `Đăng nhập bằng ${provider === 'google' ? 'Google' : 'Zalo'} chưa được cấu hình trên máy chủ.`,
      });
    }
    return cfg;
  }
}
