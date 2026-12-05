import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RoleCode } from '../auth/index.js';
import { InventoryService } from '../inventory/index.js';
import { PromotionsService } from '../promotions/index.js';
import { DEFAULT_LOW_STOCK_THRESHOLD, ShopSettingsService } from '../settings/index.js';
import { BackInStockService } from './back-in-stock.service.js';
import { CartAlertsService } from './cart-alerts.service.js';
import { NotificationsService } from './notifications.service.js';

const STOCK_TICK_MS = 5_000;
const VOUCHER_TICK_MS = 60_000;
const BATCH_SIZE = 50;
const VOUCHER_WINDOW_MS = 24 * 60 * 60_000;
// Quet het gio tai khoan (ADR-195): gio, tuy chon tat loai va sang ngay khong co revision nao bao.
const CART_ALERT_TICK_MS = 5 * 60_000;

@Injectable()
export class NotificationReminders implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationReminders.name);
  private stockTimer?: NodeJS.Timeout;
  private voucherTimer?: NodeJS.Timeout;
  private backInStockTimer?: NodeJS.Timeout;
  private cartAlertTimer?: NodeJS.Timeout;
  private stockRun?: Promise<void>;
  private voucherRun?: Promise<void>;
  private backInStockRun?: Promise<void>;
  private cartAlertRun?: Promise<void>;
  private stopping = false;
  private stockRevision?: string;
  private lastStockScan = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
    private readonly promotions: PromotionsService,
    private readonly config: ConfigService<Env, true>,
    private readonly backInStock: BackInStockService,
    private readonly cartAlerts: CartAlertsService,
    @Optional() private readonly shopSettings?: ShopSettingsService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') return;
    this.stockTimer = setInterval(() => {
      if (this.stockRun) return;
      this.stockRun = this.checkStock()
        .catch(() => {
          this.logger.warn('Không quét được cảnh báo tồn kho');
        })
        .finally(() => {
          this.stockRun = undefined;
        });
    }, STOCK_TICK_MS).unref();
    this.voucherTimer = setInterval(() => {
      if (this.voucherRun) return;
      this.voucherRun = this.checkVouchers()
        .catch(() => {
          this.logger.warn('Không quét được mã giảm giá sắp hết hạn');
        })
        .finally(() => {
          this.voucherRun = undefined;
        });
    }, VOUCHER_TICK_MS).unref();
    // Cung nhip voi canh bao ton kho: moi lan nhap kho deu tang revision (ADR-037), ke ca nhap tu
    // trang admin, nen khong can goi rieng tu inventory sang notifications.
    this.backInStockTimer = setInterval(() => {
      if (this.backInStockRun) return;
      this.backInStockRun = this.backInStock
        .check(new Date(), () => this.stopping)
        .catch((error: unknown) => {
          this.logger.warn(`Không quét được báo có hàng: ${(error as Error).message}`);
        })
        .finally(() => {
          this.backInStockRun = undefined;
        });
    }, STOCK_TICK_MS).unref();
    this.cartAlertTimer = setInterval(() => {
      if (this.cartAlertRun) return;
      this.cartAlertRun = this.cartAlerts
        .check(new Date(), () => this.stopping)
        .catch((error: unknown) => {
          this.logger.warn(`Không quét được báo món trong giỏ: ${(error as Error).message}`);
        })
        .finally(() => {
          this.cartAlertRun = undefined;
        });
    }, CART_ALERT_TICK_MS).unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearInterval(this.stockTimer);
    clearInterval(this.voucherTimer);
    clearInterval(this.backInStockTimer);
    clearInterval(this.cartAlertTimer);
    await Promise.all([this.stockRun, this.voucherRun, this.backInStockRun, this.cartAlertRun]);
  }

  async checkStock(now = new Date()): Promise<void> {
    const threshold = this.shopSettings
      ? await this.shopSettings.getLowStockThreshold()
      : DEFAULT_LOW_STOCK_THRESHOLD;
    const rawRevision = await this.inventory.getAvailabilityRevision();
    const revision = `${rawRevision}:${threshold}`;
    if (revision === this.stockRevision && now.getTime() - this.lastStockScan < VOUCHER_TICK_MS)
      return;

    const result = await this.prisma.$transaction(async (tx) => {
      const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(15136, 1) AS acquired
      `;
      if (!lock?.acquired) return null;
      const low = await this.inventory.listLowStock(tx, threshold, now);
      await tx.notificationStockAlert.deleteMany({
        where: { variantId: { notIn: low.map(({ id }) => id) } },
      });
      const known = new Set(
        (await tx.notificationStockAlert.findMany()).map(({ variantId }) => variantId),
      );
      const fresh = low.filter(({ id }) => !known.has(id));
      const batch = fresh.slice(0, BATCH_SIZE);
      if (!batch.length) return { recipients: [], pending: false };
      await tx.notificationStockAlert.createMany({
        data: batch.map(({ id }) => ({ variantId: id })),
      });
      const recipients = await this.notifications.deliver(
        batch.map(({ id, sku, available }) => ({
          forAdmin: true,
          type: 'LOW_STOCK',
          title: `Tồn thấp · ${sku}`,
          message: `Còn ${available} sản phẩm có thể bán sau khi trừ các lượt giữ hàng.`,
          link: `/admin/inventory/${id}`,
        })),
        tx,
      );
      return { recipients, pending: fresh.length > BATCH_SIZE };
    });
    if (!result) return;
    if (!result.pending) {
      this.stockRevision = revision;
      this.lastStockScan = now.getTime();
    }
    await this.notifications.publish(result.recipients);
  }

  async checkVouchers(now = new Date()): Promise<void> {
    const vouchers = await this.promotions.listExpiringVouchers(
      now,
      new Date(now.getTime() + VOUCHER_WINDOW_MS),
    );
    for (const { id, code, endsAt, perUserLimit } of vouchers) {
      if (this.stopping) return;
      if (!endsAt) continue;
      const eventKey = `voucher-expiring:${id}:${endsAt.toISOString()}`;
      const exhausted = await this.promotions.voucherUsersAtLimit(id, perUserLimit);
      const customers = await this.prisma.user.findMany({
        where: {
          id: { notIn: exhausted },
          status: 'ACTIVE',
          userRoles: { some: { role: { code: RoleCode.CUSTOMER } } },
          notifications: { none: { forAdmin: false, eventKey } },
          notificationPreferences: { none: { type: 'VOUCHER_EXPIRING' } },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: BATCH_SIZE,
      });
      const expiry = endsAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      await this.notifications.deliver(
        customers.map(({ id: userId }) => ({
          userId,
          type: 'VOUCHER_EXPIRING',
          title: `Mã ${code} sắp hết hạn`,
          message: `Mã giảm giá có thể dùng đến ${expiry} (giờ Việt Nam) nếu còn lượt và đủ điều kiện.`,
          link: '/gio-hang',
          eventKey,
        })),
      );
    }
  }
}
