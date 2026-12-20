import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { LooksService, ProductResponse, ProductsService } from '../products/index.js';
import { rankCartSuggestions, suggestionFilters } from './cart-suggestions.js';
import { cartOwnerKey } from './cart-transaction.js';

/**
 * Goi y mua them cho gio (ADR-219). Chi DOC: khong khoa chu gio, khong sua dong gio (khac getCart,
 * von ghi gia da xac nhan); goi y lech mot nhip voi thao tac vua xong cung khong sai gi.
 * Du lieu san pham va bo phoi lay qua index.ts cua products.
 */
@Injectable()
export class CartSuggestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly looks: LooksService,
  ) {}

  async suggest(
    userId: string | undefined,
    guestToken: string | undefined,
    limit: number,
  ): Promise<ProductResponse[]> {
    // Cung luat dinh danh voi GET /cart: khach thieu hay sai x-guest-token thi 400.
    cartOwnerKey(userId, guestToken);
    const cart = await this.prisma.cart.findFirst({
      where: userId ? { userId } : { guestToken, userId: null },
      select: { items: { select: { productVariantId: true } } },
    });
    if (!cart || cart.items.length === 0) return [];

    const variants = await this.products.getVariantsForCart(
      cart.items.map((item) => item.productVariantId),
    );
    const productIds = [...new Set(variants.map((variant) => variant.productId))];
    const filters = suggestionFilters(await this.products.suggestionContext(productIds));
    const [companions, pool] = await Promise.all([
      this.looks.companionsOf(productIds),
      this.products.suggestionPool({
        excludeProductIds: productIds,
        // Lay ca danh muc goc gio da co: nhom 3 du phong dung khi nhom 1, 2 khong du.
        excludeRootSlugs: [],
        audiences: filters.audiences,
        // Du cho ca khi vai mon het hang bi loai.
        perRoot: limit * 2,
      }),
    ]);
    return rankCartSuggestions({ cartProductIds: productIds, filters, companions, pool, limit });
  }
}
