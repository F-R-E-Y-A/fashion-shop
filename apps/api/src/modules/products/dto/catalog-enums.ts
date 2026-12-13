/**
 * Khai lai enum lam giau catalog (ADR-216): DTO khong doc Prisma (luat ranh gioi);
 * catalog-enums.spec.ts doi chieu voi enum Prisma.
 */
export const PRODUCT_FIT_VALUES = ['SLIM', 'REGULAR', 'RELAXED', 'OVERSIZE'] as const;
export type ProductFitValue = (typeof PRODUCT_FIT_VALUES)[number];

export const IMAGE_KIND_VALUES = ['MODEL', 'FLAT', 'DETAIL'] as const;
export type ImageKindValue = (typeof IMAGE_KIND_VALUES)[number];

export const ATTRIBUTE_SOURCE_VALUES = ['CRAWL', 'RULE', 'ADMIN'] as const;
export type AttributeSourceValue = (typeof ATTRIBUTE_SOURCE_VALUES)[number];
