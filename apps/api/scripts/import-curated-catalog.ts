import 'reflect-metadata';

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { COLORS } from '../prisma/seed/catalog.seed.js';
import { assignReferenceCharts } from '../prisma/seed/sizing.seed.js';
import { sizeSystemOf } from '../prisma/seed/sizing-data.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { SizeSystem } from '../src/generated/prisma/enums.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import type { PrismaService } from '../src/infra/prisma/prisma.service.js';
import { applyStockCounts, InventoryService } from '../src/modules/inventory/index.js';
import { AdminProductsService } from '../src/modules/products/admin-products.service.js';
import { toShopCodes } from '../src/modules/products/import/catalog-codes.js';
import { type ImportProductRow, ProductsService } from '../src/modules/products/index.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
/** Du lieu YODY khong vao Git (repo cong khai): dat tep o day hoac truyen --file. */
const defaultCatalog = resolve(root, 'tools/crawler/curation/catalog.jsonl');
/** applyStockCounts giu khoa trong mot transaction: DB o xa thi ghi tung lo nho. */
const STOCK_BATCH = 100;

/** Nguon khong co so ton; moi bien the demo bat dau voi so nay. */
export const DEMO_STOCK = 20;

export interface CuratedRow extends ImportProductRow {
  attributes: {
    source: { provider: string; productId: string; url?: string; runId: string };
    sizes: { code: string; system?: SizeSystem; sortOrder: number }[];
  } & Record<string, unknown>;
}

