import { ascii } from './normalize-vi.js';

/**
 * Thuoc tinh tim kiem cua san pham: chat lieu, phom, dip mac, kieu dang (#101). Nguon la
 * Product.attributes da chuan hoa o buoc nap catalog (#92: materials, fit, occasions, style) va
 * cot admin nhap Product.material. Khong suy luan bang LLM. Ham thuan, khong doc DB; engine goi
 * passesAttrs/countAttrFacets, service goi toAttrs va buildAttrFacets.
 */

export const ATTR_DIMS = ['materials', 'fits', 'occasions', 'styles'] as const;
export type AttrDim = (typeof ATTR_DIMS)[number];

/** Khoa da chuan hoa (chu thuong, khong dau, gach noi) theo tung nhom. */
export type ProductAttrs = Record<AttrDim, string[]>;
export type AttrFilters = Record<AttrDim, string[]>;

export const emptyAttrFilters = (): AttrFilters => ({
  materials: [],
  fits: [],
  occasions: [],
  styles: [],
});

export const hasAttrFilters = (f: AttrFilters): boolean => ATTR_DIMS.some((d) => f[d].length > 0);

export const copyAttrFilters = (f: AttrFilters): AttrFilters => ({
  materials: [...f.materials],
  fits: [...f.fits],
  occasions: [...f.occasions],
  styles: [...f.styles],
});

/** Khoa hop le trong tham so URL, dung chung voi DTO. */
export const ATTR_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const FIT_LABELS: Record<string, string> = {
  regular: 'Regular (vừa vặn)',
  slim: 'Slim (ôm)',
  relaxed: 'Relaxed (rộng rãi)',
  oversize: 'Oversize (rộng)',
};
const OCCASION_LABELS: Record<string, string> = {
  'hang-ngay': 'Hằng ngày',
  'the-thao': 'Thể thao',
  'cong-so': 'Công sở',
  'du-lich': 'Du lịch',
};
const STYLE_LABELS: Record<string, string> = {
  thun: 'Áo thun',
  polo: 'Polo',
  'so-mi': 'Sơ mi',
  khoac: 'Áo khoác',
  jeans: 'Quần jeans',
  kaki: 'Quần kaki',
  short: 'Quần short',
  'quan-tay': 'Quần tây',
  'quan-dai': 'Quần dài',
  'ba-lo': 'Ba lô',
  mu: 'Mũ',
  'that-lung': 'Thắt lưng',
};

export const keyOf = (value: string): string =>
  ascii(value.trim())
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const capitalize = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** Ma nguon DU_LICH, "du-lich" thanh "Du lich" khi chua co nhan rieng. */
const humanize = (key: string): string => capitalize(key.replace(/-/g, ' '));

