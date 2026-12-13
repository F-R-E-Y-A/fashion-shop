import { Injectable, NotFoundException } from '@nestjs/common';

import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../infra/prisma/prisma.service.js';
import { InventoryService } from '../../inventory/index.js';
import type { ProductResponse } from '../dto/product.response.js';
import { withProductStock } from '../stock.js';
import {
  storefrontProductInclude,
  storefrontProductWhere,
  toProductResponse,
} from '../storefront.js';
import type { ListLooksQuery } from './dto/list-looks.query.js';
import type { LookAudience, LookResponse } from './dto/look.response.js';

/** The san pham trong bo: nhu the cua hang, them danh muc cha va ma mau cua anh. */
export const lookProductInclude = {
  ...storefrontProductInclude,
  category: { include: { parent: { select: { slug: true } } } },
  images: {
    ...storefrontProductInclude.images,
    select: { url: true, color: { select: { code: true, name: true, hex: true } } },
  },
} satisfies Prisma.ProductInclude;

export const lookOrder = [
  { sortOrder: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.LookOrderByWithRelationInput[];

const itemOrder = [
  { sortOrder: 'asc' },
  { id: 'asc' },
] satisfies Prisma.LookItemOrderByWithRelationInput[];

const publicLookInclude = {
  occasion: { select: { code: true, name: true, isActive: true } },
  items: {
    orderBy: itemOrder,
    select: {
      sortOrder: true,
      color: { select: { code: true } },
      product: { include: lookProductInclude },
    },
  },
} satisfies Prisma.LookInclude;

type PublicLookRow = Prisma.LookGetPayload<{ include: typeof publicLookInclude }>;
type LookProductRow = Prisma.ProductGetPayload<{ include: typeof lookProductInclude }>;

/** Mon cung bo voi mot mon trong gio, cho goi y mua them (ADR-219). */
export interface LookCompanion {
  lookId: string;
  product: ProductResponse;
  rootCategorySlug: string;
  audience: string | null;
}

/** Bo hien duoc tren cua hang: dang bat, co mon, va MOI mon con ban (ADR-217). */
export function publicLookWhere(extra: Prisma.LookWhereInput = {}): Prisma.LookWhereInput {
  return {
    isActive: true,
    items: { some: {}, every: { product: storefrontProductWhere() } },
    AND: [extra],
  };
}

const inStock = (quantity: number | null | undefined) =>
  quantity === undefined || quantity === null || quantity > 0;

/**
 * Mon con hang: co mau goi y thi xet bien the cua mau do (mau khong con thi xet ca san pham).
 * Ton chua biet (chua co dong inventory) coi la con, cung luat bo loc cua tim kiem.
 */
export function lookItemAvailable(
  variants: ReadonlyArray<{ id: string; color: { code: string } }>,
  colorCode: string | null,
  quantities: ReadonlyMap<string, number | null>,
): boolean {
  const ofColor = colorCode ? variants.filter((variant) => variant.color.code === colorCode) : [];
  const pool = ofColor.length > 0 ? ofColor : variants;
  return pool.some((variant) => inStock(quantities.get(variant.id)));
}

/** The san pham; co mau goi y va co anh mau do thi dung anh do lam anh chinh. */
export function lookProductCard(row: LookProductRow, colorCode: string | null): ProductResponse {
  const card = toProductResponse(row);
  const image = colorCode ? row.images.find((img) => img.color?.code === colorCode) : undefined;
  if (!image || image.url === card.imageUrl) return card;
  return {
    ...card,
    imageUrl: image.url,
    hoverImageUrl: card.hoverImageUrl === image.url ? card.imageUrl : card.hoverImageUrl,
  };
}

const rootSlugOf = (row: LookProductRow) => row.category.parent?.slug ?? row.category.slug;

/**
 * Doc bo phoi cho cua hang (ADR-217). Ghi thuoc AdminLooksService; phan he khac (cart) chi goi
 * `companionsOf` qua index.ts.
 */
@Injectable()
export class LooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async list(query: Pick<ListLooksQuery, 'audience' | 'occasion' | 'limit'>) {
    const filters: Prisma.LookWhereInput[] = [];
    if (query.audience) {
      filters.push({
        OR: [{ audience: query.audience }, { audience: 'unisex' }, { audience: null }],
      });
    }
    if (query.occasion) filters.push({ occasion: { code: query.occasion, isActive: true } });
    const rows = await this.prisma.look.findMany({
      where: publicLookWhere({ AND: filters }),
      include: publicLookInclude,
      orderBy: lookOrder,
      take: query.limit,
    });
    return this.toResponses(rows);
  }

  /** Bo chua mot san pham; san pham an hay khong ton tai thi 404 nhu trang chi tiet. */
  async forProduct(slug: string, limit: number): Promise<LookResponse[]> {
    const product = await this.prisma.product.findFirst({
      where: storefrontProductWhere({ slug }),
      select: { id: true },
    });
    if (!product) throw new NotFoundException(`Không tìm thấy sản phẩm: ${slug}`);
    const rows = await this.prisma.look.findMany({
      where: publicLookWhere({ items: { some: { productId: product.id } } }),
      include: publicLookInclude,
      orderBy: lookOrder,
      take: limit,
    });
    return this.toResponses(rows);
  }

  /**
   * Mon khac cung bo voi `productIds`, theo thu tu bo roi thu tu mon. Chi bo dang bat va mon dang
   * hien tren cua hang; bo khong can du mon hien (goi y tung mon, khong hien ca bo).
   */
  async companionsOf(productIds: readonly string[]): Promise<LookCompanion[]> {
    const ids = [...new Set(productIds)];
    if (ids.length === 0) return [];
    const looks = await this.prisma.look.findMany({
      where: { isActive: true, items: { some: { productId: { in: ids } } } },
      orderBy: lookOrder,
      select: {
        id: true,
        items: {
          where: { productId: { notIn: ids }, product: storefrontProductWhere() },
          orderBy: itemOrder,
          select: { color: { select: { code: true } }, product: { include: lookProductInclude } },
        },
      },
    });
    const flat = looks.flatMap((look) => look.items.map((item) => ({ lookId: look.id, item })));
    const cards = await withProductStock(
      flat.map(({ item }) => lookProductCard(item.product, item.color?.code ?? null)),
      flat.map(({ item }) => item.product),
      this.inventory,
    );
    return flat.map(({ lookId, item }, index) => ({
      lookId,
      product: cards[index]!,
      rootCategorySlug: rootSlugOf(item.product),
      audience: item.product.audience,
    }));
  }

  private async toResponses(rows: PublicLookRow[]): Promise<LookResponse[]> {
    const products = rows.flatMap((look) => look.items.map((item) => item.product));
    const quantities = await this.inventory.getAvailableQuantities(
      products.flatMap((product) => product.variants.map((variant) => variant.id)),
    );
    const cards = await withProductStock(
      rows.flatMap((look) =>
        look.items.map((item) => lookProductCard(item.product, item.color?.code ?? null)),
      ),
      products,
      this.inventory,
      quantities,
    );
    let cursor = 0;
    return rows.map((look) => {
      const items = look.items.map((item) => {
        const colorCode = item.color?.code ?? null;
        return {
          product: cards[cursor++]!,
          colorCode,
          sortOrder: item.sortOrder,
          available: lookItemAvailable(item.product.variants, colorCode, quantities),
        };
      });
      return {
        id: look.id,
        slug: look.slug,
        title: look.title,
        note: look.note,
        // Cot co CHECK (nam, nu, unisex) trong migration v21_catalog_enrichment.
        audience: look.audience as LookAudience | null,
        occasion:
          look.occasion?.isActive === true
            ? { code: look.occasion.code, name: look.occasion.name }
            : null,
        coverImageUrl: look.coverImageUrl ?? items[0]?.product.imageUrl ?? null,
        items,
      };
    });
  }
}
