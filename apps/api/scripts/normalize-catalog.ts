import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { AttributeSource } from '../src/generated/prisma/enums.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import {
  applyPlan,
  type CatalogSnapshot,
  type CatalogStats,
  type NormalizePlan,
  planNormalization,
  summarize,
} from '../src/modules/products/import/catalog-normalize.js';
import { targetOf } from './import-curated-catalog.js';

/**
 * Chuan hoa catalog da nap (ADR-216), chay lai bao nhieu lan cung duoc:
 *   1. SKU `YODY-` thanh `FRY-`; ma mau `yody-<x>` thanh `<x>`, trung ma san co thi gop (bien the,
 *      anh, mon phoi tro sang mau san co; trung (san pham, mau, co) thi giu ma cu cho san pham do).
 *   2. `products.fit` + `fit_source` va `product_occasions` theo luat o src/modules/products/enrichment.ts.
 *   3. Gan so hieu cho mon chua co (migration da backfill; day chi bat mon tao ngoai luong).
 * Khong dung care_instructions, brand_id, is_featured, anh; khong dung truong quan tri da sua.
 *
 *   npm run catalog:normalize -w apps/api                                   # chay thu, in thong ke
 *   npm run catalog:normalize -w apps/api -- --apply --confirm-db fashion_shop
 */

const root = fileURLToPath(new URL('../../../', import.meta.url));

type Db = PrismaClient | Prisma.TransactionClient;

export async function readSnapshot(db: Db): Promise<CatalogSnapshot> {
  const products = await db.product.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      attributes: true,
      createdAt: true,
      styleNumber: true,
      fit: true,
      fitSource: true,
      adminContentFields: true,
      category: { select: { slug: true, parent: { select: { slug: true } } } },
      occasions: { select: { source: true, occasion: { select: { code: true } } } },
    },
  });
  const colors = await db.color.findMany({ select: { id: true, code: true } });
  const variants = await db.productVariant.findMany({
    select: { id: true, productId: true, colorId: true, sizeId: true, sku: true },
  });
  const images = await db.productImage.findMany({
    select: { id: true, productId: true, colorId: true },
  });
  const lookItems = await db.lookItem.findMany({
    select: { id: true, productId: true, colorId: true },
  });
  return {
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      attributes: p.attributes,
      createdAt: p.createdAt,
      styleNumber: p.styleNumber,
      fit: p.fit,
      fitSource: p.fitSource,
      adminContentFields: p.adminContentFields,
      rootCategorySlug: p.category.parent?.slug ?? p.category.slug,
      occasions: p.occasions.map((o) => ({ code: o.occasion.code, source: o.source })),
    })),
    colors,
    variants,
    images,
    lookItems,
  };
}

/** Ghi ke hoach; goi trong mot giao dich. Cau lenh theo lo (unnest) de 3.500 bien the khong thanh 3.500 lan goi. */
async function applyToDb(tx: Prisma.TransactionClient, plan: NormalizePlan): Promise<void> {
  if (plan.skuRenames.length) {
    // updated_at cua bien the la khoa CAS cua trang quan tri: doi SKU thi phai tang.
    await tx.$executeRaw`
      UPDATE public.product_variants AS v
      SET sku = m.sku, updated_at = GREATEST(NOW(), v.updated_at + INTERVAL '1 millisecond')
      FROM unnest(${plan.skuRenames.map((r) => r.variantId)}::uuid[],
                  ${plan.skuRenames.map((r) => r.to)}::text[]) AS m(id, sku)
      WHERE v.id = m.id`;
  }
  if (plan.colorRenames.length) {
    await tx.$executeRaw`
      UPDATE public.colors AS c SET code = m.code, updated_at = NOW()
      FROM unnest(${plan.colorRenames.map((r) => r.colorId)}::uuid[],
                  ${plan.colorRenames.map((r) => r.to)}::text[]) AS m(id, code)
      WHERE c.id = m.id`;
  }
  for (const merge of plan.colorMerges) {
    const ids = merge.productIds;
    if (ids.length) {
      await tx.$executeRaw`
        UPDATE public.product_variants
        SET color_id = ${merge.toId}::uuid,
            updated_at = GREATEST(NOW(), updated_at + INTERVAL '1 millisecond')
        WHERE color_id = ${merge.fromId}::uuid AND product_id = ANY(${ids}::uuid[])`;
      await tx.$executeRaw`
        UPDATE public.product_images SET color_id = ${merge.toId}::uuid
        WHERE color_id = ${merge.fromId}::uuid AND product_id = ANY(${ids}::uuid[])`;
      await tx.$executeRaw`
        UPDATE public.look_items SET color_id = ${merge.toId}::uuid
        WHERE color_id = ${merge.fromId}::uuid AND product_id = ANY(${ids}::uuid[])`;
    }
    if (merge.deleteSource) await tx.color.delete({ where: { id: merge.fromId } });
  }
  // products: SQL tho de khong doi updated_at ("cap nhat luc" cua quan tri chi doi khi shop sua);
  // trigger muc cau lenh van tang catalog revision.
  if (plan.attributes.length) {
    await tx.$executeRaw`
      UPDATE public.products AS p SET attributes = m.a::jsonb
      FROM unnest(${plan.attributes.map((r) => r.productId)}::uuid[],
                  ${plan.attributes.map((r) => JSON.stringify(r.attributes))}::text[]) AS m(id, a)
      WHERE p.id = m.id`;
  }
  if (plan.styleNumbers.length) {
    await tx.$executeRaw`
      UPDATE public.products AS p SET style_number = m.n
      FROM unnest(${plan.styleNumbers.map((r) => r.productId)}::uuid[],
                  ${plan.styleNumbers.map((r) => r.styleNumber)}::int[]) AS m(id, n)
      WHERE p.id = m.id`;
  }
  if (plan.fits.length) {
    await tx.$executeRaw`
      UPDATE public.products AS p
      SET fit = m.fit::public.product_fit, fit_source = m.src::public.attribute_source
      FROM unnest(${plan.fits.map((r) => r.productId)}::uuid[],
                  ${plan.fits.map((r) => r.fit)}::text[],
                  ${plan.fits.map((r) => r.fitSource)}::text[]) AS m(id, fit, src)
      WHERE p.id = m.id`;
  }
  if (plan.occasions.length) {
    const occasions = await tx.occasion.findMany({ select: { id: true, code: true } });
    const idByCode = new Map(occasions.map((o) => [o.code, o.id]));
    await tx.productOccasion.deleteMany({
      where: { productId: { in: plan.occasions.map((r) => r.productId) } },
    });
    const rows = plan.occasions.flatMap(({ productId, desired }) =>
      desired.flatMap(({ code, source }) => {
        const occasionId = idByCode.get(code);
        return occasionId ? [{ productId, occasionId, source }] : [];
      }),
    );
    if (rows.length) await tx.productOccasion.createMany({ data: rows });
  }
}

