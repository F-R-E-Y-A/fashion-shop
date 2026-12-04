import 'reflect-metadata';

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import type { PrismaService } from '../src/infra/prisma/prisma.service.js';
import { applyStockCounts, InventoryService } from '../src/modules/inventory/index.js';
import { type ImportProductRow, ProductsService } from '../src/modules/products/index.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const publishedCatalog = resolve(root, 'tools/crawler/curation/catalog.jsonl');

/** Nguon khong co so ton; moi bien the demo bat dau voi so nay. */
export const DEMO_STOCK = 20;

interface CuratedRow extends ImportProductRow {
  attributes: {
    source: { provider: string; productId: string; runId: string };
    sizes: { code: string; sortOrder: number }[];
  } & Record<string, unknown>;
}

export async function readCuratedCatalog(path = publishedCatalog): Promise<CuratedRow[]> {
  const rows = (await readFile(path, 'utf8'))
    .trim()
    .split(/\r?\n/u)
    .map((line) => JSON.parse(line) as CuratedRow);
  const ids = new Set<string>();
  const skus = new Set<string>();
  for (const row of rows) {
    const source = row.attributes?.source;
    if (
      source?.provider !== 'YODY' ||
      !/^\d+$/u.test(source.productId) ||
      row.sourceKey !== 'YODY:' + source.productId ||
      ids.has(row.sourceKey) ||
      !row.name ||
      !row.description ||
      !row.images?.length ||
      !row.variants?.length
    ) {
      throw new Error('Dòng catalog đã chọn không hợp lệ: ' + row.sourceKey);
    }
    ids.add(row.sourceKey);
    const sizes = new Set(row.attributes.sizes.map(({ code }) => code));
    for (const variant of row.variants) {
      if (!variant.sizeCode || !sizes.has(variant.sizeCode) || skus.has(variant.sku)) {
        throw new Error('SKU trùng hoặc cỡ thiếu: ' + variant.sku);
      }
      skus.add(variant.sku);
    }
  }
  return rows;
}

