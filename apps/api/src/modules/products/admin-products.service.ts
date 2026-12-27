import { createHash } from 'node:crypto';

import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InventoryService } from '../inventory/index.js';
import { type ResolvedMedia, UploadsService, type UploadTicketResponse } from '../uploads/index.js';
import {
  CategoryLockSetChangedError,
  isUniqueViolationError,
  lockCategoriesOrdered,
  lockCategory,
  runCategoryTxWithRetry,
  slugifyCategoryName,
} from './category-visibility.js';
import type { AdminCreateOptionsResponse } from './dto/admin-create-options.response.js';
import type {
  AdminProductDetail,
  AdminProductPage,
  AdminProductSummary,
  AdminProductVariant,
} from './dto/admin-product.response.js';
import type { AdminVariantOptionsResponse } from './dto/admin-variant-options.response.js';
import type {
  BulkPriceAdjustmentDto,
  BulkUpdateProductErrorItem,
  BulkUpdateProductsDto,
  BulkUpdateProductsResponse,
  ImportProductsCsvDto,
  ImportProductsCsvResponse,
  ImportProductsCsvRowResult,
} from './dto/bulk-products.dto.js';
import type {
  AdminProductContent,
  ChangeProductContentDto,
} from './dto/change-product-content.dto.js';
import type {
  AdminProductStatus,
  ChangeProductStatusDto,
} from './dto/change-product-status.dto.js';
import { CATEGORY_SLUG_REGEX } from './dto/create-category.dto.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import { type CreateProductVariantDto, SKU_REGEX } from './dto/create-product-variant.dto.js';
import type { ListAdminProductsQuery } from './dto/list-admin-products.query.js';
import {
  type AdminProductImagesResponse,
  MAX_PRODUCT_IMAGES,
  type UpdateProductImagesDto,
} from './dto/update-product-images.dto.js';
import type { UpdateProductVariantDto } from './dto/update-product-variant.dto.js';
import { CsvParseError, parseCsv } from './import/csv-parser.js';
import { adminContentChange, CONTENT_FIELDS } from './product-content.js';
import { activeOccasions, replaceProductOccasions } from './product-occasions.js';
import { lockProductStatus, productStatusChange } from './product-status.js';
import { nextStyleNumber } from './style-number.js';

const colorSelect = { code: true, name: true, hex: true } as const;
const summarySelect = {
  id: true,
  name: true,
  slug: true,
  styleNumber: true,
  priceFrom: true,
  isActive: true,
  adminDisabled: true,
  statusVersion: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true, isActive: true } },
  brand: { select: { id: true, name: true } },
  images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], take: 1, select: { url: true } },
} satisfies Prisma.ProductSelect;

const occasionSelect = {
  orderBy: { occasion: { sortOrder: 'asc' } },
  select: { source: true, occasion: { select: { code: true, name: true } } },
} satisfies Prisma.Product$occasionsArgs;

const contentSelect = {
  id: true,
  name: true,
  description: true,
  material: true,
  careInstructions: true,
  fit: true,
  fitSource: true,
  occasions: occasionSelect,
  contentVersion: true,
  adminContentFields: true,
} satisfies Prisma.ProductSelect;

/** Dang, nguon dang va dip mac cho trang quan tri (ADR-216); nguon lo ra o day, khong o cua hang. */
function toAdminContent(row: Prisma.ProductGetPayload<{ select: typeof contentSelect }>) {
  return {
    ...row,
    occasions: row.occasions.map(({ source, occasion }) => ({ ...occasion, source })),
  };
}

const imageSelect = {
  id: true,
  url: true,
  alt: true,
  kind: true,
  sortOrder: true,
  color: { select: colorSelect },
} satisfies Prisma.ProductImageSelect;

const detailSelect = {
  ...summarySelect,
  fit: true,
  fitSource: true,
  occasions: occasionSelect,
  contentVersion: true,
  adminContentFields: true,
  imagesVersion: true,
  imagesManagedByAdmin: true,
  isCustom: true,
  createPayloadHash: true,
  description: true,
  material: true,
  careInstructions: true,
  isFeatured: true,
  audience: true,
  updatedAt: true,
  images: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: imageSelect },
  variants: {
    orderBy: [{ size: { sortOrder: 'asc' } }, { color: { code: 'asc' } }, { id: 'asc' }],
    select: {
      id: true,
      sku: true,
      isActive: true,
      isCustom: true,
      adminManagedFields: true,
      updatedAt: true,
      listPrice: true,
      salePrice: true,
      colorId: true,
      sizeId: true,
      size: { select: { code: true } },
      color: { select: colorSelect },
    },
  },
} satisfies Prisma.ProductSelect;

type SummaryRow = Prisma.ProductGetPayload<{ select: typeof summarySelect }>;
function toSummary(row: SummaryRow): AdminProductSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    styleNumber: row.styleNumber,
    category: row.category,
    brand: row.brand,
    priceFrom: row.priceFrom.toString(),
    isActive: row.isActive,
    adminDisabled: row.adminDisabled,
    statusVersion: row.statusVersion,
    createdAt: row.createdAt.toISOString(),
    imageUrl: row.images[0]?.url ?? null,
  };
}

function toVariantResponse(v: {
  id: string;
  sku: string;
  colorId?: string;
  sizeId?: string;
  isActive: boolean;
  isCustom: boolean;
  adminManagedFields: string[];
  updatedAt: Date;
  listPrice: Prisma.Decimal;
  salePrice: Prisma.Decimal | null;
  color: { code: string; name: string; hex: string | null };
  size?: { code: string };
  sizeCode?: string;
}): AdminProductVariant {
  return {
    id: v.id,
    sku: v.sku,
    ...(v.colorId !== undefined ? { colorId: v.colorId } : {}),
    ...(v.sizeId !== undefined ? { sizeId: v.sizeId } : {}),
    isActive: v.isActive,
    isCustom: v.isCustom,
    adminManagedFields: v.adminManagedFields,
    updatedAt: v.updatedAt.toISOString(),
    listPrice: v.listPrice.toString(),
    salePrice: v.salePrice?.toString() ?? null,
    color: v.color,
    sizeCode: v.size?.code ?? v.sizeCode ?? '',
  };
}

function toIsoString(date: Date | string): string {
  if (date instanceof Date) return date.toISOString();
  return new Date(date).toISOString();
}

function parseMoney(val: unknown, fieldName: string): Prisma.Decimal {
  if (typeof val !== 'string' && typeof val !== 'number') {
    throw new BadRequestException(`${fieldName} phải là chuỗi số tiền hợp lệ`);
  }
  const s = String(val).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    throw new BadRequestException(`${fieldName} phải là chuỗi số tiền hợp lệ`);
  }
  const num = Number(s);
  if (!Number.isFinite(num) || num <= 0 || num > 999_999_999) {
    throw new BadRequestException(`${fieldName} phải là số tiền hợp lệ (> 0 và <= 999.999.999)`);
  }
  return new Prisma.Decimal(s);
}

const VALID_AUDIENCES = new Set(['nam', 'nu', 'unisex']);

function mapCatalogWriteError(err: unknown, fallback: string): string {
  if (err instanceof HttpException) {
    const res = err.getResponse();
    if (typeof res === 'string') return res;
    if (res && typeof res === 'object' && 'message' in res) {
      const msg = (res as { message?: unknown }).message;
      if (typeof msg === 'string') return msg;
      if (Array.isArray(msg) && typeof msg[0] === 'string') return msg[0];
    }
    return fallback;
  }
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    if (code === 'P2002') return 'Dữ liệu bị trùng lặp (slug, mã SKU hoặc cặp màu/cỡ đã tồn tại).';
    if (code === 'P2003')
      return 'Tham chiếu danh mục, thương hiệu, màu sắc hoặc kích cỡ không tồn tại.';
    if (code === 'P2025') return 'Bản ghi cần cập nhật không còn tồn tại.';
    if (code === '23514') return 'Dữ liệu vi phạm ràng buộc hợp lệ (giá hoặc thuộc tính sản phẩm).';
    if (code === '22021') return 'Nội dung chứa ký tự không hợp lệ (UTF-8 / ký tự NUL).';
  }
  return fallback;
}

