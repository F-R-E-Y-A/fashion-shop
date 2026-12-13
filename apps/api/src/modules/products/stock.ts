import type { InventoryService, StockStatus } from '../inventory/index.js';
import type { ProductResponse } from './dto/product.response.js';

function statusFromQuantities(
  variantIds: readonly string[],
  quantities: ReadonlyMap<string, number | null>,
): StockStatus {
  const values = variantIds.map((variantId) => quantities.get(variantId) ?? null);
  if (values.some((quantity) => quantity !== null && quantity > 0)) return 'IN_STOCK';
  if (values.length === 0 || values.some((quantity) => quantity === null)) return 'UNKNOWN';
  return 'OUT_OF_STOCK';
}

export async function withProductStock<T extends ProductResponse>(
  items: T[],
  rows: { id: string; variants: { id: string }[] }[],
  inventory: InventoryService,
  prefetchedQuantities?: ReadonlyMap<string, number | null> | null,
): Promise<T[]> {
  if (prefetchedQuantities) {
    const byId = new Map(rows.map((row) => [row.id, row.variants.map((variant) => variant.id)]));
    return items.map((item) => {
      const variantIds = byId.get(item.id);
      return {
        ...item,
        stockStatus: variantIds
          ? statusFromQuantities(variantIds, prefetchedQuantities)
          : 'UNKNOWN',
      };
    });
  }
  const statuses = await inventory.getStockStatuses(
    rows.map((row) => ({
      id: row.id,
      variantIds: row.variants.map((variant) => variant.id),
    })),
  );
  return items.map((item) => ({ ...item, stockStatus: statuses.get(item.id) ?? 'UNKNOWN' }));
}
