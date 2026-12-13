import type { Prisma } from '../../generated/prisma/client.js';

/**
 * So hieu ke tiep cho mon moi (ADR-216): max + 1 trong CUNG giao dich tao san pham. Khoa tu van
 * theo giao dich xep hang hai lan tao dong thoi; cau MAX chay SAU khi co khoa nen o READ COMMITTED
 * no thay so vua commit cua giao dich truoc. Giao dich REPEATABLE READ tro len khong dung duoc ham
 * nay (anh chup lay tu cau dau tien).
 */
export async function nextStyleNumber(tx: Prisma.TransactionClient): Promise<number> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('products.style_number', 0))`;
  const [row] = await tx.$queryRaw<{ next: number }[]>`
    SELECT COALESCE(MAX(style_number), 0) + 1 AS next FROM public.products`;
  return Number(row?.next ?? 1);
}
