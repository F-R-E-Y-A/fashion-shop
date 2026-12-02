import { EventEmitter } from 'node:events';

import {
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UserStatus } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { NotificationBus } from './notification-bus.service.js';
import {
  MAX_STREAMS_PER_USER,
  MAX_TOTAL_STREAMS,
  NotificationStream,
} from './notification-stream.service.js';

function fakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `Bearer ${header}.${body}.sig`;
}

function createFakeResponse() {
  const emitter = new EventEmitter();
  const frames: string[] = [];
  const response = Object.assign(emitter, {
    destroyed: false,
    writableEnded: false,
    set: vi.fn(),
    flushHeaders: vi.fn(),
    write: vi.fn((chunk: string) => {
      frames.push(chunk);
      return true;
    }),
    end: vi.fn(() => {
      response.writableEnded = true;
      response.emit('close');
    }),
  });
  return {
    response: response as unknown as Response & {
      writableEnded: boolean;
      end: ReturnType<typeof vi.fn>;
    },
    frames,
  };
}

describe('NotificationStream (BUG-046)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(principalOverrides?: Record<string, unknown>) {
    let listener: { wake: () => void; availability: (ready: boolean) => void } | undefined;
    const principal: {
      status: UserStatus;
      authVersion: number;
      userRoles: { roleId: string }[];
    } = {
      status: UserStatus.ACTIVE,
      authVersion: 0,
      userRoles: [{ roleId: 'r-admin' }],
      ...principalOverrides,
    };
    const prisma = {
      user: {
        findUnique: vi.fn().mockImplementation(async () => ({ ...principal })),
      },
      notification: {
        findFirst: vi.fn().mockResolvedValue({ sequence: 10n }),
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const bus = {
      listen: vi.fn(
        (_userId: string, cb: { wake: () => void; availability: (ready: boolean) => void }) => {
          listener = cb;
          cb.availability(true);
          return vi.fn();
        },
      ),
    };
    const service = new NotificationStream(
      prisma as unknown as PrismaService,
      bus as unknown as NotificationBus,
    );
    return {
      service,
      prisma,
      bus,
      principal,
      getListener: () => listener,
    };
  }

  it('giới hạn số kết nối SSE đồng thời theo từng user (429) và giải phóng slot khi đóng', async () => {
    const { service } = setup();
    const openResponses: ReturnType<typeof createFakeResponse>[] = [];

    for (let i = 0; i < MAX_STREAMS_PER_USER; i++) {
      const fake = createFakeResponse();
      openResponses.push(fake);
      await service.open(
        fake.response,
        'user-1',
        false,
        undefined,
        fakeJwt({ sub: 'user-1', ver: 0 }),
      );
    }

    const extra = createFakeResponse();
    await expect(
      service.open(extra.response, 'user-1', false, undefined, fakeJwt({ sub: 'user-1', ver: 0 })),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof HttpException && err.getStatus() === HttpStatus.TOO_MANY_REQUESTS,
    );

    // Đóng 1 kết nối -> mở lại được ngay
    openResponses[0]!.response.end();
    const reopened = createFakeResponse();
    await service.open(
      reopened.response,
      'user-1',
      false,
      undefined,
      fakeJwt({ sub: 'user-1', ver: 0 }),
    );
    expect(reopened.frames.some((f) => f.includes('event: checkpoint'))).toBe(true);

    service.onModuleDestroy();
    expect(reopened.response.writableEnded).toBe(true);
  });

  it('giới hạn tổng số kết nối SSE toàn cục (503)', async () => {
    const { service } = setup();
    for (let i = 0; i < MAX_TOTAL_STREAMS; i++) {
      const fake = createFakeResponse();
      await service.open(
        fake.response,
        `u-${i}`,
        false,
        undefined,
        fakeJwt({ sub: `u-${i}`, ver: 0 }),
      );
    }

    const overflow = createFakeResponse();
    await expect(
      service.open(
        overflow.response,
        'u-overflow',
        false,
        undefined,
        fakeJwt({ sub: 'u-overflow', ver: 0 }),
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    service.onModuleDestroy();
  });

  it('đóng kết nối ngay lập tức và không phát sự kiện mới khi vai ADMIN bị gỡ trên stream đang mở', async () => {
    const { service, prisma, principal, getListener } = setup();
    const { response, frames } = createFakeResponse();

    await service.open(response, 'admin-1', true, undefined, fakeJwt({ sub: 'admin-1', ver: 0 }));
    // Đợi drain khởi tạo hoàn tất
    await Promise.resolve();
    await Promise.resolve();

    prisma.notification.findMany.mockResolvedValue([
      {
        id: 'n-secret',
        userId: 'admin-1',
        forAdmin: true,
        type: 'LOW_STOCK',
        title: 'Cảnh báo nội bộ',
        message: 'Không được lộ sau khi gỡ quyền ADMIN',
        link: '/admin/inventory',
        isRead: false,
        orderId: null,
        sequence: 11n,
        createdAt: new Date(),
      },
    ]);

    // Gỡ vai ADMIN
    principal.userRoles = [];
    getListener()?.wake();
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(response.writableEnded).toBe(true);
    expect(frames.some((f) => f.includes('Cảnh báo nội bộ'))).toBe(false);
  });

  it('đóng kết nối ngay khi tài khoản bị khóa hoặc đổi mật khẩu (authVersion tăng)', async () => {
    const { service, principal, getListener } = setup();
    const lockedFake = createFakeResponse();
    await service.open(
      lockedFake.response,
      'user-1',
      false,
      undefined,
      fakeJwt({ sub: 'user-1', ver: 0 }),
    );
    await Promise.resolve();

    principal.status = UserStatus.LOCKED;
    getListener()?.wake();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(lockedFake.response.writableEnded).toBe(true);

    // Trường hợp tăng authVersion (đổi mật khẩu)
    principal.status = UserStatus.ACTIVE;
    const rotatedFake = createFakeResponse();
    await service.open(
      rotatedFake.response,
      'user-2',
      false,
      undefined,
      fakeJwt({ sub: 'user-2', ver: 0 }),
    );
    await Promise.resolve();

    principal.authVersion = 1;
    getListener()?.wake();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(rotatedFake.response.writableEnded).toBe(true);
  });

  it('từ chối JWT đã hết hạn và tự đóng kết nối đúng lúc JWT hết hạn', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-11-30T10:00:00.000Z');
    vi.setSystemTime(now);
    const { service } = setup();

    const expiredFake = createFakeResponse();
    const pastExp = Math.floor(now.getTime() / 1_000) - 5;
    await expect(
      service.open(
        expiredFake.response,
        'user-1',
        false,
        undefined,
        fakeJwt({ sub: 'user-1', ver: 0, exp: pastExp }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const shortLived = createFakeResponse();
    const expIn5s = Math.floor(now.getTime() / 1_000) + 5;
    await service.open(
      shortLived.response,
      'user-1',
      false,
      undefined,
      fakeJwt({ sub: 'user-1', ver: 0, exp: expIn5s }),
    );
    expect(shortLived.response.writableEnded).toBe(false);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(shortLived.response.writableEnded).toBe(true);
  });
});
