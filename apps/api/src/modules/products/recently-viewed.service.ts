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
 * "Da xem gan day" cua khach da dang nhap (ADR-117). Moi khach moi san pham mot dong (khoa duy nhat
 * user_id + product_id), nen so dong cua mot khach khong vuot qua so san pham cua cua hang.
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
   */
  async record(userId: string, slug: string): Promise<void> {
    const productId = await this.products.storefrontProductId(slug);
    await this.prisma.$executeRaw`
      INSERT INTO recently_viewed (user_id, product_id, viewed_at)
      VALUES (${userId}::uuid, ${productId}::uuid, now())
      ON CONFLICT (user_id, product_id) DO UPDATE SET viewed_at = EXCLUDED.viewed_at
    `;
  }
}
