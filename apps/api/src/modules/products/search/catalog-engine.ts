import type { Audience } from './audience.js';
import { BM25F_PARAMS, type Bm25fParams } from './bm25f.js';
import { type ColorFamily, colorFamily } from './color-family.js';
import { DEFAULT_DICTIONARY, type DictEntry } from './dictionary.js';
import { ascii, lower } from './normalize-vi.js';
import {
  type IntentAudience,
  parseQuery,
  type SearchIntent,
  type TermGroup,
} from './parse-query.js';
import { PRICE_BUCKETS } from './price-buckets.js';
import {
  type AttrCounts,
  type AttrDim,
  type AttrFilters,
  copyAttrFilters,
  countAttrFacets,
  emptyAttrFilters,
  hasAttrFilters,
  passesAttrs,
  type ProductAttrs,
} from './product-attributes.js';
import { type IndexDoc, InvertedIndex, type SearchIndex } from './search-index.js';
import { buildLexicon, type Lexicon } from './typo-correction.js';
import { unavailableItems } from './unavailable-items.js';

/**
 * Bo may loc va xep hang tren danh sach san pham da nap vao bo nho. Ham thuan, khong doc DB:
 * CatalogSearchService nap hang, engine loc, xep, dem facet. Khop tu qua chi muc nguoc va cham diem
 * BM25F (ADR-245, search-index.ts, bm25f.ts); loc va dem facet van quet danh sach trong tien trinh.
 * Nguong nang cap ghi o ADR-019 va ADR-245.
 */

/** Bien the dang ban cua san pham, giu cap (ho mau, co, ton) de loc khong cheo bien the (BUG-030). */
export interface CatalogVariant {
  id: string;
  colorFamily: ColorFamily | null;
  size: string;
  /** true khi con ton hoac chua theo doi ton; false khi availableQuantity === 0. */
  inStock: boolean;
}

/** Mot san pham hien thi duoc, da rut gon de tim kiem. */
export interface CatalogRow {
  id: string;
  name: string;
  /** products.price_from. */
  price: number;
  cat: string;
  catName: string;
  root: string;
  rootName: string;
  audience: Audience | null;
  /** Ten mau nguon cua cac bien the dang ban. */
  colors: string[];
  colorFamilies?: ColorFamily[];
  /** Chat lieu, phom, dip mac, kieu dang (product-attributes.ts). */
  attrs?: ProductAttrs;
  /** Dong chu cho van ban nhung (product-attributes.ts); khong dung de loc. */
  attrText?: string[];
  /** Chat lieu va phom, dua vao van ban cho luat khop tu. */
  attrWords?: string;
  /** Ma co cua cac bien the dang ban. */
  sizes: string[];
  /** Danh sach bien the theo tung to hop mau x co x ton kho (BUG-030 / ND-14). */
  variants?: CatalogVariant[];
  /** Tong so luong ban rong (SALE - RETURN) de sap xep ban chay nhat. */
  soldCount?: number;
  /** Diem danh gia trung binh va so luot danh gia da duyet. */
  ratingAverage?: number;
  ratingCount?: number;
  featured: boolean;
  description: string | null;
}

export interface PreparedProduct extends CatalogRow {
  /** Thu tu nap (created_at giam dan roi id): dung de xep "moi nhat" va lam chuan khi hoa. */
  i: number;
  families: ColorFamily[];
  // Ten va van ban da chuan hoa, chen dau cach hai dau de khop nguyen tu bang includes(" tu"):
  // ten de dua san pham co ten mau len truoc (AC17), van ban de dung tu vung sua go sai.
  nameLow: string;
  nameAsc: string;
  textLow: string;
}

export function prepareProducts(rows: readonly CatalogRow[]): PreparedProduct[] {
  const pad = (s: string): string => ` ${s} `;
  return rows.map((row, i) => {
    const name = row.name.normalize('NFC');
    const audienceWord = row.audience === 'nu' ? 'nữ' : row.audience === 'nam' ? 'nam' : '';
    const text = [
      name,
      row.catName,
      row.rootName,
      audienceWord,
      row.colors.join(' '),
      row.attrWords ?? '',
      row.description ?? '',
    ].join(' ');
    return {
      ...row,
      i,
      name,
      families: [...new Set(row.colorFamilies ?? row.colors.map((name) => colorFamily(name)))],
      nameLow: pad(lower(name).replace(/[^\p{L}\p{N}]/gu, ' ')),
      nameAsc: pad(ascii(name).replace(/[^a-z0-9]/g, ' ')),
      textLow: pad(lower(text).replace(/[^\p{L}\p{N}]+/gu, ' ')),
    };
  });
}

