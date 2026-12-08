import { randomUUID } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';

import { UserStatus } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { REDIS_CLIENT } from '../../infra/redis/redis.module.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import type { AuthenticatedUserResponse, AuthResponse } from './dto/auth.response.js';
import type {
  DisableTotpDto,
  EnableTotpDto,
  RegenerateRecoveryCodesDto,
  TwoFactorDisableResponse,
  TwoFactorEnableResponse,
  TwoFactorRecoveryCodesResponse,
  TwoFactorSetupResponse,
  TwoFactorStatusResponse,
  VerifyTwoFactorLoginDto,
} from './dto/totp.dto.js';
import { PasswordHasherService } from './password-hasher.service.js';
import { TokenService } from './token.service.js';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCodeStep,
} from './totp.util.js';
import { lockUserForSession } from './user-session-lock.js';

const PURPOSE_2FA_LOGIN = '2fa_login';
const PURPOSE_2FA_SETUP = '2fa_setup';
const CHALLENGE_TTL_SECONDS = 300; // 5 phut
const SETUP_TTL_SECONDS = 600; // 10 phut
const TOTP_REPLAY_TTL_SECONDS = 90; // 3 buoc 30s (±1 window)
const TOTP_ISSUER = 'F.R.E.Y.A.';
const RECOVERY_CODE_COUNT = 8;

interface TwoFactorLoginChallengePayload {
  sub: string;
  ver: number;
  jti: string;
  [key: string]: unknown;
}

interface TwoFactorSetupPayload {
  sub: string;
  secretEncrypted: string;
  [key: string]: unknown;
}

export interface TwoFactorVerifiedSession extends AuthResponse {
  refreshToken: string;
}

