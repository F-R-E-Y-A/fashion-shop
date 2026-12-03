import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { MailMessage } from '../../infra/mail/mail.service.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InventoryService } from '../inventory/index.js';
import { ProductsService, type VariantForAlert } from '../products/index.js';
import { type CreateNotificationInput, NotificationType } from './dto/notification.dto.js';
import { escapeHtml } from './email-html.js';
import { EmailOutboxService } from './email-outbox.service.js';
import { NotificationsService } from './notifications.service.js';

/** Tran dang ky dang cho cua mot khach (ADR-194): du dung that, chan ghi vo han. */
export const BACK_IN_STOCK_LIMIT = 20;
/**
 * Revision ton kho khong doi van quet lai sau moc nay. Ngung ban san pham doi bang catalog chu
 * khong doi revision ton kho, nen huy dang ky cua bien the ngung ban cham nhat khoang mot phut.
 */
export const BACK_IN_STOCK_FORCED_PASS_MS = 60_000;
const VARIANT_BATCH = 50;
const CLAIM_BATCH = 100;

type Outcome = 'restocked' | 'discontinued';
interface Claimed {
  id: string;
  user_id: string;
}

@Injectable()
export class BackInStockService {
  private seenRevision?: string;
  private lastFullPass = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
    private readonly notifications: NotificationsService,
    private readonly outbox: EmailOutboxService,
  ) {}

  async isSubscribed(userId: string, variantId: string): Promise<boolean> {
    const row = await this.prisma.backInStockSubscription.findUnique({
      where: { userId_variantId: { userId, variantId } },
      select: { id: true },
    });
    return row !== null;
  }

  /** Dang ky lai khi da dang ky thi khong doi gi (idempotent). */
  async subscribe(userId: string, variantId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Khoa theo khach: hai yeu cau song song khong cung lot qua tran BACK_IN_STOCK_LIMIT.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`back-in-stock:${userId}`}, 0))`;
      const existing = await tx.backInStockSubscription.findUnique({
        where: { userId_variantId: { userId, variantId } },
        select: { id: true },
      });
      if (existing) return;
      const variant = await this.products.getVariantForCart(variantId, tx);
      if (!variant?.isActive) throw new NotFoundException('Không tìm thấy biến thể đang bán.');
      // Chi nhan bien the da xac nhan het hang; khong co dong ton kho (null) la van dat mua duoc.
      const available = (await this.inventory.getAvailableQuantities([variantId], tx)).get(
        variantId,
      );
      if (available !== 0) {
        throw new ConflictException({
          error: 'VARIANT_IN_STOCK',
          message: 'Biến thể này vẫn còn hàng, bạn có thể đặt mua ngay.',
        });
      }
      if ((await tx.backInStockSubscription.count({ where: { userId } })) >= BACK_IN_STOCK_LIMIT) {
        throw new ConflictException({
          error: 'BACK_IN_STOCK_LIMIT',
          message: `Bạn đang chờ ${BACK_IN_STOCK_LIMIT} biến thể. Hủy bớt đăng ký cũ để đăng ký thêm.`,
        });
      }
      await tx.backInStockSubscription.create({ data: { userId, variantId } });
    });
  }

  async cancel(userId: string, variantId: string): Promise<void> {
    await this.prisma.backInStockSubscription.deleteMany({ where: { userId, variantId } });
  }

  /**
   * Mot luot quet cua worker. Revision ton kho (ADR-037) dung yen va chua toi moc quet lai thi bo
   * qua. Chi ghi nhan revision doc TRUOC luot quet, va chi sau mot luot tron ven: luot dung giua
   * chung (tat may) duoc quet lai, thay doi xay ra trong luc quet khong bi nuot.
   */
  async check(now = new Date(), stopping: () => boolean = () => false): Promise<void> {
    const revision = await this.inventory.getAvailabilityRevision();
    if (
      revision === this.seenRevision &&
      now.getTime() - this.lastFullPass < BACK_IN_STOCK_FORCED_PASS_MS
    )
      return;
    let after: string | undefined;
    for (;;) {
      const variantIds = await this.pendingVariants(after);
      if (!(await this.settle(variantIds, stopping))) return;
      if (variantIds.length < VARIANT_BATCH) break;
      after = variantIds.at(-1);
    }
    this.seenRevision = revision;
    this.lastFullPass = now.getTime();
  }

  private async pendingVariants(after?: string): Promise<string[]> {
    const rows = await this.prisma.backInStockSubscription.groupBy({
      by: ['variantId'],
      where: after ? { variantId: { gt: after } } : {},
      orderBy: { variantId: 'asc' },
      take: VARIANT_BATCH,
    });
    return rows.map(({ variantId }) => variantId);
  }

  /** Tra false khi dung giua chung. */
  private async settle(variantIds: string[], stopping: () => boolean): Promise<boolean> {
    if (variantIds.length === 0) return true;
    const [variants, available] = await Promise.all([
      this.products.getVariantsForAlert(variantIds),
      this.inventory.getAvailableQuantities(variantIds),
    ]);
    const byId = new Map(variants.map((variant) => [variant.variantId, variant]));
    for (const variantId of variantIds) {
      if (stopping()) return false;
      // Bien the bi xoa han thi khoa ngoai CASCADE da xoa dang ky cung luc.
      const variant = byId.get(variantId);
      if (!variant) continue;
      if (!variant.isActive) await this.drain(variant, 'discontinued');
      else if ((available.get(variantId) ?? 0) > 0) await this.drain(variant, 'restocked');
    }
    return true;
  }

  /**
   * Xoa dang ky la buoc nhan viec: chi transaction xoa duoc dong moi ghi thong bao va email cho
   * dong do, nen chay song song hai tien trinh van gui dung mot lan. Tai khoan khong con ACTIVE
   * bi bo dang ky ma khong gui gi. Tat thong bao in-app (UC-15.1/AC5) khong chan email: khach da
   * tu bam dang ky, email la kenh chinh.
   */
  private async drain(variant: VariantForAlert, outcome: Outcome): Promise<void> {
    for (;;) {
      const { claimed, recipients } = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Claimed[]>`
          DELETE FROM public.back_in_stock_subscriptions
          WHERE id IN (
            SELECT id FROM public.back_in_stock_subscriptions
            WHERE variant_id = ${variant.variantId}::uuid
            ORDER BY created_at, id
            LIMIT ${CLAIM_BATCH}
            FOR UPDATE SKIP LOCKED
          )
          RETURNING id, user_id`;
        if (rows.length === 0) return { claimed: 0, recipients: [] };
        const users = await tx.user.findMany({
          where: { id: { in: rows.map((row) => row.user_id) }, status: 'ACTIVE' },
          select: { id: true, email: true },
        });
        const emailOf = new Map(users.map(({ id, email }) => [id, email]));
        const reachable = rows.filter((row) => emailOf.has(row.user_id));
        const delivered = await this.notifications.deliver(
          reachable.map((row) => notice(variant, outcome, row)),
          tx,
        );
        if (outcome === 'restocked') {
          await this.outbox.enqueueMany(
            tx,
            reachable.map((row) => this.email(variant, emailOf.get(row.user_id)!)),
          );
        }
        return { claimed: rows.length, recipients: delivered };
      });
      await this.notifications.publish(recipients);
      if (claimed < CLAIM_BATCH) return;
    }
  }

  private email(variant: VariantForAlert, to: string): MailMessage {
    const url = `${this.notifications.publicWebBaseUrl()}${productLink(variant)}`;
    const item = itemName(variant);
    const title = 'Sản phẩm bạn chờ đã có hàng';
    const reason = 'Bạn nhận email này vì đã bấm "Báo khi có hàng" trên trang sản phẩm.';
    return {
      to,
      subject: `[F.R.E.Y.A.] ${title}`,
      text: `${item} đã có hàng trở lại.\nXem sản phẩm: ${url}\n\n${reason}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px;">
          <h2 style="color: #6b3e26; margin-bottom: 8px;">F.R.E.Y.A. Fashion</h2>
          <h3 style="margin-top: 0;">${escapeHtml(title)}</h3>
          <p>${escapeHtml(item)} đã có hàng trở lại.</p>
          <p style="margin: 20px 0;">
            <a href="${escapeHtml(url)}" style="display: inline-block; background: #6b3e26; color: #fff; text-decoration: none; padding: 10px 18px; border-radius: 6px; font-weight: 600;">Xem sản phẩm</a>
          </p>
          <p style="font-size: 13px; color: #666;">${escapeHtml(reason)}</p>
        </div>
      `,
    };
  }
}

function itemName({ name, variantLabel }: VariantForAlert): string {
  return variantLabel ? `${name} (${variantLabel})` : name;
}

/** Cung quy uoc voi writeVariantUrl o trang san pham: mau mac-dinh va co FREE khong len URL. */
export function productLink(variant: VariantForAlert): string {
  const params = new URLSearchParams();
  if (variant.colorCode !== 'mac-dinh') params.set('color', variant.colorCode);
  if (variant.sizeCode !== 'FREE') params.set('size', variant.sizeCode);
  const query = params.toString();
  return `/san-pham/${variant.productSlug}${query ? `?${query}` : ''}`;
}

function notice(variant: VariantForAlert, outcome: Outcome, row: Claimed): CreateNotificationInput {
  const item = itemName(variant);
  const base = {
    userId: row.user_id,
    type: NotificationType.BACK_IN_STOCK,
    eventKey: `back-in-stock:${row.id}`,
  };
  return outcome === 'restocked'
    ? {
        ...base,
        title: 'Sản phẩm bạn chờ đã có hàng',
        message: `${item} đã có hàng trở lại.`,
        link: productLink(variant),
      }
    : {
        ...base,
        title: 'Đã hủy báo có hàng',
        message: `${item} đã ngừng bán nên đăng ký báo có hàng được hủy.`,
      };
}
