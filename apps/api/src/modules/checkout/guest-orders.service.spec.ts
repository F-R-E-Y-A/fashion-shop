import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { OtpService } from '../auth/index.js';
import type { NotificationsService } from '../notifications/index.js';
import type { OrdersService } from '../orders/index.js';
import type { CheckoutAddressService } from '../users/index.js';
import type { CheckoutService } from './checkout.service.js';
import { GuestOrdersService } from './guest-orders.service.js';

describe('GuestOrdersService', () => {
  const validToken = 'A'.repeat(43);

  function createService(row: unknown) {
    const prisma = {
      guestOrderToken: {
        findUnique: vi.fn().mockResolvedValue(row),
      },
    } as unknown as PrismaService;
    return {
      prisma,
      service: new GuestOrdersService(
        prisma,
        {} as unknown as CheckoutService,
        {} as unknown as OtpService,
        {} as unknown as NotificationsService,
        {} as unknown as OrdersService,
        {} as unknown as CheckoutAddressService,
      ),
    };
  }

  it('từ chối mã truy cập của đơn khách đã từng gắn vào tài khoản (claimedAt !== null) dù userId bị ẩn danh về null', async () => {
    const { service } = createService({
      orderId: 'order-claimed-1',
      expiresAt: null,
      guestOrder: {
        guestToken: 'guest-tok-1',
        claimedAt: new Date('2026-12-20T00:00:00.000Z'),
        order: { userId: null },
      },
    });

    await expect(service.ownerByToken('order-claimed-1', validToken)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('trả về chủ đơn khách khi mã hợp lệ, chưa hết hạn, chưa gắn tài khoản và userId là null', async () => {
    const { service } = createService({
      orderId: 'order-guest-1',
      expiresAt: null,
      guestOrder: {
        guestToken: 'guest-tok-2',
        claimedAt: null,
        order: { userId: null },
      },
    });

    await expect(service.ownerByToken('order-guest-1', validToken)).resolves.toEqual({
      guestToken: 'guest-tok-2',
    });
  });
});
