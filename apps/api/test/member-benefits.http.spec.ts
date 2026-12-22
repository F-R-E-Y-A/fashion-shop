import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { EmailOutboxService } from '../src/modules/notifications/email-outbox.service.js';
import { DiscountType, VoucherStatus } from '../src/modules/promotions/promotions.types.js';
import { createTestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

const WELCOME = 'CHAOMUNG50';

describe('PH-11 quyen loi thanh vien (ADR-238): PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let communeId: string;
  let variantId: string;

  async function member(email: string, phone = '0901234567') {
    const user = await t.prisma.user.create({
      data: { email, passwordHash: 'not-used', status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    const addressId = (
      await t.prisma.address.create({
        data: {
          userId: user.id,
          administrativeAreaId: communeId,
          recipientName: 'Thành viên',
          phone,
          detailAddress: '12 Đường Thử',
          isDefault: true,
        },
      })
    ).id;
    const token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: 0 });
    const auth = { Authorization: `Bearer ${token}` };
    const fill = (quantity: number) =>
      t.http.post('/api/cart/items').set(auth).send({ variantId, quantity }).expect(201);
    const preview = (body: Record<string, unknown> = {}) =>
      t.http
        .post('/api/checkout/preview')
        .set(auth)
        .send({ addressId, ...body });
    const order = async (body: Record<string, unknown> = {}) => {
      const quote = await preview(body);
      expect(quote.status, JSON.stringify(quote.body)).toBe(201);
      const created = await t.http
        .post('/api/checkout/orders')
        .set(auth)
        .send({
          addressId,
          gateway: 'COD',
          fingerprint: quote.body.fingerprint,
          idempotencyKey: randomUUID(),
          ...body,
        });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      return created;
    };
    return { user, auth, fill, preview, order };
  }

  const guestPreview = async (quantity: number) => {
    const guestToken = randomUUID();
    await t.http
      .post('/api/cart/items')
      .set('x-guest-token', guestToken)
      .send({ variantId, quantity })
      .expect(201);
    return t.http
      .post('/api/checkout/guest/preview')
      .set('x-guest-token', guestToken)
      .send({
        email: 'khach@fixture.test',
        address: {
          recipientName: 'Khách',
          phone: '0909999999',
          administrativeAreaId: communeId,
          detailAddress: '12 Đường Thử',
        },
      });
  };

  async function welcomeVoucher() {
    return t.prisma.voucher.create({
      data: {
        code: WELCOME,
        status: VoucherStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: '50000',
        minOrderAmount: '300000',
        perUserLimit: 1,
        isWelcome: true,
      },
    });
  }

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
    t.mail.sent.length = 0;
    const province = await t.prisma.administrativeArea.create({
      data: { code: 'T01', name: 'Tỉnh thử', level: 'PROVINCE' },
    });
    communeId = (
      await t.prisma.administrativeArea.create({
        data: { code: 'T0101', name: 'Phường thử', level: 'COMMUNE', parentId: province.id },
      })
    ).id;
    await seedShipping(t.prisma);
    variantId = (await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    await t.prisma.productVariant.update({
      where: { id: variantId },
      data: { listPrice: '200000', salePrice: null },
    });
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 50 } });
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-07.1/AC26 don 400.000d: thanh vien duoc freeship (nguong 350.000d), khach van tra phi', async () => {
    const buyer = await member('thanh.vien@fixture.test');
    await buyer.fill(2);
    const memberQuote = (await buyer.preview().expect(201)).body;
    expect(memberQuote).toMatchObject({
      subtotalAmount: '400000.00',
      shippingFeeAmount: '0.00',
      freeShippingThreshold: 350000,
      memberFreeShippingThreshold: 350000,
    });

    const guestResponse = await guestPreview(2);
    expect(guestResponse.status, JSON.stringify(guestResponse.body)).toBe(201);
    const guestQuote = guestResponse.body;
    expect(guestQuote).toMatchObject({
      subtotalAmount: '400000.00',
      freeShippingThreshold: 500000,
      memberFreeShippingThreshold: 350000,
    });
    expect(Number(guestQuote.shippingFeeAmount)).toBeGreaterThan(0);

    // Admin ha nguong chung xuong 300.000d: nguong thanh vien keo theo, khong cao hon nguong chung.
    await t.prisma.shopSetting.upsert({
      where: { id: 'default' },
      create: { id: 'default', freeShipThreshold: '300000' },
      update: { freeShipThreshold: '300000' },
    });
    const settings = (await t.http.get('/api/settings/public').expect(200)).body;
    expect(settings).toMatchObject({
      freeShipThreshold: '300000.00',
      memberFreeShipThreshold: '300000.00',
    });
  });

  it('UC-07.2/AC9 ma chao mung: don dau dat bang tai khoan, moi tai khoan va moi SDT mot lan', async () => {
    await welcomeVoucher();
    const first = await member('moi@fixture.test', '0901111111');
    await first.fill(2);
    const placed = await first.order({ voucherCode: WELCOME });
    expect(placed.body.discountAmount).toBe('50000.00');
    const usage = await t.prisma.voucherUsage.findUniqueOrThrow({
      where: { orderId: placed.body.id },
    });
    expect(usage.recipientPhone).toBe('0901111111');

    // Cung tai khoan, don thu hai: het luot.
    await first.fill(2);
    const again = await first.preview({ voucherCode: WELCOME }).expect(422);
    expect(again.body.code).toBe('DISCOUNT_INVALID');

    // Tai khoan khac, cung SDT nhan hang: tu choi.
    const samePhone = await member('cung.sdt@fixture.test', '0901111111');
    await samePhone.fill(2);
    const phoneDenied = await samePhone.preview({ voucherCode: WELCOME }).expect(422);
    expect(phoneDenied.body.message).toContain('Số điện thoại nhận hàng này đã dùng mã chào mừng');

    // Tai khoan da co don dat bang tai khoan: khong con la don dau.
    const returning = await member('cu@fixture.test', '0902222222');
    await returning.fill(2);
    await returning.order();
    await returning.fill(2);
    const notFirst = await returning.preview({ voucherCode: WELCOME }).expect(422);
    expect(notFirst.body.message).toContain('đơn đầu tiên đặt bằng tài khoản');
  });

  it('UC-07.2/AC9 don khach vua gan vao tai khoan khong lam mat ma chao mung', async () => {
    await welcomeVoucher();
    const buyer = await member('vua.tao@fixture.test', '0903333333');
    await buyer.fill(2);
    const guestOrder = await buyer.order();
    // Gia lap don khach da gan (claim) vao tai khoan: co dong guest_orders tro toi don.
    await t.prisma.guestOrder.create({
      data: {
        orderId: guestOrder.body.id,
        guestToken: randomUUID(),
        dataConsentAt: new Date(),
        claimedAt: new Date(),
      },
    });
    await buyer.fill(2);
    const quote = (await buyer.preview({ voucherCode: WELCOME }).expect(201)).body;
    expect(quote.discountAmount).toBe('50000.00');
  });

  it('UC-07.2/AC10 trang quyen loi thay so tien, khong thay ma; ma chi hien o gio cua thanh vien dung duoc', async () => {
    const empty = (await t.http.get('/api/promotions/welcome-offer').expect(200)).body;
    expect(empty).toEqual({ offer: null });

    await welcomeVoucher();
    const offer = (await t.http.get('/api/promotions/welcome-offer').expect(200)).body;
    expect(offer).toEqual({
      offer: {
        discountType: 'FIXED_AMOUNT',
        discountValue: '50000.00',
        maxDiscountAmount: null,
        minOrderAmount: '300000.00',
      },
    });
    expect(JSON.stringify(offer)).not.toContain(WELCOME);

    const listed = (await t.http.get('/api/promotions/vouchers/available').expect(200)).body;
    expect(JSON.stringify(listed)).not.toContain(WELCOME);

    // Gio cua thanh vien moi: ma hien, du dieu kien, de gio tu ap. Thanh vien da co don: khong hien.
    const offersOf = async (buyer: Awaited<ReturnType<typeof member>>) =>
      (await t.http.post('/api/promotions/vouchers/available').set(buyer.auth).send({}).expect(200))
        .body as { offers: { eligible: boolean; voucher: { code: string; isWelcome: boolean } }[] };
    const fresh = await member('xem.ma@fixture.test', '0904444444');
    await fresh.fill(2);
    const freshOffers = await offersOf(fresh);
    expect(freshOffers.offers.find((o) => o.voucher.code === WELCOME)).toMatchObject({
      eligible: true,
      voucher: { isWelcome: true },
    });
    const returning = await member('da.mua@fixture.test', '0905555555');
    await returning.fill(2);
    await returning.order();
    await returning.fill(2);
    expect(JSON.stringify(await offersOf(returning))).not.toContain(WELCOME);
  });

  it('UC-10.2/AC3.7 admin chi doi o ma chao mung: luu that, khong bao thanh cong roi giu gia tri cu', async () => {
    const voucher = await welcomeVoucher();
    const admin = await member('quan.tri@fixture.test', '0906666666');
    expect((await grantAdminRole(t.prisma, 'quan.tri@fixture.test')).outcome).toBe('GRANTED');
    const { ver } = await t.prisma.user
      .findUniqueOrThrow({ where: { id: admin.user.id }, select: { authVersion: true } })
      .then((row) => ({ ver: row.authVersion }));
    const token = await t.app.get(JwtService).signAsync({ sub: admin.user.id, ver });
    const save = async (isWelcome: boolean) => {
      const current = await t.prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
      return t.http
        .patch(`/api/admin/vouchers/${voucher.id}`)
        .set({ Authorization: `Bearer ${token}` })
        .send({ isWelcome, expectedUpdatedAt: current.updatedAt.toISOString() })
        .expect(200);
    };
    const stored = async () =>
      (await t.prisma.voucher.findUniqueOrThrow({ where: { id: voucher.id } })).isWelcome;

    expect((await save(false)).body.isWelcome).toBe(false);
    expect(await stored()).toBe(false);
    expect((await save(true)).body.isWelcome).toBe(true);
    expect(await stored()).toBe(true);
  });

  it('UC-07.2/AC10 xac minh email xong thi nhan email chao mung kem ma, mot lan', async () => {
    await welcomeVoucher();
    const email = 'dang.ky@fixture.test';
    await t.http.post('/api/auth/register').send({ email, password: 'Password123' }).expect(201);
    const code = t.mail.lastCodeSentTo(email);
    expect(code).toBeTruthy();
    await t.http.post('/api/auth/verify-email').send({ email, code }).expect(200);
    await t.app.get(EmailOutboxService).tick();

    const welcome = t.mail.sent.filter((m) => m.to === email && /Chào mừng/.test(m.subject));
    expect(welcome).toHaveLength(1);
    expect(welcome[0]!.text).toContain(WELCOME);
    expect(welcome[0]!.text).toContain('300.000');
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(await t.prisma.notification.count({ where: { userId: user.id, type: 'SYSTEM' } })).toBe(
      1,
    );
  });
});
