import { apiGet, type Page, type QueryParams } from '@/core';

import type { SizeChart } from '../sizing/sizing.types.js';
import type { CatalogFacets, SearchInterpretation } from './search.api.js';

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: string;
  /** true khi cac bien the dang ban co nhieu muc gia khac nhau (hien "Tu X d"). */
  hasPriceRange?: boolean;
  listPrice: string | null;
  imageUrl: string | null;
  brandName: string | null;
  categoryName: string;
  categorySlug: string;
  /** Anh thu hai, hien khi re chuot. */
  hoverImageUrl: string | null;
  /** Ma mau (hex) cua toi da 4 ho mau; rong khi san pham khong co mau. */
  colorSwatches: string[];
  colorCount: number;
  stockStatus?: 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  /** Trung binh sao cua danh gia da duyet; 0 khi chua co. Tuy chon de du lieu mau cu van hop kieu. */
  ratingAverage?: number;
  ratingCount?: number;
  /** So hieu kieu (hien "No.059"); null khi san pham chua duoc danh so. Tuy chon nhu ratingAverage. */
  styleNumber?: number | null;
}
export interface CategoryCrumb {
  name: string;
  slug: string;
}
export interface ProductColor {
  code: string;
  name: string;
  hex: string | null;
  /**
   * Ho mau do may chu phan theo ten mau (xanh-duong, navy...), cung khoa voi bo loc `colors=`.
   * Tuy chon de du lieu mau cu van hop kieu.
   */
  family?: string;
}
export type ImageKind = 'MODEL' | 'FLAT' | 'DETAIL';
export interface ProductImage {
  url: string;
  alt: string | null;
  colorCode: string | null;
  /** Loai anh (nguoi mau, trai phang, can chi tiet); null khi chua phan loai. */
  kind?: ImageKind | null;
}
export interface ProductVariant {
  id: string;
  sku: string;
  colorCode: string;
  sizeCode: string;
  price: string;
  listPrice: string | null;
  availableQuantity?: number | null;
}
export type ProductFit = 'SLIM' | 'REGULAR' | 'RELAXED' | 'OVERSIZE';
export interface ProductOccasion {
  /** Ma dip in hoa (CONG_SO); bo loc tren duong dan dung dang kebab (cong-so). */
  code: string;
  name: string;
}
export interface ProductDetail extends Product {
  material: string | null;
  careInstructions: string | null;
  /** Dang mac; null khi du lieu chua co. Tuy chon de du lieu mau cu van hop kieu. */
  fit?: ProductFit | null;
  occasions?: ProductOccasion[];
  breadcrumb: CategoryCrumb[];
  colors: ProductColor[];
  images: ProductImage[];
  variants: ProductVariant[];
  sizeChart?: SizeChart | null;
}
export interface CategoryNode {
  id: string;
  name: string;
  slug: string;
  /** Cha bang tong san pham cua no va cac con. */
  productCount: number;
  children: CategoryNode[];
}
/** Danh muc con trong chi tiet danh muc; so mon va anh tuy chon de du lieu mau cu van hop kieu. */
export interface CategoryChild extends CategoryCrumb {
  productCount?: number;
  imageUrl?: string | null;
  imageAlt?: string | null;
}
export interface CategoryDetail {
  id: string;
  name: string;
  slug: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
  breadcrumb: CategoryCrumb[];
  children: CategoryChild[];
}
export type ProductSort =
  'featured' | 'relevance' | 'newest' | 'bestselling' | 'rating' | 'price_asc' | 'price_desc';
export type Audience = 'nam' | 'nu';
export type ListProductsParams = {
  page?: number;
  pageSize?: number;
  search?: string;
  categorySlug?: string;
  /** Nhieu danh muc cung luc (HOAC); danh muc cha keo theo con. */
  categories?: string[];
  audience?: Audience;
  colors?: string[];
  sizes?: string[];
  /** Chat lieu, phom, dip mac, kieu dang: khoa lay tu facets (HOAC trong nhom, VA giua cac nhom). */
  materials?: string[];
  fits?: string[];
  occasions?: string[];
  styles?: string[];
  minPrice?: number;
  maxPrice?: number;
  sort?: ProductSort;
  featured?: boolean;
  /** Xin so dem cho bo loc. */
  facets?: boolean;
  /** false: khong ghi cau tim vao nhat ky, danh cho the co dinh tren trang chu (khong phai khach tim). */
  log?: boolean;
};
/** Vai goi y khi cau tim chi con danh muc hay doi tuong sau khi bo cum khong khop (UC-03.2/AC19). */
export interface RelatedProducts {
  items: Product[];
  /** So san pham cua phan con lai cua cau. */
  total: number;
  /** Phan con lai cua cau, vd "áo"; rong khi phan con lai la bo loc khach tu bam. */
  query: string;
}
/** Trang san pham; interpretation va relaxed chi co khi co search, facets chi co khi xin. */
export interface ProductPage extends Page<Product> {
  interpretation?: SearchInterpretation;
  relaxed?: string[];
  /** Loai hang trong cau ma cua hang chua ban (UC-03.2/AC15); co thi items rong. */
  unavailable?: string[];
  /** Cum tu trong cau khong san pham nao khop (UC-03.2/AC19). */
  unmatched?: string[];
  /** Co thi items rong: day la goi y, khong phai ket qua. */
  related?: RelatedProducts;
  facets?: CatalogFacets;
}
export const productKeys = {
  all: ['products'] as const,
  list: (params: ListProductsParams) => [...productKeys.all, 'list', params] as const,
  detail: (slug: string) => [...productKeys.all, 'detail', slug] as const,
  related: (slug: string) => [...productKeys.all, 'related', slug] as const,
  suggest: (q: string) => [...productKeys.all, 'suggest', q] as const,
  hints: () => [...productKeys.all, 'hints'] as const,
};
export const categoryKeys = {
  all: ['categories'] as const,
  tree: () => [...categoryKeys.all, 'tree'] as const,
  detail: (slug: string) => [...categoryKeys.all, 'detail', slug] as const,
};
/** May chu nhan mang duoi dang chuoi phay: colors=den,trang. */
const toQuery = ({
  categories,
  colors,
  sizes,
  materials,
  fits,
  occasions,
  styles,
  ...rest
}: ListProductsParams): QueryParams => ({
  ...rest,
  categories: categories?.join(','),
  colors: colors?.join(','),
  sizes: sizes?.join(','),
  materials: materials?.join(','),
  fits: fits?.join(','),
  occasions: occasions?.join(','),
  styles: styles?.join(','),
});
export const listProducts = (params: ListProductsParams): Promise<ProductPage> =>
  apiGet<ProductPage>('/products', toQuery(params));
export const getProductDetail = (slug: string): Promise<ProductDetail> =>
  apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`);
export const getRelatedProducts = (slug: string, limit = 4): Promise<Product[]> =>
  apiGet<Product[]>(`/products/${encodeURIComponent(slug)}/related`, { limit });
export const getCategories = (): Promise<CategoryNode[]> => apiGet<CategoryNode[]>('/categories');
export const getCategory = (slug: string): Promise<CategoryDetail> =>
  apiGet<CategoryDetail>(`/categories/${encodeURIComponent(slug)}`);
