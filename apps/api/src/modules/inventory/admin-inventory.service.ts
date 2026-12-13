import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { skipOf, toPage } from '../../common/pagination/page.response.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { DEFAULT_LOW_STOCK_THRESHOLD, ShopSettingsService } from '../settings/index.js';
import {
  AdminAdjustStockDto,
  AdminInventoryDetail,
  AdminInventoryPage,
  AdminInventoryRow,
  AdminLowStockItem,
  AdminLowStockResponse,
  InventoryPageQuery,
  type InventorySortOption,
  type InventoryStockStatus,
  ListAdminInventoryQuery,
  LowStockQuery,
} from './dto/admin-inventory.dto.js';
import { lockStock, normalizeVariantId } from './inventory-operations.js';

const selection = {
  id: true,
  sku: true,
  product: { select: { name: true } },
  color: { select: { name: true } },
  size: { select: { code: true } },
  inventory: { select: { quantityOnHand: true } },
} satisfies Prisma.ProductVariantSelect;
type Variant = Prisma.ProductVariantGetPayload<{ select: typeof selection }>;

@Injectable()
export class AdminInventoryService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly shopSettings?: ShopSettingsService,
  ) {}

  private async rows(tx: Prisma.TransactionClient, variants: Variant[], asOf: Date) {
    const held = await tx.inventoryReservation.groupBy({
      by: ['productVariantId'],
      where: {
        productVariantId: { in: variants.map((v) => v.id) },
        releasedAt: null,
        expiresAt: { gt: asOf },
      },
      _sum: { quantity: true },
    });
    const amounts = new Map(held.map((v) => [v.productVariantId, v._sum.quantity ?? 0]));
    return variants.map((v) => {
      const quantityOnHand = v.inventory?.quantityOnHand ?? null;
      const reservedQuantity = amounts.get(v.id) ?? 0;
      return {
        id: v.id,
        sku: v.sku,
        productName: v.product.name,
        colorName: v.color.name,
        sizeCode: v.size.code,
        quantityOnHand,
        reservedQuantity,
        availableQuantity:
          quantityOnHand === null ? null : Math.max(0, quantityOnHand - reservedQuantity),
      };
    });
  }

  list(query: ListAdminInventoryQuery): Promise<AdminInventoryPage> {
    const q = query.q?.trim() || undefined;
    const stockStatus: InventoryStockStatus = query.stockStatus ?? 'all';
    const threshold = query.threshold ?? 5;
    const sort: InventorySortOption = query.sort ?? 'sku_asc';

    if (!q && stockStatus === 'all' && sort === 'sku_asc') {
      return this.prisma.$transaction(
        async (tx) => {
          const asOf = new Date();
          const variants = await tx.productVariant.findMany({
            select: selection,
            orderBy: [{ sku: 'asc' }, { id: 'asc' }],
            skip: skipOf(query),
            take: query.pageSize,
          });
          const total = await tx.productVariant.count();
          return {
            ...toPage(await this.rows(tx, variants, asOf), total, query),
            asOf: asOf.toISOString(),
            threshold,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    }

    return this.prisma.$transaction(
      async (tx) => {
        const asOf = new Date();
        const conditions: Prisma.Sql[] = [];

        if (q) {
          const escaped = q.replace(/[\\%_]/g, '\\$&');
          const like = `%${escaped}%`;
          conditions.push(
            Prisma.sql`(
              pv.sku ILIKE ${like} ESCAPE '\\'
              OR p.name ILIKE ${like} ESCAPE '\\'
              OR c.name ILIKE ${like} ESCAPE '\\'
              OR s.code ILIKE ${like} ESCAPE '\\'
            )`,
          );
        }

        switch (stockStatus) {
          case 'low_or_out':
            conditions.push(
              Prisma.sql`(i.quantity_on_hand IS NOT NULL AND GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <= ${threshold})`,
            );
            break;
          case 'low_stock':
            conditions.push(
              Prisma.sql`(i.quantity_on_hand IS NOT NULL AND GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) > 0 AND GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <= ${threshold})`,
            );
            break;
          case 'out_of_stock':
            conditions.push(
              Prisma.sql`(i.quantity_on_hand IS NOT NULL AND GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) = 0)`,
            );
            break;
          case 'in_stock':
            conditions.push(
              Prisma.sql`(i.quantity_on_hand IS NOT NULL AND GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) > ${threshold})`,
            );
            break;
          case 'untracked':
            conditions.push(Prisma.sql`i.quantity_on_hand IS NULL`);
            break;
          case 'all':
            break;
        }

        const whereClause =
          conditions.length > 0
            ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`
            : Prisma.empty;

        const orderByClause =
          sort === 'available_asc'
            ? Prisma.sql`ORDER BY "availableQuantity" ASC NULLS LAST, pv.sku ASC, pv.id ASC`
            : sort === 'available_desc'
              ? Prisma.sql`ORDER BY "availableQuantity" DESC NULLS LAST, pv.sku ASC, pv.id ASC`
              : Prisma.sql`ORDER BY pv.sku ASC, pv.id ASC`;

        const items = await tx.$queryRaw<AdminInventoryRow[]>`
          SELECT
            pv.id::text AS "id",
            pv.sku,
            p.name AS "productName",
            c.name AS "colorName",
            s.code AS "sizeCode",
            i.quantity_on_hand::int AS "quantityOnHand",
            COALESCE(r.reserved, 0)::int AS "reservedQuantity",
            CASE
              WHEN i.quantity_on_hand IS NULL THEN NULL
              ELSE GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0))::int
            END AS "availableQuantity"
          FROM product_variants pv
          LEFT JOIN inventory i ON i.product_variant_id = pv.id
          INNER JOIN products p ON p.id = pv.product_id
          INNER JOIN colors c ON c.id = pv.color_id
          INNER JOIN sizes s ON s.id = pv.size_id
          LEFT JOIN (
            SELECT product_variant_id, SUM(quantity)::int AS reserved
            FROM inventory_reservations
            WHERE released_at IS NULL AND expires_at > ${asOf}
            GROUP BY product_variant_id
          ) r ON r.product_variant_id = pv.id
          ${whereClause}
          ${orderByClause}
          LIMIT ${query.pageSize}
          OFFSET ${skipOf(query)}
        `;

        const countResult = await tx.$queryRaw<Array<{ count: string | number | bigint }>>`
          SELECT COUNT(*)::text AS count
          FROM product_variants pv
          LEFT JOIN inventory i ON i.product_variant_id = pv.id
          INNER JOIN products p ON p.id = pv.product_id
          INNER JOIN colors c ON c.id = pv.color_id
          INNER JOIN sizes s ON s.id = pv.size_id
          LEFT JOIN (
            SELECT product_variant_id, SUM(quantity)::int AS reserved
            FROM inventory_reservations
            WHERE released_at IS NULL AND expires_at > ${asOf}
            GROUP BY product_variant_id
          ) r ON r.product_variant_id = pv.id
          ${whereClause}
        `;

        const total = Number(countResult[0]?.count ?? 0);
        return {
          ...toPage(items, total, query),
          asOf: asOf.toISOString(),
          threshold,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async lowStock(query: LowStockQuery): Promise<AdminLowStockResponse> {
    const threshold =
      query.threshold ??
      (this.shopSettings
        ? await this.shopSettings.getLowStockThreshold()
        : DEFAULT_LOW_STOCK_THRESHOLD);
    const limit = query.limit ?? 5;
    return this.prisma.$transaction(
      async (tx) => {
        const asOf = new Date();
        const items = await tx.$queryRaw<AdminLowStockItem[]>`
          SELECT
            pv.id::text AS "id",
            pv.sku,
            p.name AS "productName",
            c.name AS "colorName",
            s.code AS "sizeCode",
            i.quantity_on_hand::int AS "quantityOnHand",
            COALESCE(r.reserved, 0)::int AS "reservedQuantity",
            GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0))::int AS "availableQuantity"
          FROM product_variants pv
          INNER JOIN inventory i ON i.product_variant_id = pv.id
          INNER JOIN products p ON p.id = pv.product_id
          INNER JOIN colors c ON c.id = pv.color_id
          INNER JOIN sizes s ON s.id = pv.size_id
          LEFT JOIN (
            SELECT product_variant_id, SUM(quantity)::int AS reserved
            FROM inventory_reservations
            WHERE released_at IS NULL AND expires_at > ${asOf}
            GROUP BY product_variant_id
          ) r ON r.product_variant_id = pv.id
          WHERE GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <= ${threshold}
          ORDER BY "availableQuantity" ASC, pv.sku ASC, pv.id ASC
          LIMIT ${limit}
        `;

        const countResult = await tx.$queryRaw<Array<{ count: string | number | bigint }>>`
          SELECT COUNT(*)::text AS count
          FROM product_variants pv
          INNER JOIN inventory i ON i.product_variant_id = pv.id
          LEFT JOIN (
            SELECT product_variant_id, SUM(quantity)::int AS reserved
            FROM inventory_reservations
            WHERE released_at IS NULL AND expires_at > ${asOf}
            GROUP BY product_variant_id
          ) r ON r.product_variant_id = pv.id
          WHERE GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <= ${threshold}
        `;

        const total = Number(countResult[0]?.count ?? 0);
        return {
          items,
          total,
          threshold,
          asOf: asOf.toISOString(),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  detail(id: string, query: InventoryPageQuery): Promise<AdminInventoryDetail> {
    const variantId = normalizeVariantId(id);
    return this.prisma.$transaction(
      async (tx) => {
        const asOf = new Date();
        const variant = await tx.productVariant.findUnique({
          where: { id: variantId },
          select: selection,
        });
        if (!variant) throw new NotFoundException('Không tìm thấy biến thể');
        const items = await tx.stockMovement.findMany({
          where: { productVariantId: variantId },
          select: {
            id: true,
            movementType: true,
            quantityDelta: true,
            reason: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: skipOf(query),
          take: query.pageSize,
        });
        const total = await tx.stockMovement.count({ where: { productVariantId: variantId } });
        const [row] = await this.rows(tx, [variant], asOf);
        return {
          ...row!,
          asOf: asOf.toISOString(),
          movements: toPage(
            items.map((v) => ({
              ...v,
              createdAt: v.createdAt.toISOString(),
            })),
            total,
            query,
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  adjust(
    id: string,
    dto: AdminAdjustStockDto,
    actorUserId?: string,
  ): Promise<AdminInventoryDetail> {
    const variantId = normalizeVariantId(id);
    const requestKey = dto.requestKey ? normalizeVariantId(dto.requestKey) : undefined;
    return this.prisma.$transaction(
      async (tx) => {
        // Khoa bien the cung thu tu voi Checkout de tranh race condition;
        // dung ReadCommitted de sau khi lay duoc lock thi doc snapshot moi nhat (bao gom luong dat giu vua commit).
        await lockStock(tx, [{ variantId, quantity: 0 }]);
        const asOf = new Date();

        const variant = await tx.productVariant.findUnique({
          where: { id: variantId },
          select: selection,
        });
        if (!variant) throw new NotFoundException('Không tìm thấy biến thể');

        const currentQty = variant.inventory?.quantityOnHand ?? null;
        const trimmedReason = dto.reason.trim();

        if (requestKey && typeof tx.stockMovement.findUnique === 'function') {
          const prior = await tx.stockMovement.findUnique({
            where: { requestKey },
          });
          if (prior) {
            // BUG-031: doi chieu theo afterQuantity bat bien (chi roi ve currentQty voi dong cu truoc migration).
            const adjustmentMatches =
              prior.afterQuantity !== null && prior.afterQuantity !== undefined
                ? prior.afterQuantity === dto.quantity
                : currentQty !== null && currentQty === dto.quantity;
            if (
              prior.productVariantId !== variantId ||
              prior.movementType !== dto.type ||
              prior.reason !== trimmedReason ||
              (dto.type === 'RECEIPT' && prior.quantityDelta !== dto.quantity) ||
              (dto.type === 'ADJUSTMENT' && !adjustmentMatches)
            ) {
              throw new ConflictException(
                'Mã yêu cầu (requestKey) đã được sử dụng cho thao tác điều chỉnh khác.',
              );
            }
            const held = await tx.inventoryReservation.groupBy({
              by: ['productVariantId'],
              where: {
                productVariantId: variantId,
                releasedAt: null,
                expiresAt: { gt: asOf },
              },
              _sum: { quantity: true },
            });
            const reservedQuantity = held[0]?._sum.quantity ?? 0;
            const items = await tx.stockMovement.findMany({
              where: { productVariantId: variantId },
              select: {
                id: true,
                movementType: true,
                quantityDelta: true,
                reason: true,
                createdAt: true,
              },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: 12,
            });
            const total = await tx.stockMovement.count({ where: { productVariantId: variantId } });
            const effectiveQty = currentQty ?? 0;
            const availableQuantity = Math.max(0, effectiveQty - reservedQuantity);
            return {
              id: variant.id,
              sku: variant.sku,
              productName: variant.product.name,
              colorName: variant.color.name,
              sizeCode: variant.size.code,
              quantityOnHand: effectiveQty,
              reservedQuantity,
              availableQuantity,
              asOf: asOf.toISOString(),
              movements: toPage(
                items.map((v) => ({
                  ...v,
                  createdAt: v.createdAt.toISOString(),
                })),
                total,
                { page: 1, pageSize: 12 },
              ),
            };
          }
        }

        let afterQty: number;
        let delta: number;

        if (dto.type === 'RECEIPT') {
          if (dto.quantity <= 0) {
            throw new BadRequestException('Số lượng nhập hàng phải lớn hơn 0');
          }
          afterQty = (currentQty ?? 0) + dto.quantity;
          delta = dto.quantity;
        } else if (dto.type === 'ADJUSTMENT') {
          if (dto.quantity < 0) {
            throw new BadRequestException('Số lượng kiểm kê không được âm');
          }
          if (currentQty !== null && currentQty === dto.quantity) {
            throw new BadRequestException('Số lượng kiểm kê trùng khớp với tồn hiện tại');
          }
          afterQty = dto.quantity;
          // BUG-039: cho phep khoi tao ton 0 cho bien the chua co ban ghi ton (currentQty === null),
          // van ghi StockMovement ADJUSTMENT (delta=0, afterQuantity=0) de giu idempotency requestKey va dau vet kiem toan.
          delta = afterQty - (currentQty ?? 0);
        } else {
          throw new BadRequestException('Loại thao tác không hợp lệ');
        }

        if (afterQty > 1_000_000) {
          throw new BadRequestException('Tồn kho tối đa không được vượt quá 1.000.000');
        }

        // Kiem tra luong dang giu cho don hang chua thanh toan hoac cho xac nhan
        const held = await tx.inventoryReservation.groupBy({
          by: ['productVariantId'],
          where: {
            productVariantId: variantId,
            releasedAt: null,
            expiresAt: { gt: asOf },
          },
          _sum: { quantity: true },
        });
        const reservedQuantity = held[0]?._sum.quantity ?? 0;

        if (afterQty < reservedQuantity) {
          throw new BadRequestException(
            `Không thể điều chỉnh tồn kho (${afterQty}) nhỏ hơn số lượng đang giữ cho đơn hàng (${reservedQuantity})`,
          );
        }

        await tx.inventory.upsert({
          where: { productVariantId: variantId },
          create: { productVariantId: variantId, quantityOnHand: afterQty },
          update: { quantityOnHand: afterQty },
        });

        try {
          await tx.stockMovement.create({
            data: {
              productVariantId: variantId,
              movementType: dto.type,
              quantityDelta: delta,
              afterQuantity: afterQty,
              reason: trimmedReason,
              actorUserId: actorUserId ?? null,
              ...(requestKey ? { requestKey } : {}),
            },
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw new ConflictException(
              'Mã yêu cầu (requestKey) đã được sử dụng cho thao tác điều chỉnh khác.',
            );
          }
          throw error;
        }

        const items = await tx.stockMovement.findMany({
          where: { productVariantId: variantId },
          select: {
            id: true,
            movementType: true,
            quantityDelta: true,
            reason: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 12,
        });
        const total = await tx.stockMovement.count({ where: { productVariantId: variantId } });
        const availableQuantity = Math.max(0, afterQty - reservedQuantity);

        return {
          id: variant.id,
          sku: variant.sku,
          productName: variant.product.name,
          colorName: variant.color.name,
          sizeCode: variant.size.code,
          quantityOnHand: afterQty,
          reservedQuantity,
          availableQuantity,
          asOf: asOf.toISOString(),
          movements: toPage(
            items.map((v) => ({
              ...v,
              createdAt: v.createdAt.toISOString(),
            })),
            total,
            { page: 1, pageSize: 12 },
          ),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
