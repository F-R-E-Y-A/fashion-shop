import { Injectable } from '@nestjs/common';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { AuditLogItemResponse, AuditLogPageResponse } from './dto/audit-log.response.js';
import type { ListAuditLogsQuery } from './dto/list-audit-logs.query.js';

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

@Injectable()
export class AdminAuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListAuditLogsQuery): Promise<AuditLogPageResponse> {
    const createdAt: Prisma.DateTimeFilter | undefined =
      query.from || query.to
        ? {
            ...(query.from ? { gte: new Date(`${query.from}T00:00:00.000+07:00`) } : {}),
            ...(query.to ? { lt: new Date(`${addDays(query.to, 1)}T00:00:00.000+07:00`) } : {}),
          }
        : undefined;

    const q = query.q?.trim();
    const escapedQ = q ? q.replace(/[\\%_]/g, (char) => `\\${char}`) : undefined;
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actorId ? { actorUserId: query.actorId } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(escapedQ
        ? {
            OR: [
              { action: { contains: escapedQ, mode: 'insensitive' } },
              { entityType: { contains: escapedQ, mode: 'insensitive' } },
              { actorUser: { email: { contains: escapedQ, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: {
          actorUser: {
            select: { id: true, email: true, fullName: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: skipOf(query),
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const items: AuditLogItemResponse[] = rows.map((row) => ({
      id: row.id,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      actor: row.actorUser
        ? {
            id: row.actorUser.id,
            email: row.actorUser.email,
            fullName: row.actorUser.fullName,
          }
        : null,
      metadata:
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : null,
      createdAt: row.createdAt.toISOString(),
    }));

    return toPage(items, total, query);
  }
}