/** Bon truong cua chi muc: ten, danh muc, thuoc tinh (doi tuong, mau, chat lieu, phom), mo ta. */
export function indexDocOf(row: CatalogRow): IndexDoc {
  const audienceWord = row.audience === 'nu' ? 'nữ' : row.audience === 'nam' ? 'nam' : '';
  return {
    id: row.id,
    fields: {
      name: row.name,
      category: `${row.catName} ${row.rootName}`,
      attrs: [audienceWord, row.colors.join(' '), row.attrWords ?? ''].join(' '),
      description: row.description ?? '',
    },
  };
}

// Chi muc dung lai theo mang san pham, nhu tu vung sua go sai. Service giu mot chi muc rieng, cap
// nhat tung phan khi catalog nap lai, va truyen vao `search` qua `options.index`.
const INDEXES = new WeakMap<readonly PreparedProduct[], SearchIndex>();
export function indexFor(products: readonly PreparedProduct[]): SearchIndex {
  let index = INDEXES.get(products);
  if (!index) {
    index = new InvertedIndex();
    index.sync(products.map(indexDocOf));
    INDEXES.set(products, index);
  }
  return index;
}

export interface EngineFilters {
  /** Slug danh muc; danh muc cha keo theo cac con. */
  categories: string[];
  /** Ho mau. */
  colors: string[];
  sizes: string[];
  audience: IntentAudience | null;
  minPrice: number | null;
  maxPrice: number | null;
  featured: boolean;
  /** Chat lieu, phom, dip mac, kieu dang: HOAC trong nhom, VA giua cac nhom. */
  attrs: AttrFilters;
}

export const emptyFilters = (): EngineFilters => ({
  categories: [],
  colors: [],
  sizes: [],
  audience: null,
  minPrice: null,
  maxPrice: null,
  featured: false,
  attrs: emptyAttrFilters(),
});

const uniq = <T>(a: T[]): T[] => [...new Set(a)];

type Skip = 'category' | 'audience' | 'color' | 'size' | 'price' | AttrDim | null;

function matchesColorAndSize(p: PreparedProduct, f: EngineFilters, skip: Skip): boolean {
  const wantColor = skip !== 'color' && f.colors.length > 0;
  const wantSize = skip !== 'size' && f.sizes.length > 0;
  if (!wantColor && !wantSize) return true;

  if (p.variants) {
    if (wantColor && wantSize) {
      return p.variants.some(
        (v) =>
          v.inStock &&
          v.colorFamily !== null &&
          f.colors.includes(v.colorFamily) &&
          f.sizes.includes(v.size),
      );
    }
    if (wantSize) {
      return p.variants.some((v) => v.inStock && f.sizes.includes(v.size));
    }
    return p.variants.some((v) => v.colorFamily !== null && f.colors.includes(v.colorFamily));
  }

  if (wantColor && !p.families.some((c) => f.colors.includes(c))) return false;
  if (wantSize && !p.sizes.some((s) => f.sizes.includes(s))) return false;
  return true;
}

function passes(p: PreparedProduct, f: EngineFilters, skip: Skip): boolean {
  if (f.featured && !p.featured) return false;
  if (
    skip !== 'category' &&
    f.categories.length &&
    !f.categories.some((c) => p.cat === c || p.root === c)
  ) {
    return false;
  }
  if (skip !== 'audience' && f.audience && p.audience !== f.audience) return false;
  if (!matchesColorAndSize(p, f, skip)) return false;
  if (!passesAttrs(p.attrs, f.attrs, skip)) return false;
  if (skip !== 'price') {
    if (f.minPrice !== null && p.price < f.minPrice) return false;
    if (f.maxPrice !== null && p.price > f.maxPrice) return false;
  }
  return true;
}

const NAME_AND_CATEGORY = ['name', 'category'] as const;

interface Scoring {
  index: SearchIndex;
  params: Bm25fParams;
}

