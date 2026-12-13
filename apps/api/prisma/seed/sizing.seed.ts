import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.js';
import {
  measurements,
  REFERENCE_NOTE,
  referenceChartKey,
  referenceCharts,
  referenceEntries,
} from './sizing-data.js';

/** Ma bang mau theo vi tri trong `referenceCharts`: bang moi chi duoc them vao cuoi mang. */
const referenceId = (index: number): string =>
  `fb3341a2-370d-45db-8b4d-${String(index + 1).padStart(12, '0')}`;

type Db = PrismaClient | Prisma.TransactionClient;

export interface ReferenceSyncResult {
  created: string[];
  /** Ten bang -> so dong so do vua bu (bang admin chua sua, version 1). */
  extended: Record<string, number>;
  /** Bang admin da sua (version > 1): giu nguyen, khong bu dong. */
  keptAdminEdited: string[];
}

export async function seedSizing(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction((tx) => syncReferenceCharts(tx));
  await assignReferenceCharts(prisma);
}

/**
 * Tao bang mau con thieu va bu dong so do cho bang mau admin chua sua (ADR-222). Chay lai khong doi
 * gi: dong da co giu nguyen gia tri, bang admin da sua (version > 1) khong dung toi.
 */
export async function syncReferenceCharts(db: Db): Promise<ReferenceSyncResult> {
  const result: ReferenceSyncResult = { created: [], extended: {}, keptAdminEdited: [] };
  // Tuan tu: trong giao dich chi co mot ket noi, truy van song song bi pg canh bao.
  const sizes = await db.size.findMany({ select: { id: true, code: true } });
  const categories = await db.category.findMany({ select: { id: true, slug: true } });
  const sizeIds = new Map(sizes.map(({ id, code }) => [code, id]));
  const categoryIds = new Map(categories.map(({ id, slug }) => [slug, id]));

  await db.measurementType.createMany({
    data: measurements.map(([code, name, kind, unit, howToMeasure], sortOrder) => ({
      code,
      name,
      kind,
      unit,
      howToMeasure,
      sortOrder,
    })),
    skipDuplicates: true,
  });

  const defaults = new Set(
    (
      await db.sizeChart.findMany({
        where: { categoryId: { not: null } },
        select: { categoryId: true },
      })
    ).map(({ categoryId }) => categoryId),
  );
  for (const [index, chart] of referenceCharts.entries()) {
    const id = referenceId(index);
    const entries = referenceEntries(chart).flatMap(({ sizeCode, ...range }) => {
      const sizeId = sizeIds.get(sizeCode);
      return sizeId ? [{ ...range, sizeId }] : [];
    });
    const existing = await db.sizeChart.findUnique({
      where: { id },
      select: { name: true, version: true },
    });
    if (existing) {
      if (existing.version > 1) {
        result.keptAdminEdited.push(existing.name);
        continue;
      }
      const added = await db.sizeChartEntry.createMany({
        data: entries.map((entry) => ({ ...entry, sizeChartId: id })),
        skipDuplicates: true,
      });
      if (added.count) result.extended[existing.name] = added.count;
      continue;
    }
    const categoryId = chart.categorySlugs
      .map((slug) => categoryIds.get(slug))
      .find((candidate) => candidate && !defaults.has(candidate));
    if (categoryId) defaults.add(categoryId);
    await db.sizeChart.create({
      data: {
        id,
        categoryId,
        name: chart.name,
        note: REFERENCE_NOTE,
        entries: { createMany: { data: entries } },
      },
    });
    result.created.push(chart.name);
  }
  return result;
}

/**
 * Run again after catalog import. Keep existing and explicitly cleared overrides.
 * Tra ve ten bang -> ten cac san pham vua gan.
 */
export async function assignReferenceCharts(db: Db): Promise<Record<string, string[]>> {
  const assigned: Record<string, string[]> = {};
  const chartIds = new Map(referenceCharts.map(({ key }, index) => [referenceId(index), key]));
  const charts = await db.sizeChart.findMany({
    where: { id: { in: [...chartIds.keys()] }, isActive: true },
    include: { entries: { select: { sizeId: true } } },
  });
  const byKey = new Map(
    charts.map((chart) => [
      chartIds.get(chart.id),
      {
        id: chart.id,
        name: chart.name,
        sizeIds: new Set(chart.entries.map(({ sizeId }) => sizeId)),
      },
    ]),
  );
  let cursor: string | undefined;
  for (;;) {
    const products = await db.product.findMany({
      where: {
        sizeChartId: null,
        sizeChartManagedByAdmin: false,
        id: cursor ? { gt: cursor } : undefined,
      },
      select: {
        id: true,
        name: true,
        audience: true,
        category: {
          select: {
            slug: true,
            parent: { select: { slug: true } },
            defaultSizeChart: { select: { id: true } },
          },
        },
        variants: {
          where: { isActive: true },
          select: { sizeId: true, size: { select: { code: true } } },
        },
      },
      orderBy: { id: 'asc' },
      take: 200,
    });
    if (!products.length) return assigned;
    cursor = products.at(-1)?.id;
    const assignments = new Map<string, { name: string; ids: string[]; names: string[] }>();
    for (const product of products) {
      const key = referenceChartKey({
        ...product,
        sizeCodes: product.variants.map(({ size }) => size.code),
      });
      const chart = key ? byKey.get(key) : undefined;
      if (!chart || !product.variants.some(({ sizeId }) => chart.sizeIds.has(sizeId))) continue;
      // A category default, including one maintained by an admin, is sufficient for its normal fit.
      const defaultId = product.category.defaultSizeChart?.id;
      if (defaultId && (!chartIds.has(defaultId) || defaultId === chart.id)) continue;
      const group = assignments.get(chart.id) ?? { name: chart.name, ids: [], names: [] };
      group.ids.push(product.id);
      group.names.push(product.name);
      assignments.set(chart.id, group);
    }
    for (const [sizeChartId, group] of assignments) {
      await db.product.updateMany({
        where: { id: { in: group.ids }, sizeChartId: null, sizeChartManagedByAdmin: false },
        data: { sizeChartId },
      });
      assigned[group.name] = [...(assigned[group.name] ?? []), ...group.names];
    }
  }
}