@Injectable()
export class TotpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly limits: AuthRateLimitService,
    private readonly config: ConfigService<Env, true>,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private pepper(): string {
    return this.config.get('OTP_PEPPER', { infer: true });
  }

  private envNamespace(): string {
    return this.config.get('NODE_ENV', { infer: true });
  }

  private storeUnavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      error: 'TWO_FACTOR_STORE_UNAVAILABLE',
      message: 'Dịch vụ xác thực 2 bước tạm thời không khả dụng. Vui lòng thử lại sau.',
    });
  }

  private async claimTotpStep(userId: string, step: number): Promise<boolean> {
    try {
      const key = `auth:${this.envNamespace()}:totp:used:${userId}:${step}`;
      const result = await this.redis.set(key, '1', 'EX', TOTP_REPLAY_TTL_SECONDS, 'NX');
      return result === 'OK';
    } catch {
      throw this.storeUnavailable();
    }
  }

  private async isChallengeConsumed(jti: string): Promise<boolean> {
    try {
      const key = `auth:${this.envNamespace()}:2fa:challenge:${jti}`;
      return (await this.redis.exists(key)) === 1;
    } catch {
      throw this.storeUnavailable();
    }
  }

  private async claimChallenge(jti: string): Promise<boolean> {
    try {
      const key = `auth:${this.envNamespace()}:2fa:challenge:${jti}`;
      const result = await this.redis.set(key, '1', 'EX', CHALLENGE_TTL_SECONDS, 'NX');
      return result === 'OK';
    } catch {
      throw this.storeUnavailable();
    }
  }

  async issueLoginChallenge(userId: string, authVersion: number): Promise<string> {
    return this.tokens.signPurposeToken<TwoFactorLoginChallengePayload>(
      PURPOSE_2FA_LOGIN,
      { sub: userId, ver: authVersion, jti: randomUUID() },
      CHALLENGE_TTL_SECONDS,
    );
  }

  async getStatus(userId: string): Promise<TwoFactorStatusResponse> {
    const [user, remainingRecoveryCodes] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { totpEnabled: true, totpEnabledAt: true },
      }),
      this.prisma.userRecoveryCode.count({
        where: { userId, usedAt: null },
      }),
    ]);

    return {
      enabled: user.totpEnabled,
      enabledAt: user.totpEnabledAt?.toISOString() ?? null,
      remainingRecoveryCodes,
    };
  }

  async beginSetup(userId: string): Promise<TwoFactorSetupResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, totpEnabled: true },
    });
    if (user.totpEnabled) {
      throw new ConflictException({
        error: 'TWO_FACTOR_ALREADY_ENABLED',
        message:
          'Tài khoản đã bật xác thực 2 bước (2FA). Vui lòng tắt 2FA trước khi thiết lập lại.',
      });
    }

    const secret = generateTotpSecret();
    const secretEncrypted = encryptTotpSecret(secret, this.pepper());
    const setupToken = await this.tokens.signPurposeToken<TwoFactorSetupPayload>(
      PURPOSE_2FA_SETUP,
      { sub: userId, secretEncrypted },
      SETUP_TTL_SECONDS,
    );

    return {
      secret,
      otpauthUri: buildOtpAuthUri({
        issuer: TOTP_ISSUER,
        accountName: user.email,
        secret,
      }),
      setupToken,
    };
  }

  async enable(
    userId: string,
    dto: EnableTotpDto,
    ip: string | undefined,
  ): Promise<TwoFactorEnableResponse> {
    await this.limits.enforce('MANAGE_2FA', { ip, identity: userId });

    const existing = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { totpEnabled: true },
    });
    if (existing.totpEnabled) {
      throw new ConflictException({
        error: 'TWO_FACTOR_ALREADY_ENABLED',
        message:
          'Tài khoản đã bật xác thực 2 bước (2FA). Vui lòng tắt 2FA trước khi thiết lập lại.',
      });
    }

    const payload = await this.tokens.verifyPurposeToken<TwoFactorSetupPayload>(
      PURPOSE_2FA_SETUP,
      dto.setupToken,
    );
    if (!payload || payload.sub !== userId || typeof payload.secretEncrypted !== 'string') {
      throw new BadRequestException({
        error: 'TWO_FACTOR_SETUP_EXPIRED',
        message: 'Phiên thiết lập 2FA đã hết hạn hoặc không hợp lệ. Vui lòng tạo mã QR mới.',
      });
    }

    let secret: string;
    try {
      secret = decryptTotpSecret(payload.secretEncrypted, this.pepper());
    } catch {
      throw new BadRequestException({
        error: 'TWO_FACTOR_SETUP_INVALID',
        message: 'Không thể giải mã khóa thiết lập 2FA.',
      });
    }

    const matchedStep = verifyTotpCodeStep(secret, dto.code);
    if (matchedStep === null || !(await this.claimTotpStep(userId, matchedStep))) {
      throw new BadRequestException({
        error: 'TWO_FACTOR_CODE_INVALID',
        message: 'Mã xác thực 6 chữ số không đúng hoặc đã được sử dụng.',
      });
    }

    const recoveryCodes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const pepper = this.pepper();

    const enabled = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, totpEnabled: false },
        data: {
          totpEnabled: true,
          totpSecretEncrypted: payload.secretEncrypted,
          totpEnabledAt: new Date(),
        },
      });
      if (updated.count !== 1) return false;

      await tx.userRecoveryCode.deleteMany({ where: { userId } });
      await tx.userRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId,
          codeHash: hashRecoveryCode(code, pepper),
        })),
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ADMIN_2FA_ENABLED',
          entityType: 'USER',
          entityId: userId,
          metadata: { recoveryCodesIssued: recoveryCodes.length },
        },
      });
      return true;
    });

    if (!enabled) {
      throw new ConflictException({
        error: 'TWO_FACTOR_ALREADY_ENABLED',
        message:
          'Tài khoản đã bật xác thực 2 bước (2FA). Vui lòng tắt 2FA trước khi thiết lập lại.',
      });
    }

    await this.limits.resetIdentity('MANAGE_2FA', userId);
    return { enabled: true, recoveryCodes };
  }

  async disable(
    userId: string,
    dto: DisableTotpDto,
    ip: string | undefined,
  ): Promise<TwoFactorDisableResponse> {
    await this.limits.enforce('MANAGE_2FA', { ip, identity: userId });

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        passwordHash: true,
        totpEnabled: true,
        totpSecretEncrypted: true,
      },
    });
    if (!user.totpEnabled || !user.totpSecretEncrypted) {
      throw new BadRequestException({
        error: 'TWO_FACTOR_NOT_ENABLED',
        message: 'Tài khoản chưa bật xác thực 2 bước (2FA).',
      });
    }

    const passwordOk = await this.passwordHasher.verify(dto.password, user.passwordHash);
    if (!passwordOk) {
      throw new BadRequestException({
        error: 'CURRENT_PASSWORD_INVALID',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    const verified = await this.verifyUserTotpOrRecovery(
      userId,
      user.totpSecretEncrypted,
      dto.code,
    );
    if (!verified.valid) {
      throw new BadRequestException({
        error: 'TWO_FACTOR_CODE_INVALID',
        message: 'Mã xác thực 2FA hoặc mã khôi phục không đúng.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          totpEnabled: false,
          totpSecretEncrypted: null,
          totpEnabledAt: null,
        },
      });
      await tx.userRecoveryCode.deleteMany({ where: { userId } });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ADMIN_2FA_DISABLED',
          entityType: 'USER',
          entityId: userId,
          metadata: { verifiedBy: verified.method },
        },
      });
    });

    await this.limits.resetIdentity('MANAGE_2FA', userId);
    return { enabled: false };
  }

  async regenerateRecoveryCodes(
    userId: string,
    dto: RegenerateRecoveryCodesDto,
    ip: string | undefined,
  ): Promise<TwoFactorRecoveryCodesResponse> {
    await this.limits.enforce('MANAGE_2FA', { ip, identity: userId });

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { passwordHash: true, totpEnabled: true, totpSecretEncrypted: true },
    });
    if (!user.totpEnabled || !user.totpSecretEncrypted) {
      throw new BadRequestException({
        error: 'TWO_FACTOR_NOT_ENABLED',
        message: 'Tài khoản chưa bật xác thực 2 bước (2FA).',
      });
    }

    const passwordOk = await this.passwordHasher.verify(dto.password, user.passwordHash);
    if (!passwordOk) {
      throw new BadRequestException({
        error: 'CURRENT_PASSWORD_INVALID',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    const secret = decryptTotpSecret(user.totpSecretEncrypted, this.pepper());
    const matchedStep = verifyTotpCodeStep(secret, dto.code);
    if (matchedStep === null || !(await this.claimTotpStep(userId, matchedStep))) {
      throw new BadRequestException({
        error: 'TWO_FACTOR_CODE_INVALID',
        message: 'Mã TOTP 6 chữ số không đúng hoặc đã được sử dụng.',
      });
    }

    const recoveryCodes = generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const pepper = this.pepper();
    await this.prisma.$transaction(async (tx) => {
      await tx.userRecoveryCode.deleteMany({ where: { userId } });
      await tx.userRecoveryCode.createMany({
        data: recoveryCodes.map((code) => ({
          userId,
          codeHash: hashRecoveryCode(code, pepper),
        })),
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'ADMIN_2FA_RECOVERY_REGENERATED',
          entityType: 'USER',
          entityId: userId,
          metadata: { recoveryCodesIssued: recoveryCodes.length },
        },
      });
    });

    await this.limits.resetIdentity('MANAGE_2FA', userId);
    return { recoveryCodes };
  }

  async verifyLoginChallenge(
    dto: VerifyTwoFactorLoginDto,
    ip: string | undefined,
  ): Promise<TwoFactorVerifiedSession> {
    const payload = await this.tokens.verifyPurposeToken<TwoFactorLoginChallengePayload>(
      PURPOSE_2FA_LOGIN,
      dto.challengeToken,
    );
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      typeof payload.ver !== 'number' ||
      typeof payload.jti !== 'string' ||
      !payload.jti
    ) {
      throw new UnauthorizedException({
        error: 'TWO_FACTOR_CHALLENGE_INVALID',
        message: 'Phiên xác thực 2FA đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
      });
    }

    // Gioi han tan suat nhap ma 2FA (phu thuoc #190): dem truoc, thanh cong thi xoa.
    await this.limits.enforce('VERIFY_2FA', { ip, identity: payload.sub });

    if (await this.isChallengeConsumed(payload.jti)) {
      throw new UnauthorizedException({
        error: 'TWO_FACTOR_CHALLENGE_INVALID',
        message: 'Phiên xác thực 2FA đã được sử dụng. Vui lòng đăng nhập lại.',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { userRoles: { include: { role: { select: { code: true } } } } },
    });
    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      user.authVersion !== payload.ver ||
      !user.totpEnabled ||
      !user.totpSecretEncrypted
    ) {
      throw new UnauthorizedException({
        error: 'TWO_FACTOR_CHALLENGE_INVALID',
        message: 'Phiên xác thực 2FA không còn hiệu lực. Vui lòng đăng nhập lại.',
      });
    }

    const verified = await this.verifyUserTotpOrRecovery(
      user.id,
      user.totpSecretEncrypted,
      dto.code,
    );
    if (!verified.valid) {
      throw new UnauthorizedException({
        error: 'TWO_FACTOR_CODE_INVALID',
        message: 'Mã xác thực 2FA hoặc mã khôi phục không đúng.',
      });
    }

    // Tieu thu challengeToken 1 lan nguyen tu de ngan phat lai song song hoac dung lai trong 5 phut.
    if (!(await this.claimChallenge(payload.jti))) {
      throw new UnauthorizedException({
        error: 'TWO_FACTOR_CHALLENGE_INVALID',
        message: 'Phiên xác thực 2FA đã được sử dụng. Vui lòng đăng nhập lại.',
      });
    }

    const authenticatedUser: AuthenticatedUserResponse = {
      id: user.id,
      email: user.email,
      roles: user.userRoles.map(({ role }) => role.code).sort(),
    };
    const refreshToken = this.tokens.generateRefreshToken();

    const sessionCreated = await this.prisma.$transaction(async (tx) => {
      const locked = await lockUserForSession(tx, user.id);
      if (locked?.status !== UserStatus.ACTIVE || locked.authVersion !== user.authVersion) {
        return false;
      }
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.tokens.hashRefreshToken(refreshToken),
          familyId: randomUUID(),
          expiresAt: this.tokens.refreshTokenExpiresAt(),
        },
      });
      if (verified.method === 'recovery') {
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            action: 'ADMIN_2FA_RECOVERY_USED',
            entityType: 'USER',
            entityId: user.id,
            metadata: { recoveryCodeId: verified.recoveryCodeId },
          },
        });
      }
      return true;
    });

    if (!sessionCreated) {
      throw new UnauthorizedException({
        error: 'INVALID_CREDENTIALS',
        message: 'Không thể tạo phiên đăng nhập.',
      });
    }

    const accessToken = await this.tokens.signAccessToken(user.id, user.authVersion);
    await Promise.all([
      this.limits.resetIdentity('VERIFY_2FA', user.id),
      this.limits.resetIdentity('LOGIN', user.email),
    ]);

    return { accessToken, user: authenticatedUser, refreshToken };
  }

  private async verifyUserTotpOrRecovery(
    userId: string,
    secretEncrypted: string,
    rawCode: string,
  ): Promise<
    | { valid: true; method: 'totp' }
    | { valid: true; method: 'recovery'; recoveryCodeId: string }
    | { valid: false }
  > {
    const trimmed = rawCode.trim();
    const digitsOnly = trimmed.replace(/\s+/g, '');
    if (/^\d{6}$/.test(digitsOnly)) {
      const secret = decryptTotpSecret(secretEncrypted, this.pepper());
      const matchedStep = verifyTotpCodeStep(secret, digitsOnly);
      if (matchedStep !== null && (await this.claimTotpStep(userId, matchedStep))) {
        return { valid: true, method: 'totp' };
      }
      return { valid: false };
    }

    const codeHash = hashRecoveryCode(trimmed, this.pepper());
    const matched = await this.prisma.userRecoveryCode.findFirst({
      where: { userId, codeHash, usedAt: null },
      select: { id: true },
    });
    if (!matched) return { valid: false };

    // Danh dau da dung nguyen tu (CAS usedAt IS NULL) de khong dung lai song song.
    const consumed = await this.prisma.userRecoveryCode.updateMany({
      where: { id: matched.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) return { valid: false };

    return { valid: true, method: 'recovery', recoveryCodeId: matched.id };
  }
}