/**
 * Moi nhom la HOAC giua cac tu, cac nhom la VA (cong diem). Diem null = khong qua nhom nao do. Diem
 * moi nhom la BM25F tren chi muc, ca nhom tinh nhu mot tu (ADR-245).
 */
function scoreAll(
  products: PreparedProduct[],
  groups: TermGroup[],
  { index, params }: Scoring,
): Array<number | null> {
  const perGroup = groups.map((g) => {
    if (g.kind !== 'occasion') return index.scoreTerms(g.terms, params);
    // Dip trong cau ("do cong so") khop thang dip da gan cho san pham (product_occasions, ADR-216),
    // ke ca khi ten va mo ta khong chua tu nao cua nhom: nhan la mot truong ao cua BM25F. Ca nhom
    // nhan occasionScale de y dip khong lan at loai hang trong cau.
    const ids = new Set(
      products.filter((p) => p.attrs?.occasions.includes(g.value)).map((p) => p.id),
    );
    const scored = index.scoreTerms(g.terms, params, { ids, tf: params.occasionTag });
    return new Map([...scored].map(([id, s]) => [id, s * params.occasionScale]));
  });
  return products.map((p) => {
    let s = 0;
    for (const best of perGroup) {
      const g = best.get(p.id);
      if (!g) return null;
      s += g;
    }
    return s + (p.featured ? params.featuredBonus : 0);
  });
}

export interface FacetCounts {
  audience: Map<string, number>;
  /** Ca danh muc con lan danh muc cha. */
  category: Map<string, number>;
  color: Map<string, number>;
  size: Map<string, number>;
  /** Theo id cua PRICE_BUCKETS. */
  price: Map<string, number>;
  /** Chat lieu, phom, dip mac, kieu dang. */
  attrs: AttrCounts;
}

function countFacets(
  products: PreparedProduct[],
  f: EngineFilters,
  scores: Array<number | null>,
  extra: ReadonlySet<string> = new Set(),
): FacetCounts {
  // Moi nhom dem tren cac san pham qua MOI bo loc TRU nhom do, de khach thay "chon them cai nay se con bao nhieu".
  // San pham do phan ngu nghia them vao (extra) khong khop tu nao nhung van tinh, de facet khop danh sach.
  const pick = (skip: Skip): PreparedProduct[] =>
    products.filter((p, i) => (scores[i] !== null || extra.has(p.id)) && passes(p, f, skip));
  const count = (list: PreparedProduct[], keys: (p: PreparedProduct) => string[]) => {
    const m = new Map<string, number>();
    for (const p of list) for (const k of keys(p)) m.set(k, (m.get(k) ?? 0) + 1);
    return m;
  };
  return {
    audience: count(pick('audience'), (p) => (p.audience ? [p.audience] : [])),
    category: count(pick('category'), (p) => uniq([p.cat, p.root])),
    color: count(pick('color'), (p) => {
      if (p.variants && f.sizes.length > 0) {
        return uniq(
          p.variants
            .filter((v) => v.inStock && f.sizes.includes(v.size) && v.colorFamily !== null)
            .map((v) => v.colorFamily as string),
        );
      }
      return p.families;
    }),
    size: count(pick('size'), (p) => {
      if (p.variants) {
        return uniq(
          p.variants
            .filter(
              (v) =>
                v.inStock &&
                (f.colors.length === 0 ||
                  (v.colorFamily !== null && f.colors.includes(v.colorFamily))),
            )
            .map((v) => v.size),
        );
      }
      return p.sizes;
    }),
    price: count(pick('price'), (p) =>
      PRICE_BUCKETS.filter(
        (b) => (b.min === null || p.price >= b.min) && (b.max === null || p.price <= b.max),
      ).map((b) => b.id),
    ),
    attrs: countAttrFacets(pick),
  };
}

export type SortKey =
  'featured' | 'relevance' | 'newest' | 'price_asc' | 'price_desc' | 'bestselling' | 'rating';

interface Hit {
  p: PreparedProduct;
  s: number;
}

// Diem danh gia co trong so Bayesian (m = 5, prior = 3.5) de tranh san pham 1 danh gia 5 sao
// xep tren san pham co hang tram danh gia 4.8 sao; san pham chua co danh gia (count = 0) dung cuoi.
const RATING_PRIOR_COUNT = 5;
const RATING_PRIOR_MEAN = 3.5;

