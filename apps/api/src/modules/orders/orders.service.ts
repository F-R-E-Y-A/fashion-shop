import { randomBytes } from 'node:crypto';

import { ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';

import { vietnamDayEndExclusive, vietnamDayStart } from '../../common/dates/calendar-date.util.js';
import { type PageInput, skipOf } from '../../common/pagination/page.response.js';
import type { OrderStatus, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import {
  NotificationsService,
  type OrderStatusNotificationContext,
} from '../notifications/index.js';
import { type PurchasedItem, purchasedItemSelect, toPurchasedItem } from './purchased-items.js';

export const POST_COMMIT_HOOKS = Symbol('POST_COMMIT_HOOKS');
export type PostCommitHook = () => Promise<void>;

const postCommitLogger = new Logger('PostCommitHooks');
const postCommitHooksMap = new WeakMap<Prisma.TransactionClient, PostCommitHook[]>();

export function attachPostCommitHooks(
  tx: Prisma.TransactionClient,
  collector: PostCommitHook[],
): void {
  if (!postCommitHooksMap.has(tx)) {
    postCommitHooksMap.set(tx, collector);
  }
}

export function registerPostCommitHook(tx: Prisma.TransactionClient, hook: PostCommitHook): void {
  const hooks = postCommitHooksMap.get(tx);
  if (hooks) {
    hooks.push(hook);
  } else {
    postCommitLogger.warn(
      'registerPostCommitHook được gọi trên transaction chưa gắn attachPostCommitHooks; bỏ qua hook.',
    );
  }
}

export async function runPostCommitHooks(hooks: PostCommitHook[]): Promise<void> {
  for (const hook of hooks) {
    await hook();
  }
}

const details = {
  items: {
    orderBy: { productVariantId: 'asc' as const },
    include: { productVariant: { select: { sku: true } } },
  },
  payments: {
    orderBy: { createdAt: 'desc' as const },
    // So hoan tien (REFUND:*, REFUND-INTENT:*) de trang don hien so da hoan va lenh dang cho.
    include: {
      transactions: {
        where: { externalTransactionId: { startsWith: 'REFUND' } },
        orderBy: { createdAt: 'asc' as const },
      },
    },
  },
  statusHistory: { orderBy: { createdAt: 'asc' as const } },
  shipment: true,
};

export interface AdminOrderFilter {
  statuses?: OrderStatus[];
  /** Don can shop ra tay: PAYMENT_REVIEW, lenh hoan chua chot, don huy da thu tien chua hoan. */
  attention?: boolean;
  /** Ma don hoac email khach, khong phan biet hoa thuong. */
  q?: string;
  /** Loc theo ngay tao don (gio VN, YYYY-MM-DD, gom ca hai dau). */
  from?: string;
  to?: string;
}

export interface AdminOrderQuery extends AdminOrderFilter {
  page: number;
  pageSize: number;
}
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * Buoc chuyen hop le cua don. Caller van tu kiem nghiep vu; day la chot cuoi o tang du lieu de
 * khong ai nhay trang thai (vd don da huy thanh CONFIRMED). Tien ve bat thuong o bat ky dau
 * cung vao PAYMENT_REVIEW, nen settlement khong bao gio bi chan va IPN khong phai gui lai mai.
 * Duong ra khoi PAYMENT_REVIEW ve lai don dang chay khong nam trong bang nay ma o resumeAfterReview
 * (ADR-165), de transition() cua phan he khac khong keo duoc don ra khi khoan thua chua hoan.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['CONFIRMED', 'PAYMENT_REVIEW', 'CANCELLED'],
  // COD: shop goi xac nhan xong thi chot kho va giao (PROCESSING), tien thu sau (ADR-038).
  PENDING_CONFIRMATION: ['CONFIRMED', 'PROCESSING', 'PAYMENT_REVIEW', 'CANCELLED'],
  PAYMENT_REVIEW: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  // CANCELLED: khach tu huy don da tra truoc khi shop xu ly, tien hoan sau do (ADR-038).
  CONFIRMED: ['PROCESSING', 'PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED'],
  // Chua noi hang van chuyen: shop danh dau da giao thang tu PROCESSING; CANCELLED = COD giao that bai.
  PROCESSING: ['SHIPPED', 'DELIVERED', 'PAYMENT_REVIEW', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'PAYMENT_REVIEW', 'CANCELLED'],
  DELIVERED: ['PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  CANCELLED: ['PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'REFUNDED'],
  REFUNDED: ['PAYMENT_REVIEW'],
};

export function statusesLeadingTo(status: OrderStatus): OrderStatus[] {
  return (Object.keys(ORDER_TRANSITIONS) as OrderStatus[]).filter((from) =>
    ORDER_TRANSITIONS[from].includes(status),
  );
}

/** Don da chot hang, chua toi tay khach: tro lai duoc sau khi xet thanh toan (ADR-165). */
const RESUMABLE_AFTER_REVIEW: readonly OrderStatus[] = ['CONFIRMED', 'PROCESSING', 'SHIPPED'];

/**
 * Trang thai ngay truoc lan vao PAYMENT_REVIEW gan nhat, neu tu do don tro lai duoc (ADR-165).
 * `history` tang dan nhu OrderDetails nap. DELIVERED khong tro lai: reviews tinh cua so danh gia
 * tu dong DELIVERED duy nhat cua don.
 */
export function statusBeforeReview(
  history: readonly { status: OrderStatus }[],
): OrderStatus | null {
  const previous = history.at(-2)?.status;
  if (history.at(-1)?.status !== 'PAYMENT_REVIEW' || !previous) return null;
  return RESUMABLE_AFTER_REVIEW.includes(previous) ? previous : null;
}

/** Ma doc duoc qua dien thoai: FR + yymmdd (gio VN) + 8 ky tu base32 Crockford; cot unique chan trung. */
export function newOrderCode(now = new Date()) {
  const day = new Date(now.getTime() + 7 * 3600_000).toISOString().slice(2, 10).replaceAll('-', '');
  const suffix = [...randomBytes(8)].map((byte) => CODE_ALPHABET[byte & 31]).join('');
  return `FR${day}${suffix}`;
}

export type OrderDetails = Prisma.OrderGetPayload<{ include: typeof details }>;

/**
 * Chu don cho cac phep tim don dang giu hang: id tai khoan, hoac gio khach vang lai luc dat
 * (`guest_orders.guest_token`, ADR-236). Khong nhan `undefined`: Prisma bo dieu kien `undefined` va se
 * khop don cua moi khach.
 */
export type OrderOwner = string | { guestToken: string };

function ownerWhere(owner: OrderOwner): Prisma.OrderWhereInput {
  if (typeof owner === 'string') {
    if (!owner) throw new Error('OrderOwner rong');
    return { userId: owner };
  }
  if (!owner.guestToken) throw new Error('OrderOwner rong');
  return { userId: null, guestOrder: { is: { guestToken: owner.guestToken } } };
}

export interface NewOrder {
  /** null la don khach vang lai (ADR-236); checkout ghi them dong `guest_orders`. */
  userId: string | null;
  email: string;
  key: string;
  fingerprint: string;
  due: Date;
  address: Prisma.InputJsonObject;
  shippingRateId: string;
  subtotal: string;
  /** So tien giam do server tinh (UC-07.2); '0.00' khi khong co uu dai. */
  discount?: string;
  shipping: string;
  /** Cuoc thuc te tu hang van chuyen (hoac bieu phi du phong) luc dat don de shop doi chieu. */
  carrierShippingFee?: string | null;
  shippingFeeSource?: 'GHN' | 'RATE_TABLE' | null;
  estimatedDeliveryAt?: Date | null;
  total: string;
  items: { variantId: string; quantity: number; price: string; snapshot: Prisma.InputJsonObject }[];
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async get(id: string, userId?: string, tx?: Prisma.TransactionClient) {
    const order = await (tx ?? this.prisma).order.findFirst({
      where: { id, ...(userId ? { userId } : {}) },
      include: details,
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng.');
    return order;
  }

  async lock(id: string, tx: Prisma.TransactionClient) {
    const normalizedId = id.trim().toLowerCase();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`order:${normalizedId}`}, 0))`;
  }

  byKey(checkoutKey: string, tx: Prisma.TransactionClient) {
    return tx.order.findUnique({ where: { checkoutKey }, include: details });
  }

  /** Don dang giu hang cua chu (cho tra tien con han hoac cho xac nhan COD); moi khach mot don. */
  /** Don tra truoc con han thanh toan: moi khach mot don, tranh tra tien hai lan (ADR-034). */
  pending(owner: OrderOwner, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma).order.findFirst({
      where: { ...ownerWhere(owner), status: 'PENDING_PAYMENT', paymentDueAt: { gt: new Date() } },
      include: details,
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Don COD cho shop xac nhan: khong co tien de tra trung, gioi han bang tran so don (ADR-040). */
  pendingCod(owner: OrderOwner, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma).order.findMany({
      where: { ...ownerWhere(owner), status: 'PENDING_CONFIRMATION' },
      include: details,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Gan don khach vang lai vao tai khoan vua chung minh so huu email (ADR-236 diem 4). Chi don co dong
   * `guest_orders` va chua gan ai; so email khong phan biet hoa thuong. Tra id cac don da gan.
   */
  async attachGuestOrders(userId: string, email: string, tx: Prisma.TransactionClient) {
    const rows = await tx.order.findMany({
      where: {
        userId: null,
        customerEmail: { equals: email.trim(), mode: 'insensitive' },
        guestOrder: { isNot: null },
      },
      select: { id: true },
    });
    const ids = rows.map((row) => row.id);
    if (ids.length)
      await tx.order.updateMany({ where: { id: { in: ids }, userId: null }, data: { userId } });
    return ids;
  }

  /** Don cua mot khach theo trang, moi nhat truoc; id giu thu tu on dinh khi trung createdAt. */
  async list(userId: string, query: PageInput & { statuses?: readonly OrderStatus[] }) {
    const where: Prisma.OrderWhereInput = {
      userId,
      ...(query.statuses?.length ? { status: { in: [...query.statuses] } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: details,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: skipOf(query),
        take: query.pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  private buildAdminWhere(query: AdminOrderFilter): Prisma.OrderWhereInput {
    const q = query.q?.trim();
    const attention: Prisma.OrderWhereInput[] = [
      { status: 'PAYMENT_REVIEW' },
      {
        payments: {
          some: {
            transactions: {
              some: { externalTransactionId: { startsWith: 'REFUND-INTENT:' }, status: 'RECEIVED' },
            },
          },
        },
      },
      { status: 'CANCELLED', payments: { some: { status: 'SUCCEEDED' } } },
    ];
    const createdAt: Prisma.DateTimeFilter | undefined =
      query.from || query.to
        ? {
            ...(query.from ? { gte: vietnamDayStart(query.from) } : {}),
            ...(query.to ? { lt: vietnamDayEndExclusive(query.to) } : {}),
          }
        : undefined;
    return {
      ...(query.statuses?.length ? { status: { in: query.statuses } } : {}),
      ...(query.attention ? { AND: [{ OR: attention }] } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(q
        ? {
            OR: [
              { orderCode: { contains: q, mode: 'insensitive' } },
              { customerEmail: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  /** Danh sach cho quan tri: moi khach, loc trang thai, ngay dat va ma don/email, moi nhat truoc. */
  async adminList(query: AdminOrderQuery) {
    const where = this.buildAdminWhere(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: {
          ...details,
          payments: {
            ...details.payments,
            include: {
              ...details.payments.include,
              refunds: {
                where: { returnId: null, status: 'PENDING' },
                select: { channel: true },
              },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: skipOf(query),
        take: query.pageSize,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items, total };
  }

  /** Xuat danh sach don khop bo loc de tao CSV (chi lay cot can thiet, phat hien cat dong > limit). */
  async adminExport(query: AdminOrderFilter, limit = 5_000) {
    const where = this.buildAdminWhere(query);
    const rows = await this.prisma.order.findMany({
      where,
      select: {
        orderCode: true,
        createdAt: true,
        status: true,
        customerEmail: true,
        shippingAddressSnapshot: true,
        subtotalAmount: true,
        discountAmount: true,
        shippingFeeAmount: true,
        totalAmount: true,
        internalNote: true,
        items: { select: { quantity: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
    return {
      orders: rows.slice(0, limit),
      truncated: rows.length > limit,
    };
  }

  /** Cap nhat ghi chu noi bo don hang (ADMIN/STAFF) va ghi audit log duoi khoa don. */
  async updateInternalNote(id: string, actorUserId: string, note: string | null) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(id, tx);
      const existing = await tx.order.findUnique({
        where: { id },
        select: { id: true, orderCode: true, internalNote: true },
      });
      if (!existing) throw new NotFoundException('Không tìm thấy đơn hàng.');
      if ((existing.internalNote ?? null) === note) {
        return tx.order.findUniqueOrThrow({ where: { id }, include: details });
      }
      const updated = await tx.order.update({
        where: { id },
        data: { internalNote: note },
        include: details,
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'ORDER_INTERNAL_NOTE_UPDATED',
          entityType: 'ORDER',
          entityId: id,
          metadata: {
            orderCode: existing.orderCode,
            previousNote: existing.internalNote,
            nextNote: note,
          },
        },
      });
      return updated;
    });
  }

  async create(
    input: NewOrder & { status?: 'PENDING_PAYMENT' | 'PENDING_CONFIRMATION' },
    tx: Prisma.TransactionClient,
  ) {
    const status = input.status ?? 'PENDING_PAYMENT';
    const created = await tx.order.create({
      data: {
        userId: input.userId,
        customerEmail: input.email,
        checkoutKey: input.key,
        checkoutFingerprint: input.fingerprint,
        orderCode: newOrderCode(),
        status,
        paymentDueAt: input.due,
        shippingAddressSnapshot: input.address,
        shippingRateId: input.shippingRateId,
        subtotalAmount: input.subtotal,
        discountAmount: input.discount ?? '0.00',
        shippingFeeAmount: input.shipping,
        ...(input.carrierShippingFee !== undefined
          ? { carrierShippingFee: input.carrierShippingFee }
          : {}),
        ...(input.shippingFeeSource !== undefined
          ? { shippingFeeSource: input.shippingFeeSource }
          : {}),
        ...(input.estimatedDeliveryAt !== undefined
          ? { estimatedDeliveryAt: input.estimatedDeliveryAt }
          : {}),
        totalAmount: input.total,
        items: {
          create: input.items.map((item) => ({
            productVariantId: item.variantId,
            quantity: item.quantity,
            unitPrice: item.price,
            productSnapshot: item.snapshot,
          })),
        },
        statusHistory: { create: { status, actorUserId: input.userId } },
      },
      include: details,
    });
    if (this.notifications) {
      const orderPayload = {
        id: created.id,
        orderCode: created.orderCode,
        customerEmail: created.customerEmail,
        userId: created.userId,
        status: created.status,
        totalAmount: created.totalAmount.toString(),
      };
      const recipients = await this.notifications.handleOrderStatusChange(
        orderPayload,
        status,
        undefined,
        undefined,
        tx,
      );
      const notifyTask = () => this.notifications!.publish(recipients);
      registerPostCommitHook(tx, notifyTask);
    }
    return created;
  }

  /** Update co dieu kien trang thai nguon: buoc khong hop le thi 409, khong ghi lich su. */
  transition(
    id: string,
    status: OrderStatus,
    tx: Prisma.TransactionClient,
    actorUserId?: string,
    notificationContext?: OrderStatusNotificationContext,
  ): Promise<PostCommitHook | null> {
    return this.move(id, statusesLeadingTo(status), status, tx, actorUserId, notificationContext);
  }

  /**
   * Don PAYMENT_REVIEW vi thu thua tren hang da chot tro ve `status` (lay tu statusBeforeReview) sau
   * khi khoan thua da hoan (ADR-165). Chi luong hoan tien cua checkout goi; khong qua ORDER_TRANSITIONS.
   */
  async resumeAfterReview(
    id: string,
    status: OrderStatus,
    tx: Prisma.TransactionClient,
    actorUserId?: string,
  ): Promise<PostCommitHook | null> {
    if (!RESUMABLE_AFTER_REVIEW.includes(status))
      throw new ConflictException(`Đơn không thể trở lại ${status} sau khi đối soát.`);
    return this.move(id, ['PAYMENT_REVIEW'], status, tx, actorUserId);
  }

  private async move(
    id: string,
    from: readonly OrderStatus[],
    status: OrderStatus,
    tx: Prisma.TransactionClient,
    actorUserId?: string,
    notificationContext?: OrderStatusNotificationContext,
  ): Promise<PostCommitHook | null> {
    let existing: {
      id: string;
      orderCode: string;
      customerEmail: string;
      userId: string | null;
      totalAmount: { toString(): string };
      status: OrderStatus;
      shipment?: {
        carrierName: string | null;
        trackingNumber: string | null;
        isMock: boolean;
        expectedDeliveryAt: Date | null;
      } | null;
    } | null = null;

    if (typeof tx.order?.findUnique === 'function') {
      existing = await tx.order.findUnique({
        where: { id },
        select: {
          id: true,
          orderCode: true,
          customerEmail: true,
          userId: true,
          totalAmount: true,
          status: true,
          shipment: {
            select: {
              carrierName: true,
              trackingNumber: true,
              isMock: true,
              expectedDeliveryAt: true,
            },
          },
        },
      });
    }

    const changed = await tx.order.updateMany({
      where: { id, status: { in: [...from] } },
      data: { status },
    });
    if (changed.count !== 1)
      throw new ConflictException(`Đơn không thể chuyển sang ${status} từ trạng thái hiện tại.`);
    await tx.orderStatusHistory.create({ data: { orderId: id, status, actorUserId } });

    // PH-03 (#198 Viec 86): Ghi nhat ky moi luot chuyen trang thai don hang.
    if (typeof tx.auditLog?.create === 'function') {
      const validActor =
        actorUserId &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(actorUserId)
          ? actorUserId
          : null;
      await tx.auditLog.create({
        data: {
          actorUserId: validActor,
          action: 'ORDER_STATUS_CHANGED',
          entityType: 'ORDER',
          entityId: id,
          metadata: {
            orderCode: existing?.orderCode ?? null,
            fromStatus: existing?.status ?? null,
            toStatus: status,
            ...(notificationContext?.reason ? { reason: notificationContext.reason } : {}),
          },
        },
      });
    }

    if (existing && this.notifications) {
      const orderPayload = {
        id: existing.id,
        orderCode: existing.orderCode,
        customerEmail: existing.customerEmail,
        userId: existing.userId,
        status,
        totalAmount: existing.totalAmount.toString(),
      };
      const previousStatus = existing.status;
      const mergedContext = buildNotificationContext(existing.shipment, notificationContext);
      const recipients = await this.notifications.handleOrderStatusChange(
        orderPayload,
        status,
        previousStatus,
        mergedContext,
        tx,
      );
      const notifyTask = () => this.notifications!.publish(recipients);
      registerPostCommitHook(tx, notifyTask);
      return notifyTask;
    }
    return null;
  }

  /** `skip`: don worker da xu ly trong tick nay, de don loi khong lap lai trong cung tick. */
  due(skip: string[] = []) {
    return this.prisma.order.findMany({
      where: {
        id: { notIn: skip },
        OR: [
          { status: 'PENDING_PAYMENT', paymentDueAt: { lte: new Date() } },
          { status: 'PENDING_CONFIRMATION', paymentDueAt: { lte: new Date() } },
        ],
      },
      take: 50,
      orderBy: { paymentDueAt: 'asc' },
    });
  }

  /** Mot dong don cua dung khach (khong phai cua minh thi null), cho reviews kiem quyen viet. */
  async purchasedItem(orderItemId: string, userId: string): Promise<PurchasedItem | null> {
    const row = await this.prisma.orderItem.findFirst({
      where: { id: orderItemId, order: { userId } },
      select: purchasedItemSelect,
    });
    return row ? toPurchasedItem(row) : null;
  }

  /**
   * Dong don cua khach co lan giao (DELIVERED) tu `deliveredSince`, don dang o mot trong `statuses`,
   * tru cac dong trong `excludeIds` (phan he goi tu biet dong nao da xu ly). Moi nhat truoc, toi da
   * 100 dong: cua so danh gia ngan nen khong can phan trang.
   */
  async deliveredItems(
    userId: string,
    statuses: readonly OrderStatus[],
    deliveredSince: Date,
    excludeIds: readonly string[] = [],
  ): Promise<PurchasedItem[]> {
    const rows = await this.prisma.orderItem.findMany({
      where: {
        ...(excludeIds.length > 0 ? { id: { notIn: [...excludeIds] } } : {}),
        order: {
          userId,
          status: { in: [...statuses] },
          statusHistory: { some: { status: 'DELIVERED', createdAt: { gte: deliveredSince } } },
        },
      },
      select: purchasedItemSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 100,
    });
    return rows.map(toPurchasedItem);
  }

  /** Ban chup cua nhieu dong don mot luot, de trang danh gia hien ten/anh luc mua. */
  async purchasedItems(ids: readonly string[]): Promise<Map<string, PurchasedItem>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.orderItem.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: purchasedItemSelect,
    });
    return new Map(rows.map((row) => [row.id, toPurchasedItem(row)]));
  }

  /** Xuat danh sach don hang cua chinh khach de tai ve JSON (HT-06, viec 90). */
  async exportUserOrders(userId: string): Promise<UserExportOrder[]> {
    const rows = await this.prisma.order.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        orderCode: true,
        status: true,
        subtotalAmount: true,
        discountAmount: true,
        shippingFeeAmount: true,
        totalAmount: true,
        shippingAddressSnapshot: true,
        createdAt: true,
        items: {
          orderBy: { createdAt: 'asc' },
          select: {
            quantity: true,
            unitPrice: true,
            productSnapshot: true,
          },
        },
      },
    });
    return rows.map((row) => ({
      orderCode: row.orderCode,
      status: row.status,
      subtotalAmount: row.subtotalAmount.toFixed(2),
      discountAmount: row.discountAmount.toFixed(2),
      shippingFeeAmount: row.shippingFeeAmount.toFixed(2),
      totalAmount: row.totalAmount.toFixed(2),
      shippingAddress: row.shippingAddressSnapshot,
      createdAt: row.createdAt.toISOString(),
      items: row.items.map((item) => ({
        quantity: item.quantity,
        unitPrice: item.unitPrice.toFixed(2),
        productSnapshot: item.productSnapshot,
      })),
    }));
  }

  /** Dem don dang xu ly/giao/doi thanh toan cua khach: chan tu xoa tai khoan khi don chua chot (HT-06). */
  countActiveOrdersForUser(userId: string, tx: Prisma.TransactionClient): Promise<number> {
    return tx.order.count({
      where: {
        userId,
        status: { in: [...ACTIVE_ORDER_STATUSES_FOR_DELETION] },
      },
    });
  }

  /**
   * Dem don shop con giu tien phai tra khach (review #217): don da huy ma luot thanh toan van
   * SUCCEEDED (hoan xong thi checkout chuyen don sang REFUNDED/PARTIALLY_REFUNDED), hoac don
   * PARTIALLY_REFUNDED tung qua PAYMENT_REVIEW (thu thua) chua hoan het. Xoa tai khoan luc nay lam
   * don mat chu, checkout khong hoan tiep duoc vi refundTarget va withOrder can order.userId.
   */
  countOrdersOwingRefundForUser(userId: string, tx: Prisma.TransactionClient): Promise<number> {
    return tx.order.count({
      where: {
        userId,
        OR: [
          { status: 'CANCELLED', payments: { some: { status: 'SUCCEEDED' } } },
          {
            status: 'PARTIALLY_REFUNDED',
            statusHistory: { some: { status: 'PAYMENT_REVIEW' } },
          },
        ],
      },
    });
  }

  /**
   * An danh hoa toan bo don cua khach khi tu xoa tai khoan (HT-06, ADR-206): giu nguyen ban ghi don,
   * dong hang va so tien de bao toan so lieu ke toan/bao cao, nhung go lien ket userId va xoa PII
   * (email, ten, so dien thoai, dia chi chi tiet).
   */
  async anonymizeUserOrders(userId: string, tx: Prisma.TransactionClient): Promise<number> {
    const rows = await tx.order.findMany({
      where: { userId },
      select: { id: true, shippingAddressSnapshot: true },
    });
    if (rows.length > 0) {
      // Thu hoi ma truy cap don khach cu (neu don tung duoc gan tu don khach) de go userId khong mo lai quyen doc.
      await tx.guestOrderToken.deleteMany({
        where: { orderId: { in: rows.map((row) => row.id) } },
      });
    }
    for (const row of rows) {
      await tx.order.update({
        where: { id: row.id },
        data: {
          userId: null,
          customerEmail: ANONYMIZED_ORDER_EMAIL,
          shippingAddressSnapshot: scrubOrderAddressSnapshot(row.shippingAddressSnapshot),
        },
      });
    }
    return rows.length;
  }
}

export interface UserExportOrder {
  orderCode: string;
  status: OrderStatus;
  subtotalAmount: string;
  discountAmount: string;
  shippingFeeAmount: string;
  totalAmount: string;
  shippingAddress: Prisma.JsonValue;
  createdAt: string;
  items: {
    quantity: number;
    unitPrice: string;
    productSnapshot: Prisma.JsonValue;
  }[];
}

const ACTIVE_ORDER_STATUSES_FOR_DELETION: readonly OrderStatus[] = [
  'PENDING_PAYMENT',
  'PAYMENT_REVIEW',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
];

const ANONYMIZED_ORDER_EMAIL = 'anonymized@deleted.local';

function scrubOrderAddressSnapshot(snapshot: Prisma.JsonValue): Prisma.InputJsonValue {
  const record =
    snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)
      ? (snapshot as Record<string, unknown>)
      : {};
  const administrativeAreaId =
    typeof record.administrativeAreaId === 'string' ? record.administrativeAreaId : undefined;
  const commune = typeof record.commune === 'string' ? record.commune : undefined;
  const province = typeof record.province === 'string' ? record.province : undefined;
  return {
    ...(administrativeAreaId ? { administrativeAreaId } : {}),
    ...(commune ? { commune } : {}),
    ...(province ? { province } : {}),
    recipientName: 'Khách đã xóa tài khoản',
    phone: '',
    detailAddress: '[Đã ẩn danh]',
    postalCode: null,
    anonymized: true,
  };
}

function buildNotificationContext(
  shipment:
    | {
        carrierName: string | null;
        trackingNumber: string | null;
        isMock: boolean;
        expectedDeliveryAt: Date | null;
      }
    | null
    | undefined,
  explicit?: OrderStatusNotificationContext,
): OrderStatusNotificationContext | undefined {
  const fromShipment: OrderStatusNotificationContext = shipment?.trackingNumber
    ? {
        carrierName: shipment.carrierName,
        trackingNumber: shipment.trackingNumber,
        isMockShipment: shipment.isMock,
        expectedDeliveryAt: shipment.expectedDeliveryAt?.toISOString() ?? null,
      }
    : {};
  const merged = { ...fromShipment, ...explicit };
  return Object.keys(merged).length > 0 ? merged : undefined;
}
