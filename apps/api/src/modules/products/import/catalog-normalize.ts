import type { AttributeSource, ProductFit } from '../../../generated/prisma/enums.js';
import { resolveFit, resolveOccasions } from '../enrichment.js';
import { shopAttributes, shopColorCode, shopSku } from './catalog-codes.js';

/**
 * Ke hoach chuan hoa catalog da nap (ADR-216), ham thuan tren mot anh chup DB:
 * scripts/normalize-catalog.ts doc anh chup, goi `planNormalization`, in thong ke, roi ghi trong
 * mot giao dich. Chay lai tren DB da chuan hoa cho ke hoach rong (idempotent).
 */

export interface SnapshotProduct {
  id: string;
  name: string;
  attributes: unknown;
  createdAt: Date;
  styleNumber: number | null;
  fit: ProductFit | null;
  fitSource: AttributeSource | null;
  adminContentFields: string[];
  rootCategorySlug: string | null;
  occasions: Array<{ code: string; source: AttributeSource }>;
}

export interface CatalogSnapshot {
  products: SnapshotProduct[];
  colors: Array<{ id: string; code: string }>;
  variants: Array<{ id: string; productId: string; colorId: string; sizeId: string; sku: string }>;
  images: Array<{ id: string; productId: string; colorId: string | null }>;
  lookItems: Array<{ id: string; productId: string; colorId: string | null }>;
}

export interface ColorMerge {
  fromId: string;
  fromCode: string;
  toId: string;
  toCode: string;
  /** San pham chuyen bien the, anh, mon phoi sang mau dich. */
  productIds: string[];
  /** Het tham chieu thi xoa mau nguon; con san pham xung dot thi giu. */
  deleteSource: boolean;
}

export interface NormalizePlan {
  skuRenames: Array<{ variantId: string; from: string; to: string }>;
  skuConflicts: Array<{ variantId: string; sku: string; target: string }>;
  colorRenames: Array<{ colorId: string; from: string; to: string }>;
  colorMerges: ColorMerge[];
  /** San pham giu ma yody- vi gop se trung (san pham, mau, co). */
  colorConflicts: Array<{ productId: string; colorCode: string; targetCode: string }>;
  attributes: Array<{ productId: string; attributes: Record<string, unknown> }>;
  styleNumbers: Array<{ productId: string; styleNumber: number }>;
  fits: Array<{ productId: string; fit: ProductFit | null; fitSource: AttributeSource | null }>;
  occasions: Array<{
    productId: string;
    desired: Array<{ code: string; source: AttributeSource }>;
  }>;
}

const isSourceColor = (code: string): boolean => shopColorCode(code) !== code;

const sameOccasions = (
  a: ReadonlyArray<{ code: string; source: string }>,
  b: ReadonlyArray<{ code: string; source: string }>,
): boolean =>
  a.length === b.length &&
  a.every((x) => b.some((y) => y.code === x.code && y.source === x.source));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function planSkus(snapshot: CatalogSnapshot) {
  const taken = new Set(snapshot.variants.map(({ sku }) => sku));
  const renames: NormalizePlan['skuRenames'] = [];
  const conflicts: NormalizePlan['skuConflicts'] = [];
  for (const variant of snapshot.variants) {
    const target = shopSku(variant.sku);
    if (target === variant.sku) continue;
    if (taken.has(target)) {
      conflicts.push({ variantId: variant.id, sku: variant.sku, target });
      continue;
    }
    taken.delete(variant.sku);
    taken.add(target);
    renames.push({ variantId: variant.id, from: variant.sku, to: target });
  }
  return { renames, conflicts };
}

