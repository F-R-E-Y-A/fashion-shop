import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { CartAlertsService } from '../src/modules/notifications/cart-alerts.service.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { countSql } from './helpers/sql-spy.js';

type Inbox = { title: string; message: string; link: string }[];

// 10:00 gio VN ngay 26/11 + n: luot quet chi phu thuoc ngay truyen vao, khong theo gio may.
const day = (n: number) => new Date(Date.UTC(2026, 10, 26 + n, 3));

describe('UC-15.1 báo món trong giỏ giảm giá hoặc sắp hết', () => {
  let t: TestApp;
  let service: CartAlertsService;

  async function actor(email: string) {
    const user = await t.prisma.user.create({
      data: {
        email,
        status: 'ACTIVE',
        passwordHash: 'not-used',
        userRoles: { create: { role: { connect: { code: 'CUSTOMER' } } } },
      },
    });
    const token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: 0 });
    return { id: user.id, email, headers: { Authorization: `Bearer ${token}` } };
  }

  const variant = (slug = 'ao-thun-co-tron-basic', color = 'den', size = 'M') =>
    t.prisma.productVariant.findFirstOrThrow({
      where: { product: { slug }, color: { code: color }, size: { code: size } },
      select: { id: true },
    });

  const stock = (productVariantId: string, quantityOnHand: number) =>
    t.prisma.inventory.upsert({
      where: { productVariantId },
      create: { productVariantId, quantityOnHand },
      update: { quantityOnHand },
    });

  /** Admin doi gia ban: gia hien tai la salePrice, bo trong thi ve listPrice. */
  const price = (id: string, salePrice: number | null) =>
    t.prisma.productVariant.update({ where: { id }, data: { salePrice } });

  const add = (headers: Record<string, string>, variantId: string, quantity = 1) =>
    t.http.post('/api/cart/items').set(headers).send({ variantId, quantity }).expect(201);

  const inbox = async (headers: Record<string, string>, type: string): Promise<Inbox> =>
    (await t.http.get(`/api/notifications?type=${type}`).set(headers).expect(200)).body.items;

  /** Don chua xong cua chinh khach dang giu hang, nhu luc dang thanh toan hay COD cho xac nhan. */
  async function hold(user: { id: string; email: string }, productVariantId: string, n: number) {
    const order = await t.prisma.order.create({
      data: {
        orderCode: `CA-HOLD-${user.id.slice(0, 8)}`,
        userId: user.id,
        customerEmail: user.email,
        status: 'PENDING_CONFIRMATION',
        shippingAddressSnapshot: {},
        subtotalAmount: 0,
        discountAmount: 0,
        shippingFeeAmount: 0,
        totalAmount: 0,
      },
    });
    await t.prisma.inventoryReservation.create({
      data: {
        orderId: order.id,
        productVariantId,
        quantity: n,
        expiresAt: new Date(Date.now() + 15 * 60_000),
      },
    });
  }

  beforeAll(async () => {
    t = await createTestApp();
    service = t.app.get(CartAlertsService);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-15.1/AC7 giá giảm dưới giá khách đã thêm thì báo một lần cho mỗi mức giá', async () => {
    const buyer = await actor('ca-price@fixture.test');
    const shirt = await variant();
    await add(buyer.headers, shirt.id);
    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(0);

    await price(shirt.id, 149000);
    await service.check(day(1));
    const [first] = await inbox(buyer.headers, 'CART_PRICE_DROP');
    expect(first).toMatchObject({ title: 'Món trong giỏ đang giảm giá', link: '/gio-hang' });
    expect(first?.message).toContain('giảm từ 199.000đ còn 149.000đ.');

    // Quet lai; gia tang lai roi giam ve dung muc da bao: khong bao them, ke ca sang ngay khac.
    await service.check(day(1));
    await price(shirt.id, null);
    await service.check(day(2));
    await price(shirt.id, 149000);
    await service.check(day(3));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);

    await price(shirt.id, 129000);
    await service.check(day(3));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(2);

    // Khach xac nhan gia moi trong gio; lan giam sau do tinh tu gia vua xac nhan.
    await t.http
      .patch(`/api/cart/items/${shirt.id}`)
      .set(buyer.headers)
      .send({ acknowledgePrice: '129000' })
      .expect(200);
    await price(shirt.id, 119000);
    await service.check(day(4));
    const all = await inbox(buyer.headers, 'CART_PRICE_DROP');
    expect(all).toHaveLength(3);
    expect(all.map(({ message }) => message)).toContainEqual(
      expect.stringContaining('giảm từ 129.000đ còn 119.000đ.'),
    );
  });

  it('UC-15.1/AC8 còn từ 1 tới ngưỡng thì báo sắp hết một lần, tồn lên trên ngưỡng mới báo lại', async () => {
    const buyer = await actor('ca-low@fixture.test');
    const shirt = await variant();
    await stock(shirt.id, 10);
    await add(buyer.headers, shirt.id);
    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(0);

    await stock(shirt.id, 2);
    await service.check(day(1));
    const [first] = await inbox(buyer.headers, 'CART_LOW_STOCK');
    expect(first).toMatchObject({ title: 'Món trong giỏ sắp hết hàng', link: '/gio-hang' });
    expect(first?.message).toContain('chỉ còn 2 sản phẩm.');

    // Van duoi nguong, het han roi nhap lai it hon nguong: khong bao lai.
    for (const [n, quantity] of [
      [2, 1],
      [3, 0],
      [4, 2],
    ] as const) {
      await stock(shirt.id, quantity);
      await service.check(day(n));
    }
    expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(1);

    await stock(shirt.id, 8);
    await service.check(day(5));
    await stock(shirt.id, 3);
    await service.check(day(5));
    expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(2);
  });

  it('UC-15.1/AC8 không báo sắp hết cho món chính khách đang giữ cho đơn chưa xong', async () => {
    const buyer = await actor('ca-hold@fixture.test');
    const other = await actor('ca-hold-other@fixture.test');
    const shirt = await variant();
    await stock(shirt.id, 4);
    await add(buyer.headers, shirt.id, 2);
    await add(other.headers, shirt.id);
    // Khach dat don giu 2: kha dung con 2 la do chinh khach giu, nguoi khac thi dung la sap het.
    await hold(buyer, shirt.id, 2);
    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(0);
    expect(await inbox(other.headers, 'CART_LOW_STOCK')).toHaveLength(1);
  });

  it('UC-15.1/AC9 gom nhiều món thành một thông báo mỗi ngày, món phát hiện sau dời sang ngày sau', async () => {
    const buyer = await actor('ca-batch@fixture.test');
    const [black, large, linen] = await Promise.all([
      variant(),
      variant('ao-thun-co-tron-basic', 'den', 'L'),
      variant('ao-so-mi-linen-tay-dai', 'be', 'M'),
    ]);
    await add(buyer.headers, black.id);
    await add(buyer.headers, large.id);
    await price(black.id, 149000);
    await price(large.id, 159000);
    await service.check(day(1));
    const batch = await inbox(buyer.headers, 'CART_PRICE_DROP');
    expect(batch).toHaveLength(1);
    expect(batch[0]?.message).toContain('và 1 món khác cũng đang giảm giá.');

    // Mon thu ba giam sau khi da bao trong ngay: khong ghi moc, cho sang ngay Viet Nam sau.
    await add(buyer.headers, linen.id);
    await price(linen.id, 99000);
    await service.check(new Date('2026-11-27T16:59:59Z'));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);
    expect(await t.prisma.notificationCartAlert.count({ where: { variantId: linen.id } })).toBe(0);

    await service.check(new Date('2026-11-27T17:00:00Z'));
    const next = await inbox(buyer.headers, 'CART_PRICE_DROP');
    expect(next).toHaveLength(2);
    const latest = next.find(({ message }) => message.includes('còn 99.000đ'));
    expect(latest?.message).not.toContain('món khác');
  });

  it('UC-15.1/AC10 tắt loại thì không nhận và không ghi mốc; bật lại thì món còn giảm được báo', async () => {
    const buyer = await actor('ca-mute@fixture.test');
    const shirt = await variant();
    await add(buyer.headers, shirt.id);
    const toggle = (enabled: boolean) =>
      t.http
        .patch('/api/notifications/preferences/CART_PRICE_DROP')
        .set(buyer.headers)
        .send({ enabled })
        .expect(200);
    await toggle(false);
    await price(shirt.id, 149000);
    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(0);
    expect(await t.prisma.notificationCartAlert.count()).toBe(0);

    await toggle(true);
    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);
  });

  it('UC-15.1/AC10 giỏ khách vãng lai và tài khoản bị khóa không được báo', async () => {
    const shirt = await variant();
    await t.http
      .post('/api/cart/items')
      .set('x-guest-token', 'a0000000-0000-4000-8000-000000000135')
      .send({ variantId: shirt.id, quantity: 1 })
      .expect(201);
    const locked = await actor('ca-locked@fixture.test');
    await add(locked.headers, shirt.id);
    await t.prisma.user.update({ where: { id: locked.id }, data: { status: 'LOCKED' } });
    await price(shirt.id, 149000);
    await stock(shirt.id, 1);
    await service.check(day(1));
    expect(await t.prisma.notification.count()).toBe(0);
    expect(await t.prisma.notificationCartAlert.count()).toBe(0);
  });

  it('UC-15.1/AC9 quét theo trang không bỏ sót khách nào ở ranh giới trang', async () => {
    const buyers = await Promise.all(
      ['ca-page-1', 'ca-page-2', 'ca-page-3'].map((name) => actor(`${name}@fixture.test`)),
    );
    const shirt = await variant();
    for (const buyer of buyers) await add(buyer.headers, shirt.id);
    await price(shirt.id, 149000);
    await service.check(day(1), () => false, 2);
    for (const buyer of buyers) {
      expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);
    }
    expect(await t.prisma.notificationCartAlert.count()).toBe(3);
  });

  it('UC-15.1/AC9 mốc của cả trang quét ghi bằng một lệnh, tạo mới lẫn cập nhật, giữ đúng giá, giờ và ô trống', async () => {
    const buyers = await Promise.all(
      ['ca-bulk-1', 'ca-bulk-2', 'ca-bulk-3'].map((name) => actor(`${name}@fixture.test`)),
    );
    const [black, large] = await Promise.all([
      variant(),
      variant('ao-thun-co-tron-basic', 'den', 'L'),
    ]);
    await stock(black.id, 10);
    await stock(large.id, 10);
    for (const buyer of buyers) {
      await add(buyer.headers, black.id);
      await add(buyer.headers, large.id);
    }
    await price(black.id, 149000);
    await price(large.id, 159000);
    await stock(large.id, 2);

    // Mot transaction 15 giay cho ca trang: so lenh ghi moc khong duoc tang theo so dong gio.
    const writes = countSql(/(insert\s+into|update)\s+"?public"?\."?notification_cart_alerts"?/i);
    try {
      await service.check(day(1));
      expect(writes.count()).toBe(1);
    } finally {
      writes.restore();
    }
    for (const buyer of buyers) {
      expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);
      expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(1);
    }
    const marks = async (variantId: string) =>
      (await t.prisma.notificationCartAlert.findMany({ where: { variantId } })).map((row) => ({
        baseline: row.baselinePrice?.toFixed(2) ?? null,
        notified: row.notifiedPrice?.toFixed(2) ?? null,
        lowAt: row.lowStockNotifiedAt?.toISOString() ?? null,
      }));
    const blackFirst = { baseline: '199000.00', notified: '149000.00', lowAt: null };
    expect(await marks(black.id)).toEqual([blackFirst, blackFirst, blackFirst]);
    const largeFirst = {
      baseline: expect.any(String) as string,
      notified: '159000.00',
      lowAt: day(1).toISOString(),
    };
    expect(await marks(large.id)).toEqual([largeFirst, largeFirst, largeFirst]);

    // Ngay sau giam sau hon: cap nhat 3 moc da co cung bang mot lenh, moc khong doi giu nguyen.
    await price(black.id, 129000);
    const updates = countSql(/(insert\s+into|update)\s+"?public"?\."?notification_cart_alerts"?/i);
    try {
      await service.check(day(2));
      expect(updates.count()).toBe(1);
    } finally {
      updates.restore();
    }
    expect(await t.prisma.notificationCartAlert.count()).toBe(6);
    const blackSecond = { baseline: '199000.00', notified: '129000.00', lowAt: null };
    expect(await marks(black.id)).toEqual([blackSecond, blackSecond, blackSecond]);
    expect(await marks(large.id)).toEqual([largeFirst, largeFirst, largeFirst]);
    for (const buyer of buyers) {
      expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(2);
      expect(await inbox(buyer.headers, 'CART_LOW_STOCK')).toHaveLength(1);
    }
  });

  it('UC-15.1/AC9 dòng giỏ đang bị khóa thì lượt quét bỏ qua, không chờ; lượt sau báo', async () => {
    const buyer = await actor('ca-lock@fixture.test');
    const shirt = await variant();
    await add(buyer.headers, shirt.id);
    await price(shirt.id, 149000);
    const { id } = await t.prisma.cartItem.findFirstOrThrow({
      where: { productVariantId: shirt.id },
    });
    // Giong luc khach dang xoa dong hay doi bien the: giao dich khac giu FOR UPDATE tren dong gio.
    // Neu luot quet cho khoa thi giao dich nay khong bao gio xong va test het gio.
    await t.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM public.cart_items WHERE id = ${id}::uuid FOR UPDATE`;
      await service.check(day(1));
    });
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(0);
    expect(await t.prisma.notificationCartAlert.count()).toBe(0);

    await service.check(day(1));
    expect(await inbox(buyer.headers, 'CART_PRICE_DROP')).toHaveLength(1);
  });
});
