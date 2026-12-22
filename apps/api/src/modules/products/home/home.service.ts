import { Injectable, Logger } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import {
  type HomepageCmsConfig,
  type HomepageProductBlockConfig,
  ShopSettingsService,
} from '../../settings/index.js';
import { CategoriesService } from '../categories.service.js';
import { ListProductsQuery } from '../dto/list-products.query.js';
import type { ProductResponse } from '../dto/product.response.js';
import { LooksService } from '../looks/looks.service.js';
import { OccasionsService } from '../occasions.service.js';
import { ProductsService } from '../products.service.js';
import { CatalogSearchService } from '../search/catalog-search.service.js';
import { keyOf } from '../search/product-attributes.js';
import { usesSearchEngine } from '../search/uses-search-engine.js';
import type {
  HomeCategoryTileResponse,
  HomeOccasionTileResponse,
  HomeProductBlockResponse,
  HomeResponse,
} from './dto/home.response.js';

export const HOME_CACHE_TTL_MS = 60_000;
const LOOKS_ON_HOME = 4;
/** So mon ban chay xet khi chon anh cho mot o dip hay o danh muc. */
const IMAGE_POOL = 8;
const AUDIENCE_LABELS: Record<'nu' | 'nam', string> = { nu: 'Nữ', nam: 'Nam' };

const listQuery = (extra: Partial<ListProductsQuery>): ListProductsQuery =>
  Object.assign(new ListProductsQuery(), extra);

/** Tham so cua mot khoi san pham; cung luat voi `paramsForProductBlock` cua web cu. */
export function blockQuery(block: HomepageProductBlockConfig): ListProductsQuery {
  const query = block.query.trim();
  if (block.source === 'featured') return listQuery({ featured: true, pageSize: block.limit });
  if (block.source === 'category' && query) {
    return listQuery({ categorySlug: query, pageSize: block.limit });
  }
  if (block.source === 'search' && query.length >= 2) {
    return listQuery({ search: query, pageSize: block.limit, log: false });
  }
  return listQuery({ sort: 'newest', pageSize: block.limit });
}

/**
 * Anh cho mot o: mon ban chay dau tien co anh nguoi mac (kind=MODEL), khong co thi mon ban chay
 * dau tien co anh. Bo qua mon da dung cho o truoc de hai o canh nhau khong cung mot anh.
 */
export function pickTileImage(
  candidates: readonly ProductResponse[],
  modelImages: ReadonlyMap<string, string>,
  used: Set<string>,
): string | null {
  const fresh = candidates.filter((product) => !used.has(product.id));
  const model = fresh.find((product) => modelImages.has(product.id));
  if (model) {
    used.add(model.id);
    return modelImages.get(model.id)!;
  }
  const any =
    fresh.find((product) => product.imageUrl) ?? candidates.find((product) => product.imageUrl);
  if (!any) return null;
  used.add(any.id);
  return any.imageUrl;
}

/**
 * GET /home (ADR-218): gom hero, so lieu, o dip, o danh muc, bo phoi va khoi san pham trong mot loi
 * goi. Cache bo nho 60 giay, khoa theo catalog_revision_seq va updatedAt cua cai dat: sua bo phoi,
 * anh danh muc (trigger catalog revision) hay cau hinh trang chu thi lan goi sau dung lai ngay.
 */