function planColors(snapshot: CatalogSnapshot) {
  const byCode = new Map(snapshot.colors.map((color) => [color.code, color]));
  const occupied = new Set(snapshot.variants.map((v) => `${v.productId}:${v.colorId}:${v.sizeId}`));
  const renames: NormalizePlan['colorRenames'] = [];
  const merges: ColorMerge[] = [];
  const conflicts: NormalizePlan['colorConflicts'] = [];

  const sources = snapshot.colors
    .filter(({ code }) => isSourceColor(code))
    .sort((a, b) => a.code.localeCompare(b.code));
  for (const source of sources) {
    const targetCode = shopColorCode(source.code);
    const target = byCode.get(targetCode);
    if (!target) {
      renames.push({ colorId: source.id, from: source.code, to: targetCode });
      continue;
    }
    const productIds = new Set(
      [...snapshot.variants, ...snapshot.images, ...snapshot.lookItems]
        .filter((row) => row.colorId === source.id)
        .map((row) => row.productId),
    );
    const moved: string[] = [];
    for (const productId of [...productIds].sort()) {
      const own = snapshot.variants.filter(
        (v) => v.productId === productId && v.colorId === source.id,
      );
      // Gop ca san pham hoac khong gop: mot bien the trung (san pham, mau dich, co) thi giu ma cu.
      if (own.some((v) => occupied.has(`${productId}:${target.id}:${v.sizeId}`))) {
        conflicts.push({ productId, colorCode: source.code, targetCode });
        continue;
      }
      for (const v of own) {
        occupied.delete(`${productId}:${source.id}:${v.sizeId}`);
        occupied.add(`${productId}:${target.id}:${v.sizeId}`);
      }
      moved.push(productId);
    }
    merges.push({
      fromId: source.id,
      fromCode: source.code,
      toId: target.id,
      toCode: target.code,
      productIds: moved,
      deleteSource: moved.length === productIds.size,
    });
  }
  return { renames, merges, conflicts };
}

/** Tinh ke hoach; khong ghi gi. */
export function planNormalization(snapshot: CatalogSnapshot): NormalizePlan {
  const skus = planSkus(snapshot);
  const colors = planColors(snapshot);
  // Ma xung dot giu nguyen ca trong attributes, de attributes van tro dung SKU, mau dang dung.
  const keptSkus = new Set(skus.conflicts.map((c) => c.sku));
  const keptColors = new Set(colors.conflicts.map((c) => `${c.productId}:${c.colorCode}`));

  const attributes: NormalizePlan['attributes'] = [];
  const fits: NormalizePlan['fits'] = [];
  const occasions: NormalizePlan['occasions'] = [];
  for (const product of snapshot.products) {
    if (isRecord(product.attributes)) {
      const next = shopAttributes(product.attributes, {
        sku: (sku) => (keptSkus.has(sku) ? sku : shopSku(sku)),
        colorCode: (code) => (keptColors.has(`${product.id}:${code}`) ? code : shopColorCode(code)),
      });
      if (JSON.stringify(next) !== JSON.stringify(product.attributes)) {
        attributes.push({ productId: product.id, attributes: next });
      }
    }

    const input = {
      name: product.name,
      attributes: product.attributes,
      rootCategorySlug: product.rootCategorySlug,
    };
    const fitByAdmin = product.adminContentFields.includes('fit') || product.fitSource === 'ADMIN';
    if (!fitByAdmin) {
      const resolved = resolveFit(input);
      const fit = resolved?.fit ?? null;
      const fitSource = resolved?.source ?? null;
      if (fit !== product.fit || fitSource !== product.fitSource) {
        fits.push({ productId: product.id, fit, fitSource });
      }
    }

    const occasionsByAdmin =
      product.adminContentFields.includes('occasions') ||
      product.occasions.some(({ source }) => source === 'ADMIN');
    if (!occasionsByAdmin) {
      const desired = resolveOccasions(input);
      if (!sameOccasions(desired, product.occasions)) {
        occasions.push({ productId: product.id, desired });
      }
    }
  }

  let next = Math.max(0, ...snapshot.products.map((p) => p.styleNumber ?? 0));
  const styleNumbers = snapshot.products
    .filter((p) => p.styleNumber === null)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
    .map((p) => ({ productId: p.id, styleNumber: (next += 1) }));

  return {
    skuRenames: skus.renames,
    skuConflicts: skus.conflicts,
    colorRenames: colors.renames,
    colorMerges: colors.merges,
    colorConflicts: colors.conflicts,
    attributes,
    styleNumbers,
    fits,
    occasions,
  };
}

