import { EventEmitter } from 'node:events';

import type { Redis } from 'ioredis';
import { expect, it, vi } from 'vitest';

import { NotificationBus } from './notification-bus.service.js';

it('UC-15.1/AC1 một subscriber dùng chung phân phát đúng tài khoản và báo trạng thái Redis', async () => {
  const subscriber = Object.assign(new EventEmitter(), {
    status: 'ready',
    connect: vi.fn().mockResolvedValue(undefined),
    psubscribe: vi.fn().mockResolvedValue(1),
    disconnect: vi.fn(),
  });
  const publisher = { duplicate: vi.fn(() => subscriber), publish: vi.fn().mockResolvedValue(1) };
  const bus = new NotificationBus(publisher as unknown as Redis);
  bus.onModuleInit();
  try {
    const a = { availability: vi.fn(), wake: vi.fn() };
    const b = { availability: vi.fn(), wake: vi.fn() };
    const c = { availability: vi.fn(), wake: vi.fn() };
    const unsubscribe = bus.listen('a', a);
    bus.listen('a', b);
    bus.listen('b', c);
    subscriber.emit('ready');
    await vi.waitFor(() => expect(a.availability).toHaveBeenLastCalledWith(true));
    expect(publisher.duplicate).toHaveBeenCalledTimes(1);
    expect(subscriber.psubscribe).toHaveBeenCalledExactlyOnceWith('notif:user:*');

    subscriber.emit('pmessage', 'notif:user:*', 'notif:user:a', '1');
    unsubscribe();
    subscriber.emit('pmessage', 'notif:user:*', 'notif:user:a', '1');
    expect(a.wake).toHaveBeenCalledTimes(1);
    expect(b.wake).toHaveBeenCalledTimes(2);
    expect(c.wake).not.toHaveBeenCalled();

    subscriber.emit('close');
    expect(b.availability).toHaveBeenLastCalledWith(false);
    await bus.publish(['a', 'a']);
    expect(publisher.publish).toHaveBeenCalledExactlyOnceWith('notif:user:a', '1');
  } finally {
    bus.onModuleDestroy();
  }
});