@Injectable()
export class AdminProductsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly uploads?: UploadsService,
    @Optional() private readonly inventory?: InventoryService,
  ) {}

  async createUploadTicket(actorId: string): Promise<UploadTicketResponse> {
    if (!this.uploads) {
      throw new Error('UploadsService chưa được cấu hình');
    }
    return this.uploads.ticket(actorId, 'product');
  }

  async getVariantOptions(): Promise<AdminVariantOptionsResponse> {
    const [colors, sizes] = await Promise.all([
      this.prisma.color.findMany({
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, hex: true },
      }),
      this.prisma.size.findMany({
        orderBy: { sortOrder: 'asc' },
        select: { id: true, code: true, sortOrder: true },
      }),
    ]);
    return { colors, sizes };
  }

  async getCreateOptions(): Promise<AdminCreateOptionsResponse> {
    const [brands, colors, sizes, occasions] = await Promise.all([
      this.prisma.brand.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, slug: true },
      }),
      this.prisma.color.findMany({
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true, hex: true },
      }),
      this.prisma.size.findMany({
        orderBy: { sortOrder: 'asc' },
        select: { id: true, code: true, sortOrder: true },
      }),
      activeOccasions(this.prisma),
    ]);
    return {
      brands,
      colors,
      sizes,
      occasions: occasions.map(({ code, name }) => ({ code, name })),
    };
  }

  async createProduct(actorId: string, input: CreateProductDto): Promise<AdminProductDetail> {
    const normalizedName = input.name.trim();
    const normalizedSlug = input.slug ?? slugifyCategoryName(normalizedName);
    if (
      normalizedSlug.length < 2 ||
      normalizedSlug.length > 120 ||
      !CATEGORY_SLUG_REGEX.test(normalizedSlug)
    ) {
      throw new BadRequestException(
        'Không thể sinh slug hợp lệ từ tên sản phẩm; vui lòng nhập slug rõ ràng.',
      );
    }

    const normalizedBrandId = input.brandId ?? null;
    const normalizedDescription = input.description ?? null;
    const normalizedMaterial = input.material ?? null;
    const normalizedCare = input.careInstructions ?? null;
    const normalizedAudience = input.audience ?? null;
    const normalizedFeatured = input.isFeatured ?? false;

    if (!Array.isArray(input.variants) || input.variants.length === 0) {
      throw new BadRequestException('Sản phẩm phải có ít nhất một biến thể');
    }

    const seenVariantIds = new Set<string>();
    const seenSkus = new Set<string>();
    const seenCombos = new Set<string>();
    const normalizedVariants = input.variants.map((v) => {
      if (seenVariantIds.has(v.id)) {
        throw new BadRequestException('Danh sách biến thể chứa id trùng lặp');
      }
      seenVariantIds.add(v.id);
      if (seenSkus.has(v.sku)) {
        throw new BadRequestException(`Mã SKU "${v.sku}" bị lặp trong cùng yêu cầu`);
      }
      seenSkus.add(v.sku);
      const comboKey = `${v.colorId}:${v.sizeId}`;
      if (seenCombos.has(comboKey)) {
        throw new BadRequestException('Danh sách biến thể chứa cặp màu và cỡ trùng lặp');
      }
      seenCombos.add(comboKey);

      const listPrice = parseMoney(v.listPrice, 'listPrice');
      let salePrice: Prisma.Decimal | null = null;
      if (v.salePrice !== undefined && v.salePrice !== null) {
        salePrice = parseMoney(v.salePrice, 'salePrice');
        if (salePrice.equals(listPrice)) {
          salePrice = null;
        } else if (salePrice.gt(listPrice)) {
          throw new BadRequestException('salePrice phải nhỏ hơn listPrice');
        }
      }
      return {
        id: v.id,
        colorId: v.colorId,
        sizeId: v.sizeId,
        sku: v.sku,
        listPrice,
        salePrice,
        isActive: v.isActive ?? true,
      };
    });

    const rawImages = input.images ?? [];
    if (rawImages.length > MAX_PRODUCT_IMAGES) {
      throw new UnprocessableEntityException({
        error: 'IMAGE_LIMIT_EXCEEDED',
        message: `Chỉ được đính kèm tối đa ${MAX_PRODUCT_IMAGES} ảnh khi tạo sản phẩm`,
      });
    }
    const seenImageIds = new Set<string>();
    const seenImageKeys = new Set<string>();
    const normalizedImages = rawImages.map((img) => {
      if (seenImageIds.has(img.id)) {
        throw new BadRequestException('Danh sách ảnh chứa id trùng lặp');
      }
      seenImageIds.add(img.id);
      if (seenImageKeys.has(img.key)) {
        throw new BadRequestException('Danh sách ảnh chứa khóa tải lên trùng lặp');
      }
      seenImageKeys.add(img.key);
      return {
        id: img.id,
        key: img.key,
        alt: img.alt ?? null,
      };
    });

    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          id: input.id,
          name: normalizedName,
          slug: normalizedSlug,
          categoryId: input.categoryId,
          brandId: normalizedBrandId,
          description: normalizedDescription,
          material: normalizedMaterial,
          careInstructions: normalizedCare,
          audience: normalizedAudience,
          isFeatured: normalizedFeatured,
          variants: normalizedVariants.map((v) => ({
            id: v.id,
            colorId: v.colorId,
            sizeId: v.sizeId,
            sku: v.sku,
            listPrice: v.listPrice.toString(),
            salePrice: v.salePrice?.toString() ?? null,
            isActive: v.isActive,
          })),
          images: normalizedImages,
        }),
      )
      .digest('hex');

    // Đối chiếu UUID với dấu vết bất biến TRƯỚC khi gọi UploadsService.resolveMedia
    const prior = await this.prisma.product.findUnique({
      where: { id: input.id },
      select: { id: true, createPayloadHash: true },
    });
    if (prior) {
      if (prior.createPayloadHash === requestHash) {
        return this.findById(input.id);
      }
      throw new ConflictException({
        error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
        message: 'ID sản phẩm đã tồn tại với thông tin tạo ban đầu khác.',
      });
    }

    const imageKeys = normalizedImages.map((img) => img.key);
    let resolvedMedia: ResolvedMedia[] = [];
    if (imageKeys.length > 0) {
      if (!this.uploads) {
        throw new ServiceUnavailableException('Dịch vụ lưu trữ ảnh chưa được cấu hình');
      }
      resolvedMedia = await this.uploads.resolveMedia(actorId, 'product', imageKeys);
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`
            SELECT pg_advisory_xact_lock(hashtextextended(${`product-create:${input.id}`}, 0))
          `;

          const existingInTx = await tx.product.findUnique({
            where: { id: input.id },
            select: { id: true, createPayloadHash: true },
          });
          if (existingInTx) {
            if (existingInTx.createPayloadHash === requestHash) {
              return this.findDetailInTx(tx, input.id);
            }
            throw new ConflictException({
              error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
              message: 'ID sản phẩm đã tồn tại với thông tin tạo ban đầu khác.',
            });
          }

          const category = await lockCategory(tx, input.categoryId);
          if (!category) {
            throw new NotFoundException('Không tìm thấy danh mục');
          }
          const childCount = await tx.category.count({ where: { parentId: input.categoryId } });
          if (childCount > 0) {
            throw new UnprocessableEntityException({
              error: 'CATEGORY_NOT_LEAF',
              message: 'Chỉ được gắn sản phẩm vào danh mục lá (danh mục không có danh mục con).',
            });
          }

          if (normalizedBrandId) {
            const brand = await tx.brand.findUnique({
              where: { id: normalizedBrandId },
              select: { id: true },
            });
            if (!brand) throw new NotFoundException('Không tìm thấy thương hiệu');
          }

          const uniqueColorIds = [...new Set(normalizedVariants.map((v) => v.colorId))];
          const uniqueSizeIds = [...new Set(normalizedVariants.map((v) => v.sizeId))];
          const [colors, sizes] = await Promise.all([
            tx.color.findMany({ where: { id: { in: uniqueColorIds } }, select: { id: true } }),
            tx.size.findMany({ where: { id: { in: uniqueSizeIds } }, select: { id: true } }),
          ]);
          if (colors.length !== uniqueColorIds.length) {
            throw new NotFoundException('Không tìm thấy màu sắc');
          }
          if (sizes.length !== uniqueSizeIds.length) {
            throw new NotFoundException('Không tìm thấy kích cỡ');
          }

          const [slugConflict, skuConflict, variantIdConflict, imageIdConflict] = await Promise.all(
            [
              tx.product.findUnique({ where: { slug: normalizedSlug }, select: { id: true } }),
              tx.productVariant.findFirst({
                where: { sku: { in: [...seenSkus] } },
                select: { id: true, sku: true },
              }),
              tx.productVariant.findFirst({
                where: { id: { in: [...seenVariantIds] } },
                select: { id: true },
              }),
              seenImageIds.size > 0
                ? tx.productImage.findFirst({
                    where: { id: { in: [...seenImageIds] } },
                    select: { id: true },
                  })
                : Promise.resolve(null),
            ],
          );
          if (slugConflict) {
            throw new ConflictException({
              error: 'SLUG_EXISTS',
              message: 'Slug sản phẩm đã tồn tại trên hệ thống.',
            });
          }
          if (skuConflict) {
            throw new ConflictException({
              error: 'SKU_EXISTS',
              message: `Mã SKU "${skuConflict.sku}" đã tồn tại trên hệ thống.`,
            });
          }
          if (variantIdConflict) {
            throw new ConflictException({
              error: 'VARIANT_ID_EXISTS',
              message: 'ID biến thể đã tồn tại trên hệ thống.',
            });
          }
          if (imageIdConflict) {
            throw new ConflictException({
              error: 'IMAGE_ID_EXISTS',
              message: 'ID ảnh đã tồn tại trên hệ thống.',
            });
          }

          const activeVariants = normalizedVariants.filter((v) => v.isActive);
          const priceSource = activeVariants.length > 0 ? activeVariants : normalizedVariants;
          const priceFrom = Prisma.Decimal.min(
            ...priceSource.map((v) => v.salePrice ?? v.listPrice),
          );

          await tx.product.create({
            data: {
              id: input.id,
              categoryId: input.categoryId,
              brandId: normalizedBrandId,
              name: normalizedName,
              slug: normalizedSlug,
              description: normalizedDescription,
              material: normalizedMaterial,
              careInstructions: normalizedCare,
              audience: normalizedAudience,
              isFeatured: normalizedFeatured,
              priceFrom,
              isActive: false,
              adminDisabled: true,
              statusVersion: 0,
              contentVersion: 0,
              adminContentFields: [...CONTENT_FIELDS],
              // So hieu max + 1 trong cung giao dich READ COMMITTED (ADR-216).
              styleNumber: await nextStyleNumber(tx),
              imagesVersion: resolvedMedia.length > 0 ? 1 : 0,
              imagesManagedByAdmin: resolvedMedia.length > 0,
              isCustom: true,
              createPayloadHash: requestHash,
            },
          });

          await tx.productVariant.createMany({
            data: normalizedVariants.map((v) => ({
              id: v.id,
              productId: input.id,
              colorId: v.colorId,
              sizeId: v.sizeId,
              sku: v.sku,
              listPrice: v.listPrice,
              salePrice: v.salePrice,
              isActive: v.isActive,
              isCustom: true,
              adminManagedFields: ['listPrice', 'salePrice', 'isActive'],
            })),
          });

          if (resolvedMedia.length > 0) {
            await this.uploads!.attach(actorId, imageKeys, tx, { purpose: 'product' });
            await tx.productImage.createMany({
              data: normalizedImages.map((img, sortOrder) => ({
                id: img.id,
                productId: input.id,
                colorId: null,
                url: resolvedMedia[sortOrder]!.url,
                alt: img.alt,
                sortOrder,
              })),
            });
          }

          return this.findDetailInTx(tx, input.id);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (isUniqueViolationError(error)) {
        const existingById = await this.prisma.product.findUnique({
          where: { id: input.id },
          select: { id: true, createPayloadHash: true },
        });
        if (existingById) {
          if (existingById.createPayloadHash === requestHash) {
            return this.findById(input.id);
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'ID sản phẩm đã tồn tại với thông tin tạo ban đầu khác.',
          });
        }
        const slugConflict = await this.prisma.product.findUnique({
          where: { slug: normalizedSlug },
          select: { id: true },
        });
        if (slugConflict) {
          throw new ConflictException({
            error: 'SLUG_EXISTS',
            message: 'Slug sản phẩm đã tồn tại trên hệ thống.',
          });
        }
        const skuConflict = await this.prisma.productVariant.findFirst({
          where: { sku: { in: [...seenSkus] } },
          select: { sku: true },
        });
        if (skuConflict) {
          throw new ConflictException({
            error: 'SKU_EXISTS',
            message: `Mã SKU "${skuConflict.sku}" đã tồn tại trên hệ thống.`,
          });
        }
        throw new ConflictException({
          error: 'CONFLICT',
          message: 'Thông tin sản phẩm hoặc biến thể bị trùng lặp.',
        });
      }
      throw error;
    }
  }

  async createVariant(
    productId: string,
    input: CreateProductVariantDto,
  ): Promise<AdminProductVariant> {
    const listPrice = parseMoney(input.listPrice, 'listPrice');
    let salePrice: Prisma.Decimal | null = null;
    if (input.salePrice !== undefined && input.salePrice !== null) {
      salePrice = parseMoney(input.salePrice, 'salePrice');
      if (salePrice.equals(listPrice)) {
        salePrice = null;
      } else if (salePrice.gt(listPrice)) {
        throw new BadRequestException('salePrice phải nhỏ hơn listPrice');
      }
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await lockProductStatus(tx, productId);
        if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');

        // Idempotency: Kiểm tra nếu id đã tồn tại
        const existingById = await tx.productVariant.findUnique({
          where: { id: input.id },
          include: {
            color: { select: colorSelect },
            size: { select: { code: true } },
          },
        });

        if (existingById) {
          const isSameProduct = existingById.productId === productId;
          const isSameColor = existingById.colorId === input.colorId;
          const isSameSize = existingById.sizeId === input.sizeId;
          const isSameSku = existingById.sku === input.sku;
          const isSameList = existingById.listPrice.equals(listPrice);
          const isSameSale =
            (existingById.salePrice === null && salePrice === null) ||
            (existingById.salePrice !== null &&
              salePrice !== null &&
              existingById.salePrice.equals(salePrice));
          const isSameActive = existingById.isActive === (input.isActive ?? true);

          if (
            isSameProduct &&
            isSameColor &&
            isSameSize &&
            isSameSku &&
            isSameList &&
            isSameSale &&
            isSameActive
          ) {
            return toVariantResponse(existingById);
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'ID biến thể đã tồn tại với thông tin khác.',
          });
        }

        // Kiểm tra trùng SKU
        const existingBySku = await tx.productVariant.findUnique({
          where: { sku: input.sku },
        });
        if (existingBySku) {
          throw new ConflictException({
            error: 'SKU_EXISTS',
            message: 'Mã SKU đã tồn tại trên hệ thống.',
          });
        }

        // Kiểm tra trùng tổ hợp màu/cỡ
        const existingByCombo = await tx.productVariant.findUnique({
          where: {
            productId_colorId_sizeId: {
              productId,
              colorId: input.colorId,
              sizeId: input.sizeId,
            },
          },
        });
        if (existingByCombo) {
          throw new ConflictException({
            error: 'COMBINATION_EXISTS',
            message: 'Sản phẩm đã có biến thể với màu và cỡ này.',
          });
        }

        // Kiểm tra color và size tồn tại
        const [color, size] = await Promise.all([
          tx.color.findUnique({ where: { id: input.colorId } }),
          tx.size.findUnique({ where: { id: input.sizeId } }),
        ]);
        if (!color) throw new NotFoundException('Không tìm thấy màu sắc');
        if (!size) throw new NotFoundException('Không tìm thấy kích cỡ');

        const created = await tx.productVariant.create({
          data: {
            id: input.id,
            productId,
            colorId: input.colorId,
            sizeId: input.sizeId,
            sku: input.sku,
            listPrice,
            salePrice,
            isActive: input.isActive ?? true,
            isCustom: true,
            adminManagedFields: ['listPrice', 'salePrice', 'isActive'],
          },
          include: {
            color: { select: colorSelect },
            size: { select: { code: true } },
          },
        });

        // Tính lại priceFrom
        const activeVariants = await tx.productVariant.findMany({
          where: { productId, isActive: true },
          select: { listPrice: true, salePrice: true },
        });
        let newPriceFrom: Prisma.Decimal;
        if (activeVariants.length > 0) {
          newPriceFrom = Prisma.Decimal.min(
            ...activeVariants.map((v) => v.salePrice ?? v.listPrice),
          );
        } else {
          const allVariants = await tx.productVariant.findMany({
            where: { productId },
            select: { listPrice: true, salePrice: true },
          });
          newPriceFrom =
            allVariants.length > 0
              ? Prisma.Decimal.min(...allVariants.map((v) => v.salePrice ?? v.listPrice))
              : listPrice;
        }

        await tx.product.update({
          where: { id: productId },
          data: { priceFrom: newPriceFrom },
        });

        return toVariantResponse(created);
      });
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const target = (err.meta?.target as string[]) ?? [];
        if (target.includes('sku') || String(err.message).includes('sku')) {
          throw new ConflictException({
            error: 'SKU_EXISTS',
            message: 'Mã SKU đã tồn tại trên hệ thống.',
          });
        }
        throw new ConflictException({
          error: 'COMBINATION_EXISTS',
          message: 'Sản phẩm đã có biến thể với màu và cỡ này.',
        });
      }
      throw err;
    }
  }

  async updateVariant(
    productId: string,
    variantId: string,
    input: UpdateProductVariantDto,
    actorUserId?: string,
  ): Promise<AdminProductVariant> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await lockProductStatus(tx, productId);
        if (!product) throw new NotFoundException('Không tìm thấy sản phẩm');

        const variant = await tx.productVariant.findUnique({
          where: { id: variantId },
          include: {
            color: { select: colorSelect },
            size: { select: { code: true } },
          },
        });
        if (!variant || variant.productId !== productId) {
          throw new NotFoundException('Không tìm thấy biến thể');
        }

        // CAS Check
        const currentIso = toIsoString(variant.updatedAt);
        if (currentIso !== input.expectedUpdatedAt) {
          throw new ConflictException({
            error: 'CONCURRENT_MODIFICATION',
            message: 'Biến thể đã được cập nhật bởi thao tác khác. Vui lòng tải lại.',
          });
        }

        // No-op Check
        const parsedInputList =
          input.listPrice !== undefined ? parseMoney(input.listPrice, 'listPrice') : undefined;
        let parsedInputSale: Prisma.Decimal | null | undefined = undefined;
        if (input.salePrice !== undefined) {
          parsedInputSale =
            input.salePrice !== null ? parseMoney(input.salePrice, 'salePrice') : null;
          const effectiveList = parsedInputList ?? variant.listPrice;
          if (parsedInputSale !== null && parsedInputSale.equals(effectiveList)) {
            parsedInputSale = null;
          }
        }

        const isListSame =
          parsedInputList === undefined || variant.listPrice.equals(parsedInputList);
        const isSaleSame =
          parsedInputSale === undefined ||
          (variant.salePrice === null && parsedInputSale === null) ||
          (variant.salePrice !== null &&
            parsedInputSale !== null &&
            variant.salePrice.equals(parsedInputSale));
        const isActiveSame = input.isActive === undefined || variant.isActive === input.isActive;

        if (isListSame && isSaleSame && isActiveSame) {
          return toVariantResponse(variant);
        }

        // Validate prices
        const targetList = parsedInputList ?? variant.listPrice;
        let targetSale = variant.salePrice;
        if (input.salePrice !== undefined) {
          targetSale = parsedInputSale ?? null;
        }
        if (targetSale !== null) {
          if (targetSale.equals(targetList)) {
            targetSale = null;
          } else if (targetSale.gt(targetList)) {
            throw new BadRequestException('salePrice phải nhỏ hơn listPrice');
          }
        }

        // Chặn tắt biến thể cuối cùng nếu sản phẩm đang mở bán
        if (input.isActive === false && variant.isActive === true) {
          if (product.isActive) {
            const activeCount = await tx.productVariant.count({
              where: { productId, isActive: true },
            });
            if (activeCount <= 1) {
              throw new UnprocessableEntityException({
                error: 'LAST_ACTIVE_VARIANT_BLOCKED',
                message:
                  'Không thể ngừng bán biến thể hoạt động cuối cùng của sản phẩm đang mở bán. Vui lòng chuyển trạng thái sản phẩm sang Ngừng bán trước.',
              });
            }
          }
        }

        const saleChanged =
          targetSale === null
            ? variant.salePrice !== null
            : variant.salePrice === null || !targetSale.equals(variant.salePrice);

        // Cập nhật adminManagedFields
        const fieldsToManage: string[] = [];
        if (input.listPrice !== undefined) fieldsToManage.push('listPrice');
        if (input.salePrice !== undefined || saleChanged) fieldsToManage.push('salePrice');
        if (input.isActive !== undefined) fieldsToManage.push('isActive');
        const newAdminManagedFields = Array.from(
          new Set([...variant.adminManagedFields, ...fieldsToManage]),
        );

        const updated = await tx.productVariant.update({
          where: { id: variantId },
          data: {
            ...(input.listPrice !== undefined ? { listPrice: targetList } : {}),
            ...(input.salePrice !== undefined || saleChanged ? { salePrice: targetSale } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            adminManagedFields: newAdminManagedFields,
          },
          include: {
            color: { select: colorSelect },
            size: { select: { code: true } },
          },
        });

        // Tính lại priceFrom
        const activeVariants = await tx.productVariant.findMany({
          where: { productId, isActive: true },
          select: { listPrice: true, salePrice: true },
        });
        let newPriceFrom: Prisma.Decimal;
        if (activeVariants.length > 0) {
          newPriceFrom = Prisma.Decimal.min(
            ...activeVariants.map((v) => v.salePrice ?? v.listPrice),
          );
        } else {
          const allVariants = await tx.productVariant.findMany({
            where: { productId },
            select: { listPrice: true, salePrice: true },
          });
          newPriceFrom =
            allVariants.length > 0
              ? Prisma.Decimal.min(...allVariants.map((v) => v.salePrice ?? v.listPrice))
              : targetList;
        }

        await tx.product.update({
          where: { id: productId },
          data: { priceFrom: newPriceFrom },
        });

        // PH-03 (#198 Viec 86): Ghi nhat ky moi lan doi gia niem yet hoac gia khuyen mai cua bien the.
        if ((!isListSame || saleChanged) && typeof tx.auditLog?.create === 'function') {
          await tx.auditLog.create({
            data: {
              actorUserId: actorUserId ?? null,
              action: 'VARIANT_PRICE_UPDATED',
              entityType: 'PRODUCT_VARIANT',
              entityId: variantId,
              metadata: {
                productId,
                sku: variant.sku,
                before: {
                  listPrice: variant.listPrice.toFixed(2),
                  salePrice: variant.salePrice ? variant.salePrice.toFixed(2) : null,
                },
                after: {
                  listPrice: targetList.toFixed(2),
                  salePrice: targetSale ? targetSale.toFixed(2) : null,
                },
              },
            },
          });
        }

        return toVariantResponse(updated);
      });
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const target = (err.meta?.target as string[]) ?? [];
        if (target.includes('sku') || String(err.message).includes('sku')) {
          throw new ConflictException({
            error: 'SKU_EXISTS',
            message: 'Mã SKU đã tồn tại trên hệ thống.',
          });
        }
        throw new ConflictException({
          error: 'COMBINATION_EXISTS',
          message: 'Sản phẩm đã có biến thể với màu và cỡ này.',
        });
      }
      throw err;
    }
  }

  async changeStatus(id: string, input: ChangeProductStatusDto): Promise<AdminProductStatus> {
    return runCategoryTxWithRetry(this.prisma, async (tx) => {
      let lockedCategories: Awaited<ReturnType<typeof lockCategoriesOrdered>> = [];
      let expectedCategoryId: string | null = null;
      if (!input.adminDisabled && typeof tx.product?.findUnique === 'function') {
        const hint = await tx.product.findUnique({
          where: { id },
          select: {
            isCustom: true,
            categoryId: true,
            category: { select: { parentId: true } },
          },
        });
        if (hint?.isCustom) {
          expectedCategoryId = hint.categoryId;
          lockedCategories = await lockCategoriesOrdered(tx, [
            hint.categoryId,
            hint.category?.parentId,
          ]);
        }
      }

      const before = await lockProductStatus(tx, id);
      if (!before) throw new NotFoundException('Không tìm thấy sản phẩm');

      if (!input.adminDisabled && before.isCustom) {
        if (expectedCategoryId !== before.categoryId) {
          throw new CategoryLockSetChangedError();
        }
        const lockedMap = new Map(lockedCategories.map((c) => [c.id, c]));
        const leaf = lockedMap.get(before.categoryId);
        if (!leaf) {
          throw new CategoryLockSetChangedError();
        }
        if (leaf.parentId && !lockedMap.has(leaf.parentId)) {
          throw new CategoryLockSetChangedError();
        }
      }

      if (before.statusVersion !== input.expectedVersion)
        throw new ConflictException('Trạng thái đã thay đổi. Tải lại và xác nhận lại.');

      const activeVariantsCount = await tx.productVariant.count({
        where: { productId: id, isActive: true },
      });
      if (!input.adminDisabled && activeVariantsCount === 0) {
        throw new UnprocessableEntityException({
          error: 'NO_ACTIVE_VARIANTS_FOR_ACTIVE_PRODUCT',
          message:
            'Không thể mở bán sản phẩm khi chưa có biến thể nào đang hoạt động. Vui lòng bật ít nhất một biến thể trước.',
        });
      }

      const imageCount = await tx.productImage.count({ where: { productId: id } });
      const hasImages = imageCount > 0;

      if (!input.adminDisabled && before.isCustom) {
        if (!hasImages) {
          throw new UnprocessableEntityException({
            error: 'NO_IMAGES_FOR_ACTIVE_PRODUCT',
            message:
              'Không thể công bố sản phẩm tạo tay khi chưa có ảnh. Vui lòng tải lên ít nhất một ảnh trước.',
          });
        }
        const lockedMap = new Map(lockedCategories.map((c) => [c.id, c]));
        const leaf = lockedMap.get(before.categoryId);
        const parent = leaf?.parentId ? lockedMap.get(leaf.parentId) : undefined;
        if (!leaf?.isActive || (parent && !parent.isActive)) {
          const hiddenName = !leaf?.isActive ? (leaf?.name ?? 'danh mục') : parent!.name;
          throw new UnprocessableEntityException({
            error: 'CATEGORY_HIDDEN_FOR_ACTIVE_PRODUCT',
            message: `Không thể công bố sản phẩm vì danh mục "${hiddenName}" đang bị ẩn ngoài cửa hàng.`,
          });
        }
      }

      const data = productStatusChange(
        before,
        input.adminDisabled,
        hasImages,
        activeVariantsCount > 0,
      );
      const select = {
        id: true,
        name: true,
        isActive: true,
        adminDisabled: true,
        statusVersion: true,
      } as const;
      // Cung muc tieu thi khong doi updatedAt hoac tao revision SSE vo co.
      if (!data.statusVersion) return tx.product.findUniqueOrThrow({ where: { id }, select });
      return tx.product.update({
        where: { id, statusVersion: input.expectedVersion },
        data,
        select,
      });
    });
  }

  async changeContent(id: string, input: ChangeProductContentDto): Promise<AdminProductContent> {
    return this.prisma.$transaction(async (tx) => {
      const before = await lockProductStatus(tx, id);
      if (!before) throw new NotFoundException('Không tìm thấy sản phẩm');
      if (before.contentVersion !== input.expectedVersion)
        throw new ConflictException('Nội dung đã thay đổi. Tải bản mới trước khi lưu.');
      const current = await tx.product.findUniqueOrThrow({
        where: { id },
        select: { fit: true, occasions: { select: { occasion: { select: { code: true } } } } },
      });
      // Dip mac (ADR-216): chi ghi khi tap ma khac hien trang; ma moi phai co va dang bat.
      let occasionCodes: string[] | undefined;
      if (input.occasionCodes !== undefined) {
        const currentCodes = new Set(current.occasions.map(({ occasion }) => occasion.code));
        const same =
          currentCodes.size === input.occasionCodes.length &&
          input.occasionCodes.every((code) => currentCodes.has(code));
        if (!same) {
          const active = new Set((await activeOccasions(tx)).map(({ code }) => code));
          const unknown = input.occasionCodes.filter((code) => !active.has(code));
          if (unknown.length) {
            throw new UnprocessableEntityException({
              error: 'OCCASION_NOT_FOUND',
              message: `Dịp mặc không tồn tại hoặc đang tắt: ${unknown.join(', ')}`,
            });
          }
          occasionCodes = input.occasionCodes;
        }
      }
      const data = adminContentChange(
        { ...before, fit: current.fit },
        { ...input, occasionsChanged: occasionCodes !== undefined },
      );
      if (data) {
        await tx.product.update({ where: { id, contentVersion: input.expectedVersion }, data });
        if (occasionCodes) {
          await replaceProductOccasions(
            tx,
            id,
            occasionCodes.map((code) => ({ code, source: 'ADMIN' as const })),
          );
        }
      }
      return toAdminContent(
        await tx.product.findUniqueOrThrow({ where: { id }, select: contentSelect }),
      );
    });
  }

  async updateImages(
    productId: string,
    actorId: string,
    input: UpdateProductImagesDto,
  ): Promise<AdminProductImagesResponse> {
    const normalizeAlt = (val: string | null | undefined): string | null => {
      if (typeof val !== 'string') return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const items = input.items.map((item) => ({
      id: item.id,
      key: item.key?.trim() || undefined,
      alt: normalizeAlt(item.alt),
      // undefined: giu loai anh cu (anh moi thi null); null: bo phan loai (ADR-216).
      kind: item.kind,
    }));

    // Kiểm tra trùng ID, trùng key và giới hạn 8 ảnh khi thêm mới trước khi gọi kho ảnh (không giữ khóa DB khi I/O mạng)
    const seenIds = new Set<string>();
    const seenKeys = new Set<string>();
    const newKeys: string[] = [];

    for (const item of items) {
      if (seenIds.has(item.id)) {
        throw new BadRequestException('Danh sách ảnh có ID bị trùng lặp.');
      }
      seenIds.add(item.id);

      if (item.key !== undefined) {
        if (seenKeys.has(item.key)) {
          throw new BadRequestException('Một khóa ảnh mới bị gửi lặp nhiều lần.');
        }
        seenKeys.add(item.key);
        newKeys.push(item.key);
      }
    }

    // Giới hạn 8 ảnh chỉ áp dụng khi thêm ảnh mới (bộ ảnh legacy > 8 vẫn sửa alt, đổi thứ tự, gỡ được)
    if (newKeys.length > 0 && items.length > MAX_PRODUCT_IMAGES) {
      throw new UnprocessableEntityException({
        error: 'IMAGE_LIMIT_EXCEEDED',
        message: `Mỗi sản phẩm tối đa ${MAX_PRODUCT_IMAGES} ảnh khi tải thêm ảnh mới.`,
      });
    }

    // Xác thực tệp trên kho ảnh NGOÀI transaction để kho phản hồi chậm không làm hết hạn transaction lưu
    const resolvedByKey = new Map<string, string>();
    if (newKeys.length > 0) {
      if (!this.uploads) {
        throw new Error('UploadsService chưa được cấu hình');
      }
      const resolved = await this.uploads.resolveMedia(actorId, 'product', newKeys);
      for (const r of resolved) {
        resolvedByKey.set(r.key, r.url);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const before = await lockProductStatus(tx, productId);
      if (!before) throw new NotFoundException('Không tìm thấy sản phẩm');

      // CAS Check trước no-op
      if ((before.imagesVersion ?? 0) !== input.expectedVersion) {
        throw new ConflictException({
          error: 'CONCURRENT_MODIFICATION',
          message: 'Bộ ảnh sản phẩm đã thay đổi trên máy chủ. Vui lòng tải bản mới trước khi lưu.',
        });
      }

      const existingImages = await tx.productImage.findMany({
        where: { productId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { ...imageSelect, colorId: true },
      });
      const existingById = new Map(existingImages.map((img) => [img.id, img]));

      for (const item of items) {
        if (item.key !== undefined) {
          if (existingById.has(item.id)) {
            throw new BadRequestException('ID của ảnh mới trùng với ảnh đã tồn tại của sản phẩm.');
          }
        } else if (!existingById.has(item.id)) {
          throw new BadRequestException('Ảnh hiện hữu không thuộc sản phẩm này hoặc đã bị gỡ.');
        }
      }

      // Chặn gỡ hết ảnh của sản phẩm đang mở bán
      if (items.length === 0 && before.isActive) {
        throw new UnprocessableEntityException({
          error: 'LAST_IMAGE_OF_ACTIVE_PRODUCT',
          message:
            'Không thể gỡ ảnh cuối cùng khi sản phẩm đang mở bán. Vui lòng chuyển sản phẩm sang Ngừng bán trước.',
        });
      }

      // Kiểm tra No-op: không có ảnh mới, số lượng bằng nhau, từng vị trí có cùng id và cùng alt
      const isNoOp =
        newKeys.length === 0 &&
        items.length === existingImages.length &&
        items.every(
          (item, index) =>
            existingImages[index]?.id === item.id &&
            (existingImages[index]?.alt ?? null) === item.alt &&
            (item.kind === undefined || (existingImages[index]?.kind ?? null) === item.kind),
        );

      if (isNoOp) {
        return {
          id: productId,
          imagesVersion: before.imagesVersion ?? 0,
          imagesManagedByAdmin: before.imagesManagedByAdmin ?? false,
          imageUrl: existingImages[0]?.url ?? null,
          images: existingImages.map((img) => ({
            id: img.id,
            url: img.url,
            alt: img.alt,
            kind: img.kind,
            sortOrder: img.sortOrder,
            color: img.color,
          })),
        };
      }

      // Nhận ticket của các ảnh mới trong cùng transaction (siết thời hạn ticket product 1 giờ)
      if (newKeys.length > 0) {
        await this.uploads!.attach(actorId, newKeys, tx, { purpose: 'product' });
      }

      // Xóa các ảnh cũ không còn trong danh sách (chỉ gỡ khỏi catalog, giữ asset cho snapshot đơn cũ)
      const removedIds = existingImages.filter((img) => !seenIds.has(img.id)).map((img) => img.id);
      if (removedIds.length > 0) {
        await tx.productImage.deleteMany({
          where: { productId, id: { in: removedIds } },
        });
      }

      // Dịch tạm sortOrder của các ảnh cũ được giữ lại (+1000) để không đụng unique (product_id, sort_order) và sort_order >= 0
      const keptExistingItems = items.filter((item) => item.key === undefined);
      if (keptExistingItems.length > 0) {
        await tx.$executeRaw`
          UPDATE public.product_images
          SET sort_order = sort_order + 1000
          WHERE product_id = ${productId}::uuid
        `;
      }

      // Cập nhật sortOrder chuẩn 0..N-1 và alt cho ảnh giữ lại, hoặc tạo bản ghi cho ảnh mới
      for (const [sortOrder, item] of items.entries()) {
        if (item.key === undefined) {
          await tx.productImage.update({
            where: { id: item.id },
            data: {
              sortOrder,
              alt: item.alt,
              ...(item.kind === undefined ? {} : { kind: item.kind }),
            },
          });
        } else {
          const url = resolvedByKey.get(item.key);
          if (!url) {
            throw new BadRequestException('Không xác định được URL của ảnh mới tải lên.');
          }
          try {
            await tx.productImage.create({
              data: {
                id: item.id,
                productId,
                url,
                alt: item.alt,
                kind: item.kind ?? null,
                sortOrder,
                colorId: null,
              },
            });
          } catch (error) {
            if (!isUniqueViolationError(error)) throw error;
            throw new ConflictException({
              error: 'PRODUCT_IMAGE_CONFLICT',
              message: 'Mã hoặc vị trí của ảnh mới bị trùng. Không thể lưu bộ ảnh.',
            });
          }
        }
      }

      const updatedProduct = await tx.product.update({
        where: { id: productId },
        data: {
          imagesManagedByAdmin: true,
          imagesVersion: { increment: 1 },
        },
        select: {
          id: true,
          imagesVersion: true,
          imagesManagedByAdmin: true,
        },
      });

      const finalImages = await tx.productImage.findMany({
        where: { productId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: imageSelect,
      });

      return {
        id: updatedProduct.id,
        imagesVersion: updatedProduct.imagesVersion,
        imagesManagedByAdmin: updatedProduct.imagesManagedByAdmin,
        imageUrl: finalImages[0]?.url ?? null,
        images: finalImages,
      };
    });
  }

  async list(query: ListAdminProductsQuery): Promise<AdminProductPage> {
    const pattern = query.q?.replace(/[\\%_]/g, (char) => `\\${char}`);
    const where: Prisma.ProductWhereInput = {
      ...(query.status === 'all' ? {} : { isActive: query.status === 'active' }),
      ...(pattern
        ? {
            OR: [
              { name: { contains: pattern, mode: 'insensitive' } },
              { variants: { some: { sku: { contains: pattern, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.ProductOrderByWithRelationInput[] =
      query.sort === 'name_asc'
        ? [{ name: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'asc' }];
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.product.count({ where }),
        this.prisma.product.findMany({
          where,
          select: summarySelect,
          orderBy,
          skip: skipOf(query),
          take: query.pageSize,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return toPage(rows.map(toSummary), total, query);
  }

  private toDetail(
    row: Prisma.ProductGetPayload<{ select: typeof detailSelect }>,
  ): AdminProductDetail {
    return {
      ...toSummary(row),
      contentVersion: row.contentVersion,
      adminContentFields: row.adminContentFields,
      fit: row.fit,
      fitSource: row.fitSource,
      occasions: row.occasions.map(({ source, occasion }) => ({ ...occasion, source })),
      imagesVersion: row.imagesVersion ?? 0,
      imagesManagedByAdmin: row.imagesManagedByAdmin ?? false,
      isCustom: row.isCustom ?? false,
      createPayloadHash: row.createPayloadHash ?? null,
      description: row.description,
      material: row.material,
      careInstructions: row.careInstructions,
      isFeatured: row.isFeatured,
      audience: row.audience,
      updatedAt: row.updatedAt.toISOString(),
      variants: row.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        colorId: v.colorId,
        sizeId: v.sizeId,
        isActive: v.isActive,
        isCustom: v.isCustom ?? false,
        adminManagedFields: v.adminManagedFields ?? [],
        updatedAt: v.updatedAt
          ? v.updatedAt instanceof Date
            ? v.updatedAt.toISOString()
            : String(v.updatedAt)
          : new Date().toISOString(),
        listPrice: v.listPrice.toString(),
        salePrice: v.salePrice?.toString() ?? null,
        color: v.color,
        sizeCode: v.size?.code ?? (v as { sizeCode?: string }).sizeCode ?? '',
      })),
      images: row.images,
    };
  }

  private async findDetailInTx(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<AdminProductDetail> {
    const row = await tx.product.findUniqueOrThrow({ where: { id }, select: detailSelect });
    return this.toDetail(row);
  }

  async findById(id: string): Promise<AdminProductDetail> {
    const row = await this.prisma.product.findUnique({ where: { id }, select: detailSelect });
    if (!row) throw new NotFoundException('Không tìm thấy sản phẩm');
    return this.toDetail(row);
  }

  async bulkUpdateProducts(
    actorId: string,
    input: BulkUpdateProductsDto,
  ): Promise<BulkUpdateProductsResponse> {
    if (
      input.isActive === undefined &&
      input.categoryId === undefined &&
      input.priceAdjustment === undefined
    ) {
      throw new BadRequestException(
        'Cần chọn ít nhất một thay đổi (trạng thái, danh mục hoặc điều chỉnh giá).',
      );
    }

    const adj = input.priceAdjustment;
    if (adj) {
      if (adj.value === 0) {
        throw new BadRequestException('Giá trị điều chỉnh giá phải khác 0.');
      }
      if (adj.mode === 'PERCENT' && (adj.value < -90 || adj.value > 500)) {
        throw new BadRequestException(
          'Phần trăm điều chỉnh giá phải nằm trong khoảng -90% đến 500%.',
        );
      }
    }

    if (input.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: input.categoryId },
        select: { id: true, _count: { select: { children: true } } },
      });
      if (!category) {
        throw new NotFoundException('Không tìm thấy danh mục đích.');
      }
      if (category._count.children > 0) {
        throw new UnprocessableEntityException('Chỉ có thể chuyển sản phẩm sang danh mục lá.');
      }
    }

    const uniqueIds = [...new Set(input.productIds)];
    let updatedCount = 0;
    let totalVariantsUpdated = 0;
    const skippedIds: string[] = [];
    const errors: BulkUpdateProductErrorItem[] = [];

    for (const productId of uniqueIds) {
      try {
        const result = await runCategoryTxWithRetry(this.prisma, async (tx) => {
          const preview = await tx.product.findUnique({
            where: { id: productId },
            select: {
              id: true,
              categoryId: true,
              category: { select: { parentId: true } },
            },
          });
          if (!preview) {
            return { skipped: true as const, reason: 'Không tìm thấy sản phẩm' };
          }

          const targetCatPreview = input.categoryId
            ? await tx.category.findUnique({
                where: { id: input.categoryId },
                select: { id: true, parentId: true },
              })
            : null;
          if (input.categoryId && !targetCatPreview) {
            return { skipped: true as const, reason: 'Không tìm thấy danh mục đích' };
          }

          const categoryIdsToLock = [
            preview.categoryId,
            preview.category.parentId,
            targetCatPreview?.id ?? null,
            targetCatPreview?.parentId ?? null,
          ].filter((id): id is string => Boolean(id));
          await lockCategoriesOrdered(tx, categoryIdsToLock);

          const locked = await lockProductStatus(tx, productId);
          if (!locked) {
            return { skipped: true as const, reason: 'Không tìm thấy sản phẩm' };
          }

          const currentProduct = await tx.product.findUnique({
            where: { id: productId },
            select: {
              categoryId: true,
              adminContentFields: true,
              category: { select: { id: true, isActive: true, parentId: true } },
              _count: { select: { images: true } },
            },
          });
          if (!currentProduct) {
            return { skipped: true as const, reason: 'Không tìm thấy sản phẩm' };
          }

          const lockedSet = new Set(categoryIdsToLock);
          if (
            !lockedSet.has(currentProduct.categoryId) ||
            (currentProduct.category.parentId && !lockedSet.has(currentProduct.category.parentId))
          ) {
            throw new CategoryLockSetChangedError();
          }

          const effectiveCategoryId = input.categoryId ?? currentProduct.categoryId;
          const effectiveCategory = await tx.category.findUnique({
            where: { id: effectiveCategoryId },
            select: {
              id: true,
              isActive: true,
              parentId: true,
              parent: { select: { id: true, isActive: true } },
              _count: { select: { children: true } },
            },
          });
          if (!effectiveCategory) {
            return { skipped: true as const, reason: 'Không tìm thấy danh mục đích' };
          }
          if (
            !lockedSet.has(effectiveCategory.id) ||
            (effectiveCategory.parentId && !lockedSet.has(effectiveCategory.parentId))
          ) {
            throw new CategoryLockSetChangedError();
          }
          if (input.categoryId !== undefined && effectiveCategory._count.children > 0) {
            return { skipped: true as const, reason: 'Danh mục đích không phải danh mục lá' };
          }

          const variants = await tx.productVariant.findMany({
            where: { productId },
            select: {
              id: true,
              sku: true,
              listPrice: true,
              salePrice: true,
              isActive: true,
              adminManagedFields: true,
            },
          });

          if (input.isActive === true) {
            const hasActiveVariant = variants.some((v) => v.isActive);
            if (!hasActiveVariant) {
              return {
                skipped: true as const,
                reason: 'Sản phẩm không có biến thể hoạt động để mở bán',
              };
            }
            if (currentProduct._count.images === 0) {
              return {
                skipped: true as const,
                reason: 'Sản phẩm chưa có ảnh để mở bán',
              };
            }
            if (
              !effectiveCategory.isActive ||
              (effectiveCategory.parent && !effectiveCategory.parent.isActive)
            ) {
              return {
                skipped: true as const,
                reason: 'Danh mục của sản phẩm đang ẩn, không thể mở bán',
              };
            }
          }

          let productVariantsUpdated = 0;
          const nextPrices = new Map<
            string,
            { listPrice: Prisma.Decimal; salePrice: Prisma.Decimal | null }
          >();

          if (adj) {
            const target = adj.target ?? 'LIST_PRICE';
            for (const v of variants) {
              const computed = this.computeAdjustedPrices(v.listPrice, v.salePrice, adj, target);
              if (!computed.ok) {
                return { skipped: true as const, reason: `Biến thể ${v.sku}: ${computed.reason}` };
              }
              nextPrices.set(v.id, computed.value);
            }

            for (const v of variants) {
              const next = nextPrices.get(v.id)!;
              const listChanged = !v.listPrice.equals(next.listPrice);
              const saleChanged =
                (v.salePrice === null) !== (next.salePrice === null) ||
                (v.salePrice !== null &&
                  next.salePrice !== null &&
                  !v.salePrice.equals(next.salePrice));
              if (!listChanged && !saleChanged) continue;

              const managed = new Set(v.adminManagedFields);
              if (listChanged) managed.add('listPrice');
              if (saleChanged) managed.add('salePrice');

              await tx.productVariant.update({
                where: { id: v.id },
                data: {
                  listPrice: next.listPrice,
                  salePrice: next.salePrice,
                  adminManagedFields: [...managed],
                },
              });
              await tx.auditLog.create({
                data: {
                  actorUserId: actorId,
                  action: 'VARIANT_PRICE_UPDATED',
                  entityType: 'PRODUCT_VARIANT',
                  entityId: v.id,
                  metadata: {
                    source: 'BULK_UPDATE',
                    productId,
                    sku: v.sku,
                    before: {
                      listPrice: v.listPrice.toString(),
                      salePrice: v.salePrice?.toString() ?? null,
                    },
                    after: {
                      listPrice: next.listPrice.toString(),
                      salePrice: next.salePrice?.toString() ?? null,
                    },
                  },
                },
              });
              productVariantsUpdated++;
            }
          }

          const updateData: Prisma.ProductUpdateInput = {};
          if (input.isActive !== undefined) {
            updateData.isActive = input.isActive;
            updateData.adminDisabled = !input.isActive;
            updateData.statusVersion = { increment: 1 };
          }
          if (input.categoryId !== undefined) {
            const nextContentFields = new Set(currentProduct.adminContentFields);
            nextContentFields.add('categoryId');
            updateData.category = { connect: { id: input.categoryId } };
            updateData.adminContentFields = [...nextContentFields];
            updateData.contentVersion = { increment: 1 };
          }
          if (adj && variants.length > 0) {
            const effective = variants.map((v) => {
              const p = nextPrices.get(v.id) ?? { listPrice: v.listPrice, salePrice: v.salePrice };
              return { isActive: v.isActive, price: p.salePrice ?? p.listPrice };
            });
            const activePrices = effective.filter((e) => e.isActive).map((e) => e.price);
            const pool = activePrices.length > 0 ? activePrices : effective.map((e) => e.price);
            updateData.priceFrom = Prisma.Decimal.min(...pool);
          }

          await tx.product.update({
            where: { id: productId },
            data: updateData,
          });

          await tx.auditLog.create({
            data: {
              actorUserId: actorId,
              action: 'PRODUCT_BULK_UPDATED',
              entityType: 'PRODUCT',
              entityId: productId,
              metadata: {
                isActive: input.isActive ?? null,
                categoryId: input.categoryId ?? null,
                priceAdjustment: adj
                  ? { mode: adj.mode, value: adj.value, target: adj.target ?? 'LIST_PRICE' }
                  : null,
                variantsUpdated: productVariantsUpdated,
              },
            },
          });

          return { skipped: false as const, variantsUpdated: productVariantsUpdated };
        });

        if (result.skipped) {
          skippedIds.push(productId);
          errors.push({ productId, reason: result.reason });
        } else {
          updatedCount++;
          totalVariantsUpdated += result.variantsUpdated;
        }
      } catch (err) {
        skippedIds.push(productId);
        errors.push({
          productId,
          reason: mapCatalogWriteError(err, 'Không thể cập nhật sản phẩm do lỗi hệ thống.'),
        });
      }
    }

    return {
      updatedCount,
      variantsUpdated: totalVariantsUpdated,
      skippedIds,
      errors,
    };
  }

  private computeAdjustedPrices(
    currentList: Prisma.Decimal,
    currentSale: Prisma.Decimal | null,
    adj: BulkPriceAdjustmentDto,
    target: 'LIST_PRICE' | 'SALE_PRICE',
  ):
    | { ok: true; value: { listPrice: Prisma.Decimal; salePrice: Prisma.Decimal | null } }
    | { ok: false; reason: string } {
    const applyDelta = (base: number): number =>
      adj.mode === 'PERCENT'
        ? Math.round(base * (1 + adj.value / 100))
        : Math.round(base + adj.value);

    const listNum = Number(currentList.toString());
    if (target === 'LIST_PRICE') {
      const nextListNum = applyDelta(listNum);
      if (!Number.isFinite(nextListNum) || nextListNum <= 0 || nextListNum > 999_999_999) {
        return { ok: false, reason: 'Giá niêm yết sau điều chỉnh nằm ngoài phạm vi hợp lệ (> 0).' };
      }
      const nextList = new Prisma.Decimal(nextListNum);
      const nextSale = currentSale && currentSale.lt(nextList) ? currentSale : null;
      return { ok: true, value: { listPrice: nextList, salePrice: nextSale } };
    }

    const baseSaleNum = currentSale ? Number(currentSale.toString()) : listNum;
    const nextSaleNum = applyDelta(baseSaleNum);
    if (!Number.isFinite(nextSaleNum) || nextSaleNum <= 0 || nextSaleNum > 999_999_999) {
      return { ok: false, reason: 'Giá khuyến mãi sau điều chỉnh nằm ngoài phạm vi hợp lệ (> 0).' };
    }
    const nextSale = new Prisma.Decimal(nextSaleNum);
    if (!nextSale.lt(currentList)) {
      return { ok: false, reason: 'Giá khuyến mãi sau điều chỉnh phải nhỏ hơn giá niêm yết.' };
    }
    return { ok: true, value: { listPrice: currentList, salePrice: nextSale } };
  }

  async importProductsCsv(
    actorId: string,
    input: ImportProductsCsvDto,
  ): Promise<ImportProductsCsvResponse> {
    let parsed;
    try {
      parsed = parseCsv(input.csv);
    } catch (err) {
      if (err instanceof CsvParseError) {
        throw new BadRequestException(err.message);
      }
      throw err;
    }

    const requiredColumns = [
      'name',
      'slug',
      'category_slug',
      'sku',
      'color_code',
      'size_code',
      'list_price',
    ];
    const headerSet = new Set(parsed.headers);
    const missing = requiredColumns.filter((col) => !headerSet.has(col));
    if (missing.length > 0) {
      throw new BadRequestException(`Thiếu cột bắt buộc trong CSV: ${missing.join(', ')}`);
    }

    const [categories, brands, colors, sizes] = await Promise.all([
      this.prisma.category.findMany({
        select: { id: true, slug: true, parentId: true },
      }),
      this.prisma.brand.findMany({ select: { id: true, slug: true } }),
      this.prisma.color.findMany({ select: { id: true, code: true } }),
      this.prisma.size.findMany({ select: { id: true, code: true } }),
    ]);

    const parentIds = new Set(
      categories.map((c) => c.parentId).filter((id): id is string => id !== null),
    );
    const categoryBySlug = new Map(
      categories.map((c) => [c.slug.toLowerCase(), { id: c.id, isLeaf: !parentIds.has(c.id) }]),
    );
    const brandBySlug = new Map(brands.map((b) => [b.slug.toLowerCase(), b.id]));
    const colorByCode = new Map(colors.map((c) => [c.code.toUpperCase(), c.id]));
    const sizeByCode = new Map(sizes.map((s) => [s.code.toUpperCase(), s.id]));

    const slugsInCsv = [
      ...new Set(
        parsed.rows.map((r) => (r.values.slug ?? '').trim().toLowerCase()).filter(Boolean),
      ),
    ];
    const skusInCsv = [
      ...new Set(parsed.rows.map((r) => (r.values.sku ?? '').trim()).filter(Boolean)),
    ];

    const [existingProducts, existingVariants] = await Promise.all([
      slugsInCsv.length > 0
        ? this.prisma.product.findMany({
            where: { slug: { in: slugsInCsv } },
            select: {
              id: true,
              slug: true,
              variants: {
                select: {
                  id: true,
                  sku: true,
                  colorId: true,
                  sizeId: true,
                  listPrice: true,
                  salePrice: true,
                  adminManagedFields: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      skusInCsv.length > 0
        ? this.prisma.productVariant.findMany({
            where: { sku: { in: skusInCsv } },
            select: { id: true, sku: true, productId: true, product: { select: { slug: true } } },
          })
        : Promise.resolve([]),
    ]);

    const productBySlug = new Map(existingProducts.map((p) => [p.slug.toLowerCase(), p]));
    const variantBySku = new Map(existingVariants.map((v) => [v.sku, v]));

    interface ValidatedCsvRow {
      rowNumber: number;
      name: string;
      slug: string;
      categoryId: string;
      brandId: string | null;
      description: string | null;
      material: string | null;
      careInstructions: string | null;
      audience: string | null;
      isActive: boolean;
      sku: string;
      colorId: string;
      sizeId: string;
      listPrice: Prisma.Decimal;
      salePrice: Prisma.Decimal | null;
      stock: number | null;
      mode: 'created' | 'updated';
    }

    const results: ImportProductsCsvRowResult[] = [];
    const validRows: ValidatedCsvRow[] = [];
    const seenSkus = new Set<string>();
    const seenCombos = new Set<string>();

    for (const row of parsed.rows) {
      const v = row.values;
      const name = (v.name ?? '').trim();
      const slug = (v.slug ?? '').trim().toLowerCase();
      const sku = (v.sku ?? '').trim();
      const categorySlug = (v.category_slug ?? '').trim().toLowerCase();
      const brandSlug = (v.brand_slug ?? '').trim().toLowerCase();
      const colorCode = (v.color_code ?? '').trim().toUpperCase();
      const sizeCode = (v.size_code ?? '').trim().toUpperCase();

      const fail = (message: string) => {
        results.push({ rowNumber: row.rowNumber, slug, sku, status: 'error', message });
      };

      const rawTextFields = [
        name,
        slug,
        sku,
        categorySlug,
        brandSlug,
        v.description ?? '',
        v.material ?? '',
        v.care_instructions ?? '',
        v.audience ?? '',
      ];
      if (rawTextFields.some((val) => val.includes('\0'))) {
        fail('Nội dung chứa ký tự NUL (\\0) không hợp lệ.');
        continue;
      }

      if (!name || name.length > 200) {
        fail('Tên sản phẩm không hợp lệ (1–200 ký tự).');
        continue;
      }
      if (!slug || slug.length < 2 || slug.length > 120 || !CATEGORY_SLUG_REGEX.test(slug)) {
        fail('Slug sản phẩm không hợp lệ (chữ thường, số, gạch nối, 2–120 ký tự).');
        continue;
      }
      if (!sku || sku.length > 60 || !SKU_REGEX.test(sku)) {
        fail('Mã SKU không hợp lệ (1–60 ký tự, chỉ gồm chữ, số, gạch ngang và gạch dưới).');
        continue;
      }
      if (v.description && v.description.length > 20_000) {
        fail('Mô tả sản phẩm vượt quá 20.000 ký tự.');
        continue;
      }
      if (v.material && v.material.length > 500) {
        fail('Chất liệu sản phẩm vượt quá 500 ký tự.');
        continue;
      }
      if (v.care_instructions && v.care_instructions.length > 5_000) {
        fail('Hướng dẫn bảo quản vượt quá 5.000 ký tự.');
        continue;
      }
      const normalizedAudience = (v.audience ?? '').trim().toLowerCase() || null;
      if (normalizedAudience && !VALID_AUDIENCES.has(normalizedAudience)) {
        fail('audience phải là nam, nu hoặc unisex.');
        continue;
      }
      if (seenSkus.has(sku)) {
        fail(`Mã SKU "${sku}" bị lặp trong cùng tệp CSV.`);
        continue;
      }

      const category = categoryBySlug.get(categorySlug);
      if (!category) {
        fail(`Không tìm thấy danh mục với slug "${categorySlug}".`);
        continue;
      }
      if (!category.isLeaf) {
        fail(`Danh mục "${categorySlug}" không phải danh mục lá.`);
        continue;
      }

      let brandId: string | null = null;
      if (brandSlug) {
        const foundBrand = brandBySlug.get(brandSlug);
        if (!foundBrand) {
          fail(`Không tìm thấy thương hiệu với slug "${brandSlug}".`);
          continue;
        }
        brandId = foundBrand;
      }

      const colorId = colorByCode.get(colorCode);
      if (!colorId) {
        fail(`Không tìm thấy màu sắc với mã "${colorCode}".`);
        continue;
      }
      const sizeId = sizeByCode.get(sizeCode);
      if (!sizeId) {
        fail(`Không tìm thấy kích cỡ với mã "${sizeCode}".`);
        continue;
      }

      const comboKey = `${slug}:${colorId}:${sizeId}`;
      if (seenCombos.has(comboKey)) {
        fail(`Cặp màu "${colorCode}" và cỡ "${sizeCode}" bị lặp cho sản phẩm "${slug}".`);
        continue;
      }

      let listPrice: Prisma.Decimal;
      let salePrice: Prisma.Decimal | null = null;
      try {
        listPrice = parseMoney(v.list_price, 'list_price');
        if (v.sale_price && v.sale_price.trim().length > 0) {
          salePrice = parseMoney(v.sale_price, 'sale_price');
          if (salePrice.equals(listPrice)) {
            salePrice = null;
          } else if (salePrice.gt(listPrice)) {
            fail('sale_price phải nhỏ hơn list_price.');
            continue;
          }
        }
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Giá sản phẩm không hợp lệ.');
        continue;
      }

      let stock: number | null = null;
      if (v.stock !== undefined && v.stock.trim().length > 0) {
        if (!/^\d+$/.test(v.stock.trim())) {
          fail('Tồn kho (stock) phải là số nguyên không âm.');
          continue;
        }
        const parsedStock = Number(v.stock.trim());
        if (!Number.isSafeInteger(parsedStock) || parsedStock > 1_000_000) {
          fail('Tồn kho (stock) vượt giới hạn 0..1.000.000.');
          continue;
        }
        stock = parsedStock;
      }

      const existingVariant = variantBySku.get(sku);
      const existingProduct = productBySlug.get(slug);
      if (existingVariant && existingVariant.product.slug.toLowerCase() !== slug) {
        fail(`Mã SKU "${sku}" đã thuộc sản phẩm khác ("${existingVariant.product.slug}").`);
        continue;
      }
      if (!existingVariant && existingProduct) {
        const comboExists = existingProduct.variants.some(
          (ev) => ev.colorId === colorId && ev.sizeId === sizeId,
        );
        if (comboExists) {
          fail(
            `Sản phẩm "${slug}" đã có biến thể màu "${colorCode}" - cỡ "${sizeCode}" với SKU khác.`,
          );
          continue;
        }
      }

      const rawActive = (v.is_active ?? '').trim().toLowerCase();
      const isActive = rawActive === 'true' || rawActive === '1' || rawActive === 'yes';

      seenSkus.add(sku);
      seenCombos.add(comboKey);
      const mode: 'created' | 'updated' = existingVariant ? 'updated' : 'created';
      validRows.push({
        rowNumber: row.rowNumber,
        name,
        slug,
        categoryId: category.id,
        brandId,
        description: v.description ? v.description : null,
        material: v.material ? v.material : null,
        careInstructions: v.care_instructions ? v.care_instructions : null,
        audience: normalizedAudience,
        isActive,
        sku,
        colorId,
        sizeId,
        listPrice,
        salePrice,
        stock,
        mode,
      });
      if (input.dryRun) {
        results.push({
          rowNumber: row.rowNumber,
          slug,
          sku,
          status: mode,
          message: mode === 'updated' ? 'Sẽ cập nhật biến thể hiện có' : 'Sẽ tạo mới',
        });
      }
    }

    if (input.dryRun) {
      results.sort((a, b) => a.rowNumber - b.rowNumber);
      const createdCount = results.filter((r) => r.status === 'created').length;
      const updatedCount = results.filter((r) => r.status === 'updated').length;
      const errorCount = results.filter((r) => r.status === 'error').length;
      return {
        dryRun: true,
        totalRows: parsed.rows.length,
        createdCount,
        updatedCount,
        errorCount,
        results,
      };
    }

    const groupsBySlug = new Map<string, ValidatedCsvRow[]>();
    for (const row of validRows) {
      const list = groupsBySlug.get(row.slug) ?? [];
      list.push(row);
      groupsBySlug.set(row.slug, list);
    }

    for (const [slug, groupRows] of groupsBySlug.entries()) {
      const primary = groupRows[0]!;
      try {
        const committed = await runCategoryTxWithRetry(this.prisma, async (tx) => {
          const groupResults: ImportProductsCsvRowResult[] = [];
          const pendingStocks: Array<{
            rowNumber: number;
            sku: string;
            variantId: string;
            stock: number;
          }> = [];

          const targetCat = await tx.category.findUnique({
            where: { id: primary.categoryId },
            select: { id: true, parentId: true },
          });
          if (!targetCat) {
            throw new NotFoundException('Không tìm thấy danh mục đích.');
          }

          const existingPreview = await tx.product.findUnique({
            where: { slug },
            select: { id: true, categoryId: true, category: { select: { parentId: true } } },
          });

          const catIds = [
            targetCat.id,
            targetCat.parentId,
            existingPreview?.categoryId ?? null,
            existingPreview?.category.parentId ?? null,
          ].filter((id): id is string => Boolean(id));
          await lockCategoriesOrdered(tx, catIds);
          const lockedCatSet = new Set(catIds);

          const lockedTargetCat = await tx.category.findUnique({
            where: { id: primary.categoryId },
            select: { id: true, parentId: true, _count: { select: { children: true } } },
          });
          if (!lockedTargetCat || lockedTargetCat._count.children > 0) {
            throw new UnprocessableEntityException('Danh mục đích không phải danh mục lá.');
          }
          if (lockedTargetCat.parentId && !lockedCatSet.has(lockedTargetCat.parentId)) {
            throw new CategoryLockSetChangedError();
          }

          if (existingPreview) {
            await lockProductStatus(tx, existingPreview.id);
          }

          const existing = await tx.product.findUnique({
            where: { slug },
            select: {
              id: true,
              categoryId: true,
              adminContentFields: true,
              variants: {
                select: {
                  id: true,
                  sku: true,
                  listPrice: true,
                  salePrice: true,
                  isActive: true,
                  adminManagedFields: true,
                },
              },
            },
          });

          let productId: string;
          let createdVariants = 0;
          let updatedVariants = 0;

          if (!existing) {
            const priceFrom = Prisma.Decimal.min(
              ...groupRows.map((r) => r.salePrice ?? r.listPrice),
            );
            // San pham tao moi qua CSV chua co anh nen bat buoc tao nhap (isActive=false, adminDisabled=true)
            // giong createProduct de giu bat bien khong mo ban san pham khong anh.
            const createdProduct = await tx.product.create({
              data: {
                categoryId: primary.categoryId,
                brandId: primary.brandId,
                name: primary.name,
                slug,
                styleNumber: await nextStyleNumber(tx),
                description: primary.description,
                material: primary.material,
                careInstructions: primary.careInstructions,
                audience: primary.audience,
                isFeatured: false,
                priceFrom,
                isActive: false,
                adminDisabled: true,
                statusVersion: 0,
                contentVersion: 0,
                adminContentFields: [...CONTENT_FIELDS],
                imagesVersion: 0,
                imagesManagedByAdmin: false,
                isCustom: true,
              },
              select: { id: true },
            });
            productId = createdProduct.id;

            for (const row of groupRows) {
              const createdVariant = await tx.productVariant.create({
                data: {
                  productId,
                  colorId: row.colorId,
                  sizeId: row.sizeId,
                  sku: row.sku,
                  listPrice: row.listPrice,
                  salePrice: row.salePrice,
                  isActive: true,
                  isCustom: true,
                  adminManagedFields: ['listPrice', 'salePrice', 'isActive'],
                },
                select: { id: true },
              });
              if (row.stock !== null) {
                pendingStocks.push({
                  rowNumber: row.rowNumber,
                  sku: row.sku,
                  variantId: createdVariant.id,
                  stock: row.stock,
                });
              }
              createdVariants++;
              groupResults.push({
                rowNumber: row.rowNumber,
                slug,
                sku: row.sku,
                status: 'created',
                message: 'Đã tạo sản phẩm nháp và biến thể mới (cần thêm ảnh trước khi mở bán)',
              });
            }
          } else {
            productId = existing.id;
            const existingBySku = new Map(existing.variants.map((v) => [v.sku, v]));

            const nextContentFields = new Set(existing.adminContentFields);
            nextContentFields.add('name');
            nextContentFields.add('categoryId');
            if (primary.brandId !== null) nextContentFields.add('brandId');
            if (primary.description !== null) nextContentFields.add('description');
            if (primary.material !== null) nextContentFields.add('material');
            if (primary.careInstructions !== null) nextContentFields.add('careInstructions');
            if (primary.audience !== null) nextContentFields.add('audience');

            await tx.product.update({
              where: { id: productId },
              data: {
                name: primary.name,
                categoryId: primary.categoryId,
                ...(primary.brandId !== null ? { brandId: primary.brandId } : {}),
                ...(primary.description !== null ? { description: primary.description } : {}),
                ...(primary.material !== null ? { material: primary.material } : {}),
                ...(primary.careInstructions !== null
                  ? { careInstructions: primary.careInstructions }
                  : {}),
                ...(primary.audience !== null ? { audience: primary.audience } : {}),
                adminContentFields: [...nextContentFields],
                contentVersion: { increment: 1 },
              },
            });

            for (const row of groupRows) {
              const found = existingBySku.get(row.sku);
              if (found) {
                const listChanged = !found.listPrice.equals(row.listPrice);
                const saleChanged =
                  (found.salePrice === null) !== (row.salePrice === null) ||
                  (found.salePrice !== null &&
                    row.salePrice !== null &&
                    !found.salePrice.equals(row.salePrice));

                const managed = new Set(found.adminManagedFields);
                managed.add('listPrice');
                managed.add('salePrice');

                await tx.productVariant.update({
                  where: { id: found.id },
                  data: {
                    listPrice: row.listPrice,
                    salePrice: row.salePrice,
                    adminManagedFields: [...managed],
                  },
                });
                if (listChanged || saleChanged) {
                  await tx.auditLog.create({
                    data: {
                      actorUserId: actorId,
                      action: 'VARIANT_PRICE_UPDATED',
                      entityType: 'PRODUCT_VARIANT',
                      entityId: found.id,
                      metadata: {
                        source: 'CSV_IMPORT',
                        productId,
                        sku: row.sku,
                        before: {
                          listPrice: found.listPrice.toString(),
                          salePrice: found.salePrice?.toString() ?? null,
                        },
                        after: {
                          listPrice: row.listPrice.toString(),
                          salePrice: row.salePrice?.toString() ?? null,
                        },
                      },
                    },
                  });
                }
                if (row.stock !== null) {
                  pendingStocks.push({
                    rowNumber: row.rowNumber,
                    sku: row.sku,
                    variantId: found.id,
                    stock: row.stock,
                  });
                }
                updatedVariants++;
                groupResults.push({
                  rowNumber: row.rowNumber,
                  slug,
                  sku: row.sku,
                  status: 'updated',
                  message: 'Đã cập nhật biến thể',
                });
              } else {
                const createdVariant = await tx.productVariant.create({
                  data: {
                    productId,
                    colorId: row.colorId,
                    sizeId: row.sizeId,
                    sku: row.sku,
                    listPrice: row.listPrice,
                    salePrice: row.salePrice,
                    isActive: true,
                    isCustom: true,
                    adminManagedFields: ['listPrice', 'salePrice', 'isActive'],
                  },
                  select: { id: true },
                });
                if (row.stock !== null) {
                  pendingStocks.push({
                    rowNumber: row.rowNumber,
                    sku: row.sku,
                    variantId: createdVariant.id,
                    stock: row.stock,
                  });
                }
                createdVariants++;
                groupResults.push({
                  rowNumber: row.rowNumber,
                  slug,
                  sku: row.sku,
                  status: 'created',
                  message: 'Đã thêm biến thể mới vào sản phẩm hiện có',
                });
              }
            }

            const allVariants = await tx.productVariant.findMany({
              where: { productId },
              select: { isActive: true, listPrice: true, salePrice: true },
            });
            const activePrices = allVariants
              .filter((v) => v.isActive)
              .map((v) => v.salePrice ?? v.listPrice);
            const pool =
              activePrices.length > 0
                ? activePrices
                : allVariants.map((v) => v.salePrice ?? v.listPrice);
            if (pool.length > 0) {
              await tx.product.update({
                where: { id: productId },
                data: { priceFrom: Prisma.Decimal.min(...pool) },
              });
            }
          }

          await tx.auditLog.create({
            data: {
              actorUserId: actorId,
              action: 'PRODUCTS_CSV_IMPORTED',
              entityType: 'PRODUCT',
              entityId: productId,
              metadata: {
                slug,
                createdVariants,
                updatedVariants,
              },
            },
          });

          return { groupResults, pendingStocks };
        });

        // Cap nhat ton kho trong transaction rieng qua InventoryService sau khi luu catalog xong
        // (tach khoa catalog va khoa ton kho theo docs/shared/lock-order.md, ghi du StockMovement).
        const stockErrors = new Map<number, string>();
        for (const stockItem of committed.pendingStocks) {
          if (!this.inventory) {
            stockErrors.set(stockItem.rowNumber, 'Dịch vụ tồn kho chưa được cấu hình.');
            continue;
          }
          try {
            await this.inventory.setVariantStockFromImport(
              stockItem.variantId,
              stockItem.stock,
              actorId,
              'Nhập sản phẩm từ CSV',
            );
          } catch (stockErr) {
            stockErrors.set(
              stockItem.rowNumber,
              mapCatalogWriteError(stockErr, 'Không thể cập nhật tồn kho từ CSV.'),
            );
          }
        }

        for (const item of committed.groupResults) {
          const stockErr = stockErrors.get(item.rowNumber);
          if (stockErr) {
            results.push({ ...item, status: 'error', message: stockErr });
          } else {
            results.push(item);
          }
        }
      } catch (err) {
        const message = mapCatalogWriteError(err, 'Không thể lưu sản phẩm từ CSV.');
        for (const row of groupRows) {
          results.push({ rowNumber: row.rowNumber, slug, sku: row.sku, status: 'error', message });
        }
      }
    }

    results.sort((a, b) => a.rowNumber - b.rowNumber);
    const createdCount = results.filter((r) => r.status === 'created').length;
    const updatedCount = results.filter((r) => r.status === 'updated').length;
    const errorCount = results.filter((r) => r.status === 'error').length;

    return {
      dryRun: false,
      totalRows: parsed.rows.length,
      createdCount,
      updatedCount,
      errorCount,
      results,
    };
  }
}
