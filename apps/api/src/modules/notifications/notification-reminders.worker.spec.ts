import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import type { Env } from '../../infra/config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { InventoryService } from '../inventory/index.js';
import type { PromotionsService } from '../promotions/index.js';
import type { ShopSettingsService } from '../settings/index.js';
import type { BackInStockService } from './back-in-stock.service.js';
import type { CartAlertsService } from './cart-alerts.service.js';
import { NotificationReminders } from './notification-reminders.worker.js';
import type { NotificationsService } from './notifications.service.js';

describe('NotificationReminders (PH-03 lowStockThreshold)', () => {
  it('quét tồn thấp bằng ngưỡng động từ ShopSettingsService và quét lại ngay khi ngưỡng đổi', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ acquired: true }]),
      notificationStockAlert: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        findMany: vi.fn().mockResolvedValue([]),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const prisma = {
      $transaction: vi.fn().mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)),
    } as unknown as PrismaService;
    const notifications = {
      deliver: vi.fn().mockResolvedValue([]),
      publish: vi.fn().mockResolvedValue(undefined),
    } as unknown as NotificationsService;
    const inventory = {
      getAvailabilityRevision: vi.fn().mockResolvedValue('rev-1'),
      listLowStock: vi.fn().mockResolvedValue([]),
    } as unknown as InventoryService;
    const promotions = {} as PromotionsService;
    const config = { get: vi.fn().mockReturnValue('test') } as unknown as ConfigService<Env, true>;
    const shopSettings = {
      getLowStockThreshold: vi.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(15),
    } as unknown as ShopSettingsService;

    const worker = new NotificationReminders(
      prisma,
      notifications,
      inventory,
      promotions,
      config,
      {} as BackInStockService,
      {} as CartAlertsService,
      shopSettings,
    );

    const t0 = new Date('2026-12-03T10:00:00.000Z');
    await worker.checkStock(t0);
    expect(inventory.listLowStock).toHaveBeenNthCalledWith(1, tx, 12, t0);

    // 10s sau cung availability revision nhung nguong ton thap doi 12 -> 15 phai quet lai ngay
    const t1 = new Date('2026-12-03T10:00:10.000Z');
    await worker.checkStock(t1);
    expect(inventory.listLowStock).toHaveBeenNthCalledWith(2, tx, 15, t1);
  });
});
