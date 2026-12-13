import type { AttributeSource, ProductFit } from '../../generated/prisma/enums.js';
import { lower } from './search/normalize-vi.js';

/**
 * Luat lam giau catalog (ADR-216): dang mac (`products.fit`) va dip mac (`product_occasions`) suy tu
 * du lieu that bang luat xac dinh, ghi ro nguon. Ham thuan, khong doc DB: importer, script
 * `scripts/normalize-catalog.ts` va bai kiem thu dung chung. Bang luat dong bo voi ADR-216; doi luat
 * thi sua ca hai va chay lai script (script idempotent).
 */

export const PRODUCT_FITS = [
  'SLIM',
  'REGULAR',
  'RELAXED',
  'OVERSIZE',
] as const satisfies readonly ProductFit[];
export const OCCASION_CODES = ['CONG_SO', 'HANG_NGAY', 'THE_THAO', 'DU_LICH'] as const;
export type OccasionCode = (typeof OCCASION_CODES)[number];
/** Nguon do luat sinh; ADMIN chi do quan tri ghi, khong bao gio do luat tra ve. */
export type DerivedSource = Extract<AttributeSource, 'CRAWL' | 'RULE'>;

/** Danh dau trong `products.admin_content_fields`: quan tri da sua thi luat va importer bo qua. */
export const ENRICHMENT_FIELDS = ['fit', 'occasions'] as const;
export type EnrichmentField = (typeof ENRICHMENT_FIELDS)[number];

const isFit = (value: unknown): value is ProductFit =>
  typeof value === 'string' && (PRODUCT_FITS as readonly string[]).includes(value);
const isOccasion = (value: unknown): value is OccasionCode =>
  typeof value === 'string' && (OCCASION_CODES as readonly string[]).includes(value);

/**
 * Cum tu trong TEN san pham, so khop nguyen tu, giu dau ("ôm" khac "om"). "rộng" dung mot minh
 * KHONG tinh: ten co "cổ mở rộng", "thắt lưng bản rộng" khong noi ve dang.
 */
export const FIT_NAME_RULES: ReadonlyArray<{ fit: ProductFit; phrases: readonly string[] }> = [
  { fit: 'SLIM', phrases: ['slim', 'slimfit', 'skinny', 'body fit', 'ôm'] },
  { fit: 'OVERSIZE', phrases: ['oversize', 'oversized', 'over size'] },
  {
    fit: 'RELAXED',
    phrases: [
      'baggy',
      'relax',
      'relaxed',
      'ống rộng',
      'dáng rộng',
      'phom rộng',
      'form rộng',
      'rộng rãi',
    ],
  },
  {
    fit: 'REGULAR',
    phrases: [
      'regular',
      'suông',
      'ống thẳng',
      'ống đứng',
      'dáng cơ bản',
      'phom vừa',
      'form vừa',
      'dáng vừa',
      'vừa vặn',
    ],
  },
];

/** Dip mac theo ten san pham. "tập" la tap luyen; "sưu tập" bi bo truoc khi so (NAME_STOP_PHRASES). */
export const OCCASION_NAME_RULES: ReadonlyArray<{
  code: OccasionCode;
  phrases: readonly string[];
}> = [
  {
    code: 'THE_THAO',
    phrases: [
      'thể thao',
      'tập',
      'tập luyện',
      'gym',
      'chạy',
      'chạy bộ',
      'yoga',
      'pickleball',
      'tennis',
    ],
  },
  { code: 'CONG_SO', phrases: ['công sở', 'văn phòng', 'đi làm'] },
  { code: 'DU_LICH', phrases: ['du lịch', 'dã ngoại', 'đi biển'] },
  { code: 'HANG_NGAY', phrases: ['hằng ngày', 'hàng ngày', 'thường ngày'] },
];