export async function importCuratedCatalog(
  prisma: PrismaClient,
  products: ProductsService,
  rows: CuratedRow[],
  apply: boolean,
) {
  const sizes = new Map<string, number>();
  const colors = new Map<string, { name: string; hex: string }>();
  const sourcesBySku = new Map<string, string>();
  for (const row of rows) {
    for (const { code, sortOrder } of row.attributes.sizes) {
      if (!Number.isInteger(sortOrder) || (sizes.has(code) && sizes.get(code) !== sortOrder)) {
        throw new Error('Thứ tự cỡ không nhất quán: ' + code);
      }
      sizes.set(code, sortOrder);
    }
    const colorCodes = new Set<string>();
    for (const { sku, color } of row.variants) {
      if (
        !color?.code.startsWith('yody-') ||
        !color.name ||
        !color.hex ||
        !/^#[0-9A-F]{6}$/u.test(color.hex)
      ) {
        throw new Error('Màu catalog không hợp lệ: ' + sku);
      }
      const { code, name, hex } = color;
      const previous = colors.get(code);
      if (previous && (previous.name !== name || previous.hex !== hex)) {
        throw new Error('Thông tin không nhất quán cho mã màu: ' + code);
      }
      colors.set(code, { name, hex });
      colorCodes.add(code);
      sourcesBySku.set(sku, row.attributes.source.productId);
    }
    const productColors = [...colorCodes].map((code) => colors.get(code)!);
    if (
      new Set(productColors.map(({ name }) => name)).size !== colorCodes.size ||
      new Set(productColors.map(({ hex }) => hex)).size !== colorCodes.size
    ) {
      throw new Error('Tên hoặc mã hex bị trùng trong sản phẩm: ' + row.sourceKey);
    }
  }

  const categorySlugs = [...new Set(rows.map((row) => row.categorySlug))];
  const [categories, existingVariants] = await Promise.all([
    prisma.category.findMany({
      where: { slug: { in: categorySlugs }, isActive: true, children: { none: {} } },
      select: { slug: true },
    }),
    prisma.productVariant.findMany({
      where: { sku: { in: [...sourcesBySku.keys()] } },
      select: { sku: true, product: { select: { attributes: true, isCustom: true } } },
    }),
  ]);
  if (categories.length !== categorySlugs.length) {
    const missing = categorySlugs.filter(
      (slug) => !categories.some((category) => category.slug === slug),
    );
    throw new Error('Thiếu danh mục lá đang hoạt động: ' + missing.join(', '));
  }
  for (const { sku, product } of existingVariants) {
    const attributes = product.attributes as CuratedRow['attributes'] | null;
    if (
      product.isCustom ||
      attributes?.source?.provider !== 'YODY' ||
      attributes.source.productId !== sourcesBySku.get(sku)
    ) {
      throw new Error('SKU đang thuộc sản phẩm ngoài bộ catalog đã chọn: ' + sku);
    }
  }

  const expected = {
    products: rows.length,
    active: rows.length,
    variants: sourcesBySku.size,
    images: rows.reduce((total, row) => total + row.images.length, 0),
  };
  if (!apply) return { mode: 'dry-run', expected, existingSkus: existingVariants.length };

  for (const [code, sortOrder] of sizes) {
    await prisma.size.upsert({ where: { code }, create: { code, sortOrder }, update: {} });
  }
  // The ordinary catalog import preserves existing lookup labels. Refresh the curated palette in
  // place before calling it so product, variant, and image color foreign keys stay the same.
  await prisma.$transaction(
    [...colors]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, appearance]) =>
        prisma.color.upsert({
          where: { code },
          create: { code, ...appearance },
          update: appearance,
        }),
      ),
  );
  const results = await products.importProducts(rows);
  const failed = results.filter((row) => row.status === 'failed');
  if (failed.length) throw new Error('Import có dòng lỗi: ' + JSON.stringify(failed));
  // Chi dat ton cho bien the chua tung co ton: nap lai khong xoa so da ban hay da kiem ke.
  const unstocked = await prisma.productVariant.findMany({
    where: { sku: { in: [...sourcesBySku.keys()] }, inventory: null },
    select: { sku: true },
  });
  if (unstocked.length) {
    const stocked = await applyStockCounts(
      prisma,
      unstocked.map(({ sku }) => ({ sku, quantity: DEMO_STOCK })),
    );
    if (stocked.outcome === 'REJECTED') throw new Error(stocked.errors.join('; '));
  }
  const ids = [
    ...new Set(results.flatMap((row) => (row.status === 'failed' ? [] : row.productId))),
  ];
  const [productCount, active, variants, images] = await Promise.all([
    prisma.product.count({ where: { id: { in: ids } } }),
    prisma.product.count({
      where: { id: { in: ids }, isActive: true, category: { isActive: true } },
    }),
    prisma.productVariant.count({ where: { productId: { in: ids }, isActive: true } }),
    prisma.productImage.count({ where: { productId: { in: ids } } }),
  ]);
  const persisted = { products: productCount, active, variants, images };
  if (
    productCount !== expected.products ||
    active !== expected.active ||
    variants !== expected.variants ||
    images !== expected.images
  ) {
    throw new Error('Kiểm tra sau import lệch: ' + JSON.stringify({ expected, persisted }));
  }
  const created = results.filter((row) => row.status === 'created').length;
  return {
    mode: 'apply',
    created,
    updated: results.length - created,
    stocked: unstocked.length,
    persisted,
  };
}

async function main() {
  loadEnv({ path: resolve(root, '.env'), quiet: true });
  const { values } = parseArgs({
    options: { apply: { type: 'boolean' }, 'confirm-db': { type: 'string' } },
  });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Thiếu DATABASE_URL.');
  const target = new URL(connectionString);
  const database = target.pathname.slice(1);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
    !/^fashion_shop_[a-z0-9_]+$/u.test(database)
  ) {
    throw new Error('Lệnh chỉ dùng với DB fashion_shop_* riêng trên localhost.');
  }
  if (values.apply && values['confirm-db'] !== database) {
    throw new Error('--apply yêu cầu --confirm-db trùng với tên DB local.');
  }
  const rows = await readCuratedCatalog();
  if (rows.length !== 300) throw new Error('Catalog FREYA yêu cầu đủ 300 sản phẩm.');
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(connectionString)) });
  try {
    const serviceClient = prisma as PrismaService;
    const products = new ProductsService(serviceClient, new InventoryService(serviceClient));
    const summary = await importCuratedCatalog(prisma, products, rows, values.apply ?? false);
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
