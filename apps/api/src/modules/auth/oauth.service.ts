import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';

import { OAuthProvider, Prisma, UserStatus } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { webPublicOrigin } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { REDIS_CLIENT } from '../../infra/redis/redis.module.js';
import { AuthEventsService } from './auth-events.service.js';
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

const CONSUME_OAUTH_STATE_LUA = `
local val = redis.call('GET', KEYS[1])
if not val then return nil end
if string.sub(val, 1, #ARGV[1]) ~= ARGV[1] then return 'MISMATCH' end
redis.call('DEL', KEYS[1])
return val
`;

interface OAuthStatePayload {
  provider: OAuthProviderSlug;
  nonce: string;
  redirect: string | null;
  [key: string]: unknown;
}

export interface OAuthAuthorizationResult extends OAuthUrlResponse {
  bindingSecret: string;
}

export interface OAuthCallbackResult {
  response: OAuthLoginResponse;
  refreshToken?: string;
}

function toPrismaProvider(slug: OAuthProviderSlug): OAuthProvider {
  return slug === 'google' ? OAuthProvider.GOOGLE : OAuthProvider.ZALO;
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

const PKCE_VERIFIER_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const PKCE_VERIFIER_LENGTH = 43;

function generatePkceCodeVerifier(): string {
  let verifier = '';
  for (let i = 0; i < PKCE_VERIFIER_LENGTH; i += 1) {
    verifier += PKCE_VERIFIER_ALPHABET[randomInt(PKCE_VERIFIER_ALPHABET.length)];
  }
  return verifier;
}

function sanitizeRedirect(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return null;
  try {
    const decoded = decodeURIComponent(trimmed);
    if (
      decoded.startsWith('//') ||
      decoded.includes('\\') ||
      [...decoded].some((char) => {
        const code = char.charCodeAt(0);
        return code < 32 || code === 127;
      })
    ) {
      return null;
    }
    const parsed = new URL(trimmed, 'https://store.invalid');
    if (parsed.origin !== 'https://store.invalid') return null;
    if (parsed.pathname.startsWith('//')) return null;
    if (parsed.pathname.startsWith('/auth/oauth/')) return null;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return null;
  }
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
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Optional() private readonly events?: AuthEventsService,
  ) {}

  private oauthStateKey(nonce: string): string {
    const env = this.config.get('NODE_ENV', { infer: true });
    return `auth:${env}:oauth:state:${nonce}`;
  }

  getEnabledProviders(): OAuthProvidersResponse {
    return {
      google: Boolean(this.googleConfig()),
      zalo: Boolean(this.zaloConfig()),
    };
  }

  async createAuthorizationUrl(
    provider: OAuthProviderSlug,
    redirect?: string,
  ): Promise<OAuthAuthorizationResult> {
    const cfg = this.requireProviderConfig(provider);
    const safeRedirect = sanitizeRedirect(redirect);
    const nonce = randomBytes(16).toString('hex');
    const bindingSecret = randomBytes(24).toString('base64url');
    const codeVerifier = generatePkceCodeVerifier();
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');

    // Gan state nonce voi cookie trinh duyet (chong Login CSRF) va luu PKCE code_verifier mot lan trong Redis.
    try {
      await this.redis.set(
        this.oauthStateKey(nonce),
        `${provider}:${sha256Hex(bindingSecret)}:${codeVerifier}`,
        'EX',
        OAUTH_STATE_TTL_SECONDS,
      );
    } catch {
      throw new ServiceUnavailableException({
        error: 'OAUTH_STATE_STORE_UNAVAILABLE',
        message: 'Dịch vụ đăng nhập OAuth tạm thời không khả dụng. Vui lòng thử lại sau.',
      });
    }

    const state = await this.tokens.signPurposeToken<OAuthStatePayload>(
      PURPOSE_OAUTH_STATE,
      {
        provider,
        nonce,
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
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return {
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        state,
        bindingSecret,
      };
    }

    const params = new URLSearchParams({
      app_id: cfg.clientId,
      redirect_uri: cfg.redirectUri,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    return {
      url: `https://oauth.zaloapp.com/v4/permission?${params.toString()}`,
      state,
      bindingSecret,
    };
  }

  async handleCallback(
    provider: OAuthProviderSlug,
    dto: OAuthCallbackDto,
    bindingSecret: string | undefined,
    ip: string | undefined,
  ): Promise<OAuthCallbackResult> {
    await this.limits.enforce('OAUTH_CALLBACK', { ip });
    const cfg = this.requireProviderConfig(provider);

    const statePayload = await this.tokens.verifyPurposeToken<OAuthStatePayload>(
      PURPOSE_OAUTH_STATE,
      dto.state,
    );
    if (
      !statePayload ||
      statePayload.provider !== provider ||
      typeof statePayload.nonce !== 'string' ||
      !statePayload.nonce ||
      !bindingSecret
    ) {
      throw new BadRequestException({
        error: 'INVALID_OAUTH_STATE',
        message: 'Phiên đăng nhập OAuth không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
      });
    }

    const expectedPrefix = `${provider}:${sha256Hex(bindingSecret)}:`;
    let consumed: unknown;
    try {
      consumed = await this.redis.eval(
        CONSUME_OAUTH_STATE_LUA,
        1,
        this.oauthStateKey(statePayload.nonce),
        expectedPrefix,
      );
    } catch {
      throw new ServiceUnavailableException({
        error: 'OAUTH_STATE_STORE_UNAVAILABLE',
        message: 'Dịch vụ đăng nhập OAuth tạm thời không khả dụng. Vui lòng thử lại sau.',
      });
    }

    if (typeof consumed !== 'string' || consumed === 'MISMATCH') {
      throw new BadRequestException({
        error: 'INVALID_OAUTH_STATE',
        message: 'Phiên đăng nhập OAuth không hợp lệ hoặc đã được sử dụng. Vui lòng thử lại.',
      });
    }
    const codeVerifier = consumed.slice(expectedPrefix.length);

    const profile = await this.gateway.exchangeCodeForProfile({
      provider,
      code: dto.code,
      codeVerifier,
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

    // Khong cho OAuth vuot qua 2FA cua tai khoan da bat TOTP.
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
          redirect: sanitizeRedirect(statePayload.redirect ?? undefined),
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
        redirect: sanitizeRedirect(statePayload.redirect ?? undefined),
      },
    };
  }

  private async findOrCreateUser(provider: OAuthProviderSlug, profile: OAuthProfile) {
    const prismaProvider = toPrismaProvider(provider);
    const normalizedEmail = profile.email ? normalizeEmail(profile.email) : null;
    const hasVerifiedEmail = Boolean(normalizedEmail && profile.emailVerified);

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

    // 2. Neu co email da xac thuc trung voi tai khoan CUSTOMER hien co -> gop vao dung tai khoan do (AC2)
    if (hasVerifiedEmail && normalizedEmail) {
      const existing = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        include: { userRoles: { include: { role: { select: { code: true } } } } },
      });
      if (existing) {
        const preRoles = existing.userRoles.map(({ role }) => role.code);
        if (preRoles.some((code) => code !== RoleCode.CUSTOMER)) {
          throw new ForbiddenException({
            error: 'OAUTH_PRIVILEGED_MERGE_FORBIDDEN',
            message:
              'Tài khoản quản trị/nhân viên không hỗ trợ tự động gộp qua OAuth. Vui lòng đăng nhập bằng email và mật khẩu.',
          });
        }
        if (existing.totpEnabled) {
          throw new ForbiddenException({
            error: 'OAUTH_2FA_MERGE_FORBIDDEN',
            message: 'Tài khoản đang bật xác thực 2 bước (2FA) không hỗ trợ tự động gộp qua OAuth.',
          });
        }
        if (existing.status === UserStatus.LOCKED || existing.status === UserStatus.DISABLED) {
          throw new UnauthorizedException({
            error: 'ACCOUNT_NOT_ACTIVE',
            message: 'Tài khoản hiện đã bị khóa hoặc vô hiệu hóa.',
          });
        }

        // Chong Pre-Account Takeover: neu tai khoan dang PENDING_VERIFICATION, xoay mat khau ngau nhien moi.
        const replacementPasswordHash =
          existing.status === UserStatus.PENDING_VERIFICATION
            ? await this.passwordHasher.hash(randomBytes(32).toString('base64url'))
            : null;

        const merged = await this.prisma.$transaction(async (tx) => {
          const rows = await tx.$queryRaw<
            Array<{ status: string; totpEnabled: boolean; emailVerifiedAt: Date | null }>
          >`
            SELECT "status"::text AS "status", "totp_enabled" AS "totpEnabled", "email_verified_at" AS "emailVerifiedAt"
            FROM "users"
            WHERE "id" = ${existing.id}::uuid
            FOR UPDATE
          `;
          const locked = rows[0];
          if (
            !locked ||
            locked.status === UserStatus.LOCKED ||
            locked.status === UserStatus.DISABLED
          ) {
            throw new UnauthorizedException({
              error: 'ACCOUNT_NOT_ACTIVE',
              message: 'Tài khoản hiện đã bị khóa hoặc vô hiệu hóa.',
            });
          }
          if (locked.totpEnabled) {
            throw new ForbiddenException({
              error: 'OAUTH_2FA_MERGE_FORBIDDEN',
              message:
                'Tài khoản đang bật xác thực 2 bước (2FA) không hỗ trợ tự động gộp qua OAuth.',
            });
          }

          const currentRoles = await tx.userRole.findMany({
            where: { userId: existing.id },
            select: { role: { select: { code: true } } },
          });
          if (currentRoles.some(({ role }) => role.code !== RoleCode.CUSTOMER)) {
            throw new ForbiddenException({
              error: 'OAUTH_PRIVILEGED_MERGE_FORBIDDEN',
              message:
                'Tài khoản quản trị/nhân viên không hỗ trợ tự động gộp qua OAuth. Vui lòng đăng nhập bằng email và mật khẩu.',
            });
          }

          const createdLink = await tx.userOAuthAccount.createMany({
            data: [
              {
                userId: existing.id,
                provider: prismaProvider,
                providerUserId: profile.providerUserId,
                email: normalizedEmail,
              },
            ],
            skipDuplicates: true,
          });
          if (createdLink.count === 0) {
            const existingLink = await tx.userOAuthAccount.findUnique({
              where: {
                provider_providerUserId: {
                  provider: prismaProvider,
                  providerUserId: profile.providerUserId,
                },
              },
              select: { userId: true },
            });
            if (!existingLink || existingLink.userId !== existing.id) {
              throw new ConflictException({
                error: 'OAUTH_ACCOUNT_CONFLICT',
                message: 'Tài khoản OAuth này đã được liên kết với một tài khoản khác.',
              });
            }
          }

          const now = new Date();
          const activatingPending = locked.status === UserStatus.PENDING_VERIFICATION;
          if (activatingPending) {
            await tx.otpCode.updateMany({
              where: { email: normalizedEmail, consumedAt: null },
              data: { consumedAt: now },
            });
            await tx.refreshToken.updateMany({
              where: { userId: existing.id, revokedAt: null },
              data: { revokedAt: now },
            });
          }

          return tx.user.update({
            where: { id: existing.id },
            data: {
              ...(activatingPending
                ? {
                    status: UserStatus.ACTIVE,
                    emailVerifiedAt: locked.emailVerifiedAt ?? now,
                    passwordHash:
                      replacementPasswordHash ??
                      (await this.passwordHasher.hash(randomBytes(32).toString('base64url'))),
                    authVersion: { increment: 1 },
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

    // Chi luu email that khi nha cung cap da xac thuc; tranh trung P2002 hoac chiem email chua xac minh.
    const emailToStore = hasVerifiedEmail
      ? normalizedEmail!
      : `${provider}.${createHash('sha256').update(profile.providerUserId).digest('hex').slice(0, 16)}@oauth.local`;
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
            emailVerifiedAt: hasVerifiedEmail ? new Date() : null,
            fullName: profile.fullName,
            avatarUrl: profile.avatarUrl,
            userRoles: { create: { roleId: customerRole.id } },
            oauthAccounts: {
              create: {
                provider: prismaProvider,
                providerUserId: profile.providerUserId,
                email: hasVerifiedEmail ? normalizedEmail : null,
              },
            },
          },
          include: { userRoles: { include: { role: { select: { code: true } } } } },
        }),
      );
      // ADR-238: tai khoan moi qua Google/Zalo co email da xac minh cung nhan email chao mung.
      if (hasVerifiedEmail)
        await this.events?.emailVerified({ id: created.id, email: created.email });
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
