import { createHash } from 'node:crypto';

import { BadRequestException, ConflictException } from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client.js';
import { isTransactionConflict, isUniqueViolation } from '../../infra/prisma/db-errors.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';

export function cartOwnerKey(userId?: string, guestToken?: string): string {
  if (userId) return `user:${userId}`;
  if (!guestToken || !/^[A-Za-z0-9_-]{1,64}$/.test(guestToken)) {
    throw new BadRequestException('Định danh giỏ khách không hợp lệ.');
  }
  return `guest:${guestToken}`;
}

/**
 * Chu gio ma checkout dung: id tai khoan (chuoi) hoac gio khach vang lai theo `x-guest-token`
 * (ADR-236). Mot kieu chung de checkout khong phai truyen `userId: undefined`, vi Prisma bo qua
 * dieu kien `undefined` va se khop gio cua nguoi khac.
 */
export type CartOwner = string | { guestToken: string };

export function checkoutOwnerKey(owner: CartOwner): string {
  return typeof owner === 'string'
    ? cartOwnerKey(owner)
    : cartOwnerKey(undefined, owner.guestToken);
}

/** Dieu kien tim gio cua chu; gio khach chi khop dong chua gan tai khoan. */
export function cartOwnerWhere(owner: CartOwner): Prisma.CartWhereInput {
  checkoutOwnerKey(owner);
  return typeof owner === 'string'
    ? { userId: owner }
    : { guestToken: owner.guestToken, userId: null };
}

export async function lockCartOwners(tx: Prisma.TransactionClient, owners: string[]) {
  for (const owner of [...new Set(owners)].sort()) {
    const key = createHash('sha256').update(`cart:${owner}`).digest('hex');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

/**
 * CRUD va merge cung khoa theo chu so huu, ke ca khi gio chua ton tai. Khoa nguon va dich theo
 * thu tu co dinh de tranh deadlock; bam khoa de token khach khong di vao tham so SQL.
 */
export async function cartTransaction<T>(
  prisma: PrismaService,
  owners: string[],
  work: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (transaction) => {
          await lockCartOwners(transaction, owners);
          return work(transaction);
        },
        // Moi lenh sau khi cho khoa phai doc duoc commit moi nhat cua request truoc.
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      // P2010 + 40P01 la deadlock o lenh advisory lock (raw), khong mang ma P2034 (ADR-124).
      if (!isUniqueViolation(error) && !isTransactionConflict(error)) throw error;
      // Retry NGOAI transaction: Postgres da abort giao dich bi unique/deadlock, khong doc lai o do.
      if (attempt >= 2) {
        throw new ConflictException('Giỏ hàng đang được cập nhật. Vui lòng thử lại.');
      }
    }
  }
}
