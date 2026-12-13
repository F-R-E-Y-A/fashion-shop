/**
 * CUA DUY NHAT cua phan he products. Phan he khac chi duoc import tu day (ESLint local/boundaries).
 * Xuat service de phan he khac DOC san pham; khong xuat controller, khong xuat gi cua Prisma.
 * Hop dong cong bo ghi o README.md cung thu muc.
 */
export type { ListProductsQuery } from './dto/list-products.query.js';
export { ProductListResponse, ProductResponse } from './dto/product.response.js';
export type { ImportProductRow, ImportRowResult, ImportVariantRow } from './import/import.types.js';
export type { LookCompanion } from './looks/looks.service.js';
export { LooksService } from './looks/looks.service.js';
export { ProductsModule } from './products.module.js';
export type {
  SuggestionCandidate,
  SuggestionContext,
  VariantForAlert,
  VariantForCart,
} from './products.service.js';
export { ProductsService } from './products.service.js';
export type { SizeChartResponse } from './sizing/sizing.dto.js';
