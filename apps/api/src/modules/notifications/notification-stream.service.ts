import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';

import { UserStatus } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RoleCode } from '../auth/index.js';
import { NotificationBus } from './notification-bus.service.js';
import { toNotificationResponse } from './notification-response.js';

const HEARTBEAT_MS = 25_000;
const RECONNECT_MS = 60_000;
const BATCH_SIZE = 100;
const MAX_CURSOR = 9_223_372_036_854_775_807n;
export const MAX_STREAMS_PER_USER = 5;
export const MAX_TOTAL_STREAMS = 500;

interface VerifiedBearerClaims {
  authVersion: number;
  expiresAtMs?: number;
}

@Injectable()
export class NotificationStream implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationStream.name);
  private readonly connections = new Set<() => void>();
  private readonly userConnections = new Map<string, Set<() => void>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: NotificationBus,
  ) {}

  onModuleDestroy(): void {
    for (const close of [...this.connections]) close();
  }

  async open(
    response: Response,
    userId: string,
    forAdmin: boolean,
    lastEventId?: string,
    authorization?: string,
  ): Promise<void> {
    const parsedCursor = lastEventId ? parseCursor(lastEventId) : undefined;
    const claims = decodeVerifiedBearerClaims(authorization);
    if (claims?.expiresAtMs !== undefined && Date.now() >= claims.expiresAtMs) {
      throw new UnauthorizedException({
        error: 'UNAUTHORIZED',
        message: 'Khong duoc phep truy cap',
      });
    }

    const userSet = this.userConnections.get(userId);
    if ((userSet?.size ?? 0) >= MAX_STREAMS_PER_USER) {
      throw new HttpException(
        'Quá nhiều kết nối thông báo đồng thời cho tài khoản này.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (this.connections.size >= MAX_TOTAL_STREAMS) {
      throw new ServiceUnavailableException(
        'Hệ thống đang có quá nhiều kết nối thông báo đồng thời.',
      );
    }

    let closed = false;
    const connection: {
      unsubscribe?: () => void;
      timer?: NodeJS.Timeout;
      reconnect?: NodeJS.Timeout;
    } = {};
    let headersFlushed = false;

    const close = () => {
      if (closed) return;
      closed = true;
      if (connection.timer) clearInterval(connection.timer);
      if (connection.reconnect) clearTimeout(connection.reconnect);
      connection.unsubscribe?.();
      this.connections.delete(close);
      const activeForUser = this.userConnections.get(userId);
      if (activeForUser) {
        activeForUser.delete(close);
        if (!activeForUser.size) this.userConnections.delete(userId);
      }
      if (headersFlushed && !response.writableEnded) response.end();
    };

    // Giu cho ket noi ngay truoc khi await DB de tranh vuot tran khi mo nhieu tab dong thoi.
    this.connections.add(close);
    const activeSet = userSet ?? new Set<() => void>();
    activeSet.add(close);
    this.userConnections.set(userId, activeSet);

    let expectedAuthVersion = claims?.authVersion;
    const expiresAtMs = claims?.expiresAtMs;
    const scope = { userId, forAdmin };
    let cursor: bigint;

    const loadPrincipal = () =>
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          status: true,
          authVersion: true,
          ...(forAdmin
            ? {
                userRoles: {
                  where: { role: { code: { in: [RoleCode.ADMIN, RoleCode.STAFF] } } },
                  select: { roleId: true },
                },
              }
            : {}),
        },
      });

    const isAuthorized = async (): Promise<boolean> => {
      if (expiresAtMs !== undefined && Date.now() >= expiresAtMs) return false;
      const principal = await loadPrincipal();
      if (!principal || principal.status !== UserStatus.ACTIVE) return false;
      if (expectedAuthVersion !== undefined && principal.authVersion !== expectedAuthVersion) {
        return false;
      }
      if (forAdmin && (!('userRoles' in principal) || !principal.userRoles.length)) return false;
      return true;
    };

    try {
      const initialPrincipal = await loadPrincipal();
      if (
        !initialPrincipal ||
        initialPrincipal.status !== UserStatus.ACTIVE ||
        (expectedAuthVersion !== undefined && initialPrincipal.authVersion !== expectedAuthVersion)
      ) {
        throw new UnauthorizedException({
          error: 'UNAUTHORIZED',
          message: 'Khong duoc phep truy cap',
        });
      }
      if (forAdmin && (!('userRoles' in initialPrincipal) || !initialPrincipal.userRoles.length)) {
        throw new ForbiddenException({
          error: 'FORBIDDEN',
          message: 'Khong co quyen truy cap',
        });
      }
      expectedAuthVersion ??= initialPrincipal.authVersion;

      cursor =
        parsedCursor ??
        (
          await this.prisma.notification.findFirst({
            where: scope,
            orderBy: { sequence: 'desc' },
            select: { sequence: true },
          })
        )?.sequence ??
        0n;
    } catch (error) {
      close();
      throw error;
    }

    if (response.destroyed || closed) {
      close();
      return;
    }

    response.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    headersFlushed = true;

    let available = false;
    let dirty = false;
    let reading = false;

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
          // Kiem tra lai trang thai tai khoan, authVersion, han JWT va vai ADMIN truoc moi dot phat.
          if (!(await isAuthorized())) {
            close();
            return;
          }
          const events = await this.prisma.notification.findMany({
            where: { ...scope, sequence: { gt: cursor } },
            orderBy: { sequence: 'asc' },
            take: BATCH_SIZE,
          });
          if (closed) return;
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
    connection.timer = setInterval(() => {
      void isAuthorized()
        .then((ok) => {
          if (!ok) {
            close();
            return;
          }
          if (write(': heartbeat\n\n') && available) void drain();
        })
        .catch(() => close());
    }, HEARTBEAT_MS).unref();
    // Revalidate the bearer and admin role periodically and never outlive JWT expiration.
    const reconnectMs =
      expiresAtMs === undefined
        ? RECONNECT_MS
        : Math.max(0, Math.min(RECONNECT_MS, expiresAtMs - Date.now()));
    connection.reconnect = setTimeout(close, reconnectMs).unref();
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

function decodeVerifiedBearerClaims(authorization?: string): VerifiedBearerClaims | undefined {
  const match = /^Bearer ([^\s]+)$/.exec(authorization ?? '');
  const token = match?.[1];
  if (!token) return undefined;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      ver?: unknown;
      exp?: unknown;
    };
    return {
      authVersion:
        typeof payload.ver === 'number' && Number.isInteger(payload.ver) ? payload.ver : 0,
      expiresAtMs:
        typeof payload.exp === 'number' && Number.isFinite(payload.exp)
          ? payload.exp * 1_000
          : undefined,
    };
  } catch {
    return undefined;
  }
}

function parseCursor(value: string): bigint {
  if (!/^\d{1,19}$/.test(value) || BigInt(value) > MAX_CURSOR) {
    throw new BadRequestException('Last-Event-ID không hợp lệ.');
  }
  return BigInt(value);
}
