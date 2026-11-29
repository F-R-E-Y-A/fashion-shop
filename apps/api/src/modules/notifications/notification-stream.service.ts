import { BadRequestException, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { Response } from 'express';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { NotificationBus } from './notification-bus.service.js';
import { toNotificationResponse } from './notification-response.js';

const HEARTBEAT_MS = 25_000;
const BATCH_SIZE = 100;
const MAX_CURSOR = 9_223_372_036_854_775_807n;

@Injectable()
export class NotificationStream implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationStream.name);
  private readonly connections = new Set<() => void>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: NotificationBus,
  ) {}

  onModuleDestroy(): void {
    for (const close of this.connections) close();
  }

  async open(
    response: Response,
    userId: string,
    forAdmin: boolean,
    lastEventId?: string,
  ): Promise<void> {
    const scope = { userId, forAdmin };
    let cursor = lastEventId
      ? parseCursor(lastEventId)
      : ((
          await this.prisma.notification.findFirst({
            where: scope,
            orderBy: { sequence: 'desc' },
            select: { sequence: true },
          })
        )?.sequence ?? 0n);
    if (response.destroyed) return;

    response.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();

    let closed = false;
    let available = false;
    let dirty = false;
    let reading = false;
    const connection: { unsubscribe?: () => void } = {};
    const close = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      clearTimeout(reconnect);
      connection.unsubscribe?.();
      this.connections.delete(close);
      response.end();
    };
    const write = (frame: string) => {
      if (closed) return false;
      if (response.write(frame)) return true;
      // A slow connection reconnects with its last parsed id instead of buffering unboundedly.
      close();
      return false;
    };
    const drain = async () => {
      dirty = true;
      if (reading || closed) return;
      reading = true;
      try {
        while (dirty && !closed) {
          dirty = false;
          const events = await this.prisma.notification.findMany({
            where: { ...scope, sequence: { gt: cursor } },
            orderBy: { sequence: 'asc' },
            take: BATCH_SIZE,
          });
          for (const event of events) {
            if (
              !write(
                `id: ${event.sequence}\nevent: notification\ndata: ${JSON.stringify(toNotificationResponse(event))}\n\n`,
              )
            )
              return;
            cursor = event.sequence;
          }
          dirty ||= events.length === BATCH_SIZE;
        }
      } catch {
        this.logger.warn('Không đọc được thông báo cho SSE');
        close();
      } finally {
        reading = false;
      }
    };
    const timer = setInterval(() => {
      if (write(': heartbeat\n\n') && available) void drain();
    }, HEARTBEAT_MS).unref();
    // Revalidate the bearer and admin role periodically, including while Redis is offline.
    const reconnect = setTimeout(close, 60_000).unref();
    this.connections.add(close);
    response.once('close', close);
    if (!write(`id: ${cursor}\nevent: checkpoint\ndata: null\n\n`)) return;
    connection.unsubscribe = this.bus.listen(userId, {
      wake: () => void drain(),
      availability: (ready) => {
        available = ready;
        if (write(`event: availability\ndata: ${JSON.stringify({ available })}\n\n`)) void drain();
      },
    });
    if (closed) connection.unsubscribe();
  }
}

function parseCursor(value: string): bigint {
  if (!/^\d{1,19}$/.test(value) || BigInt(value) > MAX_CURSOR) {
    throw new BadRequestException('Last-Event-ID không hợp lệ.');
  }
  return BigInt(value);
}
