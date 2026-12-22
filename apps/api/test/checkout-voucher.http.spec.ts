import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { Decimal } from 'decimal.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { DiscountType, VoucherStatus } from '../src/modules/promotions/promotions.types.js';
import { ShippingService } from '../src/modules/shipping/index.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { membersUseGuestFreeShipThreshold } from './helpers/settings.js';

describe('UC-07.2 checkout ap voucher: server tinh lai, luu vao don, tra luot khi huy (PostgreSQL)', () => {
  let t: TestApp;
  let token: string;
  let addressId: string;
  let voucherId: string;
  let selectedId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const preview = (body: Record<string, unknown> = {}) =>
    t.http
      .post('/api/checkout/preview')
      .set(auth())
      .send({ addressId, ...body });
  const createCod = (fingerprint: string, body: Record<string, unknown> = {}) =>
    t.http
      .post('/api/checkout/orders')
      .set(auth())
      .send({ addressId, fingerprint, idempotencyKey: randomUUID(), gateway: 'COD', ...body });
  const cartOffers = (code?: string) =>
    t.http.post('/api/promotions/vouchers/available').set(auth()).send({ code });

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await membersUseGuestFreeShipThreshold(t.prisma);
    const user = await t.prisma.user.create({
      data: { email: 'voucher@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: 0 });
    const province = await t.prisma.administrativeArea.create({
      data: { code: 'T01', name: 'Tỉnh thử', level: 'PROVINCE' },
    });
    const commune = await t.prisma.administrativeArea.create({
      data: { code: 'T0101', name: 'Phường thử', level: 'COMMUNE', parentId: province.id },
    });
    addressId = (
      await t.prisma.address.create({
        data: {
          userId: user.id,
          administrativeAreaId: commune.id,
          recipientName: 'Khách voucher',
          phone: '0901234567',
          detailAddress: 'Địa chỉ kiểm thử',
          isDefault: true,
        },
      })
    ).id;
    await seedShipping(t.prisma);
    const variantId = (await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } }))
      .id;
    selectedId = variantId;
    // 2 x 260.000 = 520.000: khong voucher thi mien ship, tru 30.000 thi duoi nguong 500.000.
    await t.prisma.productVariant.update({
      where: { id: variantId },
      data: { listPrice: '260000', salePrice: null },
    });
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 10 } });
    await t.http.post('/api/cart/items').set(auth()).send({ variantId, quantity: 2 }).expect(201);
    voucherId = (
      await t.prisma.voucher.create({
        data: {
          code: 'GIAM30K',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(30000),
          usageLimit: 1,
        },
      })
    ).id;
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-07.2/AC1 preview tinh giam tren server; mien ship xet tien hang SAU giam', async () => {
    const plain = (await preview().expect(201)).body;
    expect(plain).toMatchObject({ discountAmount: '0.00', shippingFeeAmount: '0.00' });
    const quote = (await preview({ voucherCode: 'giam30k' }).expect(201)).body;
    expect(quote).toMatchObject({
      subtotalAmount: '520000.00',
      discountAmount: '30000.00',
      shippingFeeAmount: '30000.00',
      totalAmount: '520000.00',
      appliedDiscount: { kind: 'VOUCHER', id: voucherId, code: 'GIAM30K' },
    });
    expect(quote.fingerprint).not.toBe(plain.fingerprint);
  });

  it('UC-07.2/AC4 giỏ trả lý do theo danh mục, hạn, đơn tối thiểu và hạn mức dùng', async () => {
    const { product } = await t.prisma.productVariant.findUniqueOrThrow({
      where: { id: selectedId },
      include: { product: { include: { category: true } } },
    });
    const extra = await t.prisma.productVariant.findFirstOrThrow({
      where: { product: { categoryId: { not: product.categoryId } } },
    });
    await t.prisma.inventory.create({ data: { productVariantId: extra.id, quantityOnHand: 10 } });
    await t.http
      .post('/api/cart/items')
      .set(auth())
      .send({ variantId: extra.id, quantity: 1 })
      .expect(201);
    await t.http
      .patch(`/api/cart/items/${extra.id}`)
      .set(auth())
      .send({ isSelected: false })
      .expect(200);

    await t.prisma.voucher.update({
      where: { id: voucherId },
      data: { categorySlug: product.category.slug, minOrderAmount: 600000 },
    });
    const base = {
      status: VoucherStatus.ACTIVE,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: 10000,
    };
    await t.prisma.voucher.createMany({
      data: [
        { ...base, code: 'WRONGCAT', categorySlug: 'danh-muc-khac' },
        { ...base, code: 'EXPIRED', endsAt: new Date('2000-01-01') },
        { ...base, code: 'CUSTOMER', perUserLimit: 1 },
      ],
    });
    const first = await cartOffers('giam30k').expect(200).expect('Cache-Control', 'no-store');
    expect(first.body).toMatchObject({
      subtotal: '520000.00',
      requestedVoucher: { eligible: false, reasonCode: 'MIN_ORDER', missingAmount: '80000' },
      offers: expect.arrayContaining([
        expect.objectContaining({
          voucher: expect.objectContaining({ code: 'WRONGCAT' }),
          reasonCode: 'CATEGORY_MISMATCH',
        }),
        expect.objectContaining({
          voucher: expect.objectContaining({ code: 'EXPIRED' }),
          reasonCode: 'EXPIRED',
        }),
      ]),
    });
    await preview({ voucherCode: 'WRONGCAT' }).expect(422);
    await t.prisma.voucher.update({ where: { id: voucherId }, data: { minOrderAmount: 500000 } });
    const voucher = (await cartOffers('giam30k').expect(200)).body.requestedVoucher;
    const quote = (await preview({ voucherCode: 'GIAM30K' }).expect(201)).body;
    expect(voucher).toMatchObject({ eligible: true, discountAmount: '30000' });
    expect(Number(voucher.discountAmount)).toBe(Number(quote.discountAmount));

    const customerQuote = (await preview({ voucherCode: 'CUSTOMER' }).expect(201)).body;
    const order = (
      await createCod(customerQuote.fingerprint, { voucherCode: 'CUSTOMER' }).expect(201)
    ).body;
    const customer = await t.prisma.voucher.findUniqueOrThrow({ where: { code: 'CUSTOMER' } });
    expect(
      await t.prisma.voucherUsage.count({ where: { voucherId: customer.id, orderId: order.id } }),
    ).toBe(1);
    const afterUse = (await cartOffers('CUSTOMER').expect(200)).body;
    expect(afterUse.requestedVoucher).toMatchObject({
      eligible: false,
      reasonCode: 'CUSTOMER_LIMIT',
    });
    await t.prisma.voucher.update({ where: { id: customer.id }, data: { usageLimit: 1 } });
    expect((await cartOffers('CUSTOMER').expect(200)).body.requestedVoucher).toMatchObject({
      eligible: false,
      reasonCode: 'USAGE_LIMIT',
    });
  });

  it('UC-07.2/AC5 giỏ, preview và đơn COD áp cùng khuyến mãi tự động theo danh mục', async () => {
    const { product } = await t.prisma.productVariant.findUniqueOrThrow({
      where: { id: selectedId },
      include: { product: { include: { category: true } } },
    });
    const promotion = await t.prisma.promotion.create({
      data: {
        name: 'Giảm tự động',
        status: 'ACTIVE',
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: 40000,
        conditions: { type: 'CATEGORY', categorySlugs: [product.category.slug] },
      },
    });
    expect((await cartOffers().expect(200)).body.automaticPromotion).toMatchObject({
      promotionId: promotion.id,
      discountAmount: '40000',
    });
    const quote = (await preview().expect(201)).body;
    expect(quote.appliedDiscount).toMatchObject({ id: promotion.id, amount: '40000.00' });
    expect((await createCod(quote.fingerprint).expect(201)).body.discountAmount).toBe('40000.00');
  });

  it('UC-07.2/AC2 dat don luu discountAmount va ghi mot luot; huy don tra luot', async () => {
    const quote = (await preview({ voucherCode: 'GIAM30K' }).expect(201)).body;
    const order = (await createCod(quote.fingerprint, { voucherCode: 'GIAM30K' }).expect(201)).body;
    expect(order).toMatchObject({ discountAmount: '30000.00', totalAmount: '520000.00' });
    expect(await t.prisma.voucherUsage.count({ where: { voucherId, orderId: order.id } })).toBe(1);
    await t.http.post(`/api/orders/${order.id}/cancel`).set(auth()).expect(201);
    expect(await t.prisma.voucherUsage.count({ where: { voucherId } })).toBe(0);
  });

  it('UC-07.2/AC2 don COD co voucher bi hoan ve kho (RETURNED) thi huy don va tra luot', async () => {
    const quote = (await preview({ voucherCode: 'GIAM30K' }).expect(201)).body;
    const order = (await createCod(quote.fingerprint, { voucherCode: 'GIAM30K' }).expect(201)).body;
    await t.prisma.order.update({ where: { id: order.id }, data: { status: 'SHIPPED' } });
    await t.prisma.shipment.create({ data: { orderId: order.id, status: 'FAILED' } });
    await t.app.get(ShippingService).updateShipmentStatus(order.id, 'RETURNED');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      'CANCELLED',
    );
    expect(await t.prisma.voucherUsage.count({ where: { voucherId } })).toBe(0);
  });

  it('UC-07.2/E1 ma sai tra 422 DISCOUNT_INVALID, khong bi che thanh loi khac', async () => {
    const res = await preview({ voucherCode: 'KHONGCO' }).expect(422);
    expect(res.body.code).toBe('DISCOUNT_INVALID');
  });

  // Ma mat hieu luc (admin tat, het han, het luot) truoc luc dat: quote trong create bao 422.
  // DB cam usageLimit = 0 (vouchers_usage_limit_positive_ck) nen gia lap bang cach tat ma.
  // Hai don tranh luot cuoi cung luc thi don sau truot o recordVoucherUsage (FOR UPDATE), nhan 409.
  it('UC-07.2/E2 ma bi tat giua preview va dat: bao DISCOUNT_INVALID, khong tao don, khong giu hang', async () => {
    const quote = (await preview({ voucherCode: 'GIAM30K' }).expect(201)).body;
    await t.prisma.voucher.update({ where: { id: voucherId }, data: { status: 'INACTIVE' } });
    const res = await createCod(quote.fingerprint, { voucherCode: 'GIAM30K' }).expect(422);
    expect(res.body.code).toBe('DISCOUNT_INVALID');
    expect(await t.prisma.order.count()).toBe(0);
    expect(await t.prisma.inventoryReservation.count()).toBe(0);
  });

  it('UC-07.2/AC8 giỏ gợi ý mã gần nhất mua thêm là dùng được và giảm hơn ưu đãi đang có', async () => {
    // Tam tinh 520.000, GIAM30K dang giam 30.000. FREYAVIP du toi thieu van vuong hang VIP.
    const base = { status: VoucherStatus.ACTIVE, discountType: DiscountType.FIXED_AMOUNT };
    await t.prisma.voucher.createMany({
      data: [
        { ...base, code: 'XA100K', discountValue: 100000, minOrderAmount: 600000 },
        { ...base, code: 'GAN40K', discountValue: 40000, minOrderAmount: 550000 },
        { ...base, code: 'NHO20K', discountValue: 20000, minOrderAmount: 530000 },
        { ...base, code: 'FREYAVIP', discountValue: 200000, minOrderAmount: 540000 },
      ],
    });
    const first = (await cartOffers().expect(200)).body;
    expect(first.nextOffer).toEqual({
      code: 'GAN40K',
      missingAmount: '30000',
      discountAmount: '40000',
    });

    await t.prisma.voucher.delete({ where: { code: 'GAN40K' } });
    expect((await cartOffers().expect(200)).body.nextOffer).toMatchObject({
      code: 'XA100K',
      missingAmount: '80000',
    });

    await t.prisma.voucher.delete({ where: { code: 'XA100K' } });
    expect((await cartOffers().expect(200)).body.nextOffer).toBeNull();
  });

  it('BUG-050: đơn có tổng thanh toán bằng 0 (giảm 100% + phí ship 0đ) trả 422 INVALID_ORDER_TOTAL thay vì 500 CHECK DB', async () => {
    await t.prisma.shippingRate.updateMany({ data: { fee: 0 } });
    await t.prisma.voucher.create({
      data: {
        code: 'FREE100',
        status: VoucherStatus.ACTIVE,
        discountType: DiscountType.PERCENTAGE,
        discountValue: 100,
      },
    });
    const res = await preview({ voucherCode: 'FREE100' }).expect(422);
    expect(res.body.code).toBe('INVALID_ORDER_TOTAL');
  });
});