export async function readCuratedCatalog(path = defaultCatalog): Promise<CuratedRow[]> {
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

/** Mau chuan cua seed: ma mau nguon gop vao day (vd yody-den -> den) giu ten va hex cua shop. */
const STANDARD_COLOR_CODES = new Set<string>(COLORS.map(({ code }) => code));

export async function importCuratedCatalog(
  prisma: PrismaClient,
  products: ProductsService,
  sourceRows: CuratedRow[],
  apply: boolean,
  options: { hideOthers?: boolean } = {},
) {
  // Tep nguon giu ma YODY; doi sang ma cua shop truoc moi buoc kiem va ghi (ADR-216).
  const rows = sourceRows.map((row) => toShopCodes(row) as CuratedRow);
  const sizes = new Map<string, { sortOrder: number; system: SizeSystem }>();
  const colors = new Map<string, { name: string; hex: string }>();
  const sourcesBySku = new Map<string, string>();
  for (const row of rows) {
    for (const { code, sortOrder, system } of row.attributes.sizes) {
      // Goi y co so sanh `system` giua hai co: 28 va 33 phai cung he so eo voi 29..32 da seed.
      const expectedSystem = sizeSystemOf(code);
      if (system !== undefined && system !== expectedSystem) {
        throw new Error('Hệ cỡ không khớp mã cỡ: ' + code);
      }
      if (
        !Number.isInteger(sortOrder) ||
        (sizes.has(code) && sizes.get(code)!.sortOrder !== sortOrder)
      ) {
        throw new Error('Thứ tự cỡ không nhất quán: ' + code);
      }
      sizes.set(code, { sortOrder, system: expectedSystem });
    }
    const colorCodes = new Set<string>();
    for (const { sku, color } of row.variants) {
      if (
        !color?.code ||
        color.code === 'mac-dinh' ||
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
      where: { slug: { in: categorySlugs }, children: { none: {} }, ...visibleCategory },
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
    // Hang nap tu lan cao cu khong co `source`: cung SKU YODY la cung mon, cap nhat tai cho.
    const source = attributes?.source;
    if (
      product.isCustom ||
      (source && (source.provider !== 'YODY' || source.productId !== sourcesBySku.get(sku)))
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
  if (!apply) {
    const toHide = options.hideOthers
      ? await prisma.product.count({
          where: {
            isCustom: false,
            adminDisabled: false,
            variants: { none: { sku: { in: [...sourcesBySku.keys()] } } },
          },
        })
      : 0;
    // Mon trung SKU giu ton dang co (co the 0); bao truoc de nguoi chay biet can kiem ke.
    const soldOut = await prisma.product.count({
      where: {
        variants: {
          some: { sku: { in: [...sourcesBySku.keys()] } },
          none: { isActive: true, inventory: { quantityOnHand: { gt: 0 } } },
        },
      },
    });
    return { mode: 'dry-run', expected, existingSkus: existingVariants.length, toHide, soldOut };
  }

  for (const [code, { sortOrder, system }] of sizes) {
    // Cap nhat `system` de lan chay lai sua co da tao sai he truoc ban nay.
    await prisma.size.upsert({
      where: { code },
      create: { code, sortOrder, system },
      update: { system },
    });
  }
  // The ordinary catalog import preserves existing lookup labels. Refresh the curated palette in
  // place before calling it so product, variant, and image color foreign keys stay the same.
  // Mau chuan cua seed (den, trang, xam...) giu ten va hex cua shop: ma nguon chi gop vao.
  await prisma.$transaction(
    [...colors]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([code, appearance]) =>
        prisma.color.upsert({
          where: { code },
          create: { code, ...appearance },
          update: STANDARD_COLOR_CODES.has(code) ? {} : appearance,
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
  for (let start = 0; start < unstocked.length; start += STOCK_BATCH) {
    const batch = unstocked.slice(start, start + STOCK_BATCH);
    const stocked = await applyStockCounts(
      prisma,
      batch.map(({ sku }) => ({ sku, quantity: DEMO_STOCK })),
    );
    if (stocked.outcome === 'REJECTED') throw new Error(stocked.errors.join('; '));
  }
  const ids = [
    ...new Set(results.flatMap((row) => (row.status === 'failed' ? [] : row.productId))),
  ];
  // Bang co tham khao cho ao thun nu, quan nu, polo gan theo tung san pham, khong theo danh muc.
  await assignReferenceCharts(prisma);

  // importOne giu chinh sua cua admin (ngung ban, anh, bat/tat bien the): kiem dem theo dung hop
  // dong do, roi moi an hang cu. Lech o day la loi that, khong phai do admin.
  const skus = [...sourcesBySku.keys()];
  const owned = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, adminDisabled: true, imagesManagedByAdmin: true },
  });
  const mediaByAdmin = new Set(owned.filter((p) => p.imagesManagedByAdmin).map((p) => p.id));
  const sellable = {
    id: { in: ids },
    adminDisabled: false,
    // Admin quan ly anh va da go het anh: san pham dung la phai an.
    OR: [{ imagesManagedByAdmin: false }, { images: { some: {} } }],
    // Admin tat het bien the cung vay. Bien the khong do admin tat da kiem rieng o `variants`.
    variants: { some: { isActive: true } },
  };
  const [eligible, active, variants, images, variantsOffByAdmin] = await Promise.all([
    prisma.product.count({ where: sellable }),
    prisma.product.count({ where: { ...sellable, isActive: true, category: visibleCategory } }),
    prisma.productVariant.count({
      where: {
        sku: { in: skus },
        OR: [{ isActive: true }, { adminManagedFields: { has: 'isActive' } }],
      },
    }),
    prisma.productImage.count({
      where: { productId: { in: ids }, product: { imagesManagedByAdmin: false } },
    }),
    prisma.productVariant.count({
      where: { sku: { in: skus }, isActive: false, adminManagedFields: { has: 'isActive' } },
    }),
  ]);
  const checked = {
    ...expected,
    active: eligible,
    images: rows.reduce(
      (total, row, index) =>
        total + (mediaByAdmin.has(productIdAt(results, index)) ? 0 : row.images.length),
      0,
    ),
  };
  const persisted = { products: owned.length, active, variants, images };
  const soldOut = await prisma.product.count({
    where: {
      id: { in: ids },
      variants: { none: { isActive: true, inventory: { quantityOnHand: { gt: 0 } } } },
    },
  });
  if (
    owned.length !== checked.products ||
    active !== checked.active ||
    variants !== checked.variants ||
    images !== checked.images
  ) {
    throw new Error(
      'Kiểm tra sau import lệch: ' + JSON.stringify({ expected: checked, persisted }),
    );
  }
  const hidden = options.hideOthers ? await hideOtherImports(prisma, ids) : 0;
  const created = results.filter((row) => row.status === 'created').length;
  return {
    mode: 'apply',
    created,
    updated: results.length - created,
    stocked: unstocked.length,
    hidden,
    soldOut,
    persisted,
    keptByAdmin: {
      disabled: owned.filter((p) => p.adminDisabled).length,
      images: mediaByAdmin.size,
      variantsOff: variantsOffByAdmin,
    },
  };
}

/** Danh muc hien tren cua hang: chinh no va cha (neu co) deu dang bat, nhu storefront.ts. */
const visibleCategory = {
  isActive: true,
  OR: [{ parentId: null }, { parent: { isActive: true } }],
};

function productIdAt(
  results: Awaited<ReturnType<ProductsService['importProducts']>>,
  index: number,
) {
  const result = results[index];
  return result && result.status !== 'failed' ? result.productId : '';
}

/**
 * Ngung ban hang nap tu nguon khac bo nay, qua dung duong "Ngung ban" cua admin: khong xoa, don cu
 * van tro toi, admin bat lai duoc. San pham admin tao tay khong dong toi.
 */
async function hideOtherImports(prisma: PrismaClient, keep: string[]) {
  const admin = new AdminProductsService(prisma as PrismaService);
  const others = await prisma.product.findMany({
    where: { id: { notIn: keep }, isCustom: false, adminDisabled: false },
    select: { id: true, statusVersion: true },
  });
  for (const { id, statusVersion } of others)
    await admin.changeStatus(id, { adminDisabled: true, expectedVersion: statusVersion });
  return others.length;
}

function parseCli() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean' },
      'confirm-db': { type: 'string' },
      file: { type: 'string' },
      remote: { type: 'boolean' },
      'hide-others': { type: 'boolean' },
    },
  });
  return values;
}

/**
 * Mac dinh chi DB fashion_shop hoac fashion_shop_* tren may, tru DB kiem thu *_test (bai test tu
 * reset no). DB o xa (staging) can --remote, va ghi thi --confirm-db trung ten DB. Render chi nhan
 * ket noi ma hoa: URL khong ghi sslmode thi dung require kieu libpq.
 */
export function targetOf(connectionString: string, remote: boolean) {
  const target = new URL(connectionString);
  const database = target.pathname.slice(1);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
  if (!/^[a-z0-9_]+$/u.test(database)) throw new Error('Tên DB không hợp lệ.');
  if (
    local ? !/^fashion_shop(?:_[a-z0-9_]+)?$/u.test(database) || /_test$/u.test(database) : !remote
  ) {
    throw new Error(
      'Mặc định chỉ dùng DB fashion_shop hoặc fashion_shop_* (trừ *_test) trên localhost; DB ở xa cần --remote.',
    );
  }
  if (!local && !target.searchParams.has('sslmode')) {
    target.searchParams.set('sslmode', 'require');
    target.searchParams.set('uselibpqcompat', 'true');
  }
  return { database, local, url: target.toString() };
}

async function main() {
  // .env khong ghi de bien da dat trong phien (vd URL staging nhap bang Read-Host).
  loadEnv({ path: resolve(root, '.env'), quiet: true });
  const values = parseCli();
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Thiếu DATABASE_URL.');
  const { database, url } = targetOf(connectionString, values.remote ?? false);
  if (values.apply && values['confirm-db'] !== database) {
    throw new Error('--apply yêu cầu --confirm-db trùng với tên DB đích.');
  }
  const rows = await readCuratedCatalog(
    // npm -w chay lenh trong apps/api; duong dan tuong doi tinh tu thu muc nguoi go lenh.
    values.file ? resolve(process.env.INIT_CWD ?? process.cwd(), values.file) : undefined,
  );
  if (rows.length !== 300) throw new Error('Catalog FREYA yêu cầu đủ 300 sản phẩm.');
  const prisma = new PrismaClient({
    adapter: new PrismaPg(prismaConnection(url)),
    // San pham nhieu bien the can hon 100 truy van; DB o Singapore thi 5 giay mac dinh khong du.
    transactionOptions: { maxWait: 30_000, timeout: 120_000 },
  });
  try {
    const serviceClient = prisma as PrismaService;
    const products = new ProductsService(serviceClient, new InventoryService(serviceClient));
    const summary = await importCuratedCatalog(prisma, products, rows, values.apply ?? false, {
      hideOthers: values['hide-others'] ?? false,
    });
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
