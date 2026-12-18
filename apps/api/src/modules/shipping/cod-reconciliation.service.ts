import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  assessCod,
  COD_RECHECK_HOURS_DEFAULT,
  COD_RECONCILIATION_STATUSES,
  COD_RECORDED_GRACE_HOURS_DEFAULT,
  type CodIssue,
  type CodReconciliationStatusCode,
  HOUR_MS,
  mergeCodStatus,
} from './cod-reconciliation.js';
import type {
  CodReconciliationCounts,
  CodReconciliationListResponse,
  CodReconciliationResponse,
} from './dto/cod-reconciliation.dto.js';
import { GhnCarrierGateway } from './ghn.carrier.js';

const ROW_INCLUDE = { order: { select: { orderCode: true } } } as const;
type Row = Prisma.CodReconciliationGetPayload<{ include: typeof ROW_INCLUDE }>;

export interface CodReconcileRunResult {
  checked: number;
  mismatched: number;
  failed: number;
}

/**
 * Viec 146 (ADR-204): doi soat tien thu ho voi chi tiet van don GHN. Chi ghi bang
 * cod_reconciliations; khong doi thanh toan, so cai hay trang thai don.
 */
@Injectable()
export class CodReconciliationService {
  private readonly logger = new Logger(CodReconciliationService.name);

