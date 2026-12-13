import type { ImportProductRow } from './import.types.js';

/**
 * Ma cua cua hang (ADR-216). Du lieu nguon (crawler, catalog.jsonl) giu ma YODY; luc nap va luc
 * chuan hoa doi sang ma cua shop: SKU `YODY-…` thanh `FRY-…`, ma mau `yody-<x>` thanh `<x>`.
 * Ham thuan, chay lai tren ma da doi khong doi gi (idempotent). Snapshot SKU trong don cu giu nguyen.
 */
export const SOURCE_SKU_PREFIX = 'YODY-';
export const SHOP_SKU_PREFIX = 'FRY-';
export const SOURCE_COLOR_PREFIX = 'yody-';

export function shopSku(sku: string): string {
  return sku.startsWith(SOURCE_SKU_PREFIX) && sku.length > SOURCE_SKU_PREFIX.length
    ? SHOP_SKU_PREFIX + sku.slice(SOURCE_SKU_PREFIX.length)
    : sku;
}

export function shopColorCode(code: string): string {
  return code.startsWith(SOURCE_COLOR_PREFIX) && code.length > SOURCE_COLOR_PREFIX.length
    ? code.slice(SOURCE_COLOR_PREFIX.length)
    : code;
}

export interface CodeMappers {
  sku: (sku: string) => string;
  colorCode: (code: string) => string;
}

const DEFAULT_MAPPERS: CodeMappers = { sku: shopSku, colorCode: shopColorCode };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Doi ma trong `attributes` cua catalog da bien tap: `colors[].code` va `demoPriceSkus` tro toi mau
 * va SKU cua shop. `originalValues` (gia tri goc cua nguon) va `source` giu nguyen de con nap lai.
 * Truong sai kieu giu nguyen, khong lam hong ca dong.
 */
export function shopAttributes(
  attributes: Record<string, unknown>,
  mappers: CodeMappers = DEFAULT_MAPPERS,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...attributes };
  if (Array.isArray(attributes.colors)) {
    out.colors = attributes.colors.map((color: unknown) =>
      isRecord(color) && typeof color.code === 'string'
        ? { ...color, code: mappers.colorCode(color.code) }
        : color,
    );
  }
  if (Array.isArray(attributes.demoPriceSkus)) {
    out.demoPriceSkus = attributes.demoPriceSkus.map((sku: unknown) =>
      typeof sku === 'string' ? mappers.sku(sku) : sku,
    );
  }
  return out;
}

/** Mot dong nap voi ma cua shop. Dong khong co ma nguon thi tra ban sao y het. */
export function toShopCodes(row: ImportProductRow): ImportProductRow {
  return {
    ...row,
    ...(row.attributes ? { attributes: shopAttributes(row.attributes) } : {}),
    images: row.images.map((image) =>
      image.colorCode ? { ...image, colorCode: shopColorCode(image.colorCode) } : image,
    ),
    variants: row.variants.map((variant) => ({
      ...variant,
      sku: shopSku(variant.sku),
      ...(variant.color
        ? { color: { ...variant.color, code: shopColorCode(variant.color.code) } }
        : {}),
    })),
  };
}