/** Dip mac theo kieu dang da chuan hoa (`attributes.style`): so mi, quan tay la do di lam. */
export const OCCASION_STYLE_RULES: Readonly<Record<string, OccasionCode>> = {
  'so-mi': 'CONG_SO',
  'quan-tay': 'CONG_SO',
};

const NAME_STOP_PHRASES = ['sưu tập'];
/** Phu kien (mu, that lung) khong co dang mac. */
const NO_FIT_ROOTS = new Set(['phu-kien']);

/** " tu1 tu2 " chu thuong co dau, moi ky tu khong phai chu hay so thanh mot dau cach. */
function words(text: string): string {
  let out = ` ${lower(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;
  for (const stop of NAME_STOP_PHRASES) out = out.replaceAll(` ${stop} `, ' ');
  return out;
}

const hasPhrase = (padded: string, phrase: string): boolean => padded.includes(` ${phrase} `);

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** `attributes.fit` cua crawler (REGULAR, SLIM, OVERSIZE); gia tri la thi bo qua. */
export function fitFromCrawl(attributes: unknown): ProductFit | null {
  const fit = record(attributes).fit;
  return isFit(fit) ? fit : null;
}

/** Dang theo ten; khop hai dang khac nhau la mo ho, tra null. */
export function fitFromName(name: string, rootCategorySlug?: string | null): ProductFit | null {
  if (rootCategorySlug && NO_FIT_ROOTS.has(rootCategorySlug)) return null;
  const padded = words(name);
  const matched = FIT_NAME_RULES.filter(({ phrases }) =>
    phrases.some((phrase) => hasPhrase(padded, phrase)),
  );
  return matched.length === 1 ? matched[0]!.fit : null;
}

export interface EnrichmentInput {
  name: string;
  attributes: unknown;
  /** Slug danh muc goc (ao, quan, phu-kien). */
  rootCategorySlug?: string | null;
}

/** CRAWL truoc; trong thi RULE theo ten; khong khop thi null. */
export function resolveFit(
  input: EnrichmentInput,
): { fit: ProductFit; source: DerivedSource } | null {
  const crawled = fitFromCrawl(input.attributes);
  if (crawled) return { fit: crawled, source: 'CRAWL' };
  const ruled = fitFromName(input.name, input.rootCategorySlug);
  return ruled ? { fit: ruled, source: 'RULE' } : null;
}

export function occasionsFromCrawl(attributes: unknown): OccasionCode[] {
  const raw = record(attributes).occasions;
  return Array.isArray(raw) ? [...new Set(raw.filter(isOccasion))] : [];
}

export function occasionsFromRules(input: EnrichmentInput): OccasionCode[] {
  const padded = words(input.name);
  const style = record(input.attributes).style;
  const codes = OCCASION_NAME_RULES.filter(({ phrases }) =>
    phrases.some((phrase) => hasPhrase(padded, phrase)),
  ).map(({ code }) => code);
  const byStyle = typeof style === 'string' ? OCCASION_STYLE_RULES[style] : undefined;
  if (byStyle) codes.push(byStyle);
  return [...new Set(codes)];
}

/** CRAWL giu nguyen; RULE chi them ma CRAWL chua co. Thu tu theo OCCASION_CODES cho on dinh. */
export function resolveOccasions(
  input: EnrichmentInput,
): Array<{ code: OccasionCode; source: DerivedSource }> {
  const crawled = new Set(occasionsFromCrawl(input.attributes));
  const ruled = new Set(occasionsFromRules(input));
  return OCCASION_CODES.flatMap((code): Array<{ code: OccasionCode; source: DerivedSource }> =>
    crawled.has(code)
      ? [{ code, source: 'CRAWL' }]
      : ruled.has(code)
        ? [{ code, source: 'RULE' }]
        : [],
  );
}

/** Ma dip cua bang occasions doi sang khoa loc dang URL: CONG_SO -> cong-so (khop tu dien tim kiem). */
export const occasionKey = (code: string): string => code.toLowerCase().replace(/_/g, '-');