function weightedRating(p: PreparedProduct): number {
  const count = p.ratingCount ?? 0;
  if (count <= 0) return 0;
  const average = p.ratingAverage ?? 0;
  return (count * average + RATING_PRIOR_COUNT * RATING_PRIOR_MEAN) / (count + RATING_PRIOR_COUNT);
}

// Sap theo gia thi hoa theo thu tu nap (khong theo diem) de khop duong liet ke cu.
const SORTS: Record<Exclude<SortKey, 'featured'>, (a: Hit, b: Hit) => number> = {
  relevance: (a, b) => b.s - a.s || a.p.i - b.p.i,
  newest: (a, b) => a.p.i - b.p.i,
  price_asc: (a, b) => a.p.price - b.p.price || a.p.i - b.p.i,
  price_desc: (a, b) => b.p.price - a.p.price || a.p.i - b.p.i,
  bestselling: (a, b) =>
    (b.p.soldCount ?? 0) - (a.p.soldCount ?? 0) ||
    Number(b.p.featured) - Number(a.p.featured) ||
    a.p.i - b.p.i,
  rating: (a, b) =>
    weightedRating(b.p) - weightedRating(a.p) ||
    (b.p.ratingCount ?? 0) - (a.p.ratingCount ?? 0) ||
    a.p.i - b.p.i,
};

export interface SearchState {
  q?: string;
  filters?: Partial<EngineFilters>;
  sort?: SortKey | null;
  /** Hat giong xao cua "featured"; mac dinh la ngay UTC hom nay. */
  seed?: string;
}

/** FNV-1a 32 bit: bam re, on dinh giua cac lan chay, du de xao thu tu. */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Trong mot danh muc con: noi bat, ban chay, moi nhat. */
const WITHIN_CATEGORY = (a: Hit, b: Hit) =>
  Number(b.p.featured) - Number(a.p.featured) ||
  (b.p.soldCount ?? 0) - (a.p.soldCount ?? 0) ||
  a.p.i - b.p.i;

/**
 * Thu tu "De xuat" (ADR-228): xep tung danh muc con theo WITHIN_CATEGORY, roi lay luan phien moi
 * danh muc mot mon. Cac mon cung vong xao bang bam(id + seed): doi moi ngay nhung on dinh trong
 * ngay, nen phan trang khong lap hay sot mon (xao ngau nhien moi lan goi thi co).
 */
export function featuredOrder(hits: Hit[], seed: string): Hit[] {
  const byCat = new Map<string, Hit[]>();
  for (const hit of hits) {
    const list = byCat.get(hit.p.cat);
    if (list) list.push(hit);
    else byCat.set(hit.p.cat, [hit]);
  }
  const ranked: { hit: Hit; round: number; key: number }[] = [];
  for (const list of byCat.values()) {
    list.sort(WITHIN_CATEGORY);
    list.forEach((hit, round) => ranked.push({ hit, round, key: hash32(`${seed}:${hit.p.id}`) }));
  }
  ranked.sort((a, b) => a.round - b.round || a.key - b.key || a.hit.p.i - b.hit.p.i);
  return ranked.map((r) => r.hit);
}

/**
 * Tham so gop hang lai (ADR-048). RRF: diem = 1/(K + hang luat) + 1/(K + hang ngu nghia); hang luat
 * la hang day (cac san pham bang diem chung mot hang) nen phan ngu nghia quyet dinh trong nhom bang
 * diem. Ung vien chi do ngu nghia them vao phai qua moi bo loc cau truc dang ap dung va co cosine
 * khong kem san pham giong nhat qua extraMargin; chung nhan hang luat ngay sau muc khop thap nhat.
 * Chon cach nay sau khi chay scripts/search-eval (ADR-048, muc Thuc te).
 */
export const HYBRID = { rrfK: 60, extraMargin: 0.03, extraMax: 12 } as const;

export interface SemanticInfo {
  /** Co gop hang theo ngu nghia khong: chi khi co cau hoi, xep theo lien quan, va luat co ket qua. */
  applied: boolean;
  /** So san pham chi do ngu nghia them vao. */
  added: number;
}

