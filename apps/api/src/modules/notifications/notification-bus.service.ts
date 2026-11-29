import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';

import { REDIS_CLIENT } from '../../infra/redis/redis.module.js';

const PREFIX = 'notif:user:';
const PATTERN = `${PREFIX}*`;

interface Listener {
  wake(): void;
  availability(available: boolean): void;
}

@Injectable()
export class NotificationBus implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationBus.name);
  private readonly listeners = new Map<string, Set<Listener>>();
  private subscriber?: Redis;
  private available = false;
  private retry?: NodeJS.Timeout;

  constructor(@Inject(REDIS_CLIENT) private readonly publisher: Redis) {}

  onModuleInit(): void {
    const subscriber = this.publisher.duplicate({ lazyConnect: true, autoResubscribe: false });
    this.subscriber = subscriber;
    subscriber.on('ready', () => void this.subscribeRedis(subscriber));
    subscriber.on('close', () => this.setAvailable(false));
    subscriber.on('error', () => this.setAvailable(false));
    subscriber.on('pmessage', (_pattern, channel: string) => {
      for (const listener of this.listeners.get(channel.slice(PREFIX.length)) ?? [])
        listener.wake();
    });
    void subscriber.connect().catch(() => this.setAvailable(false));
  }

  onModuleDestroy(): void {
    if (this.retry) clearTimeout(this.retry);
    this.subscriber?.disconnect();
    this.subscriber = undefined;
    this.listeners.clear();
  }

  listen(userId: string, listener: Listener): () => void {
    const listeners = this.listeners.get(userId) ?? new Set<Listener>();
    this.listeners.set(userId, listeners);
    listeners.add(listener);
    listener.availability(this.available);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) this.listeners.delete(userId);
    };
  }

  async publish(userIds: Iterable<string>): Promise<void> {
    try {
      await Promise.all(
        [...new Set(userIds)].map((id) => this.publisher.publish(PREFIX + id, '1')),
      );
    } catch {
      this.logger.warn('Không báo được thông báo mới qua Redis');
    }
  }

  private async subscribeRedis(subscriber: Redis): Promise<void> {
    if (this.retry) clearTimeout(this.retry);
    try {
      await subscriber.psubscribe(PATTERN);
      if (this.subscriber === subscriber && subscriber.status === 'ready') this.setAvailable(true);
    } catch {
      if (this.subscriber !== subscriber || subscriber.status !== 'ready') return;
      this.retry = setTimeout(() => void this.subscribeRedis(subscriber), 2_000).unref();
    }
  }

  private setAvailable(available: boolean): void {
    if (this.available === available) return;
    this.available = available;
    for (const listeners of this.listeners.values()) {
      for (const listener of listeners) listener.availability(available);
    }
  }
}
