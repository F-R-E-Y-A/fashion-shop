import type { ProductFit } from '../../generated/prisma/enums.js';
import { ENRICHMENT_FIELDS } from './enrichment.js';

export const CONTENT_FIELDS = ['name', 'description', 'material', 'careInstructions'] as const;
export type ContentField = (typeof CONTENT_FIELDS)[number];
/** Moi danh dau co the nam trong admin_content_fields: noi dung chu va dang/dip mac (ADR-216). */
export const ADMIN_CONTENT_FIELDS = [...CONTENT_FIELDS, ...ENRICHMENT_FIELDS] as const;
export interface ProductContent {
  name: string;
  description: string | null;
  material: string | null;
  careInstructions: string | null;
}
export interface ProtectedContent extends ProductContent {
  adminContentFields: string[];
}

export interface ContentChangeInput extends ProductContent {
  /** undefined: giu nguyen; null: quan tri xoa dang (luat khong dien lai). */
  fit?: ProductFit | null;
  /** Service da so tap dip voi hien trang; true thi danh dau `occasions`. */
  occasionsChanged?: boolean;
}

/**
 * Chi danh dau truong THAT SU doi: form gui lai dang/dip cu (RULE/CRAWL) khi chi sua ten thi khong
 * khoa chung lai thanh ADMIN. Danh dau cu giu nguyen, ke ca `fit`, `occasions`.
 */
export function adminContentChange(
  before: ProtectedContent & { fit?: ProductFit | null },
  input: ContentChangeInput,
) {
  const changed: string[] = CONTENT_FIELDS.filter((field) => before[field] !== input[field]);
  const fitChanged = input.fit !== undefined && input.fit !== (before.fit ?? null);
  if (fitChanged) changed.push('fit');
  if (input.occasionsChanged) changed.push('occasions');
  if (!changed.length) return null;
  return {
    name: input.name,
    description: input.description,
    material: input.material,
    careInstructions: input.careInstructions,
    ...(fitChanged
      ? { fit: input.fit ?? null, fitSource: input.fit ? ('ADMIN' as const) : null }
      : {}),
    adminContentFields: ADMIN_CONTENT_FIELDS.filter(
      (field) => before.adminContentFields.includes(field) || changed.includes(field),
    ),
    contentVersion: { increment: 1 },
  };
}

/** Doc noi dung sau khoa; null duoc bao ve nhu chuoi, khong co nghia la bo qua. */
export function importedContent(before: ProtectedContent, source: ProductContent) {
  const effective = {
    name: before.adminContentFields.includes('name') ? before.name : source.name,
    description: before.adminContentFields.includes('description')
      ? before.description
      : source.description,
    material: before.adminContentFields.includes('material') ? before.material : source.material,
    careInstructions: before.adminContentFields.includes('careInstructions')
      ? before.careInstructions
      : source.careInstructions,
  };
  return {
    ...effective,
    ...(CONTENT_FIELDS.some((field) => effective[field] !== before[field])
      ? { contentVersion: { increment: 1 } }
      : {}),
  };
}
