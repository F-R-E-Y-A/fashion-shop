import type { Prisma } from '../../generated/prisma/client.js';
import type { AttributeSource } from '../../generated/prisma/enums.js';

/**
 * Thay toan bo dip mac cua mot san pham bang `desired` (ADR-216). Ma khong co trong bang occasions
 * bi bo qua. Trung y het hien trang thi khong ghi, de khong tang catalog revision vo ich.
 * Tra true khi co ghi.
 */
export async function replaceProductOccasions(
  tx: Prisma.TransactionClient,
  productId: string,
  desired: ReadonlyArray<{ code: string; source: AttributeSource }>,
): Promise<boolean> {
  const codes = [...new Set(desired.map(({ code }) => code))];
  const occasions = codes.length
    ? await tx.occasion.findMany({
        where: { code: { in: codes } },
        select: { id: true, code: true },
      })
    : [];
  const idByCode = new Map(occasions.map(({ id, code }) => [code, id]));
  const rows = desired.flatMap(({ code, source }) => {
    const occasionId = idByCode.get(code);
    return occasionId ? [{ productId, occasionId, source }] : [];
  });
  const current = await tx.productOccasion.findMany({
    where: { productId },
    select: { occasionId: true, source: true },
  });
  const unchanged =
    current.length === rows.length &&
    rows.every((row) =>
      current.some((cur) => cur.occasionId === row.occasionId && cur.source === row.source),
    );
  if (unchanged) return false;
  await tx.productOccasion.deleteMany({ where: { productId } });
  if (rows.length > 0) await tx.productOccasion.createMany({ data: rows });
  return true;
}

/** Dip mac dang bat, theo thu tu hien thi: cho trang quan tri va kiem ma quan tri gui len. */
export function activeOccasions(db: Prisma.TransactionClient) {
  return db.occasion.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    select: { id: true, code: true, name: true },
  });
}
