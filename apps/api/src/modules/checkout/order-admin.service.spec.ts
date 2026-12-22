import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../../generated/prisma/client.js';
import type { CartOwner } from '../cart/index.js';
import type { OrderDetails } from '../orders/index.js';
import type { CheckoutService } from './checkout.service.js';
import { OrderAdminService } from './order-admin.service.js';

type Work = (order: OrderDetails, tx: Prisma.TransactionClient) => Promise<void>;

const tx = { marker: 'tx' } as unknown as Prisma.TransactionClient;
const guest = { guestToken: 'guest-cart-1' };

/** Don COD cho xac nhan; `userId` doi duoc de gia lap don khach vua duoc gan vao tai khoan. */
function codOrder(userId: string | null) {
  return {
    id: 'o1',
    userId,
    status: 'PENDING_CONFIRMATION',
    payments: [{ gateway: 'COD', status: 'PENDING' }],
    items: [{ productVariantId: 'v1', quantity: 2 }],
  } as unknown as OrderDetails;
}

/**
 * `initial` la don doc truoc khi co khoa; `locked` la don doc lai duoi khoa (withOrder). Hai ban khac
 * `userId` la truong hop POST /api/orders/claim chen vao giua: claim khong giu khoa `order:<id>`.
 */
function fixture(initial: OrderDetails, locked: OrderDetails) {
  const consumePurchased = vi.fn(async () => undefined);
  const ownerOf = vi.fn(
    async (order: { userId: string | null }): Promise<CartOwner> => order.userId ?? guest,
  );
  const withOrder = vi.fn(async (_id: string, _owner: CartOwner, work: Work) => work(locked, tx));
  const checkout = {
    orders: { get: vi.fn(async () => initial), transition: vi.fn(async () => undefined) },
    inventory: { commit: vi.fn(async () => true) },
    cart: { consumePurchased },
    stockItems: (order: OrderDetails) =>
      order.items.map((item) => ({ variantId: item.productVariantId, quantity: item.quantity })),
    ownerOf,
    withOrder,
  } as unknown as CheckoutService;
  const service = new OrderAdminService(checkout);
  vi.spyOn(service, 'detail').mockResolvedValue({} as never);
  return { service, consumePurchased, ownerOf, withOrder };
}

afterEach(() => vi.restoreAllMocks());

describe('PH-11 quan tri don: xac nhan COD giu dung thu tu khoa gio -> don', () => {
  it('UC-12.1/AC9 ADR-236 don khach bi gan vao tai khoan giua chung: tru gio cua chu DA KHOA, khong doc lai chu duoi khoa don', async () => {
    const { service, consumePurchased, ownerOf, withOrder } = fixture(
      codOrder(null),
      codOrder('user-vua-gan'),
    );

    await service.confirmCod('o1', 'admin-1');

    expect(withOrder.mock.calls[0]![1]).toEqual(guest);
    expect(consumePurchased).toHaveBeenCalledWith(guest, [{ variantId: 'v1', quantity: 2 }], tx);
    // Doc lai chu trong transaction la xin khoa `cart:user:<id>` sau khi da giu `order:<id>`.
    expect(ownerOf).toHaveBeenCalledTimes(1);
  });

  it('UC-12.1/AC9 don thanh vien: tru gio cua chinh tai khoan da khoa', async () => {
    const { service, consumePurchased, ownerOf } = fixture(codOrder('u1'), codOrder('u1'));

    await service.confirmCod('o1', 'admin-1');

    expect(consumePurchased).toHaveBeenCalledWith('u1', [{ variantId: 'v1', quantity: 2 }], tx);
    expect(ownerOf).toHaveBeenCalledTimes(1);
  });
});