/** Anh chup sau khi ap ke hoach: dung de in so "sau" o che do chay thu va doi chieu khi ghi. */
export function applyPlan(snapshot: CatalogSnapshot, plan: NormalizePlan): CatalogSnapshot {
  const skuTo = new Map(plan.skuRenames.map((r) => [r.variantId, r.to]));
  const renameTo = new Map(plan.colorRenames.map((r) => [r.colorId, r.to]));
  const moveTo = new Map<string, string>();
  for (const merge of plan.colorMerges) {
    for (const productId of merge.productIds)
      moveTo.set(`${productId}:${merge.fromId}`, merge.toId);
  }
  const deleted = new Set(plan.colorMerges.filter((m) => m.deleteSource).map((m) => m.fromId));
  const recolor = <T extends { productId: string; colorId: string | null }>(row: T): T =>
    row.colorId
      ? { ...row, colorId: moveTo.get(`${row.productId}:${row.colorId}`) ?? row.colorId }
      : row;
  const byProduct = <T extends { productId: string }>(list: T[]) =>
    new Map(list.map((item) => [item.productId, item]));
  const attrs = byProduct(plan.attributes);
  const fits = byProduct(plan.fits);
  const occ = byProduct(plan.occasions);
  const numbers = byProduct(plan.styleNumbers);
  return {
    products: snapshot.products.map((p) => ({
      ...p,
      attributes: attrs.get(p.id)?.attributes ?? p.attributes,
      fit: fits.has(p.id) ? fits.get(p.id)!.fit : p.fit,
      fitSource: fits.has(p.id) ? fits.get(p.id)!.fitSource : p.fitSource,
      occasions: occ.get(p.id)?.desired ?? p.occasions,
      styleNumber: numbers.get(p.id)?.styleNumber ?? p.styleNumber,
    })),
    colors: snapshot.colors
      .filter((c) => !deleted.has(c.id))
      .map((c) => ({ ...c, code: renameTo.get(c.id) ?? c.code })),
    variants: snapshot.variants.map((v) => recolor({ ...v, sku: skuTo.get(v.id) ?? v.sku })),
    images: snapshot.images.map(recolor),
    lookItems: snapshot.lookItems.map(recolor),
  };
}

export interface CatalogStats {
  products: number;
  variants: number;
  sourceSkus: number;
  colors: number;
  sourceColors: number;
  styleNumberMissing: number;
  fitBySource: Record<AttributeSource | 'NONE', number>;
  fitByValue: Record<ProductFit | 'NONE', number>;
  occasionRowsBySource: Record<AttributeSource, number>;
  occasionRowsByCode: Record<string, number>;
  productsWithOccasions: number;
}

export function summarize(snapshot: CatalogSnapshot): CatalogStats {
  const fitBySource: CatalogStats['fitBySource'] = { CRAWL: 0, RULE: 0, ADMIN: 0, NONE: 0 };
  const fitByValue: CatalogStats['fitByValue'] = {
    SLIM: 0,
    REGULAR: 0,
    RELAXED: 0,
    OVERSIZE: 0,
    NONE: 0,
  };
  const occasionRowsBySource: CatalogStats['occasionRowsBySource'] = {
    CRAWL: 0,
    RULE: 0,
    ADMIN: 0,
  };
  const occasionRowsByCode: Record<string, number> = {};
  for (const p of snapshot.products) {
    fitBySource[p.fitSource ?? 'NONE'] += 1;
    fitByValue[p.fit ?? 'NONE'] += 1;
    for (const o of p.occasions) {
      occasionRowsBySource[o.source] += 1;
      occasionRowsByCode[o.code] = (occasionRowsByCode[o.code] ?? 0) + 1;
    }
  }
  return {
    products: snapshot.products.length,
    variants: snapshot.variants.length,
    sourceSkus: snapshot.variants.filter((v) => shopSku(v.sku) !== v.sku).length,
    colors: snapshot.colors.length,
    sourceColors: snapshot.colors.filter((c) => isSourceColor(c.code)).length,
    styleNumberMissing: snapshot.products.filter((p) => p.styleNumber === null).length,
    fitBySource,
    fitByValue,
    occasionRowsBySource,
    occasionRowsByCode,
    productsWithOccasions: snapshot.products.filter((p) => p.occasions.length > 0).length,
  };
}
