import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AdminAuditLogsService } from './admin-audit-logs.service.js';
import type { ListAuditLogsQuery } from './dto/list-audit-logs.query.js';

describe('AdminAuditLogsService', () => {
  it('filters by action, entityType, actorId, date range (+07:00), and search q', async () => {
    const createdAt = new Date('2026-12-04T09:00:00.000Z');
    const findMany = vi.fn().mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000001',
        action: 'VIEW_REFUND_ACCOUNT',
        entityType: 'REFUND',
        entityId: '00000000-0000-4000-8000-000000000010',
        actorUserId: '00000000-0000-4000-8000-000000000099',
        actorUser: {
          id: '00000000-0000-4000-8000-000000000099',
          email: 'admin@example.test',
          fullName: 'Admin',
        },
        metadata: { orderCode: 'FS-1001', accountLast4: '6789' },
        createdAt,
      },
    ]);
    const count = vi.fn().mockResolvedValue(1);
    const prisma = {
      $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
      auditLog: { findMany, count },
    } as unknown as PrismaService;

    const service = new AdminAuditLogsService(prisma);
    const query = {
      page: 1,
      pageSize: 20,
      action: 'VIEW_REFUND_ACCOUNT',
      entityType: 'REFUND',
      actorId: '00000000-0000-4000-8000-000000000099',
      from: '2026-12-01',
      to: '2026-12-04',
      q: 'admin@',
    } as ListAuditLogsQuery;

    const result = await service.list(query);

    expect(result.total).toBe(1);
    expect(result.items).toEqual([
      {
        id: '00000000-0000-4000-8000-000000000001',
        action: 'VIEW_REFUND_ACCOUNT',
        entityType: 'REFUND',
        entityId: '00000000-0000-4000-8000-000000000010',
        actor: {
          id: '00000000-0000-4000-8000-000000000099',
          email: 'admin@example.test',
          fullName: 'Admin',
        },
        metadata: { orderCode: 'FS-1001', accountLast4: '6789' },
        createdAt: '2026-12-04T09:00:00.000Z',
      },
    ]);

    const callArg = findMany.mock.calls[0]?.[0] as { where: Record<string, unknown> };
    expect(callArg.where.action).toBe('VIEW_REFUND_ACCOUNT');
    expect(callArg.where.entityType).toBe('REFUND');
    expect(callArg.where.actorUserId).toBe('00000000-0000-4000-8000-000000000099');
    expect(callArg.where.createdAt).toEqual({
      gte: new Date('2026-12-01T00:00:00.000+07:00'),
      lt: new Date('2026-12-05T00:00:00.000+07:00'),
    });
  });

  it('normalizes null actor and non-object metadata cleanly', async () => {
    const prisma = {
      $transaction: vi.fn((ops: unknown[]) => Promise.all(ops)),
      auditLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: '00000000-0000-4000-8000-000000000002',
            action: 'REFUND_COMPLETED',
            entityType: 'PAYMENT',
            entityId: '00000000-0000-4000-8000-000000000020',
            actorUserId: null,
            actorUser: null,
            metadata: ['unexpected'],
            createdAt: new Date('2026-12-04T10:00:00.000Z'),
          },
        ]),
        count: vi.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaService;

    const service = new AdminAuditLogsService(prisma);
    const result = await service.list({ page: 1, pageSize: 20 } as ListAuditLogsQuery);
    expect(result.items[0]?.actor).toBeNull();
    expect(result.items[0]?.metadata).toBeNull();
  });
});
