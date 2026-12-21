import { createHash, randomBytes } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

/**
 * Ma truy cap don khach vang lai (ADR-236): 32 byte ngau nhien dang base64url (43 ky tu). DB chi
 * luu SHA-256 hex; mat DB khong lo ma. Ma luc dat khong het han, ma tu tra cuu OTP het han sau
 * GUEST_LOOKUP_TOKEN_MINUTES.
 */
export const GUEST_LOOKUP_TOKEN_MINUTES = 60;
export const GUEST_ORDER_TOKEN_HEADER = 'x-order-token';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

/** Header `x-guest-token` cua gio khach: cung luat voi API gio hang (cart-transaction.ts). */
export function guestCartToken(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/u.test(value))
    throw new BadRequestException('Định danh giỏ khách không hợp lệ.');
  return value;
}

export function newGuestOrderToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashGuestOrderToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Dung dang ma moi bam va tra cuu (tim theo ban bam co index unique); sai dang thi 404, khong goi DB. */
export function isGuestOrderToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}
