import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { measurements, REFERENCE_NOTE, referenceChartKey, referenceCharts } from './sizing-data.js';

const referenceId = (index: number): string =>
  `fb3341a2-370d-45db-8b4d-${String(index + 1).padStart(12, '0')}`;

export async function seedSizing(prisma: PrismaClient): Promise<void> {
  const [sizes, categories] = await Promise.all([
    prisma.size.findMany({ select: { id: true, code: true } }),
    prisma.category.findMany({ select: { id: true, slug: true } }),
  ]);
  const sizeIds = new Map(sizes.map(({ id, code }) => [code, id]));
  const categoryIds = new Map(categories.map(({ id, slug }) => [slug, id]));

  await prisma.$transaction(async (tx) => {
    await tx.measurementType.createMany({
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
        await tx.sizeChart.findMany({
          where: { categoryId: { not: null } },
          select: { categoryId: true },
        })
      ).map(({ categoryId }) => categoryId),
    );
    for (const [index, chart] of referenceCharts.entries()) {
      const id = referenceId(index);
      if (await tx.sizeChart.findUnique({ where: { id }, select: { id: true } })) continue;
      const categoryId = chart.categorySlugs
        .map((slug) => categoryIds.get(slug))
        .find((candidate) => candidate && !defaults.has(candidate));
      if (categoryId) defaults.add(categoryId);
      const entries = Object.entries(chart.ranges).flatMap(
        ([measurementCode, [start, step, width]]) =>
          chart.sizes.flatMap((code, position) => {
            const sizeId = sizeIds.get(code);
            const minValue = start + step * position;
            return sizeId
              ? [{ measurementCode, sizeId, minValue, maxValue: minValue + width }]
              : [];
          }),
      );
      await tx.sizeChart.create({
        data: {
          id,
          categoryId,
          name: chart.name,
          note: REFERENCE_NOTE,
          entries: { createMany: { data: entries } },
        },
      });
    }
  });
  await assignReferenceCharts(prisma);
}

/** Run again after catalog import. Keep existing and explicitly cleared overrides. */
export async function assignReferenceCharts(prisma: PrismaClient): Promise<void> {
  const chartIds = new Map(referenceCharts.map(({ key }, index) => [referenceId(index), key]));
  const charts = await prisma.sizeChart.findMany({
    where: { id: { in: [...chartIds.keys()] }, isActive: true },
    include: { entries: { select: { sizeId: true } } },
  });
  const byKey = new Map(
    charts.map((chart) => [
      chartIds.get(chart.id),
      {
        id: chart.id,
        sizeIds: new Set(chart.entries.map(({ sizeId }) => sizeId)),
      },
    ]),
  );
  let cursor: string | undefined;
  for (;;) {
    const products = await prisma.product.findMany({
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
        variants: { where: { isActive: true }, select: { sizeId: true } },
      },
      orderBy: { id: 'asc' },
      take: 200,
    });
    if (!products.length) return;
    cursor = products.at(-1)?.id;
    const assignments = new Map<string, string[]>();
    for (const product of products) {
      const key = referenceChartKey(product);
      const chart = key ? byKey.get(key) : undefined;
      if (!chart || !product.variants.some(({ sizeId }) => chart.sizeIds.has(sizeId))) continue;
      // A category default, including one maintained by an admin, is sufficient for its normal fit.
      const defaultId = product.category.defaultSizeChart?.id;
      if (defaultId && (!chartIds.has(defaultId) || defaultId === chart.id)) continue;
      const ids = assignments.get(chart.id) ?? [];
      ids.push(product.id);
      assignments.set(chart.id, ids);
    }
    for (const [sizeChartId, ids] of assignments) {
      await prisma.product.updateMany({
        where: { id: { in: ids }, sizeChartId: null, sizeChartManagedByAdmin: false },
        data: { sizeChartId },
      });
    }
  }
}