function describeChanges(snapshot: CatalogSnapshot, plan: NormalizePlan) {
  const codeOf = new Map(snapshot.colors.map((c) => [c.id, c.code]));
  const fitTo: Record<AttributeSource | 'NONE', number> = { CRAWL: 0, RULE: 0, ADMIN: 0, NONE: 0 };
  for (const change of plan.fits) fitTo[change.fitSource ?? 'NONE'] += 1;
  return {
    skuRenamed: plan.skuRenames.length,
    skuConflicts: plan.skuConflicts,
    colorsRenamed: plan.colorRenames.length,
    colorsMerged: plan.colorMerges.map((m) => {
      const moved = new Set(m.productIds);
      const count = (rows: Array<{ productId: string; colorId: string | null }>) =>
        rows.filter((r) => r.colorId === m.fromId && moved.has(r.productId)).length;
      return {
        from: m.fromCode,
        into: codeOf.get(m.toId) ?? m.toCode,
        products: m.productIds.length,
        variants: count(snapshot.variants),
        images: count(snapshot.images),
        sourceDeleted: m.deleteSource,
      };
    }),
    colorConflicts: plan.colorConflicts,
    attributesUpdated: plan.attributes.length,
    styleNumbersAssigned: plan.styleNumbers.length,
    fitChanged: { total: plan.fits.length, toSource: fitTo },
    occasionProductsChanged: plan.occasions.length,
  };
}

function sameStats(a: CatalogStats, b: CatalogStats): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export async function normalizeCatalog(prisma: PrismaClient, apply: boolean) {
  const snapshot = await readSnapshot(prisma);
  const plan = planNormalization(snapshot);
  const before = summarize(snapshot);
  const projected = summarize(applyPlan(snapshot, plan));
  const changes = describeChanges(snapshot, plan);
  if (!apply) return { mode: 'dry-run', before, changes, after: projected };

  const after = await prisma.$transaction(
    async (tx) => {
      // Doc lai trong giao dich: ke hoach tinh tren anh chup cu thi khong ghi.
      const current = await readSnapshot(tx);
      if (!sameStats(summarize(current), before)) {
        throw new Error('Catalog vừa thay đổi trong lúc lập kế hoạch; chạy lại lệnh.');
      }
      await applyToDb(tx, plan);
      const written = summarize(await readSnapshot(tx));
      if (!sameStats(written, projected)) {
        throw new Error('Kết quả ghi lệch kế hoạch: ' + JSON.stringify({ projected, written }));
      }
      return written;
    },
    { maxWait: 30_000, timeout: 120_000 },
  );
  return { mode: 'apply', before, changes, after };
}

async function main() {
  loadEnv({ path: resolve(root, '.env'), quiet: true });
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean' },
      'confirm-db': { type: 'string' },
      remote: { type: 'boolean' },
    },
  });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Thiếu DATABASE_URL.');
  const { database, url } = targetOf(connectionString, values.remote ?? false);
  if (values.apply && values['confirm-db'] !== database) {
    throw new Error('--apply yêu cầu --confirm-db trùng với tên DB đích.');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(url)) });
  try {
    const summary = await normalizeCatalog(prisma, values.apply ?? false);
    process.stdout.write(JSON.stringify({ database, ...summary }, null, 2) + '\n');
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
