import {
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { skipOf, toPage } from '../../../common/pagination/page.response.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InventoryService } from '../../inventory/index.js';
import type { ListProductsQuery } from '../dto/list-products.query.js';
import type { ProductListResponse, ProductResponse } from '../dto/product.response.js';
import { withProductStock } from '../stock.js';
import {
  currentPriceFrom,
  DEFAULT_COLOR_CODE,
  preferredFamilyOf,
  storefrontProductInclude,
  storefrontProductWhere,
  toProductResponse,
} from '../storefront.js';
import type { Audience } from './audience.js';
import {
  type CatalogRow,
  indexDocOf,
  lexiconFor,
  type PreparedProduct,
  prepareProducts,
  search,
  type SearchResult,
  type SearchState,
} from './catalog-engine.js';
import { COLOR_FAMILY_KEYS, colorFamily, FAMILIES } from './color-family.js';
import type { DictEntry } from './dictionary.js';
import type { CatalogFacetsResponse } from './dto/catalog-facets.response.js';
import type { SearchHintsResponse } from './dto/search-hints.response.js';
import type { SuggestResponse } from './dto/suggest.response.js';
import { ascii } from './normalize-vi.js';
import { describeIntent } from './parse-query.js';
import { PRICE_BUCKETS } from './price-buckets.js';
import {
  attrsText,
  attrWords,
  buildAttrFacets,
  type ExtractedAttrs,
  toAttrs,
} from './product-attributes.js';
import { SearchDictionaryService } from './search-dictionary.service.js';
import { InvertedIndex, type SearchIndex } from './search-index.js';
import { SemanticIndexService } from './semantic/semantic-index.service.js';
import { similarProducts } from './similar.js';
import type { Lexicon } from './typo-correction.js';

// Lay het san pham hien thi duoc roi loc trong tien trinh: voi vai tram san pham la du nhanh
// (cong p95 < 150 ms) va cho phep dem facet tren ket qua. Nguong nang cap: ADR-019.
const searchInclude = {
  ...storefrontProductInclude,
  category: { include: { parent: true } },
  variants: {
    ...storefrontProductInclude.variants,
    select: {
      ...storefrontProductInclude.variants.select,
      size: { select: { code: true, sortOrder: true } },
    },
  },
  // Dip dang bat (ADR-216): nguon loc va facet `occasions`; nguon CRAWL/RULE/ADMIN khong can o day.
  occasions: {
    where: { occasion: { isActive: true } },
    select: { occasion: { select: { code: true, name: true } } },
  },
} satisfies Prisma.ProductInclude;

type CatalogProduct = Prisma.ProductGetPayload<{ include: typeof searchInclude }>;

interface CategoryMeta {
  slug: string;
  name: string;
  parentSlug: string | null;
  /** Khoa xep: [thu tu cua danh muc goc, 0 la goc / 1 la con, thu tu cua chinh no]. */
  order: [number, number, number];
}

interface Catalog {
  byId: Map<string, CatalogProduct>;
  bySlug: Map<string, string>;
  products: PreparedProduct[];
  /** Chi muc dung chung cua service, da dong bo voi `products` luc nap (ADR-242). */
  index: SearchIndex;
  categories: Map<string, CategoryMeta>;
  sizeOrder: Map<string, number>;
  /** Nhan hien thi cua chat lieu, phom, dip mac, kieu dang, theo `${nhom}:${khoa}`. */
  attrLabels: Map<string, string>;
  cachedHints?: { dict: readonly DictEntry[]; hints: readonly string[] };
}

const DESCRIPTION_LIMIT = 600;
const QUERY_LOG_LIMIT = 120;
const SUGGEST_PRODUCTS = 5;
const SUGGEST_CATEGORIES = 3;
const SUGGEST_QUERIES = 4;

// Tam goc cua cau goi y; ket hop voi "", " nữ", " nam". Chi giu goi y co ket qua khong can noi.
const COMPLETION_ROOTS = [
  'áo sơ mi',
  'áo polo',
  'áo thun',
  'áo khoác',
  'quần tây',
  'quần jeans',
  'quần short',
  'thắt lưng',
];
const COMPLETION_SUFFIXES = ['', ' nữ', ' nam'];

const HINT_CANDIDATES = [
  'Sơ mi trắng đi làm',
  'Polo nữ thoáng mát',
  'Quần tây nữ ống rộng',
  'Áo khoác nam',
  'Áo thun cotton',
  'Quần jeans nam',
  'Đồ đi làm công sở',
  'Áo sơ mi nữ',
  'Áo polo nam',
  'Quần short',
];
const MAX_HINTS = 6;

function toCatalogRow(
  p: CatalogProduct,
  extracted: ExtractedAttrs,
  soldByVariant: ReadonlyMap<string, number>,
): CatalogRow {
  const parent = p.category.parent;
  const realVariants = p.variants.filter((v) => v.color.code !== DEFAULT_COLOR_CODE);
  const soldCount = p.variants.reduce(
    (sum, v) => sum + (v.id ? (soldByVariant.get(v.id) ?? 0) : 0),
    0,
  );
  return {
    id: p.id,
    name: p.name,
    price: Number(currentPriceFrom(p)),
    cat: p.category.slug,
    catName: p.category.name,
    root: parent?.slug ?? p.category.slug,
    rootName: parent?.name ?? p.category.name,
    // Cot duoc bao ve boi CHECK trong migration ph01_search_audience.
    audience: p.audience as Audience | null,
    colors: [...new Set(realVariants.map((v) => v.color.name))],
    colorFamilies: realVariants.map((v) => colorFamily(v.color.name, v.color.hex)),
    sizes: [...new Set(p.variants.map((v) => v.size.code))],
    variants: p.variants.map((v) => ({
      id: v.id ?? '',
      colorFamily:
        v.color.code === DEFAULT_COLOR_CODE ? null : colorFamily(v.color.name, v.color.hex),
      size: v.size.code,
      inStock: true,
    })),
    soldCount,
    ratingAverage: p.ratingAverage ? Number(p.ratingAverage) : 0,
    ratingCount: p.ratingCount ?? 0,
    featured: p.isFeatured,
    description: p.description ? p.description.slice(0, DESCRIPTION_LIMIT) : null,
    attrs: extracted.attrs,
    attrText: attrsText(extracted.attrs, extracted.labels),
    attrWords: attrWords(extracted.attrs, extracted.labels),
  };
}

function toSearchState(query: ListProductsQuery): SearchState {
  return {
    q: query.search,
    filters: {
      categories: [
        ...(query.categories ?? []),
        ...(query.categorySlug ? [query.categorySlug] : []),
      ],
      colors: query.colors ?? [],
      sizes: query.sizes ?? [],
      audience: query.audience ?? null,
      minPrice: query.minPrice ?? null,
      maxPrice: query.maxPrice ?? null,
      featured: query.featured === true,
      attrs: {
        materials: query.materials ?? [],
        fits: query.fits ?? [],
        occasions: query.occasions ?? [],
        styles: query.styles ?? [],
      },
    },
    sort: query.sort ?? null,
  };
}

/** Dong catalog cua cac san pham tren trang: chi hoi ton kho cho chung, khong cho ca catalog. */
function pageRows(items: readonly { id: string }[], catalog: Catalog) {
  return items.flatMap((item) => {
    const row = catalog.byId.get(item.id);
    return row ? [row] : [];
  });
}

/**
 * catalog_revision_seq (migration ph11_live_revision) la sequence, khong theo transaction: no tang
 * ngay khi cau lenh ghi chay, truoc khi commit. Ban nap ngay sau khi revision doi co the thieu du lieu
 * cua giao dich chua commit, nen ban do duoc kiem lai MOT lan khi da qua moc nay. Lan kiem lai chay
 * nen, request van nhan ban dang co; da kiem lai thi giu toi khi revision doi hoac qua
 * CATALOG_REFRESH_MS (ADR-240). Truoc day
 * day la tuoi toi da: qua 30 giay la request phai cho nap lai ca catalog du khong ai sua gi.
 */
export const CATALOG_VERIFY_AFTER_MS = 30_000;
/**
 * Ban da kiem lai van duoc nap lai o nen sau moc nay: so da ban (`soldCount`, sap xep Ban chay) doc
 * tu stock_movements, bang nay khong co trigger tang catalog_revision_seq (ADR-240).
 */
export const CATALOG_REFRESH_MS = 5 * 60_000;
/** Chu ky doc revision o nen de nap san ban moi truoc khi co request (ADR-240). */
export const CATALOG_POLL_MS = 10_000;

/** Catalog da nap, kem revision doc truoc khi nap, thoi diem bat dau nap va da kiem lai chua. */
interface CachedCatalog {
  revision: string;
  loadedAt: number;
  catalog: Catalog;
  verified: boolean;
}

@Injectable()
export class CatalogSearchService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CatalogSearchService.name);
  private cached: CachedCatalog | null = null;
  private loading: { revision: string; promise: Promise<Catalog> } | null = null;
  private poller: NodeJS.Timeout | null = null;
  private polling = false;
  /**
   * Chi muc nguoc giu qua cac lan nap catalog: moi lan nap chi danh lai san pham moi hay da sua
   * (ADR-242). Request dang giu ban catalog cu van dung duoc: engine tra diem theo id san pham.
   */
  private readonly index = new InvertedIndex();
  /** So thu tu lan nap gan nhat da bat dau, va cua lan nap da dong bo chi muc. */
  private loadSeq = 0;
  private indexedSeq = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly dictionary: SearchDictionaryService,
    private readonly inventory: InventoryService,
    private readonly semantic: SemanticIndexService,
  ) {}

  /**
   * Nap san catalog khi khoi dong va doc revision o nen moi CATALOG_POLL_MS, de request dau tien va
   * request ngay sau khi quan tri sua san pham khong phai cho nap (ADR-240). Bai kiem thu
   * (NODE_ENV=test) tu dieu khien luc nap nen khong bat. Bat tim kiem ngu nghia thi nhung catalog o nen.
   */
  onApplicationBootstrap(): void {
    const background = process.env.NODE_ENV !== 'test';
    if (!background && !this.semantic.enabled) return;
    void this.catalog()
      .then((catalog) =>
        this.semantic.enabled ? this.semantic.refresh(catalog.products) : undefined,
      )
      .catch((error: unknown) => {
        this.logger.warn(`Khong nap san duoc catalog: ${(error as Error).message}`);
      });
    if (!background) return;
    this.poller = setInterval(() => {
      void this.pollCatalog().catch((error: unknown) => {
        this.logger.warn(`Khong lam moi duoc catalog o nen: ${(error as Error).message}`);
      });
    }, CATALOG_POLL_MS);
    this.poller.unref();
  }

  onApplicationShutdown(): void {
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
  }

  /**
   * options.semantic=false buoc chi xep theo luat: script danh gia (scripts/search-eval) dung de so
   * hai cach tren cung mot tien trinh.
   */
  async list(
    query: ListProductsQuery,
    options: { semantic?: boolean } = {},
  ): Promise<ProductListResponse> {
    const catalog = await this.catalog();
    const needsLiveStock =
      (query.sizes?.length ?? 0) > 0 || query.facets === true || query.search !== undefined;
    const products = needsLiveStock ? await this.withLiveStock(catalog.products) : catalog.products;
    const sim =
      query.search !== undefined && options.semantic !== false
        ? await this.semantic.scores(query.search, products)
        : null;
    const dict = await this.dictionary.get();
    // Tu vung sua go sai dung tu mang goc cua catalog: `products` la mang moi khi co bien the het hang.
    const lexicon = lexiconFor(catalog.products, dict);
    const result = search(products, toSearchState(query), dict, sim, lexicon, {
      index: catalog.index,
    });

    const start = skipOf(query);
    // Dang loc dung mot ho mau thi the dung anh cua mau do (storefront.ts).
    const preferFamily = preferredFamilyOf(query.colors);
    const items = result.items.slice(start, start + query.pageSize).flatMap((p) => {
      const row = catalog.byId.get(p.id);
      return row ? [toProductResponse(row, { preferFamily })] : [];
    });

    // Trang thai ton tren the chi doc cho san pham cua trang, khong doc ca catalog (ADR-235).
    const enriched = await withProductStock(items, pageRows(items, catalog), this.inventory);
    const response: ProductListResponse = toPage(enriched, result.total, query);
    if (query.search !== undefined) {
      response.interpretation = describeIntent(result.intent);
      response.relaxed = result.relaxed;
      response.unavailable = result.unavailable;
      response.unmatched = result.unmatched;
      if (result.related.length) {
        const related = result.related.flatMap((p) => {
          const row = catalog.byId.get(p.id);
          return row ? [toProductResponse(row, { preferFamily })] : [];
        });
        response.related = {
          items: await withProductStock(related, pageRows(related, catalog), this.inventory),
          total: result.relatedTotal,
          query: result.relatedQuery,
        };
      }
      response.ranking = result.semantic.applied ? 'hybrid' : 'rules';
      if (query.log !== false) this.recordQuery(query.search, result.total);
    }
    if (query.facets === true) response.facets = this.buildFacets(result, catalog);
    return response;
  }

  /**
   * San pham tuong tu cho trang chi tiet (UC-03.4, ADR-243): cung danh muc con, xep theo cosine
   * TF-IDF, doi tuong va gia, chon da dang bang MMR. Thay cach cu "cung danh muc, moi nhat".
   */
  async similar(slug: string, limit: number): Promise<ProductResponse[]> {
    const catalog = await this.catalog();
    const id = catalog.bySlug.get(slug);
    if (!id) throw new NotFoundException(`Không tìm thấy sản phẩm: ${slug}`);
    const items = similarProducts(catalog.products, id, limit).flatMap((p) => {
      const row = catalog.byId.get(p.id);
      return row ? [toProductResponse(row)] : [];
    });
    return withProductStock(items, pageRows(items, catalog), this.inventory);
  }

  /** Goi y cho o tim kiem toan cuc. Khong ghi search_query_logs: khach chua gui tim kiem. */
  async suggest(q: string): Promise<SuggestResponse> {
    const catalog = await this.catalog();
    const dict = await this.dictionary.get();
    const productsWithStock = await this.withLiveStock(catalog.products);
    const lexicon = lexiconFor(catalog.products, dict);
    const result = search(productsWithStock, { q }, dict, null, lexicon, { index: catalog.index });

    const products = result.items.slice(0, SUGGEST_PRODUCTS).flatMap((p) => {
      const row = catalog.byId.get(p.id);
      return row ? [toProductResponse(row)] : [];
    });

    const perCategory = new Map<string, number>();
    for (const p of result.items) perCategory.set(p.cat, (perCategory.get(p.cat) ?? 0) + 1);
    const categories = [...perCategory.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, SUGGEST_CATEGORIES)
      .flatMap(([slug, count]) => {
        const meta = catalog.categories.get(slug);
        return meta ? [{ slug, name: meta.name, count }] : [];
      });

    return {
      interpretation: describeIntent(result.intent),
      total: result.total,
      relaxed: result.relaxed,
      unavailable: result.unavailable,
      unmatched: result.unmatched,
      products: await withProductStock(products, pageRows(products, catalog), this.inventory),
      categories,
      queries: this.completions(q, productsWithStock, dict, lexicon, catalog.index),
    };
  }

  /** Chip goi y theo du lieu that cua danh muc hien tai: chi giu cau co ket qua khong can noi (viec 70). */
  async hints(): Promise<SearchHintsResponse> {
    const catalog = await this.catalog();
    const dict = await this.dictionary.get();
    if (catalog.cachedHints?.dict === dict) return { hints: [...catalog.cachedHints.hints] };

    const seen = new Set<string>();
    const out: string[] = [];

    const tryAdd = (candidate: string) => {
      if (out.length >= MAX_HINTS) return;
      const key = ascii(candidate.trim());
      if (!key || seen.has(key)) return;
      const result = search(catalog.products, { q: candidate }, dict, null, null, {
        index: catalog.index,
      });
      if (result.total > 0 && result.relaxed.length === 0) {
        seen.add(key);
        out.push(candidate.trim());
      }
    };

    for (const candidate of HINT_CANDIDATES) tryAdd(candidate);
    if (out.length < MAX_HINTS) {
      const counts = new Map<string, number>();
      for (const product of catalog.products) {
        counts.set(product.catName, (counts.get(product.catName) ?? 0) + 1);
      }
      const byCount = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      for (const [catName] of byCount) tryAdd(catName);
    }

    catalog.cachedHints = { dict, hints: out };
    return { hints: [...out] };
  }

  /**
   * Gan con/het hang hien tai vao bien the de loc co va dem facet. Catalog nap san moi bien the la
   * con hang (toCatalogRow), nen chi can danh sach bien the het kha dung cua Inventory: mot cau lenh,
   * thuong tra vai dong, thay cho viec doc ton cua moi bien the o moi luot tim (ADR-235). San pham
   * khong co bien the het hang giu nguyen doi tuong.
   */
  private async withLiveStock(products: PreparedProduct[]): Promise<PreparedProduct[]> {
    if (typeof this.inventory.getOutOfStockVariantIds !== 'function') return products;
    const out = await this.inventory.getOutOfStockVariantIds();
    if (out.size === 0) return products;
    return products.map((p) => {
      if (!p.variants?.some((v) => out.has(v.id))) return p;
      return {
        ...p,
        variants: p.variants.map((v) => (out.has(v.id) ? { ...v, inStock: false } : v)),
      };
    });
  }

  /**
   * Catalog dung chung cho moi request. Truoc day moi request nap lai toan bo san pham, bien the,
   * anh tu CSDL va chuan hoa lai; trang chu goi 14 request cung luc nen may 0,1 CPU nghen. Gio
   * chi doc mot dong catalog_revision_seq: trung revision thi dung lai ban dang co (qua moc kiem lai
   * thi kiem lai o nen); revision doi thi cho nap ban moi; request den trong luc dang nap cung
   * revision thi cho chung mot lan nap.
   */
  private async catalog(): Promise<Catalog> {
    const revision = await this.catalogRevision();
    if (revision === null) return this.loadCatalog();
    return this.catalogAt(revision);
  }

  /**
   * Mot luot doc o nen. Luot truoc chua xong (CSDL cham hon CATALOG_POLL_MS) thi bo qua luot nay,
   * khong chong luot; khong doc duoc revision thi thoi, khong nap catalog khong cache nhu request.
   */
  private async pollCatalog(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const revision = await this.catalogRevision();
      if (revision !== null) await this.catalogAt(revision);
    } finally {
      this.polling = false;
    }
  }

  /**
   * Ban cho mot revision da doc. Trung revision thi tra ngay; qua moc kiem lai (chua kiem) hay moc
   * lam moi (da kiem) thi nap lai o nen. Khac revision thi cho nap.
   */
  private async catalogAt(revision: string): Promise<Catalog> {
    const cached = this.cached;
    if (cached?.revision !== revision) return this.reload(revision, false);
    const age = Date.now() - cached.loadedAt;
    if (age >= (cached.verified ? CATALOG_REFRESH_MS : CATALOG_VERIFY_AFTER_MS)) {
      void this.reload(revision, true).catch((error: unknown) => {
        this.logger.warn(`Khong kiem lai duoc catalog: ${(error as Error).message}`);
      });
    }
    return cached.catalog;
  }

  /**
   * Nap catalog cho mot revision; cung revision dang nap thi dung chung lan nap do. `verified` danh
   * dau lan nap bat dau sau moc kiem lai: ban nay da thay moi giao dich lam tang revision. Chi lan
   * nap hien hanh duoc ghi cache: lan nap cu (vd kiem lai revision truoc) xong sau lan nap cho
   * revision moi thi bo, khong lam lui cache.
   */
  private reload(revision: string, verified: boolean): Promise<Catalog> {
    if (this.loading?.revision === revision) return this.loading.promise;
    const loadedAt = Date.now();
    const promise = this.loadCatalog();
    const loading = { revision, promise };
    this.loading = loading;
    promise.then(
      (catalog) => {
        if (this.loading === loading) this.cached = { revision, loadedAt, catalog, verified };
        this.clearLoading(loading);
      },
      () => this.clearLoading(loading),
    );
    return promise;
  }

  private clearLoading(loading: { revision: string; promise: Promise<Catalog> }): void {
    if (this.loading === loading) this.loading = null;
  }

  /** Null khi khong doc duoc sequence: khi do khong cache, nap moi nhu truoc. */
  private async catalogRevision(): Promise<string | null> {
    try {
      const [row] = await this.prisma.$queryRaw<{ value: string }[]>`
        SELECT concat_ws(':', last_value, is_called) AS value FROM public.catalog_revision_seq`;
      return row?.value ?? null;
    } catch (error) {
      this.logger.warn(`Khong doc duoc catalog_revision_seq: ${(error as Error).message}`);
      return null;
    }
  }

  private async loadCatalog(): Promise<Catalog> {
    const seq = ++this.loadSeq;
    const rows = await this.prisma.product.findMany({
      where: storefrontProductWhere(),
      include: searchInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    const categories = new Map<string, CategoryMeta>();
    const sizeOrder = new Map<string, number>();
    for (const p of rows) {
      const c = p.category;
      const parent = c.parent;
      if (parent && !categories.has(parent.slug)) {
        categories.set(parent.slug, {
          slug: parent.slug,
          name: parent.name,
          parentSlug: null,
          order: [parent.sortOrder, 0, 0],
        });
      }
      if (!categories.has(c.slug)) {
        categories.set(c.slug, {
          slug: c.slug,
          name: c.name,
          parentSlug: parent?.slug ?? null,
          order: parent ? [parent.sortOrder, 1, c.sortOrder] : [c.sortOrder, 0, 0],
        });
      }
      for (const v of p.variants) sizeOrder.set(v.size.code, v.size.sortOrder);
    }

    const allVariantIds = rows.flatMap((r) => r.variants.map((v) => v.id).filter(Boolean));
    const soldByVariant =
      typeof this.inventory.getSoldQuantitiesByVariants === 'function' && allVariantIds.length > 0
        ? await this.inventory.getSoldQuantitiesByVariants(allVariantIds)
        : new Map<string, number>();

    const attrLabels = new Map<string, string>();
    const catalogRows = rows.map((p) => {
      // Dong Prisma luon co `occasions`; dong dung tay (bai kiem thu cu) thieu thi roi ve attributes.
      const extracted = toAttrs(
        p.attributes,
        p.material,
        p.occasions
          ? { fit: p.fit ?? null, occasions: p.occasions.map(({ occasion }) => occasion) }
          : undefined,
      );
      for (const [key, label] of extracted.labels)
        if (!attrLabels.has(key)) attrLabels.set(key, label);
      return toCatalogRow(p, extracted, soldByVariant);
    });

    const products = prepareProducts(catalogRows);
    // Chi muc chi di toi: lan nap bat dau sau lan da dong bo moi duoc dong bo. Lan nap cu xong muon
    // (vd kiem lai revision truoc) dung chi muc moi hon, van dung vi engine tra diem theo id.
    if (seq > this.indexedSeq) {
      this.indexedSeq = seq;
      const synced = this.index.sync(products.map(indexDocOf));
      if (synced.added || synced.updated || synced.removed) {
        this.logger.log(
          `Chi muc tim kiem: them ${synced.added}, sua ${synced.updated}, go ${synced.removed}, giu ${synced.unchanged} (${synced.ms.toFixed(0)} ms)`,
        );
      }
    }
    return {
      byId: new Map(rows.map((r) => [r.id, r])),
      bySlug: new Map(rows.map((r) => [r.slug, r.id])),
      products,
      index: this.index,
      categories,
      sizeOrder,
      attrLabels,
    };
  }

  private buildFacets(result: SearchResult, catalog: Catalog): CatalogFacetsResponse {
    const { asked, facets: counts } = result;

    const audience = (['nu', 'nam'] as const)
      .map((value) => ({ value, count: counts.audience.get(value) ?? 0 }))
      .filter((a) => a.count > 0 || asked.audience === a.value);

    const categories = [...catalog.categories.values()]
      .sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2])
      .map((c) => ({
        slug: c.slug,
        name: c.name,
        parentSlug: c.parentSlug,
        count: counts.category.get(c.slug) ?? 0,
      }))
      .filter((c) => c.count > 0 || asked.categories.includes(c.slug));

    const colors = COLOR_FAMILY_KEYS.map((family) => ({
      family: family as string,
      label: FAMILIES[family].label as string,
      hex: FAMILIES[family].hex as string,
      count: counts.color.get(family) ?? 0,
    })).filter((c) => c.count > 0 || asked.colors.includes(c.family));

    const sizeCodes = new Set([...counts.size.keys(), ...asked.sizes]);
    const sizes = [...sizeCodes]
      .sort(
        (a, b) =>
          (catalog.sizeOrder.get(a) ?? Number.MAX_SAFE_INTEGER) -
            (catalog.sizeOrder.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b),
      )
      .map((code) => ({ code, count: counts.size.get(code) ?? 0 }))
      .filter((s) => s.count > 0 || asked.sizes.includes(s.code));

    const price = PRICE_BUCKETS.map((b) => ({
      id: b.id,
      label: b.label,
      min: b.min,
      max: b.max,
      count: counts.price.get(b.id) ?? 0,
    })).filter((b) => b.count > 0);

    return {
      audience,
      categories,
      colors,
      sizes,
      price,
      ...buildAttrFacets(counts.attrs, asked.attrs, catalog.attrLabels),
    };
  }

  private completions(
    q: string,
    products: PreparedProduct[],
    dict: readonly DictEntry[],
    lexicon: Lexicon,
    index: SearchIndex,
  ): Array<{ text: string; count: number }> {
    const typed = ascii(q.trim());
    const out: Array<{ text: string; count: number }> = [];
    for (const root of COMPLETION_ROOTS) {
      for (const suffix of COMPLETION_SUFFIXES) {
        if (out.length >= SUGGEST_QUERIES) return out;
        const text = root + suffix;
        const words = ascii(text).split(' ');
        const startsWithTyped = words.some((_, i) => words.slice(i).join(' ').startsWith(typed));
        if (!startsWithTyped || ascii(text) === typed) continue;
        const r = search(products, { q: text }, dict, null, lexicon, { index });
        if (r.total > 0 && r.relaxed.length === 0) out.push({ text, count: r.total });
      }
    }
    return out;
  }

  // Ghi nhat ky tim kiem de biet khach tim gi ma khong ra. Khong cho, loi ghi khong duoc lam hong
  // cau tra loi (UC-03.2, ADR-019).
  private recordQuery(text: string, resultCount: number): void {
    const queryText = text.trim().toLowerCase().slice(0, QUERY_LOG_LIMIT);
    void this.prisma.searchQueryLog
      .create({ data: { queryText, resultCount } })
      .catch((error: unknown) => {
        this.logger.warn(`Khong ghi duoc search_query_logs: ${(error as Error).message}`);
      });
  }
}
