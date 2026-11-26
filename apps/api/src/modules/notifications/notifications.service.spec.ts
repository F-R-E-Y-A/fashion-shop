import { type ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import type { Env } from '../../infra/config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { ListNotificationsQuery } from './dto/notification.dto.js';
import type { EmailOutboxService } from './email-outbox.service.js';
import type { NotificationBus } from './notification-bus.service.js';
import { NotificationsService } from './notifications.service.js';

function fixture() {
  const tx = {
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'admin-1' }, { id: 'admin-2' }]) },
    notification: {
      createManyAndReturn: vi.fn(({ data }: { data: { userId: string }[] }) =>
        Promise.resolve(data),
      ),
    },
    notificationPreference: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const publish = vi.fn().mockResolvedValue(undefined);
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const config = {
    get: (key: string) => (key === 'WEB_PUBLIC_URL' ? 'https://shop.example.test' : undefined),
  };
  const service = new NotificationsService(
    tx as unknown as PrismaService,
    { publish } as unknown as NotificationBus,
    { enqueue } as unknown as EmailOutboxService,
    config as ConfigService<Env, true>,
  );
  return { tx, service, publish, enqueue };
}

describe('NotificationsService', () => {
  it('UC-15.1/AC1 ghi trong transaction được truyền và đợi caller publish sau commit', async () => {
    const { tx, service, publish } = fixture();
    const recipients = await service.deliver(
      [{ userId: 'customer-1', title: 'Đã giao', message: 'Đơn của bạn đã được giao' }],
      tx as never,
    );

    expect(tx.notification.createManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({ userId: 'customer-1', forAdmin: false, link: '/thong-bao' }),
        ],
      }),
    );
    expect(recipients).toEqual(['customer-1']);
    expect(publish).not.toHaveBeenCalled();
    await service.publish(recipients);
    expect(publish).toHaveBeenCalledWith(['customer-1']);
  });

  it('UC-15.1/AC4 ghi từng admin và tách loại PAYMENT_REVIEW', async () => {
    const { tx, service } = fixture();
    await service.handleOrderStatusChange(
      {
        id: 'o1',
        orderCode: 'F001',
        customerEmail: 'c@example.test',
        userId: 'customer-1',
        status: 'PAYMENT_REVIEW',
      },
      'PAYMENT_REVIEW',
      'CANCELLED',
      undefined,
      tx as never,
    );
    expect(tx.notification.createManyAndReturn.mock.calls[0]?.[0].data).toEqual([
      expect.objectContaining({
        userId: 'customer-1',
        type: 'ORDER_STATUS_CHANGED',
        link: '/don-hang/o1',
      }),
      expect.objectContaining({
        userId: 'admin-1',
        type: 'PAYMENT_REVIEW',
        link: '/admin/orders/o1',
      }),
      expect.objectContaining({
        userId: 'admin-2',
        type: 'PAYMENT_REVIEW',
        link: '/admin/orders/o1',
      }),
    ]);
  });

  it('UC-15.1/AC5 tôn trọng tùy chọn của khách trong khi vẫn ghi email giao dịch', async () => {
    const { tx, service, enqueue } = fixture();
    tx.notificationPreference.findMany.mockResolvedValueOnce([
      { userId: 'customer-1', type: 'ORDER_STATUS_CHANGED' },
    ]);
    await service.handleOrderStatusChange(
      {
        id: 'o1',
        orderCode: 'F001',
        customerEmail: 'c@example.test',
        userId: 'customer-1',
        status: 'CANCELLED',
        totalAmount: 250_000,
      },
      'CANCELLED',
      'CONFIRMED',
      { cancelSource: 'ADMIN', reason: '<ghi chú>' },
      tx as never,
    );

    expect(tx.notification.createManyAndReturn.mock.calls[0]?.[0].data).toEqual([
      expect.objectContaining({ userId: 'admin-1' }),
      expect.objectContaining({ userId: 'admin-2' }),
    ]);
    const mail = enqueue.mock.calls[0]?.[1];
    expect(mail.text).toContain('Đã hủy');
    expect(mail.text).toContain('https://shop.example.test/don-hang/o1');
    expect(mail.html).toContain('&lt;ghi chú&gt;');
  });

  it('UC-15.1/AC3 đọc unreadOnly=false đúng kiểu và từ chối bộ lọc lạ', async () => {
    const query = plainToInstance(ListNotificationsQuery, { unreadOnly: 'false', type: 'SYSTEM' });
    expect(query.unreadOnly).toBe(false);
    expect(await validate(query)).toEqual([]);
    expect(await validate(plainToInstance(ListNotificationsQuery, { type: 'bad' }))).not.toEqual(
      [],
    );
  });
});
