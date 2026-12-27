import { randomBytes } from 'node:crypto';

import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RefundAccountService } from './refund-account.service.js';

const service = (key?: string) =>
  new RefundAccountService(new ConfigService({ REFUND_ACCOUNT_KEY: key }), {} as PrismaService);
const account = {
  bankName: '970436',
  accountHolder: 'NGUYEN A',
  accountNumber: '0123456789',
  consent: true,
};
it('UC-14.3/AC15 mã hóa, giải mã, chặn sai khóa, sửa dữ liệu và thiếu khóa', () => {
  const good = service(randomBytes(32).toString('base64'));
  const row = { ...good.encrypt('return:1', account), idempotencyKey: 'return:1' };
  expect(row.accountCipher).not.toContain(account.accountNumber);
  expect(row.accountLast4).toBe('6789');
  expect(good.decrypt(row)).toBe(account.accountNumber);
  expect(() => good.decrypt({ ...row, idempotencyKey: 'return:2' })).toThrow();
  expect(() => service(randomBytes(32).toString('base64')).decrypt(row)).toThrow();
  const missing = service('');
  expect(missing.enabled).toBe(false);
  expect(() => missing.encrypt('x', account)).toThrow('đang tắt');
  expect(() => good.decrypt({ ...row, eraseAfter: new Date(0) })).toThrow();
});

it('reveal trả 404 NotFoundException thay vì 500 khi không tìm thấy khoản hoàn tiền', async () => {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    refund: { findUnique: vi.fn().mockResolvedValue(null) },
  };
  const prisma = {
    $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
  } as unknown as PrismaService;
  const svc = new RefundAccountService(
    new ConfigService({ REFUND_ACCOUNT_KEY: randomBytes(32).toString('base64') }),
    prisma,
  );

  await expect(
    svc.reveal('00000000-0000-4000-8000-000000000000', 'admin-1'),
  ).rejects.toBeInstanceOf(NotFoundException);
});