/** "95% Cotton, 5% Spandex" -> ["Cotton", "Spandex"]; bo phan tram, tach theo , ; / + va "va". */
export function splitMaterials(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/[,;/+\n]|\s+&\s+|\s+và\s+/i)
    .map((part) =>
      part
        .replace(/\d+(?:[.,]\d+)?\s*%/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((part) => part.length >= 2 && part.length <= 30 && /\p{L}/u.test(part));
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/**
 * Cot da chuan hoa (ADR-216): `products.fit` va `product_occasions`. Co thi thay cho
 * `attributes.fit`/`attributes.occasions`, vi cot da gop CRAWL, RULE va sua cua quan tri.
 */
export interface AttrColumns {
  fit: string | null;
  /** Dip dang bat; ten lay tu bang occasions. */
  occasions: ReadonlyArray<{ code: string; name: string }>;
}

export interface ExtractedAttrs {
  attrs: ProductAttrs;
  /** Nhan hien thi theo `${nhom}:${khoa}`; chat lieu giu cach viet cua nguon. */
  labels: Map<string, string>;
}

/**
 * attributes la JSON tu do: moi truong sai kieu bi bo qua, khong lam hong ca san pham. Chat lieu
 * gop cot admin nhap (Product.material) voi attributes.materials, bo trung khong phan biet hoa
 * thuong va dau.
 */
export function toAttrs(
  attributes: unknown,
  material: string | null | undefined,
  columns?: AttrColumns,
): ExtractedAttrs {
  const src =
    attributes && typeof attributes === 'object' && !Array.isArray(attributes)
      ? (attributes as Record<string, unknown>)
      : {};
  const attrs: ProductAttrs = { materials: [], fits: [], occasions: [], styles: [] };
  const labels = new Map<string, string>();
  const add = (dim: AttrDim, raw: string, label: string | null): void => {
    const key = keyOf(raw);
    if (!key || attrs[dim].includes(key)) return;
    attrs[dim].push(key);
    labels.set(`${dim}:${key}`, label ?? raw.trim());
  };

  for (const m of [
    ...splitMaterials(material),
    ...strings(src.materials).flatMap(splitMaterials),
  ]) {
    add('materials', m, capitalize(m));
  }
  if (columns) {
    if (columns.fit) add('fits', columns.fit, null);
    for (const o of columns.occasions) add('occasions', o.code, o.name);
  } else {
    if (typeof src.fit === 'string') add('fits', src.fit, null);
    for (const o of strings(src.occasions)) add('occasions', o, null);
  }
  if (typeof src.style === 'string') add('styles', src.style, null);

  for (const [dim, table] of [
    ['fits', FIT_LABELS],
    ['occasions', OCCASION_LABELS],
    ['styles', STYLE_LABELS],
  ] as const) {
    // Ten dip tu bang occasions da gan o add(); quan tri doi ten thi facet doi theo.
    if (dim === 'occasions' && columns) continue;
    for (const key of attrs[dim]) {
      labels.set(`${dim}:${key}`, table[key] ?? humanize(key));
    }
  }
  return { attrs, labels };
}

const EMPTY: ProductAttrs = { materials: [], fits: [], occasions: [], styles: [] };

/** Mot nhom la HOAC giua cac gia tri, cac nhom la VA. `skip` bo qua mot nhom de dem facet. */
export function passesAttrs(
  attrs: ProductAttrs | undefined,
  f: AttrFilters,
  skip: string | null,
): boolean {
  const own = attrs ?? EMPTY;
  return ATTR_DIMS.every(
    (dim) => dim === skip || f[dim].length === 0 || own[dim].some((k) => f[dim].includes(k)),
  );
}

export type AttrCounts = Record<AttrDim, Map<string, number>>;

/** pick(dim) tra cac san pham qua moi bo loc tru nhom `dim`, giong cach dem cac facet khac. */
export function countAttrFacets(
  pick: (skip: AttrDim) => ReadonlyArray<{ attrs?: ProductAttrs }>,
): AttrCounts {
  const out = {} as AttrCounts;
  for (const dim of ATTR_DIMS) {
    const m = new Map<string, number>();
    for (const p of pick(dim)) for (const k of p.attrs?.[dim] ?? []) m.set(k, (m.get(k) ?? 0) + 1);
    out[dim] = m;
  }
  return out;
}

export interface AttrFacetOption {
  value: string;
  label: string;
  count: number;
}
export type AttrFacets = Record<AttrDim, AttrFacetOption[]>;

/** Chi tra lua chon co san pham (hoac dang duoc chon); nhom khong co du lieu thi mang rong. */
export function buildAttrFacets(
  counts: AttrCounts,
  asked: AttrFilters,
  labels: ReadonlyMap<string, string>,
): AttrFacets {
  const out = {} as AttrFacets;
  for (const dim of ATTR_DIMS) {
    const keys = new Set([...counts[dim].keys(), ...asked[dim]]);
    out[dim] = [...keys]
      .map((value) => ({
        value,
        label: labels.get(`${dim}:${value}`) ?? humanize(value),
        count: counts[dim].get(value) ?? 0,
      }))
      .filter((o) => o.count > 0 || asked[dim].includes(o.value))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi'));
  }
  return out;
}

/** Dong chu cho van ban nhung va cho luat: "Chat lieu: Cotton. Phom: ...". Rong neu khong co du lieu. */
export function attrsText(attrs: ProductAttrs | undefined, labels: ReadonlyMap<string, string>) {
  if (!attrs) return [];
  const line = (title: string, dim: AttrDim): string => {
    const names = attrs[dim].map((k) => labels.get(`${dim}:${k}`) ?? humanize(k));
    return names.length ? `${title}: ${names.join(', ')}` : '';
  };
  return [
    line('Chất liệu', 'materials'),
    line('Phom', 'fits'),
    line('Dịp mặc', 'occasions'),
    line('Kiểu dáng', 'styles'),
  ].filter(Boolean);
}

/** Chat lieu va phom dua vao van ban cho luat khop tu ("ao cotton", "oversize"); dip mac, kieu dang da co tu dien. */
export function attrWords(
  attrs: ProductAttrs | undefined,
  labels: ReadonlyMap<string, string>,
): string {
  if (!attrs) return '';
  return (['materials', 'fits'] as const)
    .flatMap((dim) => attrs[dim].map((k) => labels.get(`${dim}:${k}`) ?? humanize(k)))
    .join(' ');
}