  /** Shop ghi da thu ma GHN chua thu qua moc nay la lech (env COD_RECORDED_GRACE_HOURS). */
  private readonly recordedGraceMs: number;
  /** Dong chua ket thuc duoc hoi lai GHN sau moc nay (env COD_RECHECK_HOURS). */
  private readonly recheckAfterMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ghn: GhnCarrierGateway,
    @Optional() config?: ConfigService<Env, true>,
  ) {
    const hours = (key: 'COD_RECORDED_GRACE_HOURS' | 'COD_RECHECK_HOURS', fallback: number) =>
      (config?.get(key, { infer: true }) ?? fallback) * HOUR_MS;
    this.recordedGraceMs = hours('COD_RECORDED_GRACE_HOURS', COD_RECORDED_GRACE_HOURS_DEFAULT);
    this.recheckAfterMs = hours('COD_RECHECK_HOURS', COD_RECHECK_HOURS_DEFAULT);
  }

  /**
   * Cham mot don. Ca worker lan admin "Hoi lai GHN" deu qua day, nen dieu kien van don da giao va
   * don chua huy kiem o day: don huy co so can thu 0 trong khi GHN van tra cod_amount, cham se ra lech gia.
   */
  async reconcileOrder(orderId: string, now = new Date()): Promise<CodReconciliationResponse> {
    const shipment = await this.prisma.shipment.findUnique({
      where: { orderId },
      select: {
        trackingNumber: true,
        isMock: true,
        status: true,
        order: {
          select: {
            status: true,
            payments: {
              where: { gateway: 'COD', status: { in: ['PENDING', 'SUCCEEDED'] } },
              select: { status: true, amount: true, updatedAt: true },
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });
    if (!shipment) throw new NotFoundException('Đơn chưa có vận đơn.');
    if (shipment.isMock || !shipment.trackingNumber) {
      throw new ConflictException('Vận đơn mô phỏng, không đối soát tiền thu hộ với GHN.');
    }
    if (shipment.status !== 'DELIVERED' || shipment.order.status === 'CANCELLED') {
      throw new ConflictException('Chỉ đối soát tiền thu hộ của vận đơn đã giao và đơn chưa huỷ.');
    }
    if (!this.ghn.configured()) throw new ServiceUnavailableException('Chưa cấu hình GHN.');
    // Goi GHN ngoai giao dich.
    const event = await this.ghn.queryOrder(shipment.trackingNumber);
    if (!event?.cod) {
      throw new ServiceUnavailableException('GHN chưa trả dữ liệu tiền thu hộ của vận đơn này.');
    }
    const cod = event.cod;
    const payment = shipment.order.payments[0];
    const localCollected = payment?.status === 'SUCCEEDED';
    const assessed = assessCod({
      expected: payment ? Math.round(Number(payment.amount)) : 0,
      localCollected,
      localCollectedAt: localCollected ? payment.updatedAt : null,
      carrier: cod,
      now,
      recordedGraceMs: this.recordedGraceMs,
    });
    const data = {
      trackingNumber: shipment.trackingNumber,
      expectedAmount: payment ? payment.amount : new Prisma.Decimal(0),
      carrierCodAmount: new Prisma.Decimal(cod.amount),
      carrierFailedAmount: new Prisma.Decimal(cod.failedAmount),
      carrierCollected: cod.collected,
      carrierCollectedAt: cod.collectedAt ? new Date(cod.collectedAt) : null,
      carrierTransferred: cod.transferred,
      carrierTransferredAt: cod.transferredAt ? new Date(cod.transferredAt) : null,
      issue: assessed.issue,
      checkedAt: now,
    };

    // Ghi lac quan theo updatedAt: admin vua bam "da xu ly" thi doc lai, khong ghi de RESOLVED.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const existing = await this.prisma.codReconciliation.findUnique({
        where: { orderId },
        select: { id: true, status: true, updatedAt: true },
      });
      const status = mergeCodStatus(existing?.status ?? null, assessed);
      if (!existing) {
        try {
          const row = await this.prisma.codReconciliation.create({
            data: { orderId, status, ...data },
            include: ROW_INCLUDE,
          });
          return toResponse(row);
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue;
          throw err;
        }
      }
      const updated = await this.prisma.codReconciliation.updateMany({
        // updated_at chi chinh xac toi mili-giay: khoa them status de lan ghi cung mili-giay khong de len RESOLVED.
        where: { id: existing.id, status: existing.status, updatedAt: existing.updatedAt },
        data: { status, ...data },
      });
      if (updated.count === 1) {
        return toResponse(
          await this.prisma.codReconciliation.findUniqueOrThrow({
            where: { id: existing.id },
            include: ROW_INCLUDE,
          }),
        );
      }
    }
    throw new ConflictException('Dòng đối soát vừa được cập nhật, vui lòng thử lại.');
  }

  /** Worker goi sau poll trang thai: van don that da giao, chua co dong hoac dong chua ket thuc da cu. */
  async reconcilePending(
    options: { batchSize?: number; maxPerRun?: number; now?: Date } = {},
  ): Promise<CodReconcileRunResult> {
    const batchSize = options.batchSize ?? 50;
    const maxPerRun = options.maxPerRun ?? 200;
    const now = options.now ?? new Date();
    const result: CodReconcileRunResult = { checked: 0, mismatched: 0, failed: 0 };
    if (!this.ghn.configured()) return result;
    const staleBefore = new Date(now.getTime() - this.recheckAfterMs);
    let cursor: string | undefined;
    while (result.checked < maxPerRun) {
      const shipments = await this.prisma.shipment.findMany({
        where: {
          isMock: false,
          trackingNumber: { not: null },
          status: 'DELIVERED',
          order: {
            status: { not: 'CANCELLED' },
            OR: [
              { codReconciliation: { is: null } },
              {
                codReconciliation: {
                  is: {
                    status: { in: ['PENDING', 'AWAITING_TRANSFER', 'MISMATCH'] },
                    checkedAt: { lt: staleBefore },
                  },
                },
              },
            ],
          },
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        select: { id: true, orderId: true },
        orderBy: { id: 'asc' },
        take: Math.min(batchSize, maxPerRun - result.checked),
      });
      if (shipments.length === 0) break;
      for (const shipment of shipments) {
        result.checked += 1;
        try {
          const row = await this.reconcileOrder(shipment.orderId, now);
          if (row.status === 'MISMATCH') result.mismatched += 1;
        } catch (err) {
          result.failed += 1;
          this.logger.warn(
            `Doi soat COD bo qua don ${shipment.orderId}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
      cursor = shipments[shipments.length - 1]!.id;
      if (shipments.length < batchSize) break;
    }
    return result;
  }

  async list(query: {
    status?: CodReconciliationStatusCode;
    page: number;
    pageSize: number;
  }): Promise<CodReconciliationListResponse> {
    const where = query.status ? { status: query.status } : {};
    const [rows, total, grouped] = await Promise.all([
      this.prisma.codReconciliation.findMany({
        where,
        include: ROW_INCLUDE,
        orderBy: [{ checkedAt: 'desc' }, { id: 'asc' }],
        skip: skipOf(query),
        take: query.pageSize,
      }),
      this.prisma.codReconciliation.count({ where }),
      this.prisma.codReconciliation.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    const counts = Object.fromEntries(
      COD_RECONCILIATION_STATUSES.map((status) => [status, 0]),
    ) as unknown as CodReconciliationCounts;
    for (const group of grouped) counts[group.status] = group._count._all;
    return { ...toPage(rows.map(toResponse), total, query), counts };
  }

  /** Chi dong MISMATCH moi danh dau da xu ly; khong dung toi thanh toan hay so cai. */
  async resolve(
    orderId: string,
    actorId: string,
    note: string,
    now = new Date(),
  ): Promise<CodReconciliationResponse> {
    const updated = await this.prisma.codReconciliation.updateMany({
      where: { orderId, status: 'MISMATCH' },
      data: {
        status: 'RESOLVED',
        resolvedBy: actorId,
        resolvedAt: now,
        resolutionNote: note.trim(),
      },
    });
    const row = await this.prisma.codReconciliation.findUnique({
      where: { orderId },
      include: ROW_INCLUDE,
    });
    if (!row) throw new NotFoundException('Đơn chưa có dòng đối soát tiền thu hộ.');
    if (updated.count === 0) {
      throw new ConflictException('Chỉ đánh dấu đã xử lý được dòng đang lệch.');
    }
    return toResponse(row);
  }
}

function toResponse(row: Row): CodReconciliationResponse {
  return {
    orderId: row.orderId,
    orderCode: row.order.orderCode,
    trackingNumber: row.trackingNumber,
    expectedAmount: row.expectedAmount.toFixed(2),
    carrierCodAmount: row.carrierCodAmount.toFixed(2),
    carrierFailedAmount: row.carrierFailedAmount.toFixed(2),
    carrierCollected: row.carrierCollected,
    carrierCollectedAt: row.carrierCollectedAt?.toISOString() ?? null,
    carrierTransferred: row.carrierTransferred,
    carrierTransferredAt: row.carrierTransferredAt?.toISOString() ?? null,
    status: row.status,
    issue: (row.issue as CodIssue | null) ?? null,
    checkedAt: row.checkedAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolutionNote: row.resolutionNote,
  };
}
