import { sessionQueryKeys } from '@/core';

export interface InventoryRow {
  id: string;
  sku: string;
  productName: string;
  colorName: string;
  sizeCode: string;
  quantityOnHand: number | null;
  reservedQuantity: number;
  availableQuantity: number | null;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
export interface InventoryPage extends Page<InventoryRow> {
  asOf: string;
  threshold?: number;
}

export const INVENTORY_STOCK_FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'low_or_out', label: 'Sắp hết & hết hàng' },
  { key: 'low_stock', label: 'Sắp hết' },
  { key: 'out_of_stock', label: 'Hết hàng (0)' },
  { key: 'in_stock', label: 'Còn hàng' },
  { key: 'untracked', label: 'Chưa nhập tồn' },
] as const;
export type InventoryStockFilter = (typeof INVENTORY_STOCK_FILTERS)[number]['key'];

export const INVENTORY_SORT_OPTIONS = [
  { key: 'sku_asc', label: 'SKU (A → Z)' },
  { key: 'available_asc', label: 'Khả dụng thấp → cao' },
  { key: 'available_desc', label: 'Khả dụng cao → thấp' },
] as const;
export type InventorySortOption = (typeof INVENTORY_SORT_OPTIONS)[number]['key'];

export interface InventoryListQuery {
  page: number;
  q: string;
  stockStatus: InventoryStockFilter;
  threshold: number;
  sort: InventorySortOption;
}

export function readStockFilter(value: string | null): InventoryStockFilter {
  return INVENTORY_STOCK_FILTERS.find((item) => item.key === value)?.key ?? 'all';
}

export function readInventorySort(value: string | null): InventorySortOption {
  return INVENTORY_SORT_OPTIONS.find((item) => item.key === value)?.key ?? 'sku_asc';
}

export function readThreshold(value: string | null): number {
  if (!value || !/^[1-9]\d*$/.test(value)) return 5;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 100 ? n : 5;
}

export function buildInventoryApiPath(query: InventoryListQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(query.page));
  if (query.q.trim()) params.set('q', query.q.trim());
  if (query.stockStatus !== 'all') params.set('stockStatus', query.stockStatus);
  if (query.threshold !== 5) params.set('threshold', String(query.threshold));
  if (query.sort !== 'sku_asc') params.set('sort', query.sort);
  return `/admin/inventory?${params.toString()}`;
}

export function buildInventoryUrlParams(query: InventoryListQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set('page', String(query.page));
  if (query.q.trim()) params.set('q', query.q.trim());
  if (query.stockStatus !== 'all') params.set('stockStatus', query.stockStatus);
  if (query.threshold !== 5) params.set('threshold', String(query.threshold));
  if (query.sort !== 'sku_asc') params.set('sort', query.sort);
  return params;
}
export interface Movement {
  id: string;
  movementType: string;
  quantityDelta: number;
  reason?: string | null;
  createdAt: string;
}
export interface InventoryDetail extends InventoryRow {
  asOf: string;
  movements: Page<Movement>;
}
export interface AdjustStockPayload {
  type: 'RECEIPT' | 'ADJUSTMENT';
  quantity: number;
  reason: string;
  requestKey?: string;
}
export interface AdminLowStockItem {
  id: string;
  sku: string;
  productName: string;
  colorName: string;
  sizeCode: string;
  quantityOnHand: number;
  reservedQuantity: number;
  availableQuantity: number;
}
export interface AdminLowStockResponse {
  items: AdminLowStockItem[];
  total: number;
  threshold: number;
  asOf: string;
}
export const inventoryKeys = {
  all: (actor: string) => [...sessionQueryKeys.adminResource('inventory'), actor] as const,
  list: (
    actor: string,
    page: number,
    q = '',
    stockStatus: InventoryStockFilter = 'all',
    threshold = 5,
    sort: InventorySortOption = 'sku_asc',
  ) => [...inventoryKeys.all(actor), 'list', q, stockStatus, threshold, sort, page] as const,
  detail: (actor: string, id: string, page: number) =>
    [...inventoryKeys.all(actor), 'detail', id, page] as const,
};
export const readPage = (value: string | null) => {
  if (!value || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page <= 100000 ? page : 1;
};
export const quantity = (value: number | null) =>
  value === null ? 'Chưa có dữ liệu' : value.toLocaleString('vi-VN');
export const movementLabel = (type: string) =>
  ({ RECEIPT: 'Nhập hàng', SALE: 'Bán hàng', RETURN: 'Trả hàng', ADJUSTMENT: 'Điều chỉnh' })[
    type
  ] ?? 'Biến động khác';

/**
 * Idempotency key cho thao tác nhập/điều chỉnh kho: gắn theo actor, variant, loại, số lượng và lý do.
 * Giữ trong sessionStorage 15 phút để nếu mất phản hồi mạng hoặc đóng/mở lại hộp thì thao tác gửi lại
 * vẫn mang đúng key cũ, ngăn chặn server cộng trùng tồn kho.
 */
export function adjustStockKey(
  actorId: string,
  variantId: string,
  type: 'RECEIPT' | 'ADJUSTMENT',
  quantity: number,
  reason: string,
): string {
  const normReason = reason.trim().toLowerCase();
  const storageKey = `freya:inventory:${actorId}:${variantId}:${type}:${quantity}:${normReason}`;
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as { key: string; expires: number };
        if (saved.expires > Date.now()) return saved.key;
      }
    } catch {
      /* ignore parse error */
    }
  }
  const key = crypto.randomUUID();
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ key, expires: Date.now() + 15 * 60_000 }),
      );
    } catch {
      /* ignore storage quota/security error */
    }
  }
  return key;
}

/**
 * Xóa key khi thao tác điều chỉnh đã thành công trọn vẹn và UI đã cập nhật.
 */
export function forgetAdjustStock(
  actorId: string,
  variantId: string,
  type: 'RECEIPT' | 'ADJUSTMENT',
  quantity: number,
  reason: string,
): void {
  const normReason = reason.trim().toLowerCase();
  const storageKey = `freya:inventory:${actorId}:${variantId}:${type}:${quantity}:${normReason}`;
  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
  }
}
