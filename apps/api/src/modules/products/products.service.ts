import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InventoryService } from '../inventory/index.js';
import { isUniqueViolationError, lockCategoryBySlug } from './category-visibility.js';
import { ListProductsQuery } from './dto/list-products.query.js';
import { ProductListResponse, ProductResponse } from './dto/product.response.js';
import { ProductDetailResponse } from './dto/product-detail.response.js';
import { resolveFit, resolveOccasions } from './enrichment.js';
import { toShopCodes } from './import/catalog-codes.js';
import type { ImportProductRow, ImportRowResult } from './import/import.types.js';
import { ImportRowError } from './import/import-row.error.js';
import { sourceSlug } from './import/slug.js';
import { validateRow } from './import/validate-row.js';
import { importedContent } from './product-content.js';
import { replaceProductOccasions } from './product-occasions.js';
import { lockProductStatus, productStatusChange } from './product-status.js';
import { audienceFrom } from './search/audience.js';
import { colorFamily } from './search/color-family.js';
import { chartInclude, productChart } from './sizing/chart.js';
import { withProductStock } from './stock.js';
import {
  storefrontProductInclude,
  storefrontProductWhere,
  toProductResponse,
  visibleCategory,
} from './storefront.js';
import { nextStyleNumber } from './style-number.js';

const detailProductInclude = {
  category: { include: { parent: true, defaultSizeChart: { include: chartInclude } } },
  sizeChart: { include: chartInclude },
  brand: { select: { name: true } },
  images: { orderBy: { sortOrder: 'asc' }, include: { color: true } },
  variants: { where: { isActive: true }, include: { color: true, size: true } },
  // Chi dip dang bat, theo thu tu hien thi; nguon (CRAWL/RULE/ADMIN) khong lo ra cua hang.
  occasions: {
    where: { occasion: { isActive: true } },
    orderBy: { occasion: { sortOrder: 'asc' } },
    select: { occasion: { select: { code: true, name: true } } },
  },
} as const;

const cartVariantInclude = {
  color: true,
  size: true,
  product: {
    include: {
      category: { include: { parent: true } },
      images: { orderBy: { sortOrder: 'asc' } },
      variants: { where: { isActive: true }, select: { id: true }, take: 1 },
    },
  },
} as const;

type CartVariant = Prisma.ProductVariantGetPayload<{ include: typeof cartVariantInclude }>;

export interface VariantForCart {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  variantLabel: string;
  price: string;
  categorySlug?: string;
  parentCategorySlug?: string;
  imageUrl: string | null;
  isActive: boolean;
  productAvailable?: boolean;
}

/** VariantForCart kem ma mau va ma co de dung lien ket mo dung bien the tren trang san pham. */
export interface VariantForAlert extends VariantForCart {
  colorCode: string;
  sizeCode: string;
}

type ImportSuccess = Extract<ImportRowResult, { status: 'created' | 'updated' }>;

/** Danh muc goc va doi tuong cua san pham trong gio, cho luat goi y mua them cua Cart (ADR-219). */
export interface SuggestionContext {
  productId: string;
  rootCategorySlug: string;
  audience: string | null;
}

/** Ung vien goi y mua them: the san pham (kem stockStatus), danh muc goc va doi tuong. */
export interface SuggestionCandidate {
  product: ProductResponse;
  rootCategorySlug: string;
  audience: string | null;
}

const suggestionInclude = {
  ...storefrontProductInclude,
  category: { include: { parent: { select: { slug: true } } } },
} satisfies Prisma.ProductInclude;

/**
 * Tang nghiep vu. Controller khong duoc goi thang Prisma, phai di qua day (ESLint chan).
 * Ly do: khi mot phan he khac can doc san pham, no tiem service nay qua index.js,
 * chu khong tu viet cau truy van vao bang cua nguoi khac.
 */
