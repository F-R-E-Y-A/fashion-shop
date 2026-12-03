import { describe, expect, it } from 'vitest';

import { CodReconciliationStatus } from '../../generated/prisma/enums.js';
import {
  assessCod,
  COD_RECONCILIATION_STATUSES,
  COD_RECORDED_GRACE_HOURS_DEFAULT,
  type CodAssessInput,
  HOUR_MS,
  mergeCodStatus,
} from './cod-reconciliation.js';

const NOW = new Date('2026-11-29T10:00:00Z');
const HOURS = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

type InputOverrides = Partial<Omit<CodAssessInput, 'carrier'>> & {
  carrier?: Partial<CodAssessInput['carrier']>;
};

function input(overrides: InputOverrides): CodAssessInput {
  const { carrier, ...rest } = overrides;
  return {
    expected: 250_000,
    localCollected: false,
    localCollectedAt: null,
    now: NOW,
    recordedGraceMs: COD_RECORDED_GRACE_HOURS_DEFAULT * HOUR_MS,
    ...rest,
    carrier: {
      amount: 250_000,
      collected: false,
      collectedAt: null,
      transferred: false,
      transferredAt: null,
      failedAmount: 0,
      ...carrier,
    },
  };
}

describe('assessCod (viec 146)', () => {
  it.each([
    [
      'UC-12.2/AC14 GHN thu khac so shop gui la lech tien',
      input({ carrier: { amount: 240_000 } }),
      'MISMATCH',
      'AMOUNT_DIFF',
    ],
    [
      'UC-12.2/AC14 don tra truoc ma GHN thu ho khac 0 la lech tien',
      input({ expected: 0 }),
      'MISMATCH',
      'AMOUNT_DIFF',
    ],
    [
      'UC-12.2/AC14 GHN da thu ma shop chua ghi',
      input({ carrier: { collected: true } }),
      'MISMATCH',
      'COLLECTED_NOT_RECORDED',
    ],
    [
      'UC-12.2/AC14 shop ghi da thu qua 24 gio ma GHN chua thu',
      input({ localCollected: true, localCollectedAt: HOURS(25) }),
      'MISMATCH',
      'RECORDED_NOT_COLLECTED',
    ],
    [
      'UC-12.2/AC15 shop ghi da thu duoi 24 gio thi cho GHN cap nhat',
      input({ localCollected: true, localCollectedAt: HOURS(2) }),
      'PENDING',
      null,
    ],
    [
      'UC-12.2/AC15 nguong cho lay tu env: dat 48 gio thi 25 gio van cho GHN',
      input({ localCollected: true, localCollectedAt: HOURS(25), recordedGraceMs: 48 * HOUR_MS }),
      'PENDING',
      null,
    ],
    [
      'UC-12.2/AC15 don tra truoc GHN thu ho 0 la khop',
      input({ expected: 0, carrier: { amount: 0 } }),
      'MATCHED',
      null,
    ],
    [
      'UC-12.2/AC15 GHN da chuyen tien la khop',
      input({
        localCollected: true,
        localCollectedAt: HOURS(1),
        carrier: { collected: true, transferred: true },
      }),
      'MATCHED',
      null,
    ],
    [
      'UC-12.2/AC15 GHN da thu chua chuyen la cho chuyen tien',
      input({ localCollected: true, localCollectedAt: HOURS(1), carrier: { collected: true } }),
      'AWAITING_TRANSFER',
      null,
    ],
    [
      'UC-12.2/AC14 GHN bao da chuyen tien ma thieu co da thu, shop chua ghi: van la lech',
      input({ carrier: { transferred: true } }),
      'MISMATCH',
      'COLLECTED_NOT_RECORDED',
    ],
    [
      'UC-12.2/AC15 GHN bao da chuyen tien ma thieu co da thu, shop ghi thu qua 24 gio: khop',
      input({ localCollected: true, localCollectedAt: HOURS(25), carrier: { transferred: true } }),
      'MATCHED',
      null,
    ],
  ] as const)('%s', (_name, value, status, issue) => {
    expect(assessCod(value)).toEqual({ status, issue });
  });

  it('UC-12.2/AC16 dong da xu ly giu RESOLVED khi van lech, chi doi khi GHN khop', () => {
    expect(mergeCodStatus('RESOLVED', { status: 'MISMATCH', issue: 'AMOUNT_DIFF' })).toBe(
      'RESOLVED',
    );
    expect(mergeCodStatus('RESOLVED', { status: 'PENDING', issue: null })).toBe('RESOLVED');
    expect(mergeCodStatus('RESOLVED', { status: 'MATCHED', issue: null })).toBe('MATCHED');
    expect(mergeCodStatus('MISMATCH', { status: 'MATCHED', issue: null })).toBe('MATCHED');
    expect(mergeCodStatus(null, { status: 'MISMATCH', issue: 'AMOUNT_DIFF' })).toBe('MISMATCH');
  });

  it('khai lai trang thai khop enum Prisma', () => {
    expect([...COD_RECONCILIATION_STATUSES].sort()).toEqual(
      Object.values(CodReconciliationStatus).sort(),
    );
  });
});
