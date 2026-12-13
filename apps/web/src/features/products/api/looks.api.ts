import { useQuery } from '@tanstack/react-query';

import { apiGet } from '@/core';

import type { Product, ProductOccasion } from './products.api.js';

/** Doi tuong cua bo phoi; cot DB co CHECK (nam, nu, unisex) nhu san pham. */
export type LookAudience = 'nam' | 'nu' | 'unisex';

export interface LookItem {
  /** Cung hinh dang the cua GET /products; co mau goi y thi anh chinh la anh mau do. */
  product: Product;
  /** Mau goi y trong bo; trang chi tiet mo san mau nay qua `?color=`. */
  colorCode: string | null;
  sortOrder: number;
  /** false khi mon (hoac mau goi y) het hang: mon van hien de bo khong hut, giao dien gan co. */
  available: boolean;
}

/** Mot bo phoi cong khai (ADR-217): chi bo dang bat va moi mon con ban tren cua hang. */
export interface Look {
  id: string;
  slug: string;
  /** Vd "Cong so · Nu 01"; bo do luat ghep dat ten bang dip + doi tuong, khong co cau chuyen. */
  title: string;
  /** Loi quan tri viet; null thi giao dien khong hien gi thay vao. */
  note: string | null;
  audience: LookAudience | null;
  occasion: ProductOccasion | null;
  /** Anh bia quan tri dat; khong co thi may chu lay anh mon dau tien. */
  coverImageUrl: string | null;
  items: LookItem[];
}

export const lookKeys = {
  all: ['looks'] as const,
  forProduct: (slug: string, limit: number) => [...lookKeys.all, 'product', slug, limit] as const,
};

export const getProductLooks = (slug: string, limit: number): Promise<Look[]> =>
  apiGet<Look[]>(`/products/${encodeURIComponent(slug)}/looks`, { limit });

/** Bo phoi chua san pham dang xem (khoi "Goi y phoi do" cua trang chi tiet). */
export function useProductLooks(slug: string, limit = 2) {
  return useQuery({
    queryKey: lookKeys.forProduct(slug, limit),
    queryFn: () => getProductLooks(slug, limit),
    enabled: Boolean(slug),
    staleTime: 60_000,
  });
}