@Injectable()
export class HomeService {
  private readonly logger = new Logger(HomeService.name);
  private cache: { key: string; builtAt: number; value: HomeResponse } | null = null;
  private building: { key: string; promise: Promise<HomeResponse> } | null = null;
  // Bai kiem thu doc ngay sau khi ghi thang DB (khong qua revision): tat cache nhu ShopSettingsService.
  private ttlMs = process.env.NODE_ENV === 'test' ? 0 : HOME_CACHE_TTL_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: ShopSettingsService,
    private readonly products: ProductsService,
    private readonly catalog: CatalogSearchService,
    private readonly categories: CategoriesService,
    private readonly looks: LooksService,
    private readonly occasions: OccasionsService,
  ) {}

  async get(): Promise<HomeResponse> {
    const settings = await this.settings.getPublicSettings();
    const revision = await this.catalogRevision();
    const key =
      revision === null || this.ttlMs <= 0 ? null : `${revision}|${settings.updatedAt ?? ''}`;
    if (!key) return this.build(settings.homepage);

    // Cung khoa ma qua han: tra ban dang co ngay, dung lai o nen (ADR-240). Truoc day request qua
    // han phai cho dung lai ca trang chu, gom nhieu lan doc catalog, khoang 4 giay tren staging.
    const cached = this.cache;
    if (cached?.key === key) {
      if (Date.now() - cached.builtAt >= this.ttlMs) {
        void this.rebuild(key, settings.homepage).catch((error: unknown) => {
          this.logger.warn(`Khong dung lai duoc trang chu o nen: ${(error as Error).message}`);
        });
      }
      return cached.value;
    }
    return this.rebuild(key, settings.homepage);
  }

  /**
   * Dung trang chu cho mot khoa; cung khoa dang dung thi dung chung lan dung do. Chi lan dung hien
   * hanh duoc ghi cache: lan dung cu xong sau lan dung cho khoa moi, hay xong sau invalidate(), thi bo.
   */
  private rebuild(key: string, config: HomepageCmsConfig): Promise<HomeResponse> {
    if (this.building?.key === key) return this.building.promise;
    const builtAt = Date.now();
    const promise = this.build(config);
    const building = { key, promise };
    this.building = building;
    const clear = () => {
      if (this.building === building) this.building = null;
    };
    promise.then((value) => {
      if (this.building === building) this.cache = { key, builtAt, value };
      clear();
    }, clear);
    return promise;
  }

  /** Bo cache ngay (vd sau khi ghi ngoai luong revision); lan dung dang chay khong ghi vao nua. */
  invalidate(): void {
    this.cache = null;
    this.building = null;
  }

  private async build(config: HomepageCmsConfig): Promise<HomeResponse> {
    const [overview, occasions, tree, rootImages, looks, blocks] = await Promise.all([
      this.catalog.list(listQuery({ facets: true, pageSize: 1 })),
      this.occasions.listActive(),
      this.categories.tree(),
      this.prisma.category.findMany({
        where: { parentId: null, isActive: true },
        select: { slug: true, imageUrl: true, imageAlt: true },
      }),
      this.looks.list({ limit: LOOKS_ON_HOME }),
      Promise.all(
        config.productBlocks.filter((block) => block.enabled).map((block) => this.block(block)),
      ),
    ]);

    const occasionByCode = new Map(occasions.map((occasion) => [occasion.code, occasion]));
    const occasionTiles = config.occasionTiles.flatMap((tile) => {
      const occasion = occasionByCode.get(tile.occasionCode);
      return occasion ? [{ tile, occasion, key: keyOf(occasion.code) }] : [];
    });
    const imageOf = new Map(rootImages.map((root) => [root.slug, root]));
    const roots = tree.filter((root) => root.productCount > 0);

    // Mon ban chay cua tung o can tu chon anh; mot truy van anh MODEL cho ca trang.
    const [occasionPools, rootPools] = await Promise.all([
      Promise.all(
        occasionTiles.map(({ tile, key }) =>
          tile.imageUrl ? [] : this.bestsellers({ occasions: [key] }),
        ),
      ),
      Promise.all(
        roots.map((root) =>
          imageOf.get(root.slug)?.imageUrl ? [] : this.bestsellers({ categories: [root.slug] }),
        ),
      ),
    ]);
    const modelImages = await this.modelImages([...occasionPools, ...rootPools].flat());
    const used = new Set<string>();
    const occasionCounts = new Map(
      (overview.facets?.occasions ?? []).map((facet) => [facet.value, facet.count]),
    );

    const occasionTileResponses: HomeOccasionTileResponse[] = occasionTiles.map(
      ({ tile, occasion, key }, index) => ({
        id: tile.id,
        occasion: { code: occasion.code, name: occasion.name },
        label: tile.label || occasion.name,
        count: occasionCounts.get(key) ?? 0,
        imageUrl: tile.imageUrl || pickTileImage(occasionPools[index]!, modelImages, used),
        href: `/tim-kiem?occasions=${key}`,
      }),
    );

    const categoryTiles: HomeCategoryTileResponse[] = roots.map((root, index) => {
      const own = imageOf.get(root.slug);
      return {
        slug: root.slug,
        name: root.name,
        productCount: root.productCount,
        imageUrl: own?.imageUrl || pickTileImage(rootPools[index]!, modelImages, used),
        imageAlt: own?.imageUrl ? (own.imageAlt ?? null) : null,
        children: root.children
          .filter((child) => child.productCount > 0)
          .map((child) => ({
            slug: child.slug,
            name: child.name,
            productCount: child.productCount,
          })),
      };
    });

    return {
      hero: { ...config.hero },
      summary: {
        productCount: overview.total,
        audiences: (overview.facets?.audience ?? [])
          .filter((audience) => audience.count > 0)
          .map((audience) => ({
            value: audience.value,
            label: AUDIENCE_LABELS[audience.value],
            count: audience.count,
          })),
      },
      occasionTiles: occasionTileResponses,
      categoryTiles,
      looks,
      blocks,
      visibility: {
        showOccasionTiles: config.visibility.showOccasionTiles,
        showLooks: config.visibility.showLooks,
        showCategoryTiles: config.visibility.showCategoryTiles,
        showAudienceLinks: config.visibility.showAudienceLinks,
      },
    };
  }

  private async block(block: HomepageProductBlockConfig): Promise<HomeProductBlockResponse> {
    const query = blockQuery(block);
    const page = usesSearchEngine(query)
      ? await this.catalog.list(query)
      : await this.products.list(query);
    return {
      id: block.id,
      title: block.title,
      eyebrow: block.eyebrow,
      linkUrl: block.linkUrl,
      linkLabel: block.linkLabel,
      items: page.items,
    };
  }

  private async bestsellers(filter: Partial<ListProductsQuery>): Promise<ProductResponse[]> {
    const page = await this.catalog.list(
      listQuery({ ...filter, sort: 'bestselling', pageSize: IMAGE_POOL }),
    );
    return page.items;
  }

  /** Anh nguoi mac dau tien (theo sort_order) cua tung san pham co anh kind=MODEL. */
  private async modelImages(candidates: readonly ProductResponse[]): Promise<Map<string, string>> {
    const ids = [...new Set(candidates.map((product) => product.id))];
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.productImage.findMany({
      where: { productId: { in: ids }, kind: 'MODEL' },
      orderBy: [{ sortOrder: 'asc' }],
      select: { productId: true, url: true },
    });
    const byProduct = new Map<string, string>();
    for (const row of rows)
      if (!byProduct.has(row.productId)) byProduct.set(row.productId, row.url);
    return byProduct;
  }

  /** Cung sequence CatalogSearchService dung; null khi khong doc duoc thi khong cache. */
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
}
