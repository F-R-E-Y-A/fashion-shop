import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  commitStock,
  lockStock,
  normalizeVariantId,
  type StockItem,
} from './inventory-operations.js';

export type StockStatus = 'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';

/**
 * Giu hang that bai duoi khoa ton: nguoi giu truoc da lay phan con lai. Mang danh sach bien the
 * thieu de Checkout dien ten mon vao thong bao; Inventory khong doc Catalog (ADR-120).
 */
export class StockShortageError extends ConflictException {
  constructor(readonly shortages: { variantId: string; available: number }[]) {
    super({
      error: 'OUT_OF_STOCK',
      message: 'Sản phẩm vừa hết hàng do khách khác đã đặt trước. Vui lòng kiểm tra lại giỏ.',
    });
  }
}

/** Cart chi doc; Checkout dung reserve/release/commit trong transaction cua cung luong. */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async reserve(
    orderId: string,
    items: StockItem[],
    expiresAt: Date,
    tx: Prisma.TransactionClient,
  ) {
    await lockStock(tx, items);
    const available = await this.getAvailableQuantities(
      items.map((item) => item.variantId),
      tx,
    );
    const shortages = items
      .filter((item) => (available.get(item.variantId) ?? -1) < item.quantity)
      .map((item) => ({
        variantId: item.variantId,
        available: Math.max(0, available.get(item.variantId) ?? 0),
      }));
    if (shortages.length) throw new StockShortageError(shortages);
    await tx.inventoryReservation.createMany({
      data: items.map((item) => ({
        orderId,
        productVariantId: item.variantId,
        quantity: item.quantity,
        expiresAt,
      })),
    });
  }

  async release(orderId: string, items: StockItem[], tx: Prisma.TransactionClient) {
    await lockStock(tx, items);
    await tx.inventoryReservation.updateMany({
      where: { orderId, releasedAt: null },
      data: { releasedAt: new Date() },
    });
  }

  commit(orderId: string, items: StockItem[], tx: Prisma.TransactionClient) {
    return commitStock(tx, orderId, items);
  }

  /**
   * Hang da chot (SALE) nhung chua roi tay khach — khach huy truoc khi shop xu ly hoac COD giao
   * that bai — tro lai kho dung mot lan: dong RETURN unique theo (don, bien the) chan cong trung.
   * Hang da giao roi tra lai di qua restockReturned (ADR-038, ADR-067).
   */
  async restock(orderId: string, items: StockItem[], tx: Prisma.TransactionClient) {
    await lockStock(tx, items);
    const sold = await tx.stockMovement.count({ where: { orderId, movementType: 'SALE' } });
    const returned = await tx.stockMovement.count({ where: { orderId, movementType: 'RETURN' } });
    if (!sold || returned) return false;
    for (const item of items) {
      await tx.inventory.update({
        where: { productVariantId: item.variantId },
        data: { quantityOnHand: { increment: item.quantity } },
      });
      await tx.stockMovement.create({
        data: {
          orderId,
          productVariantId: item.variantId,
          movementType: 'RETURN',
          quantityDelta: item.quantity,
        },
      });
    }
    return true;
  }

  /**
   * Hang da giao, khach tra lai va shop da nhan ve kho (ADR-067): cong dung cac mon tra. Dong RETURN
   * unique theo (don, bien the) nen moi bien the chi cong mot lan moi don; da co dong thi tra false,
   * caller bao 409 thay vi coi la thanh cong.
   */
  async restockReturned(orderId: string, items: StockItem[], tx: Prisma.TransactionClient) {
    await lockStock(tx, items);
    const variantIds = items.map((item) => item.variantId);
    const already = await tx.stockMovement.count({
      where: { orderId, movementType: 'RETURN', productVariantId: { in: variantIds } },
    });
    if (already) return false;
    for (const item of items) {
      await tx.inventory.upsert({
        where: { productVariantId: item.variantId },
        update: { quantityOnHand: { increment: item.quantity } },
        create: { productVariantId: item.variantId, quantityOnHand: item.quantity },
      });
      await tx.stockMovement.create({
        data: {
          orderId,
          productVariantId: item.variantId,
          movementType: 'RETURN',
          quantityDelta: item.quantity,
        },
      });
    }
    return true;
  }

  /**
   * Ton vat ly va tong hold doc trong MOT cau SQL (BUG-042): o ReadCommitted moi cau mot snapshot,
   * hai cau rieng co the ghep ton truoc va hold sau mot giao dich chot don.
   */
  async getAvailableQuantities(
    variantIds: string[],
    transaction?: Prisma.TransactionClient,
  ): Promise<Map<string, number | null>> {
    const ids = [...new Set(variantIds)];
    const result = new Map<string, number | null>(ids.map((id) => [id, null]));
    if (ids.length === 0) return result;
    const db = transaction ?? this.prisma;
    const rows = await db.$queryRaw<{ variantId: string; available: number }[]>`
      SELECT i.product_variant_id::text AS "variantId",
        GREATEST(0, i.quantity_on_hand - COALESCE(SUM(r.quantity), 0))::int AS available
      FROM public.inventory i
      LEFT JOIN public.inventory_reservations r
        ON r.product_variant_id = i.product_variant_id
        AND r.released_at IS NULL
        AND r.expires_at > ${new Date()}
      WHERE i.product_variant_id = ANY(${ids}::uuid[])
      GROUP BY i.product_variant_id, i.quantity_on_hand
    `;
    for (const row of rows) result.set(row.variantId, row.available);
    return result;
  }

  /**
   * Bien the da het kha dung: co dong ton ma ton vat ly tru giu hang con hieu luc khong con duong,
   * cung dieu kien voi getAvailableQuantities. Bien the chua co dong ton (chua biet) khong nam trong
   * ket qua. Catalog dung khi can biet con hay het cua ca catalog (loc co, dem facet): mot cau lenh,
   * chi tra cac bien the het hang thay vi so luong cua moi bien the (ADR-235).
   */
  async getOutOfStockVariantIds(): Promise<Set<string>> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT i.product_variant_id::text AS id
      FROM public.inventory i
      LEFT JOIN (
        SELECT r.product_variant_id, SUM(r.quantity) AS held
        FROM public.inventory_reservations r
        WHERE r.released_at IS NULL AND r.expires_at > now()
        GROUP BY r.product_variant_id
      ) h ON h.product_variant_id = i.product_variant_id
      WHERE i.quantity_on_hand - COALESCE(h.held, 0) <= 0`;
    return new Set(rows.map((row) => row.id));
  }

  /**
   * Bien the tung khach dang giu cho don chua xong (hold chua nha, chua het han; cung dieu kien voi
   * getAvailableQuantities). Notifications dung de khong bao "sap het" cho mon chinh khach dang
   * thanh toan: hold cua ho da tru vao kha dung (ADR-195).
   */
  async listHeldVariants(userIds: string[]): Promise<{ userId: string; variantId: string }[]> {
    if (userIds.length === 0) return [];
    const rows = await this.prisma.inventoryReservation.findMany({
      where: {
        releasedAt: null,
        expiresAt: { gt: new Date() },
        order: { userId: { in: userIds } },
      },
      select: { productVariantId: true, order: { select: { userId: true } } },
    });
    return rows.flatMap(({ productVariantId, order }) =>
      order.userId ? [{ userId: order.userId, variantId: productVariantId }] : [],
    );
  }

  async getStockStatuses(
    groups: { id: string; variantIds: string[] }[],
  ): Promise<Map<string, StockStatus>> {
    const quantities = await this.getAvailableQuantities(
      groups.flatMap((group) => group.variantIds),
    );
    return new Map(
      groups.map(({ id, variantIds }) => {
        const values = variantIds.map((variantId) => quantities.get(variantId) ?? null);
        const status: StockStatus = values.some((quantity) => quantity !== null && quantity > 0)
          ? 'IN_STOCK'
          : values.length === 0 || values.some((quantity) => quantity === null)
            ? 'UNKNOWN'
            : 'OUT_OF_STOCK';
        return [id, status];
      }),
    );
  }

  /**
   * Tong so luong ban rong theo bien the (SALE am, RETURN duong -> -SUM(quantityDelta), san 0).
   * Dung cho sap xep "ban chay nhat" cua Products ma khong can doc bang orders.
   */
  async getSoldQuantitiesByVariants(variantIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(variantIds)];
    const result = new Map<string, number>();
    if (ids.length === 0) return result;
    const rows = await this.prisma.stockMovement.groupBy({
      by: ['productVariantId'],
      where: {
        productVariantId: { in: ids },
        movementType: { in: ['SALE', 'RETURN'] },
      },
      _sum: { quantityDelta: true },
    });
    for (const row of rows) {
      const netSold = Math.max(0, -(row._sum.quantityDelta ?? 0));
      if (netSold > 0) result.set(row.productVariantId, netSold);
    }
    return result;
  }

  listLowStock(db: Prisma.TransactionClient, threshold: number, now: Date) {
    return db.$queryRaw<{ id: string; sku: string; available: number }[]>`
      SELECT pv.id, pv.sku,
        GREATEST(0, i.quantity_on_hand - COALESCE(holds.quantity, 0))::int AS available
      FROM public.inventory i
      JOIN public.product_variants pv ON pv.id = i.product_variant_id
      JOIN public.products p ON p.id = pv.product_id
      LEFT JOIN (
        SELECT product_variant_id, SUM(quantity) AS quantity
        FROM public.inventory_reservations
        WHERE released_at IS NULL AND expires_at > ${now}
        GROUP BY product_variant_id
      ) holds ON holds.product_variant_id = pv.id
      WHERE pv.is_active AND p.is_active
        AND i.quantity_on_hand - COALESCE(holds.quantity, 0) <= ${threshold}
      ORDER BY available, pv.id
    `;
  }

  /**
   * Dieu chinh ton kho tu luong nhap CSV san pham trong transaction rieng (tach khoi khoa catalog
   * theo docs/shared/lock-order.md): khoa ton theo thu tu variantId, kiem tra luong dang giu
   * (reserved <= quantity), cap nhat inventory va ghi StockMovement (ADJUSTMENT) de khop K3.
   */
  async setVariantStockFromImport(
    variantId: string,
    quantity: number,
    actorUserId: string,
    reason = 'Nhập sản phẩm từ CSV',
  ): Promise<void> {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1_000_000) {
      throw new BadRequestException('Tồn kho (stock) phải là số nguyên trong khoảng 0..1.000.000.');
    }
    const normalizedId = normalizeVariantId(variantId);
    await this.prisma.$transaction(async (tx) => {
      await lockStock(tx, [{ variantId: normalizedId, quantity: 0 }]);
      const asOf = new Date();
      const current = await tx.inventory.findUnique({
        where: { productVariantId: normalizedId },
        select: { quantityOnHand: true },
      });
      const currentQty = current?.quantityOnHand ?? null;
      if (currentQty !== null && currentQty === quantity) {
        return;
      }

      const held = await tx.inventoryReservation.groupBy({
        by: ['productVariantId'],
        where: {
          productVariantId: normalizedId,
          releasedAt: null,
          expiresAt: { gt: asOf },
        },
        _sum: { quantity: true },
      });
      const reservedQuantity = held[0]?._sum.quantity ?? 0;
      if (quantity < reservedQuantity) {
        throw new BadRequestException(
          `Không thể đặt tồn kho (${quantity}) nhỏ hơn số lượng đang giữ cho đơn hàng (${reservedQuantity}).`,
        );
      }

      const delta = quantity - (currentQty ?? 0);
      await tx.inventory.upsert({
        where: { productVariantId: normalizedId },
        create: { productVariantId: normalizedId, quantityOnHand: quantity },
        update: { quantityOnHand: quantity },
      });
      await tx.stockMovement.create({
        data: {
          productVariantId: normalizedId,
          movementType: 'ADJUSTMENT',
          quantityDelta: delta,
          afterQuantity: quantity,
          actorUserId,
          reason,
        },
      });
    });
  }

  /**
   * Chi cong bo revision, khong cong bo order hay du lieu giu hang. Ghi vao inventory hoac
   * inventory_reservations tang inventory_revision_seq (ADR-037); giu hang het han khong sinh ghi
   * nao nen kem han som nhat con hieu luc: qua moc do thi revision doi theo.
   */
  async getAvailabilityRevision(): Promise<string> {
    const [row] = await this.prisma.$queryRaw<{ value: string }[]>`
      SELECT concat_ws(':', s.last_value, s.is_called, (
        SELECT min(r.expires_at) FROM public.inventory_reservations r
        WHERE r.released_at IS NULL AND r.expires_at > now()
      )) AS value
      FROM public.inventory_revision_seq s`;
    return row?.value ?? '';
  }
}