function hybridRank(
  hits: Hit[],
  products: PreparedProduct[],
  f: EngineFilters,
  sim: ReadonlyMap<string, number>,
  featuredBonus: number,
): { hits: Hit[]; extra: Set<string> } {
  const inHits = new Set(hits.map((h) => h.p.id));
  const pool = products.filter((p) => sim.has(p.id) && passes(p, f, null));
  const best = Math.max(...pool.map((p) => sim.get(p.id)!));
  const extras = pool
    .filter((p) => !inHits.has(p.id) && sim.get(p.id)! >= best - HYBRID.extraMargin)
    .sort((a, b) => sim.get(b.id)! - sim.get(a.id)! || a.i - b.i)
    .slice(0, HYBRID.extraMax);

  // Hang luat tinh tren diem khop tu, bo phan thuong "noi bat": khi luat da noi bo het tu khoa thi
  // moi san pham deu bang hang va phan ngu nghia quyet dinh.
  // Lam tron: tru nguoc so thuc co the lech 1 ulp, tach hai san pham bang diem thanh hai muc.
  const match = (h: Hit): number =>
    Math.round((h.s - (h.p.featured ? featuredBonus : 0)) * 1e9) / 1e9;
  const levels = [...new Set(hits.map(match))].sort((a, b) => b - a);
  const ruleRank = new Map(hits.map((h) => [h.p.id, levels.indexOf(match(h)) + 1]));
  const all: Hit[] = [...hits, ...extras.map((p) => ({ p, s: 0 }))];
  const bySim = [...all].sort(
    (a, b) => (sim.get(b.p.id) ?? -1) - (sim.get(a.p.id) ?? -1) || a.p.i - b.p.i,
  );
  const semRank = new Map(bySim.map((h, i) => [h.p.id, i + 1]));
  // Ung vien chi do ngu nghia nhan hang luat ngay sau muc khop thap nhat: gan nghia hon han thi vuot
  // duoc san pham khop tu yeu, nhung khong vuot san pham khop tu ma cung gan nghia.
  const extraRank = levels.length + 1;
  const fused = (h: Hit): number =>
    1 / (HYBRID.rrfK + (ruleRank.get(h.p.id) ?? extraRank)) +
    1 / (HYBRID.rrfK + semRank.get(h.p.id)!);
  return {
    hits: all.sort(
      (a, b) =>
        fused(b) - fused(a) || (sim.get(b.p.id) ?? -1) - (sim.get(a.p.id) ?? -1) || a.p.i - b.p.i,
    ),
    extra: new Set(extras.map((p) => p.id)),
  };
}

export interface SearchResult {
  intent: SearchIntent;
  /** Bo loc khach yeu cau: hop cua cau hoi va tham so tuong minh. */
  asked: EngineFilters;
  /** Bo loc thuc su ap dung, sau khi noi truy van (neu co). */
  applied: EngineFilters;
  groups: TermGroup[];
  /** Nhan cac buoc da noi, theo thu tu; rong neu khong phai noi. */
  relaxed: string[];
  /** Loai hang trong cau ma catalog khong co (UC-03.2/AC15): co thi tra rong, khong noi. */
  unavailable: string[];
  /** Cum tu trong cau khong san pham nao khop, theo cach khach go (UC-03.2/AC19). */
  unmatched: string[];
  /**
   * Goi y khi bo `unmatched` di thi cau chi con danh muc hay doi tuong (UC-03.2/AC19): vai san pham
   * cua phan con lai do, tach khoi `items`. `relatedQuery` la phan con lai cua cau ("áo nam").
   */
  related: PreparedProduct[];
  relatedTotal: number;
  relatedQuery: string;
  sort: SortKey;
  items: PreparedProduct[];
  total: number;
  facets: FacetCounts;
  semantic: SemanticInfo;
}

/** So goi y toi da khi tu choi bay ca danh muc: du hai hang luoi, khong thanh mot trang ket qua. */
export const RELATED_MAX = 8;

// Tu vung sua go sai dung lai theo danh sach san pham va tu dien: ca hai chi doi khi catalog nap lai.
const LEXICONS = new WeakMap<readonly PreparedProduct[], WeakMap<readonly DictEntry[], Lexicon>>();
export function lexiconFor(
  products: readonly PreparedProduct[],
  dict: readonly DictEntry[],
): Lexicon {
  let byDict = LEXICONS.get(products);
  if (!byDict) LEXICONS.set(products, (byDict = new WeakMap()));
  let lexicon = byDict.get(dict);
  if (!lexicon) byDict.set(dict, (lexicon = buildLexicon(products, dict)));
  return lexicon;
}

