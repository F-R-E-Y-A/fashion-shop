import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { type Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RoleCode } from '../auth/index.js';
import { CartService, type CustomerCart } from '../cart/index.js';
import { InventoryService } from '../inventory/index.js';
import { ProductsService } from '../products/index.js';
import {
  type CartAlertLine,
  type CartAlertMark,
  lowStockDue,
  type LowStockItem,
  lowStockNotice,
  lowStockRearm,
  priceDropDue,
  type PriceDropItem,
  priceDropNotice,
  vnDay,
} from './cart-alerts.rules.js';
import { type CreateNotificationInput, NotificationType } from './dto/notification.dto.js';
import { NotificationsService } from './notifications.service.js';

/** So gio moi trang quet. */
export const CART_ALERT_PAGE = 50;
const CART_LINK = '/gio-hang';

/** Mot dong gio da xet xong: can bao gi, can mo lai moc nao. */
interface Planned {
  userId: string;
  cartItemId: string;
  line: CartAlertLine;
  mark?: CartAlertMark;
  name: string;
  variantLabel: string;
  priceDue: boolean;
  lowDue: boolean;
  rearm: boolean;
}

/** Mot dong moc se ghi xuong notification_cart_alerts. */
type MarkRow = { cartItemId: string } & ReturnType<typeof nextMark>;

/**
 * Bao mon trong gio giam gia / sap het (UC-15.1/AC7-AC10, ADR-195). Moi luot quet het gio cua tai
 * khoan; moc da bao nam o notification_cart_alerts, khong ghi cart_items. Moi loai mot thong bao
 * moi ngay moi khach (eventKey theo ngay Viet Nam): mon phat hien sau khi da bao trong ngay doi sang
 * ngay sau, vi chi ghi moc cho khach thuc su nhan thong bao.
 */
@Injectable()
export class CartAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async check(
    now = new Date(),
    stopping: () => boolean = () => false,
    pageSize = CART_ALERT_PAGE,
  ): Promise<void> {
    const threshold = this.config.get('CART_LOW_STOCK_THRESHOLD', { infer: true });
    const day = vnDay(now);
    let after: string | undefined;
    for (;;) {
      if (stopping()) return;
      const carts = await this.cart.listCustomerCarts(after, pageSize);
      await this.settle(carts, threshold, day, now);
      if (carts.length < pageSize) return;
      after = carts.at(-1)?.cartId;
    }
  }

  private async settle(
    carts: CustomerCart[],
    threshold: number,
    day: string,
    now: Date,
  ): Promise<void> {
    const plans = await this.plan(carts, threshold);
    if (plans.length === 0) return;
    const recipients = await this.prisma.$transaction(
      async (tx) => {
        // Bo dong da xoa, dang xoa hay dang doi bien the; sua xong sau plan() thi lot (1 bao cu).
        const held = await this.cart.holdItems(
          plans.map((plan) => plan.cartItemId),
          tx,
        );
        const live = plans.filter((plan) => held.has(plan.cartItemId));
        const priceSent = new Set(
          await this.notifications.deliver(
            notices(live, 'priceDue', day, (group) => priceDropNotice(group.map(priceItem))),
            tx,
          ),
        );
        const lowSent = new Set(
          await this.notifications.deliver(
            notices(live, 'lowDue', day, (group) => lowStockNotice(group.map(lowItem))),
            tx,
          ),
        );
        const marks = live.flatMap((plan): MarkRow[] => {
          const sentPrice = plan.priceDue && priceSent.has(plan.userId);
          const sentLow = plan.lowDue && lowSent.has(plan.userId);
          if (!sentPrice && !sentLow && !plan.rearm) return [];
          return [{ cartItemId: plan.cartItemId, ...nextMark(plan, sentPrice, sentLow, now) }];
        });
        await this.saveMarks(tx, marks);
        return [...new Set([...priceSent, ...lowSent])];
      },
      { timeout: 15_000 },
    );
    await this.notifications.publish(recipients);
  }

  /** Doc gia, kha dung, hold cua chinh khach va moc da bao; tra cac dong co viec phai lam. */
  private async plan(carts: CustomerCart[], threshold: number): Promise<Planned[]> {
    if (carts.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: carts.map(({ userId }) => userId) },
        status: 'ACTIVE',
        userRoles: { some: { role: { code: RoleCode.CUSTOMER } } },
      },
      select: { id: true },
    });
    const reachable = new Set(users.map(({ id }) => id));
    const active = carts.filter(({ userId }) => reachable.has(userId));
    const items = active.flatMap(({ userId, items }) => items.map((item) => ({ userId, item })));
    if (items.length === 0) return [];
    const variantIds = [...new Set(items.map(({ item }) => item.variantId))];
    const [variants, available, holds, marks] = await Promise.all([
      this.products.getVariantsForCart(variantIds),
      this.inventory.getAvailableQuantities(variantIds),
      this.inventory.listHeldVariants(active.map(({ userId }) => userId)),
      this.prisma.notificationCartAlert.findMany({
        where: { cartItemId: { in: items.map(({ item }) => item.cartItemId) } },
      }),
    ]);
    const variantOf = new Map(variants.map((variant) => [variant.variantId, variant]));
    const heldBy = new Set(holds.map(({ userId, variantId }) => `${userId}:${variantId}`));
    const markOf = new Map(
      marks.map((row) => [
        row.cartItemId,
        {
          variantId: row.variantId,
          baselinePrice: row.baselinePrice?.toString() ?? null,
          notifiedPrice: row.notifiedPrice?.toString() ?? null,
          lowStockNotifiedAt: row.lowStockNotifiedAt,
        } satisfies CartAlertMark,
      ]),
    );
    return items.flatMap(({ userId, item }) => {
      const variant = variantOf.get(item.variantId);
      if (!variant) return [];
      const line: CartAlertLine = {
        variantId: item.variantId,
        acknowledgedPrice: item.acknowledgedPrice,
        price: variant.price,
        isActive: variant.isActive,
        available: available.get(item.variantId) ?? null,
        heldByOwner: heldBy.has(`${userId}:${item.variantId}`),
      };
      const mark = markOf.get(item.cartItemId);
      const plan: Planned = {
        userId,
        cartItemId: item.cartItemId,
        line,
        mark,
        name: variant.name,
        variantLabel: variant.variantLabel,
        priceDue: priceDropDue(line, mark),
        lowDue: lowStockDue(line, mark, threshold),
        rearm: lowStockRearm(line, mark, threshold),
      };
      return plan.priceDue || plan.lowDue || plan.rearm ? [plan] : [];
    });
  }

  /**
   * Ghi moc cua ca trang bang MOT lenh INSERT ... ON CONFLICT: so lenh trong transaction khong tang
   * theo so dong gio. Ca lo di qua mot tham so JSON de o trong, gia va gio do Postgres ep kieu. Moi
   * dong gio chi co mot moc trong lo (ON CONFLICT khong cho cham mot dong hai lan).
   */
  private async saveMarks(tx: Prisma.TransactionClient, marks: MarkRow[]): Promise<void> {
    if (marks.length === 0) return;
    const rows = JSON.stringify(
      marks.map((mark) => ({
        cart_item_id: mark.cartItemId,
        variant_id: mark.variantId,
        baseline_price: mark.baselinePrice,
        notified_price: mark.notifiedPrice,
        low_stock_notified_at: mark.lowStockNotifiedAt,
      })),
    );
    await tx.$executeRaw`
      INSERT INTO public.notification_cart_alerts
        (cart_item_id, variant_id, baseline_price, notified_price, low_stock_notified_at, updated_at)
      SELECT cart_item_id, variant_id, baseline_price, notified_price, low_stock_notified_at, now()
      FROM jsonb_to_recordset(${rows}::jsonb) AS mark(
        cart_item_id uuid,
        variant_id uuid,
        baseline_price numeric(12, 2),
        notified_price numeric(12, 2),
        low_stock_notified_at timestamptz(3)
      )
      ON CONFLICT (cart_item_id) DO UPDATE SET
        variant_id = EXCLUDED.variant_id,
        baseline_price = EXCLUDED.baseline_price,
        notified_price = EXCLUDED.notified_price,
        low_stock_notified_at = EXCLUDED.low_stock_notified_at,
        updated_at = EXCLUDED.updated_at`;
  }
}

