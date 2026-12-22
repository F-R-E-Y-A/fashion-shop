import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { InventoryService } from '../inventory/index.js';
import { ProductsService } from '../products/index.js';
import {
  type CartOwner,
  cartOwnerKey,
  cartOwnerWhere,
  cartTransaction,
  checkoutOwnerKey,
  lockCartOwners,
} from './cart-transaction.js';
import {
  CartItemResponse,
  CartMergeIntent,
  CartMergeResponse,
  CartMergeSummary,
  CartResponse,
} from './dto/cart.response.js';

/** Tinh tong tien cua gio hang, tra ve chuoi de tranh mat do chinh xac. */
export function calcTotal(items: { price: string; quantity: number }[]): string {
  return items
    .reduce((sum, item) => sum.plus(new Decimal(item.price).times(item.quantity)), new Decimal(0))
    .toFixed(2);
}

/** Tinh tam tinh mot dong. */
export function calcSubtotal(price: string, quantity: number): string {
  return new Decimal(price).times(quantity).toFixed(2);
}

const emptyCart = (): CartResponse => ({
  cartId: '',
  items: [],
  total: '0.00',
  discountAmount: '0.00',
  selectedItemCount: 0,
  itemCount: 0,
});

/** Gio cua mot tai khoan, du de Notifications xet bao mon giam gia / sap het (ADR-195). */
export interface CustomerCart {
  cartId: string;
  userId: string;
  items: { cartItemId: string; variantId: string; acknowledgedPrice: string | null }[];
}

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly inventory: InventoryService,
  ) {}

  lockForCheckout(owner: CartOwner, tx: Prisma.TransactionClient) {
    return lockCartOwners(tx, [checkoutOwnerKey(owner)]);
  }

  /** Gio cua chu cho checkout; khong nem 409 nhu luong CRUD khi token khach da gan tai khoan. */
  private checkoutCart(owner: CartOwner, tx: Prisma.TransactionClient) {
    return tx.cart.findFirst({ where: cartOwnerWhere(owner), select: { id: true } });
  }

  /** Doc nhe tong so luong va gia tri cac mon dang chon (khong khoa, khong sua gio, khong goi Products) de bao gia phi ship ngoai transaction. */
  async selectedPackageSnapshot(
    owner: CartOwner,
  ): Promise<{ totalQuantity: number; estimatedValue: string }> {
    const cart = await this.prisma.cart.findFirst({
      where: cartOwnerWhere(owner),
      select: {
        items: {
          where: { isSelected: true },
          select: { quantity: true, acknowledgedPrice: true },
        },
      },
    });
    if (!cart?.items.length) return { totalQuantity: 0, estimatedValue: '0.00' };
    let totalQuantity = 0;
    let value = new Decimal(0);
    for (const item of cart.items) {
      totalQuantity += item.quantity;
      if (item.acknowledgedPrice) {
        value = value.plus(new Decimal(item.acknowledgedPrice.toString()).times(item.quantity));
      }
    }
    return { totalQuantity, estimatedValue: value.toFixed(2) };
  }

  /** Moi mon trong gio, ke ca mon da bo chon, de Checkout giai thich vi sao bao gia doi (ADR-120). */
  async checkoutItems(owner: CartOwner, tx: Prisma.TransactionClient) {
    await this.lockForCheckout(owner, tx);
    const cart = await this.checkoutCart(owner, tx);
    if (!cart) return [];
    return (await this.readCart(tx, cart)).items;
  }

  /**
   * Mon khach da tick "Chon mua". readCart tu bo chon mon vua het hang; o day doc danh dau truoc do
   * de mon vua bi nguoi khac giu het van tra ve voi availability OUT_OF_STOCK, Checkout bao ro mon
   * nao het thay vi am tham bo mon (ADR-120). Mon ngung ban van bi bo nhu cu.
   */
  async checkoutSelection(owner: CartOwner, tx: Prisma.TransactionClient) {
    await this.lockForCheckout(owner, tx);
    const cart = await this.checkoutCart(owner, tx);
    if (!cart) return [];
    const chosen = new Set(
      (
        await tx.cartItem.findMany({
          where: { cartId: cart.id, isSelected: true },
          select: { productVariantId: true },
        })
      ).map((row) => row.productVariantId),
    );
    return (await this.readCart(tx, cart)).items.filter(
      (item) =>
        item.isSelected || (chosen.has(item.variantId) && item.availability === 'OUT_OF_STOCK'),
    );
  }

  async consumePurchased(
    owner: CartOwner,
    items: { variantId: string; quantity: number }[],
    tx: Prisma.TransactionClient,
  ) {
    await this.lockForCheckout(owner, tx);
    const cart = await this.checkoutCart(owner, tx);
    if (!cart) return;
    for (const item of items) {
      const where = {
        cartId_productVariantId: { cartId: cart.id, productVariantId: item.variantId },
      };
      const current = await tx.cartItem.findUnique({ where });
      if (!current) continue;
      if (current.quantity <= item.quantity) await tx.cartItem.delete({ where });
      else await tx.cartItem.update({ where, data: { quantity: { decrement: item.quantity } } });
    }
  }

  /**
   * Don huy/het han nha hang: chon lai cac mon cua don con trong gio. Luc dang giu, doc gio thay
   * het hang (hang dang giu cho chinh khach) va da bo chon ben vung; khong chon lai thi khach phai
   * tu tick lai moi dat duoc.
   */
  async reselectReleased(owner: CartOwner, variantIds: string[], tx: Prisma.TransactionClient) {
    await this.lockForCheckout(owner, tx);
    const cart = await this.checkoutCart(owner, tx);
    if (!cart || !variantIds.length) return;
    await tx.cartItem.updateMany({
      where: { cartId: cart.id, productVariantId: { in: variantIds } },
      data: { isSelected: true },
    });
  }

  /**
   * Gio co it nhat mot dong cua tai khoan, phan trang theo id gio. Moi tai khoan mot gio nen mot
   * khach khong bao gio nam o hai trang; dong theo thu tu them vao gio.
   */
  async listCustomerCarts(after: string | undefined, take: number): Promise<CustomerCart[]> {
    const carts = await this.prisma.cart.findMany({
      where: {
        userId: { not: null },
        items: { some: {} },
        ...(after ? { id: { gt: after } } : {}),
      },
      orderBy: { id: 'asc' },
      take,
      select: {
        id: true,
        userId: true,
        items: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { id: true, productVariantId: true, acknowledgedPrice: true },
        },
      },
    });
    return carts.flatMap(({ id, userId, items }) =>
      userId
        ? [
            {
              cartId: id,
              userId,
              items: items.map((item) => ({
                cartItemId: item.id,
                variantId: item.productVariantId,
                acknowledgedPrice: item.acknowledgedPrice?.toString() ?? null,
              })),
            },
          ]
        : [],
    );
  }

  /**
   * Giu cac dong gio con ton tai toi het transaction cua caller (FOR KEY SHARE) de bang phu tro toi
   * cart_items ghi khoa ngoai an toan. Dong dang bi xoa hay doi bien the thi bo qua chu khong cho:
   * caller khong bao gio chan hay deadlock voi giao dich gio hang, dong bo qua xet lai luot sau.
   */
  async holdItems(itemIds: string[], tx: Prisma.TransactionClient): Promise<Set<string>> {
    if (itemIds.length === 0) return new Set();
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.cart_items
      WHERE id = ANY(${itemIds}::uuid[])
      FOR KEY SHARE SKIP LOCKED`;
    return new Set(rows.map(({ id }) => id));
  }

  /** Chi goi sau khi transaction da khoa chu so huu. Khong tao dong Cart rong. */
  private async findExistingCart(
    transaction: Prisma.TransactionClient,
    userId?: string,
    guestToken?: string,
  ): Promise<{ id: string } | null> {
    const existing = await transaction.cart.findFirst({
      where: userId ? { userId } : { guestToken, userId: null },
    });
    if (existing) return existing;
    if (!userId && (await transaction.cart.findUnique({ where: { guestToken } }))) {
      throw new ConflictException('Định danh giỏ khách không còn sử dụng được.');
    }
    return null;
  }

  /** Chi goi khi thao tac ghi can dong Cart (addItem / mergeCarts co nguon). */
  private async findOrCreateCart(
    transaction: Prisma.TransactionClient,
    userId?: string,
    guestToken?: string,
  ): Promise<{ id: string }> {
    const existing = await this.findExistingCart(transaction, userId, guestToken);
    if (existing) return existing;
    return transaction.cart.create({
      data: userId ? { userId, guestToken: null } : { userId: null, guestToken },
    });
  }

  private withCart<T>(
    userId: string | undefined,
    guestToken: string | undefined,
    work: (transaction: Prisma.TransactionClient, cart: { id: string }) => Promise<T>,
  ): Promise<T> {
    const owner = cartOwnerKey(userId, guestToken);
    return cartTransaction(this.prisma, [owner], async (transaction) => {
      const cart = await this.findOrCreateCart(transaction, userId, guestToken);
      return work(transaction, cart);
    });
  }

  private withExistingCart<T>(
    userId: string | undefined,
    guestToken: string | undefined,
    work: (transaction: Prisma.TransactionClient, cart: { id: string } | null) => Promise<T>,
  ): Promise<T> {
    const owner = cartOwnerKey(userId, guestToken);
    return cartTransaction(this.prisma, [owner], async (transaction) => {
      const cart = await this.findExistingCart(transaction, userId, guestToken);
      return work(transaction, cart);
    });
  }

  /** Doc snapshot giu cung khoa voi thao tac vua ghi, khong mo transaction long nhau. */
  private async readCart(
    transaction: Prisma.TransactionClient,
    cart: { id: string },
  ): Promise<CartResponse> {
    // Mon moi them dung dau gio (id lam khoa phu de thu tu on dinh khi trung thoi diem). Them lai mot mon
    // da co chi tang so luong, dong do giu nguyen cho.
    const dbItems = await transaction.cartItem.findMany({
      where: { cartId: cart.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const ids = dbItems.map((item) => item.productVariantId);
    const variants = new Map(
      (await this.products.getVariantsForCart(ids, transaction)).map((v) => [v.variantId, v]),
    );
    const quantities = await this.inventory.getAvailableQuantities(ids, transaction);
    const items: CartItemResponse[] = [];
    for (const item of dbItems) {
      const variant = variants.get(item.productVariantId);
      if (!variant)
        throw new ConflictException('Không đọc được sản phẩm trong giỏ. Vui lòng thử lại.');
      const availableQuantity = quantities.get(item.productVariantId) ?? null;
      const availability = !variant.isActive
        ? 'INACTIVE'
        : availableQuantity === null
          ? 'UNKNOWN'
          : availableQuantity === 0
            ? 'OUT_OF_STOCK'
            : item.quantity > availableQuantity
              ? 'INSUFFICIENT_STOCK'
              : 'AVAILABLE';
      // ADR-225: gia doi chi la thong tin cho khach, khong bo chon hay chan mua. Tien luon tinh theo
      // gia hien tai; chot chan cuoi la fingerprint bao gia o Checkout (gia doi giua luc xem trang
      // thanh toan va luc dat thi tra QUOTE_CHANGED).
      const acknowledgedPrice = item.acknowledgedPrice && new Decimal(item.acknowledgedPrice);
      const priceChanged = acknowledgedPrice && !acknowledgedPrice.eq(variant.price);
      const previousPrice = priceChanged ? acknowledgedPrice.toFixed(2) : undefined;
      const priceChange = priceChanged
        ? acknowledgedPrice.lt(variant.price)
          ? ('UP' as const)
          : ('DOWN' as const)
        : undefined;
      const unselect = availability === 'OUT_OF_STOCK' || availability === 'INACTIVE';
      const initializePrice = item.acknowledgedPrice === null;
      if (initializePrice || (unselect && item.isSelected)) {
        await transaction.cartItem.update({
          where: { id: item.id },
          data: {
            acknowledgedPrice: initializePrice ? variant.price : undefined,
            isSelected: unselect ? false : undefined,
          },
        });
      }
      items.push({
        ...variant,
        productAvailable: variant.productAvailable ?? variant.isActive,
        quantity: item.quantity,
        subtotal: calcSubtotal(variant.price, item.quantity),
        availableQuantity,
        availability,
        ...(previousPrice === undefined ? {} : { previousPrice, priceChange }),
        isSelected: unselect ? false : item.isSelected,
        canCheckout: availability === 'AVAILABLE',
      });
    }
    const selected = items.filter((item) => item.isSelected && item.canCheckout);
    return {
      cartId: cart.id,
      items,
      total: calcTotal(selected),
      discountAmount: '0.00',
      selectedItemCount: selected.reduce((sum, item) => sum + item.quantity, 0),
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    };
  }

  async getCart(userId?: string, guestToken?: string): Promise<CartResponse> {
    return this.withExistingCart(userId, guestToken, async (transaction, cart) =>
      cart ? this.readCart(transaction, cart) : emptyCart(),
    );
  }

  private async ensureStockForTargetQuantity(
    transaction: Prisma.TransactionClient,
    variantId: string,
    targetQuantity: number,
  ) {
    const variant = await this.products.getVariantForCart(variantId, transaction);
    if (!variant) throw new NotFoundException('Không tìm thấy biến thể sản phẩm.');
    if (!variant.isActive) throw new BadRequestException('Biến thể sản phẩm này đã ngừng bán.');
    const available = (await this.inventory.getAvailableQuantities([variantId], transaction)).get(
      variantId,
    );
    if (available === 0) throw new ConflictException('Sản phẩm hiện đã hết hàng.');
    if (targetQuantity < 1 || !Number.isInteger(targetQuantity) || targetQuantity > 2_147_483_647) {
      throw new BadRequestException('Số lượng vượt giới hạn hỗ trợ.');
    }
    if (available !== null && available !== undefined && targetQuantity > available) {
      throw new ConflictException(`Chỉ còn ${available} sản phẩm. Vui lòng kiểm tra lại số lượng.`);
    }
    return variant;
  }

  async addItem(
    variantId: string,
    quantity: number,
    userId?: string,
    guestToken?: string,
    buyNow = false,
  ): Promise<CartResponse> {
    if (quantity < 1 || !Number.isInteger(quantity)) {
      throw new BadRequestException('Số lượng vượt giới hạn hỗ trợ.');
    }
    return this.withCart(userId, guestToken, async (transaction, cart) => {
      if (buyNow) {
        // Kiem ton truoc khi bo chon cac dong khac: loi ton kho se giu nguyen trang thai gio cu.
        const variant = await this.ensureStockForTargetQuantity(transaction, variantId, quantity);
        await transaction.cartItem.updateMany({
          where: { cartId: cart.id, productVariantId: { not: variantId } },
          data: { isSelected: false },
        });
        await transaction.cartItem.upsert({
          where: { cartId_productVariantId: { cartId: cart.id, productVariantId: variantId } },
          create: {
            cartId: cart.id,
            productVariantId: variantId,
            quantity,
            isSelected: true,
            acknowledgedPrice: variant.price,
          },
          update: {
            quantity,
            isSelected: true,
            acknowledgedPrice: variant.price,
          },
        });
        return this.readCart(transaction, cart);
      }
      const existing = await transaction.cartItem.findUnique({
        where: { cartId_productVariantId: { cartId: cart.id, productVariantId: variantId } },
      });
      const variant = await this.ensureStockForTargetQuantity(
        transaction,
        variantId,
        quantity + (existing?.quantity ?? 0),
      );
      await transaction.cartItem.upsert({
        where: { cartId_productVariantId: { cartId: cart.id, productVariantId: variantId } },
        create: {
          cartId: cart.id,
          productVariantId: variantId,
          quantity,
          acknowledgedPrice: variant.price,
        },
        update: { quantity: { increment: quantity } },
      });
      return this.readCart(transaction, cart);
    });
  }

  async updateItem(
    variantId: string,
    quantity: number | undefined,
    userId?: string,
    guestToken?: string,
    isSelected?: boolean,
    acknowledgePrice?: string,
  ): Promise<CartResponse> {
    if (quantity === undefined && isSelected === undefined && acknowledgePrice === undefined)
      throw new BadRequestException('Cần số lượng hoặc trạng thái chọn.');
    return this.withExistingCart(userId, guestToken, async (transaction, cart) => {
      if (!cart) {
        throw new NotFoundException('Không tìm thấy dòng giỏ hàng.');
      }
      const key = { cartId: cart.id, productVariantId: variantId };
      const existing = await transaction.cartItem.findUnique({
        where: { cartId_productVariantId: key },
      });
      if (!existing) {
        throw new NotFoundException('Không tìm thấy dòng giỏ hàng.');
      }
      if (acknowledgePrice !== undefined) {
        if (quantity !== undefined || isSelected !== undefined)
          throw new BadRequestException('Vui lòng xác nhận giá riêng trước khi chọn mua.');
        const variant = await this.products.getVariantForCart(variantId, transaction);
        if (!variant || !new Decimal(variant.price).eq(acknowledgePrice))
          throw new ConflictException('Giá vừa thay đổi. Vui lòng kiểm tra giá mới.');
      }
      if (quantity !== undefined && quantity > existing.quantity) {
        await this.ensureStockForTargetQuantity(transaction, variantId, quantity);
      }
      await transaction.cartItem.update({
        where: { cartId_productVariantId: key },
        data: {
          quantity,
          // Xac nhan gia chi doi moc "gia khach da thay", giu nguyen trang thai chon (ADR-225).
          isSelected: acknowledgePrice === undefined ? isSelected : undefined,
          ...(acknowledgePrice === undefined ? {} : { acknowledgedPrice: acknowledgePrice }),
        },
      });
      return this.readCart(transaction, cart);
    });
  }

  /**
   * Doi mot dong gio sang bien the khac cua CUNG san pham (doi mau, co), giu so luong.
   * Bien the moi da co trong gio thi gop vao dong do. Kiem ton tren so luong SAU khi gop, nhu addItem.
   */
  async switchVariant(
    fromVariantId: string,
    toVariantId: string,
    userId?: string,
    guestToken?: string,
  ): Promise<CartResponse> {
    return this.withExistingCart(userId, guestToken, async (transaction, cart) => {
      if (!cart) throw new NotFoundException('Không tìm thấy dòng giỏ hàng.');
      const fromKey = { cartId: cart.id, productVariantId: fromVariantId };
      const from = await transaction.cartItem.findUnique({
        where: { cartId_productVariantId: fromKey },
      });
      if (!from) throw new NotFoundException('Không tìm thấy dòng giỏ hàng.');
      if (toVariantId === fromVariantId) return this.readCart(transaction, cart);

      const [current, target] = await Promise.all([
        this.products.getVariantForCart(fromVariantId, transaction),
        this.products.getVariantForCart(toVariantId, transaction),
      ]);
      if (!target) throw new NotFoundException('Không tìm thấy biến thể sản phẩm.');
      if (!current || current.productId !== target.productId) {
        throw new BadRequestException('Chỉ đổi được sang màu hoặc cỡ khác của cùng sản phẩm.');
      }
      if (!target.isActive) throw new BadRequestException('Biến thể sản phẩm này đã ngừng bán.');

      const toKey = { cartId: cart.id, productVariantId: toVariantId };
      const existing = await transaction.cartItem.findUnique({
        where: { cartId_productVariantId: toKey },
      });
      const quantity = from.quantity + (existing?.quantity ?? 0);
      if (quantity > 2_147_483_647) {
        throw new BadRequestException('Số lượng vượt giới hạn hỗ trợ.');
      }
      const available = (
        await this.inventory.getAvailableQuantities([toVariantId], transaction)
      ).get(toVariantId);
      if (available === 0) throw new ConflictException('Phân loại này hiện đã hết hàng.');
      if (available !== null && available !== undefined && quantity > available) {
        throw new ConflictException(
          `Phân loại này chỉ còn ${available} sản phẩm. Vui lòng giảm số lượng trước khi đổi.`,
        );
      }

      // Doi phan loai la thao tac chu dong: dong ket qua duoc chon. Truong hop chinh la dong cu het
      // hang (readCart da tu bo chon), khach doi sang co con hang de mua tiep.
      if (existing) {
        await transaction.cartItem.update({
          where: { cartId_productVariantId: toKey },
          data: { quantity, isSelected: true },
        });
        await transaction.cartItem.delete({ where: { cartId_productVariantId: fromKey } });
      } else {
        await transaction.cartItem.update({
          where: { cartId_productVariantId: fromKey },
          data: {
            productVariantId: toVariantId,
            isSelected: true,
            acknowledgedPrice: target.price,
          },
        });
      }
      return this.readCart(transaction, cart);
    });
  }

  async removeItem(variantId: string, userId?: string, guestToken?: string): Promise<CartResponse> {
    return this.removeItems([variantId], userId, guestToken);
  }

  async removeItems(
    variantIds: string[],
    userId?: string,
    guestToken?: string,
  ): Promise<CartResponse> {
    return this.withExistingCart(userId, guestToken, async (transaction, cart) => {
      if (!cart) return emptyCart();
      await transaction.cartItem.deleteMany({
        where: { cartId: cart.id, productVariantId: { in: variantIds } },
      });
      return this.readCart(transaction, cart);
    });
  }

  async selectAll(
    isSelected: boolean,
    userId?: string,
    guestToken?: string,
  ): Promise<CartResponse> {
    return this.withExistingCart(userId, guestToken, async (transaction, cart) => {
      if (!cart) return emptyCart();
      const snapshot = await this.readCart(transaction, cart);
      const changed = snapshot.items.filter(
        (item) => item.isSelected !== (isSelected && item.canCheckout),
      );
      for (const selected of [false, true]) {
        const ids = changed
          .filter((item) => (isSelected && item.canCheckout) === selected)
          .map((item) => item.variantId);
        if (!ids.length) continue;
        await transaction.cartItem.updateMany({
          where: { cartId: cart.id, productVariantId: { in: ids } },
          data: { isSelected: selected },
        });
      }
      return this.readCart(transaction, cart);
    });
  }

  async clearCart(userId?: string, guestToken?: string): Promise<void> {
    await this.withExistingCart(userId, guestToken, async (transaction, cart) => {
      if (!cart) return;
      await transaction.cartItem.deleteMany({ where: { cartId: cart.id } });
    });
  }

  /**
   * Gop gio khach vao gio tai khoan theo y dinh (ADR-237). Nguon guest va dich account cung khoa,
   * cung transaction: retry khong gop lai nguon da xoa.
   * - `browse`: mon trung lay so lon hon (khong cong don), kep theo ton; khong ha so luong tai khoan
   *   da co. Lay so lon hon tu nhien idempotent nen khong con tran so.
   * - `checkout`: mon dang chon o phien khach giu dung so luong phien khach (kep theo ton) va la mon
   *   duy nhat dang chon; mon cu cua tai khoan van trong gio nhung bo chon. Phien khach khong chon
   *   mon nao thi gop nhu `browse`.
   * Mon het hang (ton 0) hay chua co dong ton giu so luong cua nguon: readCart tu bo chon va hien ly do.
   */
  async mergeCarts(
    guestToken: string | undefined,
    userId: string,
    intent: CartMergeIntent = 'browse',
  ): Promise<CartMergeResponse> {
    const noop = (cart: CartResponse): CartMergeResponse => ({
      ...cart,
      merge: { intent: 'browse', mergedLines: 0, selectedLines: 0, reducedLines: [] },
    });
    if (guestToken === undefined) return noop(await this.getCart(userId));
    const owners = [cartOwnerKey(undefined, guestToken), cartOwnerKey(userId)];
    return cartTransaction(this.prisma, owners, async (transaction) => {
      const guestCart = await transaction.cart.findUnique({ where: { guestToken } });
      // Token legacy khong bao gio duoc dung lam nguon, ke ca cua chinh account dang dang nhap.
      if (guestCart?.userId) {
        throw new ConflictException('Định danh giỏ khách không còn sử dụng được.');
      }
      if (!guestCart) {
        const existingUserCart = await this.findExistingCart(transaction, userId);
        return noop(
          existingUserCart ? await this.readCart(transaction, existingUserCart) : emptyCart(),
        );
      }
      const userCart = await this.findOrCreateCart(transaction, userId);
      if (guestCart.id === userCart.id) {
        throw new ConflictException('Không thể gộp giỏ hàng vào chính nó.');
      }
      const guestItems = await transaction.cartItem.findMany({ where: { cartId: guestCart.id } });
      // Int cua PostgreSQL co gioi han; dong nguon sai bat bien thi dung, khong ghi hay xoa nguon.
      if (guestItems.some((item) => item.quantity < 1 || item.quantity > 2_147_483_647)) {
        throw new ConflictException('Số lượng trong giỏ khách vượt giới hạn hỗ trợ.');
      }
      const stock =
        guestItems.length > 0
          ? await this.inventory.getAvailableQuantities(
              guestItems.map((item) => item.productVariantId),
              transaction,
            )
          : new Map<string, number | null>();
      const picking = intent === 'checkout' && guestItems.some((item) => item.isSelected);
      if (picking) {
        await transaction.cartItem.updateMany({
          where: { cartId: userCart.id },
          data: { isSelected: false },
        });
      }
      const reducedLines: CartMergeSummary['reducedLines'] = [];
      for (const item of guestItems) {
        const key = { cartId: userCart.id, productVariantId: item.productVariantId };
        const existing = await transaction.cartItem.findUnique({
          where: { cartId_productVariantId: key },
        });
        const available = stock.get(item.productVariantId);
        const wanted = available ? Math.min(item.quantity, available) : item.quantity;
        const takeGuest = picking && item.isSelected;
        const quantity = takeGuest ? wanted : Math.max(existing?.quantity ?? 0, wanted);
        if (quantity < item.quantity) {
          reducedLines.push({
            variantId: item.productVariantId,
            requested: item.quantity,
            quantity,
          });
        }
        await transaction.cartItem.upsert({
          where: { cartId_productVariantId: key },
          create: {
            ...key,
            quantity,
            isSelected: item.isSelected,
            ...(item.acknowledgedPrice ? { acknowledgedPrice: item.acknowledgedPrice } : {}),
          },
          // Mon khach dang mua giu gia khach da thay (ADR-225), khong bao doi gia thua cho dong cu.
          update: picking
            ? {
                quantity,
                isSelected: item.isSelected,
                ...(takeGuest && item.acknowledgedPrice
                  ? { acknowledgedPrice: item.acknowledgedPrice }
                  : {}),
              }
            : { quantity },
        });
      }
      const deleted = await transaction.cart.deleteMany({
        where: { id: guestCart.id, userId: null },
      });
      if (deleted.count !== 1) throw new ConflictException('Chủ sở hữu giỏ hàng vừa thay đổi.');
      const cart = await this.readCart(transaction, userCart);
      // Dem sau readCart: mon khach vua het hang bi readCart tu bo chon thi khong tinh la dang chon.
      const guestVariants = new Set(guestItems.map((item) => item.productVariantId));
      return {
        ...cart,
        merge: {
          intent: picking ? 'checkout' : 'browse',
          mergedLines: guestItems.length,
          selectedLines: picking
            ? cart.items.filter((item) => item.isSelected && guestVariants.has(item.variantId))
                .length
            : 0,
          reducedLines,
        },
      };
    });
  }
}
