import { UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { UserStatus } from '../../generated/prisma/client.js';
import type { MailService } from '../../infra/mail/mail.service.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import type { AuthRateLimitService } from './auth-rate-limit.service.js';
import type { OtpService } from './otp.service.js';
import type { PasswordHasherService } from './password-hasher.service.js';
import type { TokenService } from './token.service.js';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const FAMILY_ID = '00000000-0000-4000-8000-0000000000f1';

describe('AuthService.refresh family lock (BUG-004)', () => {
  function createHarness() {
    const calls: string[] = [];
    const tx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FOR SHARE')) calls.push('lockUserForSession');
        return [{ status: UserStatus.ACTIVE, authVersion: 0 }];
      }),
      $executeRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join('?');
        if (sql.includes('pg_advisory_xact_lock')) {
          calls.push(`lockRefreshFamily:${String(values[0])}`);
        }
        return 1;
      }),
      refreshToken: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
    };

    const prisma = {
      $transaction: vi.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const tokens = {
      hashRefreshToken: vi.fn((raw: string) => `hash:${raw}`),
      generateRefreshToken: vi.fn(() => 'next-refresh-token'),
      refreshTokenExpiresAt: vi.fn((now: Date) => new Date(now.getTime() + 60_000)),
      signAccessToken: vi.fn(async () => 'signed-access-token'),
    } as unknown as TokenService;

    const rateLimit = {
      enforce: vi.fn(async (endpoint: string) => {
        calls.push(`rateLimit:${endpoint}`);
      }),
      resetIdentity: vi.fn(async () => undefined),
    } as unknown as AuthRateLimitService;

    const otp = {
      verify: vi.fn(),
    } as unknown as OtpService;

    const service = new AuthService(
      prisma,
      {} as PasswordHasherService,
      tokens,
      otp,
      {} as MailService,
      rateLimit,
    );

    return { service, tx, calls, rateLimit, otp };
  }

  it('BUG-004 refresh xoay token phai khoa users FOR SHARE roi khoa doc quyen refresh-family truoc khi doc/cap nhat', async () => {
    const { service, tx, calls } = createHarness();
    tx.refreshToken.findUnique
      .mockImplementationOnce(async () => {
        calls.push('findOwner');
        return { userId: USER_ID, familyId: FAMILY_ID.toUpperCase() };
      })
      .mockImplementationOnce(async () => {
        calls.push('findCurrent');
        return {
          id: 'tok-r1',
          userId: USER_ID,
          familyId: FAMILY_ID,
          revokedAt: null,
          replacedByTokenId: null,
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: USER_ID,
            email: 'a@example.test',
            status: UserStatus.ACTIVE,
            authVersion: 0,
            userRoles: [{ role: { code: 'CUSTOMER' } }],
          },
        };
      });
    tx.refreshToken.updateMany.mockImplementation(async () => {
      calls.push('claimCurrent');
      return { count: 1 };
    });
    tx.refreshToken.create.mockImplementation(async () => {
      calls.push('createNext');
      return { id: 'tok-r2' };
    });
    tx.refreshToken.update.mockImplementation(async () => {
      calls.push('linkReplaced');
      return {};
    });

    await service.refresh('raw-r1', '203.0.113.10');

    expect(calls).toEqual([
      'rateLimit:REFRESH',
      'findOwner',
      'lockUserForSession',
      `lockRefreshFamily:refresh-family:${FAMILY_ID}`,
      'findCurrent',
      'claimCurrent',
      'createNext',
      'linkReplaced',
    ]);
  });

  it('BUG-004 replay token cu phai khoa doc quyen refresh-family truoc khi thu hoi ca family', async () => {
    const { service, tx, calls } = createHarness();
    tx.refreshToken.findUnique
      .mockImplementationOnce(async () => {
        calls.push('findOwner');
        return { userId: USER_ID, familyId: FAMILY_ID };
      })
      .mockImplementationOnce(async () => {
        calls.push('findCurrent');
        return {
          id: 'tok-r0',
          userId: USER_ID,
          familyId: FAMILY_ID,
          revokedAt: new Date(Date.now() - 1_000),
          replacedByTokenId: 'tok-r1',
          expiresAt: new Date(Date.now() + 60_000),
          user: {
            id: USER_ID,
            email: 'a@example.test',
            status: UserStatus.ACTIVE,
            authVersion: 0,
            userRoles: [{ role: { code: 'CUSTOMER' } }],
          },
        };
      });
    tx.refreshToken.updateMany.mockImplementation(async () => {
      calls.push('revokeFamily');
      return { count: 2 };
    });

    await expect(service.refresh('raw-r0', '203.0.113.10')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(calls).toEqual([
      'rateLimit:REFRESH',
      'findOwner',
      'lockUserForSession',
      `lockRefreshFamily:refresh-family:${FAMILY_ID}`,
      'findCurrent',
      'revokeFamily',
    ]);
  });

  it('BUG-023 logout voi cookie gia ap dung rate-limit theo IP truoc khi cham DB va bo qua khi thieu cookie', async () => {
    const { service, tx, calls } = createHarness();
    tx.refreshToken.findUnique.mockImplementationOnce(async () => {
      calls.push('findOwner');
      return null;
    });

    await service.logout(undefined, '203.0.113.11');
    expect(calls).toEqual([]);

    await service.logout('fake-cookie-token', '203.0.113.11');
    expect(calls).toEqual(['rateLimit:LOGOUT', 'findOwner']);
  });

  it('BUG-011 verifyEmail hop nhat EXPIRED va ATTEMPTS_EXCEEDED thanh cung 400 OTP_INVALID', async () => {
    const { service, tx, otp } = createHarness();
    (tx as unknown as Record<string, unknown>).user = {
      findUnique: vi.fn().mockResolvedValue({
        id: USER_ID,
        status: UserStatus.PENDING_VERIFICATION,
      }),
    };

    for (const status of ['EXPIRED', 'ATTEMPTS_EXCEEDED', 'INVALID'] as const) {
      vi.mocked(otp.verify).mockResolvedValueOnce({ status });
      await expect(
        service.verifyEmail({ email: 'a@example.test', code: '000000' }, '203.0.113.12'),
      ).rejects.toMatchObject({
        response: {
          error: 'OTP_INVALID',
          message: 'Ma xac thuc khong hop le hoac da het han',
        },
      });
    }
  });
});