/** Mot thong bao cho moi khach co dong can bao, giu thu tu dong trong gio. */
function notices(
  plans: Planned[],
  due: 'priceDue' | 'lowDue',
  day: string,
  build: (group: Planned[]) => { title: string; message: string },
): CreateNotificationInput[] {
  const byUser = new Map<string, Planned[]>();
  for (const plan of plans) {
    if (!plan[due]) continue;
    byUser.set(plan.userId, [...(byUser.get(plan.userId) ?? []), plan]);
  }
  const type =
    due === 'priceDue' ? NotificationType.CART_PRICE_DROP : NotificationType.CART_LOW_STOCK;
  const prefix = due === 'priceDue' ? 'cart-price-drop' : 'cart-low-stock';
  return [...byUser].map(([userId, group]) => ({
    userId,
    type,
    ...build(group),
    link: CART_LINK,
    eventKey: `${prefix}:${day}`,
  }));
}

function priceItem(plan: Planned): PriceDropItem {
  return {
    name: plan.name,
    variantLabel: plan.variantLabel,
    acknowledgedPrice: plan.line.acknowledgedPrice ?? plan.line.price,
    price: plan.line.price,
  };
}

function lowItem(plan: Planned): LowStockItem {
  return { name: plan.name, variantLabel: plan.variantLabel, available: plan.line.available ?? 0 };
}

/** Trang thai moc moi: giu phan cua cung bien the, mo lai sap het, ghi muc vua bao. */
function nextMark(plan: Planned, sentPrice: boolean, sentLow: boolean, now: Date) {
  const base = plan.mark?.variantId === plan.line.variantId ? plan.mark : undefined;
  const next = {
    variantId: plan.line.variantId,
    baselinePrice: base?.baselinePrice ?? null,
    notifiedPrice: base?.notifiedPrice ?? null,
    lowStockNotifiedAt: plan.rearm ? null : (base?.lowStockNotifiedAt ?? null),
  };
  if (sentPrice) {
    next.baselinePrice = plan.line.acknowledgedPrice;
    next.notifiedPrice = plan.line.price;
  }
  if (sentLow) next.lowStockNotifiedAt = now;
  return next;
}