@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async importProducts(rows: ImportProductRow[]): Promise<ImportRowResult[]> {
    const results: ImportRowResult[] = [];
    for (const row of rows) {
      try {
        const result = await this.prisma.$transaction((tx) => this.importOne(tx, row));
        results.push(result);
      } catch (error) {
        if (error instanceof ImportRowError) {
          results.push({
            sourceKey: row.sourceKey,
            status: 'failed',
            reason: error.reason,
            detail: error.message,
          });
        } else {
          throw error; // lỗi DB/lập trình: phải lộ ra để sửa, không đổi thành "dòng lỗi"
        }
      }
    }
    return results;
  }

  private async importOne(
    tx: Prisma.TransactionClient,
    sourceRow: ImportProductRow,
  ): Promise<ImportSuccess> {
    // Ma nguon YODY doi sang ma cua shop ngay o cua nap (ADR-216): lan nap sau khong tao lai yody-.
    const row = toShopCodes(sourceRow);
    const invalid = validateRow(row);
    if (invalid) throw invalid;

    const category = await lockCategoryBySlug(tx, row.categorySlug);
    if (!category) {
      throw new ImportRowError(
        'CATEGORY_NOT_FOUND',
        `Danh mục lá không tồn tại: ${row.categorySlug}`,
      );
    }
    const childCount = await tx.category.count({ where: { parentId: category.id } });
    if (childCount > 0) {
      throw new ImportRowError(
        'CATEGORY_NOT_FOUND',
        `Danh mục lá không tồn tại: ${row.categorySlug}`,
      );
    }
    const rootCategorySlug = category.parentId
      ? ((
          await tx.category.findUnique({ where: { id: category.parentId }, select: { slug: true } })
        )?.slug ?? null)
      : category.slug;

    const sizeCodes = [...new Set(row.variants.map((v) => v.sizeCode ?? 'FREE'))];
    const sizes = await tx.size.findMany({
      where: { code: { in: sizeCodes } },
      select: { id: true, code: true },
    });
    const sizeByCode = new Map(sizes.map((size) => [size.code, size.id]));
    for (const code of sizeCodes) {
      if (!sizeByCode.has(code)) {
        throw new ImportRowError('SIZE_NOT_FOUND', `Cỡ không tồn tại: ${code}`);
      }
    }

    const skus = [...new Set(row.variants.map((v) => v.sku))];
    const matches = await tx.productVariant.findMany({
      where: { sku: { in: skus } },
      select: { productId: true },
    });
    const productIds = new Set(matches.map((match) => match.productId));
    if (productIds.size > 1) {
      throw new ImportRowError('SKU_CONFLICT', 'SKU trong dòng thuộc nhiều sản phẩm');
    }
    const existingProductId = [...productIds][0];
    // Khoa truoc metadata/variants/images, cung thu tu voi admin. Doc hold sau khoa,
    // khong dung snapshot tu luc tim SKU de tranh import mo lai san pham vua ngung ban.
    const status = existingProductId ? await lockProductStatus(tx, existingProductId) : undefined;
    if (existingProductId && !status) throw new Error('Sản phẩm biến mất trong lúc import');
    if (status?.isCustom) {
      throw new ImportRowError('SKU_CONFLICT', 'SKU thuộc sản phẩm tạo tay bởi quản trị viên');
    }

    const brand = row.brand
      ? await tx.brand.upsert({
          where: { slug: row.brand.slug },
          create: { slug: row.brand.slug, name: row.brand.name },
          update: {},
        })
      : null;

    const colorByCode = new Map<string, string>();
    for (const variant of row.variants) {
      const code = variant.color?.code ?? 'mac-dinh';
      if (colorByCode.has(code)) continue;
      const color = await tx.color.upsert({
        where: { code },
        create: {
          code,
          name: variant.color?.name ?? 'Mặc định',
          hex: variant.color?.hex ?? null,
        },
        update: {}, // danh sách mở; màu cũ giữ tên và mã hex hiện có
      });
      colorByCode.set(code, color.id);
    }

    const first = row.variants[0];
    if (!first) throw new ImportRowError('NO_VARIANT', 'Sản phẩm phải có ít nhất một biến thể');
    let priceFrom = new Prisma.Decimal(first.salePrice ?? first.listPrice);
    for (const variant of row.variants.slice(1)) {
      const price = new Prisma.Decimal(variant.salePrice ?? variant.listPrice);
      if (price.lt(priceFrom)) priceFrom = price;
    }

    const isMediaManagedByAdmin = Boolean(status?.imagesManagedByAdmin);
    let existingImagesForCompare: { url: string; alt: string | null; colorId: string | null }[] =
      [];
    let effectiveHasImages = row.images.length > 0;
    if (existingProductId) {
      if (isMediaManagedByAdmin) {
        const currentImgCount =
          typeof tx.productImage.count === 'function'
            ? await tx.productImage.count({ where: { productId: existingProductId } })
            : ((
                await tx.productImage.findMany?.({
                  where: { productId: existingProductId },
                  select: { id: true },
                })
              )?.length ?? 0);
        effectiveHasImages = currentImgCount > 0;
      } else if (typeof tx.productImage.findMany === 'function') {
        existingImagesForCompare =
          (await tx.productImage.findMany({
            where: { productId: existingProductId },
            orderBy: { sortOrder: 'asc' },
            select: { url: true, alt: true, colorId: true },
          })) ?? [];
      }
    }

    const incomingImages = row.images.map((image) => ({
      url: image.url,
      alt: image.alt ?? null,
      colorId: image.colorCode ? (colorByCode.get(image.colorCode) ?? null) : null,
    }));

    const imagesChangedByImport =
      Boolean(existingProductId) &&
      !isMediaManagedByAdmin &&
      (existingImagesForCompare.length !== incomingImages.length ||
        incomingImages.some(
          (img, idx) =>
            existingImagesForCompare[idx]?.url !== img.url ||
            (existingImagesForCompare[idx]?.alt ?? null) !== img.alt ||
            (existingImagesForCompare[idx]?.colorId ?? null) !== img.colorId,
        ));

    // Dang va dip mac suy tu du lieu nguon (ADR-216); quan tri da sua truong nao thi giu nguyen.
    const managed = status?.adminContentFields ?? [];
    const enrichmentInput = {
      name: managed.includes('name') && status ? status.name : row.name,
      attributes: row.attributes,
      rootCategorySlug,
    };
    const fit = managed.includes('fit') ? undefined : resolveFit(enrichmentInput);
    const productData = {
      categoryId: category.id,
      brandId: brand?.id ?? null,
      name: row.name,
      description: row.description ?? null,
      material: row.material ?? null,
      careInstructions: row.careInstructions ?? null,
      attributes:
        row.attributes === undefined ? Prisma.DbNull : (row.attributes as Prisma.InputJsonObject),
      priceFrom,
      // Suy tu slug danh muc nguon luc nap; nap lai thi cap nhat theo nguon (3.2b, ADR-019).
      audience: audienceFrom(row.attributes, row.name),
      ...(fit === undefined ? {} : { fit: fit?.fit ?? null, fitSource: fit?.source ?? null }),
    };
    const hasImages = row.images.length > 0;
    const product = status
      ? await tx.product.update({
          where: { id: status.id },
          data: {
            ...productData,
            ...importedContent(status, productData),
            ...(imagesChangedByImport ? { imagesVersion: { increment: 1 } } : {}),
          },
        })
      : await tx.product.create({
          data: {
            ...productData,
            isActive: hasImages,
            slug: sourceSlug(row.name, row.sourceKey),
            styleNumber: await nextStyleNumber(tx),
          },
        });
    if (!managed.includes('occasions')) {
      await replaceProductOccasions(tx, product.id, resolveOccasions(enrichmentInput));
    }

    for (const variant of row.variants) {
      const code = variant.color?.code ?? 'mac-dinh';
      const sizeCode = variant.sizeCode ?? 'FREE';
      const colorId = colorByCode.get(code);
      const sizeId = sizeByCode.get(sizeCode);
      if (!colorId || !sizeId) throw new Error('Thiếu màu/cỡ sau khi đã kiểm tra');

      const existingVariant = await tx.productVariant.findUnique({
        where: { sku: variant.sku },
        select: {
          id: true,
          productId: true,
          colorId: true,
          sizeId: true,
          listPrice: true,
          salePrice: true,
          isActive: true,
          adminManagedFields: true,
        },
      });

      if (!existingVariant) {
        const listPrice = new Prisma.Decimal(variant.listPrice);
        const salePrice =
          variant.salePrice === undefined ? null : new Prisma.Decimal(variant.salePrice);
        try {
          await tx.productVariant.create({
            data: {
              sku: variant.sku,
              productId: product.id,
              colorId,
              sizeId,
              listPrice,
              salePrice,
              isActive: true,
              isCustom: false,
              adminManagedFields: [],
            },
          });
        } catch (error) {
          if (!isUniqueViolationError(error)) throw error;
          throw new ImportRowError(
            'SKU_CONFLICT',
            `SKU ${variant.sku} hoặc tổ hợp màu/cỡ của biến thể đã tồn tại`,
          );
        }
      } else {
        if (
          existingVariant.productId !== product.id ||
          existingVariant.colorId !== colorId ||
          existingVariant.sizeId !== sizeId
        ) {
          throw new ImportRowError(
            'SKU_CONFLICT',
            `SKU ${variant.sku} đã tồn tại với sản phẩm/màu/cỡ khác`,
          );
        }

        const managed = existingVariant.adminManagedFields ?? [];
        const sourceList = new Prisma.Decimal(variant.listPrice);
        const sourceSale =
          variant.salePrice === undefined ? null : new Prisma.Decimal(variant.salePrice);

        const effectiveList = managed.includes('listPrice')
          ? existingVariant.listPrice
          : sourceList;
        const effectiveSale = managed.includes('salePrice')
          ? existingVariant.salePrice
          : sourceSale;

        let finalList = effectiveList;
        let finalSale = effectiveSale;

        // Bang nhau cung la xung dot: DB chi nhan sale_price < list_price, ghi vao thi loi CHECK
        // khong phai ImportRowError nen dung ca lo (BUG-032).
        if (effectiveSale !== null && effectiveSale.gte(effectiveList)) {
          this.logger.warn(
            `[Import Catalog] Xung đột cặp giá hợp nhất cho SKU ${variant.sku}: ` +
              `effectiveSalePrice (${effectiveSale}) >= effectiveListPrice (${effectiveList}). ` +
              `Bảo vệ dữ liệu: Giữ nguyên cả cặp giá hiện có trong DB (listPrice: ${existingVariant.listPrice}, salePrice: ${existingVariant.salePrice}).`,
          );
          finalList = existingVariant.listPrice;
          finalSale = existingVariant.salePrice;
        }

        const effectiveIsActive = managed.includes('isActive') ? existingVariant.isActive : true;

        await tx.productVariant.update({
          where: { sku: variant.sku },
          data: {
            listPrice: finalList,
            salePrice: finalSale,
            isActive: effectiveIsActive,
          },
        });
      }
    }
    await tx.productVariant.updateMany({
      where: {
        productId: product.id,
        sku: { notIn: skus },
        isCustom: false,
        NOT: { adminManagedFields: { has: 'isActive' } },
      },
      data: { isActive: false },
    });

    const allActiveVariants = await tx.productVariant.findMany({
      where: { productId: product.id, isActive: true },
      select: { listPrice: true, salePrice: true },
    });
    const hasActiveVariants = allActiveVariants.length > 0;
    const variantsForPrice = hasActiveVariants
      ? allActiveVariants
      : await tx.productVariant.findMany({
          where: { productId: product.id },
          select: { listPrice: true, salePrice: true },
        });
    const finalPriceFrom =
      variantsForPrice.length > 0
        ? Prisma.Decimal.min(...variantsForPrice.map((v) => v.salePrice ?? v.listPrice))
        : priceFrom;
    const finalStatus = status
      ? productStatusChange(status, status.adminDisabled, effectiveHasImages, hasActiveVariants)
      : { isActive: hasImages && hasActiveVariants };
    await tx.product.update({
      where: { id: product.id },
      data: { ...finalStatus, priceFrom: finalPriceFrom },
    });

    if (!isMediaManagedByAdmin) {
      for (const [sortOrder, imageData] of incomingImages.entries()) {
        await tx.productImage.upsert({
          where: { productId_sortOrder: { productId: product.id, sortOrder } },
          create: { productId: product.id, sortOrder, ...imageData },
          update: imageData,
        });
      }
      await tx.productImage.deleteMany({
        where: { productId: product.id, sortOrder: { gte: incomingImages.length } },
      });
    }

    return {
      sourceKey: row.sourceKey,
      status: existingProductId ? 'updated' : 'created',
      productId: product.id,
      slug: product.slug,
    };
  }

  async list(query: ListProductsQuery): Promise<ProductListResponse> {
    const { search, categorySlug } = query;

    const where: Prisma.ProductWhereInput = storefrontProductWhere({
      category: categorySlug
        ? {
            AND: [
              visibleCategory,
              { OR: [{ slug: categorySlug }, { parent: { slug: categorySlug } }] },
            ],
          }
        : visibleCategory,
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
      ...(query.featured ? { isFeatured: true } : {}),
    });
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      query.sort === 'price_asc'
        ? [{ priceFrom: 'asc' }, { id: 'asc' }]
        : query.sort === 'price_desc'
          ? [{ priceFrom: 'desc' }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'asc' }];

    // Dem va lay du lieu trong cung mot giao dich de hai con so luon khop nhau.
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: storefrontProductInclude,
        orderBy,
        skip: skipOf(query),
        take: query.pageSize,
      }),
    ]);

    return toPage(
      await withProductStock(
        rows.map((row) => toProductResponse(row)),
        rows,
        this.inventory,
      ),
      total,
      query,
    );
  }

  async findBySlug(slug: string): Promise<ProductDetailResponse> {
    const row = await this.prisma.product.findFirst({
      where: storefrontProductWhere({ slug }),
      include: detailProductInclude,
    });
    if (!row) throw new NotFoundException(`Không tìm thấy sản phẩm: ${slug}`);

    const variants = [...row.variants].sort(
      (a, b) => a.size.sortOrder - b.size.sortOrder || a.color.code.localeCompare(b.color.code),
    );
    // family dung cung ham phan ho voi bo loc, de web mo tu ?color=<ho> khop dung mau (BUG-068).
    const colors = [
      ...new Map(
        variants.map((variant) => [
          variant.color.code,
          {
            code: variant.color.code,
            name: variant.color.name,
            hex: variant.color.hex,
            family: colorFamily(variant.color.name, variant.color.hex),
          },
        ]),
      ).values(),
    ];
    const quantities = await this.inventory.getAvailableQuantities(
      variants.map((variant) => variant.id),
    );
    const [summary] = await withProductStock([toProductResponse(row)], [row], this.inventory);
    return {
      ...summary,
      material: row.material,
      careInstructions: row.careInstructions,
      fit: row.fit,
      occasions: row.occasions.map(({ occasion }) => ({
        code: occasion.code,
        name: occasion.name,
      })),
      breadcrumb: [
        ...(row.category.parent
          ? [{ name: row.category.parent.name, slug: row.category.parent.slug }]
          : []),
        { name: row.category.name, slug: row.category.slug },
      ],
      colors,
      sizeChart: productChart(
        row.sizeChart,
        row.category.defaultSizeChart,
        variants.map(({ sizeId }) => sizeId),
      ),
      images: row.images.map((image) => ({
        url: image.url,
        alt: image.alt,
        colorCode: image.color?.code ?? null,
        kind: image.kind,
      })),
      variants: variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        colorCode: variant.color.code,
        sizeCode: variant.size.code,
        price: (variant.salePrice ?? variant.listPrice).toString(),
        listPrice: variant.salePrice ? variant.listPrice.toString() : null,
        availableQuantity: quantities.get(variant.id) ?? null,
      })),
    };
  }

  async related(slug: string, limit: number): Promise<ProductResponse[]> {
    const current = await this.prisma.product.findFirst({
      where: {
        slug,
        isActive: true,
        category: visibleCategory,
        variants: { some: { isActive: true } },
      },
      select: { id: true, categoryId: true },
    });
    if (!current) throw new NotFoundException(`Không tìm thấy sản phẩm: ${slug}`);
    const rows = await this.prisma.product.findMany({
      where: storefrontProductWhere({ id: { not: current.id }, categoryId: current.categoryId }),
      include: storefrontProductInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit,
    });
    return withProductStock(
      rows.map((product) => toProductResponse(product)),
      rows,
      this.inventory,
    );
  }

  /** Context for sizing uses the same public visibility and chart resolution as the PDP. */
  async findSizingContext(productId: string, colorCode?: string) {
    const row = await this.prisma.product.findFirst({
      where: storefrontProductWhere({ id: productId }),
      select: {
        sizeChart: { include: chartInclude },
        category: { select: { defaultSizeChart: { include: chartInclude } } },
        variants: {
          where: {
            isActive: true,
            color: colorCode === undefined ? undefined : { code: colorCode },
          },
          select: { id: true, sizeId: true },
        },
      },
    });
    if (!row) throw new NotFoundException('Không tìm thấy sản phẩm');
    const chart = productChart(
      row.sizeChart,
      row.category.defaultSizeChart,
      row.variants.map(({ sizeId }) => sizeId),
    );
    const stockBySize = new Map<string, boolean | null>();
    if (!chart) return { chart, stockBySize };

    const quantities = await this.inventory.getAvailableQuantities(
      row.variants.map(({ id }) => id),
    );
    for (const { id, sizeId } of row.variants) {
      const quantity = quantities.get(id);
      const previous = stockBySize.get(sizeId);
      const inStock = quantity === undefined || quantity === null ? null : quantity > 0;
      stockBySize.set(
        sizeId,
        previous === true || inStock === true
          ? true
          : previous === null || inStock === null
            ? null
            : false,
      );
    }
    return { chart, stockBySize };
  }

  async getVariantForCart(
    variantId: string,
    transaction?: Prisma.TransactionClient,
  ): Promise<VariantForCart | null> {
    return (await this.getVariantsForCart([variantId], transaction))[0] ?? null;
  }

  async getVariantsForCart(
    variantIds: string[],
    transaction?: Prisma.TransactionClient,
  ): Promise<VariantForCart[]> {
    if (variantIds.length === 0) return [];

    const variants = await (transaction ?? this.prisma).productVariant.findMany({
      where: { id: { in: variantIds } },
      include: cartVariantInclude,
    });
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    return variantIds.flatMap((id) => {
      const variant = byId.get(id);
      return variant ? [this.toVariantForCart(variant)] : [];
    });
  }

  /** Bao khi co hang (UC-13.4): nhu getVariantsForCart, them ma mau/co; thu tu khong theo dau vao. */
  async getVariantsForAlert(variantIds: string[]): Promise<VariantForAlert[]> {
    if (variantIds.length === 0) return [];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: cartVariantInclude,
    });
    return variants.map((variant) => ({
      ...this.toVariantForCart(variant),
      colorCode: variant.color.code,
      sizeCode: variant.size.code,
    }));
  }

  private toVariantForCart(variant: CartVariant): VariantForCart {
    const images = variant.product.images;
    const image =
      images.find((item) => item.colorId === variant.colorId) ??
      images.find((item) => item.colorId === null) ??
      images[0];
    const labelParts = [
      variant.size.code === 'FREE' ? null : variant.size.code,
      variant.color.code === 'mac-dinh' ? null : variant.color.name,
    ].filter((part): part is string => part !== null);

    const category = variant.product.category;
    const isCategoryActive = category.isActive && (!category.parent || category.parent.isActive);
    const hasActiveVariant = variant.isActive || (variant.product.variants?.length ?? 0) > 0;
    const productAvailable =
      variant.product.isActive && isCategoryActive && images.length > 0 && hasActiveVariant;

    return {
      variantId: variant.id,
      productId: variant.productId,
      productSlug: variant.product.slug,
      name: variant.product.name,
      variantLabel: labelParts.join(' / '),
      price: (variant.salePrice ?? variant.listPrice).toString(),
      categorySlug: category.slug,
      ...(category.parent ? { parentCategorySlug: category.parent.slug } : {}),
      imageUrl: image?.url ?? null,
      isActive: variant.isActive && variant.product.isActive && isCategoryActive,
      productAvailable,
    };
  }

  /** Id san pham dang ban theo slug, cho trang danh gia; an hay khong ton tai thi 404 nhu trang chi tiet. */
  async storefrontProductId(slug: string): Promise<string> {
    const row = await this.prisma.product.findFirst({
      where: storefrontProductWhere({ slug }),
      select: { id: true },
    });
    if (!row) throw new NotFoundException(`Không tìm thấy sản phẩm: ${slug}`);
    return row.id;
  }

  /**
   * Id nao trong `ids` dang mo tren cua hang, cung luat trang chi tiet (`storefrontProductWhere`).
   * Phan he khac dung de khong nhan danh gia san pham da an (ADR-123); mot truy van cho ca lo.
   */
  async visibleProductIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.prisma.product.findMany({
      where: storefrontProductWhere({ id: { in: [...new Set(ids)] } }),
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }

  /** Nhu `visibleProductIds` nhung theo `slug` (slug khong doi sau khi tao): dong don chi giu ban chup. */
  async visibleProductSlugs(slugs: readonly string[]): Promise<Set<string>> {
    if (slugs.length === 0) return new Set();
    const rows = await this.prisma.product.findMany({
      where: storefrontProductWhere({ slug: { in: [...new Set(slugs)] } }),
      select: { slug: true },
    });
    return new Set(rows.map((row) => row.slug));
  }

  /** Danh muc goc va doi tuong cua cac san pham (ke ca dang an), cho goi y mua them (ADR-219). */
  async suggestionContext(productIds: readonly string[]): Promise<SuggestionContext[]> {
    if (productIds.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: [...new Set(productIds)] } },
      select: {
        id: true,
        audience: true,
        category: { select: { slug: true, parent: { select: { slug: true } } } },
      },
    });
    return rows.map((row) => ({
      productId: row.id,
      rootCategorySlug: row.category.parent?.slug ?? row.category.slug,
      audience: row.audience,
    }));
  }

  /**
   * San pham dang hien de goi y mua them (ADR-219): moi danh muc goc con lai toi da `perRoot` mon moi
   * nhat, theo thu tu danh muc goc. Luat (bo danh muc goc nao, doi tuong nao) do Cart quyet va truyen
   * vao; `audiences` rong la khong loc, co thi nhan them mon unisex va mon chua gan doi tuong.
   */
  async suggestionPool(opts: {
    excludeProductIds: readonly string[];
    excludeRootSlugs: readonly string[];
    audiences: readonly string[];
    perRoot: number;
  }): Promise<SuggestionCandidate[]> {
    const roots = await this.prisma.category.findMany({
      where: { parentId: null, isActive: true, slug: { notIn: [...opts.excludeRootSlugs] } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    const audienceWhere: Prisma.ProductWhereInput =
      opts.audiences.length > 0
        ? { OR: [{ audience: { in: [...opts.audiences, 'unisex'] } }, { audience: null }] }
        : {};
    const groups = await Promise.all(
      roots.map((root) =>
        this.prisma.product.findMany({
          where: storefrontProductWhere({
            id: { notIn: [...opts.excludeProductIds] },
            category: { AND: [visibleCategory, { OR: [{ id: root.id }, { parentId: root.id }] }] },
            ...audienceWhere,
          }),
          include: suggestionInclude,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          take: opts.perRoot,
        }),
      ),
    );
    const rows = groups.flat();
    const cards = await withProductStock(
      rows.map((row) => toProductResponse(row)),
      rows,
      this.inventory,
    );
    return rows.map((row, index) => ({
      product: cards[index]!,
      rootCategorySlug: row.category.parent?.slug ?? row.category.slug,
      audience: row.audience,
    }));
  }

  /**
   * Ghi lai diem trung binh va so danh gia da duyet (ADR-054). Khoa dong san pham TRUOC khi goi
   * `compute`: o READ COMMITTED moi cau lenh lay snapshot moi, nen giao dich vao sau doi khoa roi
   * tinh lai tren du lieu da gom thay doi cua giao dich truoc, khong ghi de bang so cu.
   */
  async updateRatingSummary(
    productId: string,
    transaction: Prisma.TransactionClient,
    compute: () => Promise<{ average: number; count: number }>,
  ): Promise<void> {
    await transaction.$queryRaw`SELECT id FROM public.products WHERE id = ${productId}::uuid FOR UPDATE`;
    const { average, count } = await compute();
    // SQL tho: @updatedAt cua Prisma khong nhay, "cap nhat luc" o trang quan tri chi doi khi shop sua
    // san pham. Trigger muc cau lenh van tang catalog_revision de danh sach nap lai diem moi.
    await transaction.$executeRaw`
      UPDATE public.products
      SET rating_average = ${average.toFixed(2)}::numeric, rating_count = ${count}
      WHERE id = ${productId}::uuid`;
  }
}
