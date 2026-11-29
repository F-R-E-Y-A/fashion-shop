import { randomBytes } from 'node:crypto';

import { ConfigService } from '@nestjs/config';
import { expect, it } from 'vitest';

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
