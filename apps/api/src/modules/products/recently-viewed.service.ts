import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InventoryService } from '../inventory/index.js';
import type { ProductResponse } from './dto/product.response.js';
import { ProductsService } from './products.service.js';
import { withProductStock } from './stock.js';
import {
  storefrontProductInclude,
  storefrontProductWhere,
  toProductResponse,
} from './storefront.js';

/**
 * So luot xem giu lai cho moi khach (ADR-193). Tinh ca dong cua san pham dang an: dem tren bang, khong
 * tren dieu kien hien thi.
 */
export const RECENTLY_VIEWED_KEEP = 50;

/**
 * "Da xem gan day" cua khach da dang nhap (ADR-117). Moi khach moi san pham mot dong (khoa duy nhat
 * user_id + product_id), va chi giu `RECENTLY_VIEWED_KEEP` dong moi nhat (ADR-193).
 */
@Injectable()
export class RecentlyViewedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
  ) {}

  /**
   * Moi nhat truoc. Dieu kien hien thi nam trong `where`, de `take` dem tren san pham con hien: san
   * pham da an khong chiem cho cua san pham khac.
   */
  async list(userId: string, limit: number): Promise<ProductResponse[]> {
    const rows = await this.prisma.recentlyViewed.findMany({
      where: { userId, product: storefrontProductWhere() },
      orderBy: [{ viewedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { product: { include: storefrontProductInclude } },
    });
    const products = rows.map((row) => row.product);
    return withProductStock(
      products.map((product) => toProductResponse(product)),
      products,
      this.inventory,
    );
  }

  /**
   * San pham an hay khong ton tai thi 404 nhu trang chi tiet. Mot cau INSERT ... ON CONFLICT: hai
   * tab cung mo mot san pham van chi co mot dong, khong can khoa hay doc truoc.
   *
   * Cat bot la cau thu hai, khong gop vao CTE cua cau ghi: cac cau trong mot CTE dung chung mot anh
   * chup, nen DELETE khong thay dong vua chen. Hai lan ghi dong thoi co the de lai mot dong du; lan
   * ghi sau cat tiep, nen khong can giao dich.
   */
  async record(userId: string, slug: string): Promise<void> {
    const productId = await this.products.storefrontProductId(slug);
    await this.prisma.$executeRaw`
      INSERT INTO public.recently_viewed (user_id, product_id, viewed_at)
      VALUES (${userId}::uuid, ${productId}::uuid, now())
      ON CONFLICT (user_id, product_id) DO UPDATE SET viewed_at = EXCLUDED.viewed_at
    `;
    await this.prisma.$executeRaw`
      DELETE FROM public.recently_viewed
      WHERE id IN (
        SELECT id FROM public.recently_viewed
        WHERE user_id = ${userId}::uuid
        ORDER BY viewed_at DESC, id DESC
        OFFSET ${RECENTLY_VIEWED_KEEP}
      )
    `;
  }

  /**
   * Khach tu xoa lich su xem. Xoa theo `user_id`, khong loc dieu kien hien thi: dong cua san pham
   * dang an cung di, de mo ban lai khong lam no hien lai.
   */
  async clear(userId: string): Promise<void> {
    await this.prisma.recentlyViewed.deleteMany({ where: { userId } });
  }
}
