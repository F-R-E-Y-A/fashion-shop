import type { CarrierCodInfo } from './shipping-carrier.js';

/** Khai lai enum Prisma CodReconciliationStatus de luat thuan khong doc Prisma. */
export const COD_RECONCILIATION_STATUSES = [
  'PENDING',
  'AWAITING_TRANSFER',
  'MATCHED',
  'MISMATCH',
  'RESOLVED',
] as const;
export type CodReconciliationStatusCode = (typeof COD_RECONCILIATION_STATUSES)[number];

export type CodIssue = 'AMOUNT_DIFF' | 'COLLECTED_NOT_RECORDED' | 'RECORDED_NOT_COLLECTED';

/** Mac dinh cua env COD_RECORDED_GRACE_HOURS va COD_RECHECK_HOURS (env.ts). */
export const COD_RECORDED_GRACE_HOURS_DEFAULT = 24;
export const COD_RECHECK_HOURS_DEFAULT = 6;
export const HOUR_MS = 60 * 60 * 1000;

export interface CodAssessInput {
  /** Tien COD shop can thu (VND); don tra truoc la 0. */
  expected: number;
  /** Thanh toan COD trong he thong da SUCCEEDED. */
  localCollected: boolean;
  localCollectedAt: Date | null;
  carrier: CarrierCodInfo;
  now: Date;
  /** Shop ghi da thu ma GHN chua bao thu qua khoang nay moi coi la lech (GHN cap nhat cham). */
  recordedGraceMs: number;
}

export interface CodAssessment {
  status: Exclude<CodReconciliationStatusCode, 'RESOLVED'>;
  issue: CodIssue | null;
}

/**
 * Viec 146 (ADR-204): so tien thu ho GHN bao voi so shop ghi. Lech tien, GHN thu ma shop chua ghi,
 * shop ghi thu qua recordedGraceMs ma GHN chua thu la MISMATCH. GHN da thu chua chuyen la AWAITING_TRANSFER.
 * GHN bao da chuyen tien cho shop thi coi la da thu cua khach, ke ca khi thieu co is_cod_collected.
 */
export function assessCod(input: CodAssessInput): CodAssessment {
  const { expected, carrier } = input;
  const carrierCollected = carrier.collected || carrier.transferred;
  if (carrier.amount !== expected) return { status: 'MISMATCH', issue: 'AMOUNT_DIFF' };
  if (expected > 0 && carrierCollected && !input.localCollected) {
    return { status: 'MISMATCH', issue: 'COLLECTED_NOT_RECORDED' };
  }
  if (
    expected > 0 &&
    input.localCollected &&
    !carrierCollected &&
    input.localCollectedAt &&
    input.now.getTime() - input.localCollectedAt.getTime() > input.recordedGraceMs
  ) {
    return { status: 'MISMATCH', issue: 'RECORDED_NOT_COLLECTED' };
  }
  if (expected === 0) return { status: 'MATCHED', issue: null };
  if (carrier.transferred) return { status: 'MATCHED', issue: null };
  if (carrier.collected) return { status: 'AWAITING_TRANSFER', issue: null };
  return { status: 'PENDING', issue: null };
}

/** Dong admin da xu ly giu RESOLVED (kem ghi chu), tru khi GHN da khop han. */
export function mergeCodStatus(
  previous: CodReconciliationStatusCode | null,
  assessed: CodAssessment,
): CodReconciliationStatusCode {
  return previous === 'RESOLVED' && assessed.status !== 'MATCHED' ? 'RESOLVED' : assessed.status;
}