/** Ghep cac tu dung canh nhau thanh mot cum, theo thu tu trong cau ("phỏng" + "vấn"). */
function phrasesAt(q: string, idx: readonly number[]): string[] {
  const words = q.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let last = -2;
  for (const i of [...new Set(idx)].sort((a, b) => a - b)) {
    const word = (words[i] ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (!word) continue;
    if (i === last + 1 && out.length) out[out.length - 1] += ` ${word}`;
    else out.push(word);
    last = i;
  }
  return out;
}

/**
 * Cum tu mau trong tu dien cua cac ho mau, ban co dau va khong dau (UC-03.2/AC17). Cum `accentOnly`
 * khong co ban khong dau: "tím" trung "cổ tim", "đỏ" trung "bộ đồ".
 */
function colorPhrases(
  dict: readonly DictEntry[],
  families: readonly string[],
): Array<{ low: string; asc: string | null }> {
  return dict
    .filter((e) => e.dim === 'color' && families.includes(e.value))
    .map((e) => ({ low: e.low.join(' '), asc: e.accentOnly ? null : e.asc.join(' ') }));
}

export interface SearchOptions {
  /**
   * Chi muc dung tu mang goc cua catalog (service giu mot chi muc cap nhat tung phan). Mang
   * `products` phai cung thu tu va cung id voi mang da dung chi muc; vang mat thi dung `indexFor`.
   */
  index?: SearchIndex | null;
  /** Tham so BM25F; vang mat thi dung BM25F_PARAMS (script hoc tham so truyen bo khac). */
  params?: Bm25fParams;
}

/**
 * Bo loc tuong minh gop voi thuc the hieu tu cau hoi: tap hop thi hop lai; gia tri don thi tuong
 * minh thang cau hoi (audience, minPrice, maxPrice).
 */
export function search(
  products: PreparedProduct[],
  state: SearchState = {},
  dict: readonly DictEntry[] = DEFAULT_DICTIONARY,
  /** Cosine giua cau hoi va tung san pham (SemanticIndexService); khong co thi chi theo luat. */
  sim?: ReadonlyMap<string, number> | null,
  /**
   * Tu vung sua go sai. Noi goi tao mang san pham moi moi lan (gan ton kho) thi truyen tu vung da
   * dung san tu mang goc (`lexiconFor`), khong thi moi lan tim lai dung lai tu vung.
   */
  lexicon?: Lexicon | null,
  options: SearchOptions = {},
): SearchResult {
  const q = state.q ?? '';
  const scoring: Scoring = {
    index: options.index ?? indexFor(products),
    params: options.params ?? BM25F_PARAMS,
  };
  const intent = parseQuery(q, dict, q.trim() ? (lexicon ?? lexiconFor(products, dict)) : null);
  const unavailable = unavailableItems(
    q,
    products,
    (low, asc) =>
      scoring.index.countIn(low, NAME_AND_CATEGORY) > 0 ||
      scoring.index.countIn(asc, NAME_AND_CATEGORY) > 0,
  );
  const given = state.filters ?? {};
  const ex: EngineFilters = {
    categories: given.categories ?? [],
    colors: given.colors ?? [],
    sizes: given.sizes ?? [],
    audience: given.audience ?? null,
    minPrice: given.minPrice ?? null,
    maxPrice: given.maxPrice ?? null,
    featured: given.featured ?? false,
    attrs: given.attrs ?? emptyAttrFilters(),
  };
  const explicitPrice = ex.minPrice !== null || ex.maxPrice !== null;
  const asked: EngineFilters = {
    categories: uniq([...intent.categorySlugs, ...ex.categories]),
    colors: uniq([...intent.colorFamilies, ...ex.colors]),
    sizes: uniq([...intent.sizes, ...ex.sizes]),
    audience: ex.audience ?? intent.audience ?? null,
    minPrice: explicitPrice ? ex.minPrice : intent.minPrice,
    maxPrice: explicitPrice ? ex.maxPrice : intent.maxPrice,
    featured: Boolean(ex.featured),
    attrs: ex.attrs,
  };
  const f: EngineFilters = {
    ...asked,
    categories: [...asked.categories],
    colors: [...asked.colors],
    sizes: [...asked.sizes],
    attrs: copyAttrFilters(asked.attrs),
  };
  let groups = intent.groups;
  let scores = scoreAll(products, groups, scoring);
  const collect = (): Hit[] =>
    products.flatMap((p, i) => {
      const s = scores[i];
      return s !== null && passes(p, f, null) ? [{ p, s }] : [];
    });
  let hits = collect();
  let relaxed: string[] = [];
  let gaveUp = false;
  let dropped: TermGroup[] = [];
  let unmatched: string[] = [];
  let related: PreparedProduct[] = [];
  let relatedTotal = 0;
  let relatedQuery = '';
  /** Rieng nhom tu nay cung khong co san pham nao trong pham vi bo loc dang ap dung. */
  const matchesNothing = (g: TermGroup): boolean => {
    const own = scoreAll(products, [g], scoring);
    return !products.some((p, i) => own[i] !== null && passes(p, f, null));
  };
  const groupTokens = (list: readonly TermGroup[]): number[] =>
    intent.chips
      .filter((c) => list.some((g) => g.kind === c.kind && g.value === c.value))
      .flatMap((c) => c.idx);
  const constrained = (): boolean =>
    groups.length > 0 ||
    f.categories.length > 0 ||
    f.colors.length > 0 ||
    f.sizes.length > 0 ||
    Boolean(f.audience) ||
    f.minPrice !== null ||
    f.maxPrice !== null ||
    f.featured ||
    hasAttrFilters(f.attrs);

  // Khong co ket qua thi noi dan va noi ro da noi gi. Chi noi khi co cau hoi, va chi bo phan
  // hieu tu cau hoi: mau, co, gia khach tu bam (ex) giu nguyen. Noi toi luc khong con rang buoc
  // nao thi dung: tra rong (UC-03.2/E1, AC3), khong tra ca Catalog.
  const fromQuery = (picked: string[], clicked: string[]): boolean =>
    picked.some((v) => !clicked.includes(v));
  // Hang cua hang khong ban (tui xach, giay...) thi noi ra se ra hang khac han: tra rong ngay.
  // Xoa ca diem khop, khong thi facet van dem san pham chi nhac loai hang do trong mo ta.
  if (unavailable.length) {
    hits = [];
    scores = products.map(() => null);
  } else if (!hits.length && q.trim()) {
    const loose = (g: TermGroup): boolean => g.kind === 'free' || g.kind === 'term';
    const steps: Array<[string, () => boolean, () => void]> = [
      [
        // Truoc het chi bo tu khong khop gi ("sơ mi nữ dài tây" bo "tây", giu "dài").
        'bỏ từ khoá tự do',
        () => groups.some((g) => loose(g) && matchesNothing(g)),
        () => {
          dropped = groups.filter((g) => loose(g) && matchesNothing(g));
          groups = groups.filter((g) => !dropped.includes(g));
        },
      ],
      [
        'bỏ từ khoá tự do',
        () => groups.some(loose),
        () => {
          dropped = [...dropped, ...groups.filter(loose)];
          groups = groups.filter((g) => !loose(g));
        },
      ],
      [
        'bỏ dịp mặc và kiểu dáng',
        () => groups.length > 0,
        () => {
          dropped = [...dropped, ...groups];
          groups = [];
        },
      ],
      [
        'bỏ màu',
        () => fromQuery(f.colors, ex.colors),
        () => {
          f.colors = f.colors.filter((c) => ex.colors.includes(c));
        },
      ],
      [
        'bỏ cỡ',
        () => fromQuery(f.sizes, ex.sizes),
        () => {
          f.sizes = f.sizes.filter((s) => ex.sizes.includes(s));
        },
      ],
      [
        'bỏ khoảng giá',
        // Gia khach nhap thang gia trong cau (explicitPrice); khi do khoang gia la cua khach.
        () => !explicitPrice && (f.minPrice !== null || f.maxPrice !== null),
        () => {
          f.minPrice = null;
          f.maxPrice = null;
        },
      ],
    ];
    for (const [label, when, apply] of steps) {
      if (!when()) continue;
      apply();
      if (!relaxed.includes(label)) relaxed.push(label);
      if (!constrained()) {
        gaveUp = true;
        break;
      }
      scores = scoreAll(products, groups, scoring);
      hits = collect();
      if (hits.length) break;
    }
    // Noi ro cum nao khong khop: nhom da bo ma rieng no cung khong co san pham nao trong phan con
    // lai. "polo nữ trắng dưới 1k" bo "polo" vi gia chu khong phai vi thieu polo, nen khong tinh.
    unmatched = phrasesAt(q, groupTokens(dropped.filter(matchesNothing)));
    // Bo cum khong khop roi ma cau chi con danh muc hay doi tuong thi khong bay ca danh muc nhu ket
    // qua (UC-03.2/AC19): bao khong tim thay cum do, chi dua vai goi y, tach khoi ket qua. Co diem
    // ngu nghia thi goi y xep theo do gan nghia, nhung van la goi y (AC8).
    const bare =
      groups.length === 0 &&
      f.colors.length === 0 &&
      f.sizes.length === 0 &&
      f.minPrice === null &&
      f.maxPrice === null &&
      !f.featured &&
      !hasAttrFilters(f.attrs);
    if (hits.length && unmatched.length && bare) {
      const near = (h: Hit): number => sim?.get(h.p.id) ?? 0;
      related = [...hits]
        .sort((a, b) => near(b) - near(a) || SORTS.bestselling(a, b))
        .slice(0, RELATED_MAX)
        .map((h) => h.p);
      relatedTotal = hits.length;
      // Phan con lai cua cau: dung cac chu da thanh danh muc va doi tuong, theo thu tu khach go.
      relatedQuery = intent.chips
        .filter((c) => c.kind === 'category' || c.kind === 'audience')
        .sort((a, b) => a.idx[0] - b.idx[0])
        .map((c) => c.source)
        .join(' ');
      gaveUp = true;
    }
  }
  if (gaveUp) {
    // Tra ve dung cau hoi ban dau: khong ket qua, facet cung dem tren cau ban dau (deu 0).
    hits = [];
    relaxed = [];
    groups = intent.groups;
    Object.assign(f, asked, {
      categories: [...asked.categories],
      colors: [...asked.colors],
      sizes: [...asked.sizes],
      attrs: copyAttrFilters(asked.attrs),
    });
    scores = scoreAll(products, groups, scoring);
  }

  const sort: SortKey =
    state.sort ?? intent.sort ?? (intent.groups.length ? 'relevance' : 'featured');
  // Luat giu cua "khong co ket qua": cau tra rong (vd. hang cua hang khong ban) thi ngu nghia khong
  // keo hang khong lien quan vao. Sap theo gia hay moi nhat thi khach da chon thu tu, khong gop hang.
  let extra = new Set<string>();
  const semantic: SemanticInfo = { applied: false, added: 0 };
  if (sim && sim.size && q.trim() && hits.length && sort === 'relevance') {
    ({ hits, extra } = hybridRank(hits, products, f, sim, scoring.params.featuredBonus));
    semantic.applied = true;
    semantic.added = extra.size;
  } else if (sort === 'featured') {
    hits = featuredOrder(hits, state.seed ?? new Date().toISOString().slice(0, 10));
  } else {
    hits.sort(SORTS[sort]);
  }
  // Mau trong cau (UC-03.2/AC17): san pham co ten mau do trong ten len truoc, giu thu tu con lai.
  // Khach tu chon cach sap thi khong dao.
  if (!state.sort && !intent.sort && intent.colorFamilies.length) {
    const named = colorPhrases(dict, intent.colorFamilies);
    const mentions = (p: PreparedProduct): boolean =>
      named.some(
        ({ low, asc }) =>
          p.nameLow.includes(` ${low} `) || (asc !== null && p.nameAsc.includes(` ${asc} `)),
      );
    hits = [...hits.filter((h) => mentions(h.p)), ...hits.filter((h) => !mentions(h.p))];
  }
  let facets: FacetCounts | undefined;
  return {
    intent,
    asked,
    applied: f,
    groups,
    relaxed,
    unavailable,
    unmatched,
    related,
    relatedTotal,
    relatedQuery,
    sort,
    items: hits.map((h) => h.p),
    total: hits.length,
    // Dem facet quet ca catalog sau lan; chi tinh khi noi goi doc (trang co bo loc), khong tinh cho goi
    // y o o tim kiem hay chip goi y.
    get facets(): FacetCounts {
      return (facets ??= countFacets(products, f, scores, extra));
    },
    semantic,
  };
}
