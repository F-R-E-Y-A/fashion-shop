import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { codPhoneLockKey } from '../src/modules/checkout/cod-phone.js';
import { hashGuestOrderToken } from '../src/modules/checkout/guest-access.js';
import { SettlementService } from '../src/modules/checkout/settlement.service.js';
import { EmailOutboxService } from '../src/modules/notifications/email-outbox.service.js';
import { hmac, queryString, type VnpParams } from '../src/modules/payments/vnpay-signature.js';
import { createTestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

const secret = 'isolated-test-secret-not-a-merchant-credential';
const merchant = 'TESTONLY';
const guestEmail = 'khach.vang.lai@fixture.test';

interface View {
  id: string;
  orderCode: string;
  status: string;
  totalAmount: string;
  accessToken?: string;
  payments: { reference: string; gateway: string }[];
}

describe('PH-11 mua khong can tai khoan (ADR-236): PostgreSQL + VNPAY gia', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let communeId: string;
  let variantId: string;

  const address = (phone = '0901234567') => ({
    recipientName: 'Khách vãng lai',
    phone,
    administrativeAreaId: communeId,
    detailAddress: '12 Đường Thử',
  });
  async function fillCart(guestToken: string, quantity = 1) {
    await t.http
      .post('/api/cart/items')
      .set('x-guest-token', guestToken)
      .send({ variantId, quantity })
      .expect(201);
  }
  const preview = (guestToken: string, body: Record<string, unknown> = {}) =>
    t.http
      .post('/api/checkout/guest/preview')
      .set('x-guest-token', guestToken)
      .send({ email: guestEmail, address: address(), ...body });
  async function place(
    guestToken: string,
    options: { gateway?: string; phone?: string; email?: string; key?: string } = {},
  ): Promise<View> {
    const body = { email: options.email ?? guestEmail, address: address(options.phone) };
    const quote = await preview(guestToken, body).expect(201);
    const created = await t.http
      .post('/api/checkout/guest/orders')
      .set('x-guest-token', guestToken)
      .send({
        ...body,
        gateway: options.gateway ?? 'COD',
        fingerprint: quote.body.fingerprint,
        idempotencyKey: options.key ?? randomUUID(),
        dataConsent: true,
      })
      .expect(201);
    return created.body;
  }
  const open = (id: string, token?: string) => {
    const request = t.http.get(`/api/guest-orders/${id}`);
    return token ? request.set('x-order-token', token) : request;
  };
  function signed(order: View) {
    const params: VnpParams = {
      vnp_TmnCode: merchant,
      vnp_TxnRef: order.payments[0]!.reference,
      vnp_Amount: String(Number(order.totalAmount) * 100),
      vnp_ResponseCode: '00',
      vnp_TransactionStatus: '00',
      vnp_TransactionNo: '123456789',
    };
    return { ...params, vnp_SecureHash: hmac(secret, queryString(params)) };
  }
  async function lookupCode(email = guestEmail) {
    await t.app.get(EmailOutboxService).tick();
    return t.mail.lastCodeSentTo(email);
  }

  beforeAll(async () => {
    t = await createTestApp({
      config: {
        VNPAY_TMN_CODE: merchant,
        VNPAY_HASH_SECRET: secret,
        COD_MAX_PENDING_ORDERS: 1,
      },
    });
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
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 10 } });
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-07.1/AC23 khach dat COD khong can tai khoan: don khong userId, ma truy cap chi luu ban bam', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const order = await place(cart);

    expect(order.status).toBe('PENDING_CONFIRMATION');
    expect(order.accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = await t.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { guestOrder: { include: { tokens: true } } },
    });
    expect(row.userId).toBeNull();
    expect(row.customerEmail).toBe(guestEmail);
    expect(row.guestOrder).toMatchObject({ guestToken: cart, marketingOptIn: false });
    expect(row.guestOrder!.dataConsentAt).toBeInstanceOf(Date);
    expect(row.guestOrder!.tokens).toHaveLength(1);
    expect(row.guestOrder!.tokens[0]).toMatchObject({
      tokenHash: hashGuestOrderToken(order.accessToken!),
      expiresAt: null,
    });
    expect(JSON.stringify(row.guestOrder)).not.toContain(order.accessToken!);

    const viewed = await open(order.id, order.accessToken).expect(200);
    expect(viewed.body).toMatchObject({ id: order.id, orderCode: order.orderCode });
    expect(viewed.body.accessToken).toBeUndefined();

    // Email xac nhan cung transaction tao don; link tra cuu, khong mang ma truy cap.
    await t.app.get(EmailOutboxService).tick();
    const mail = t.mail.sent.find((message) => message.to === guestEmail)!;
    expect(mail.text).toContain(`/tra-cuu-don?don=${order.orderCode}`);
    expect(mail.text).not.toContain(order.accessToken!);
  });

  it('UC-07.1/AC23 thieu o dong y xu ly du lieu thi 400; ma giam gia chi cho thanh vien', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const quote = await preview(cart).expect(201);
    await t.http
      .post('/api/checkout/guest/orders')
      .set('x-guest-token', cart)
      .send({
        email: guestEmail,
        address: address(),
        gateway: 'COD',
        fingerprint: quote.body.fingerprint,
        idempotencyKey: randomUUID(),
      })
      .expect(400);
    const voucher = await preview(cart, { voucherCode: 'GIAM10' }).expect(422);
    expect(voucher.body.code).toBe('DISCOUNT_INVALID');
    await t.http
      .post('/api/checkout/guest/preview')
      .send({ email: guestEmail, address: address() })
      .expect(400);
  });

  it('UC-07.3/AC12 ma cua don A khong mo duoc don B; sai ma, thieu ma, ma sai dang deu 404', async () => {
    const cartA = randomUUID();
    const cartB = randomUUID();
    await fillCart(cartA);
    await fillCart(cartB);
    const a = await place(cartA, { gateway: 'VNPAY' });
    const b = await place(cartB, { gateway: 'VNPAY', phone: '0912345678' });

    await open(b.id, a.accessToken).expect(404);
    await open(b.id).expect(404);
    await open(b.id, 'x'.repeat(43)).expect(404);
    await open(b.id, 'not-a-token').expect(404);
    await t.http
      .post(`/api/guest-orders/${b.id}/cancel`)
      .set('x-order-token', a.accessToken!)
      .expect(404);
    await t.http
      .get(`/api/guest-orders/by-payment/${b.payments[0]!.reference}`)
      .set('x-order-token', a.accessToken!)
      .expect(404);
    await t.http
      .get(`/api/guest-orders/by-payment/${b.payments[0]!.reference}`)
      .set('x-order-token', b.accessToken!)
      .expect(200);
  });

  it('UC-07.1/AC24 gui lai cung khoa idempotency tra lai dung don voi ma truy cap moi', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const key = randomUUID();
    const first = await place(cart, { key });
    const again = await place(cart, { key });
    expect(again.id).toBe(first.id);
    expect(again.accessToken).not.toBe(first.accessToken);
    await open(first.id, first.accessToken).expect(200);
    await open(first.id, again.accessToken).expect(200);
  });

  it('UC-08.2/AC12 IPN VNPAY chot don khach va tru mon da mua khoi gio khach', async () => {
    const cart = randomUUID();
    await fillCart(cart, 2);
    const order = await place(cart, { gateway: 'VNPAY' });
    expect(order.status).toBe('PENDING_PAYMENT');

    const ipn = await t.http.get('/api/payments/vnpay/ipn').query(signed(order)).expect(200);
    expect(ipn.body.RspCode).toBe('00');
    expect((await open(order.id, order.accessToken).expect(200)).body.status).toBe('CONFIRMED');
    const items = await t.prisma.cartItem.findMany({ where: { cart: { guestToken: cart } } });
    expect(items).toHaveLength(0);
  });

  it('UC-08.2/AC13 don khach qua han thanh toan bi vong quet huy, nha hang', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const order = await place(cart, { gateway: 'VNPAY' });
    const past = new Date(Date.now() - 1000);
    await t.prisma.order.update({ where: { id: order.id }, data: { paymentDueAt: past } });
    await t.prisma.inventoryReservation.updateMany({
      where: { orderId: order.id },
      data: { expiresAt: past, createdAt: new Date(past.getTime() - 15 * 60_000) },
    });

    await t.app.get(SettlementService).tick();

    const row = await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe('CANCELLED');
    const item = await t.prisma.cartItem.findFirstOrThrow({
      where: { cart: { guestToken: cart } },
    });
    expect(item.isSelected).toBe(true);
  });

  it('UC-07.4/AC9 khach tu huy don COD bang ma truy cap', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const order = await place(cart);
    const cancelled = await t.http
      .post(`/api/guest-orders/${order.id}/cancel`)
      .set('x-order-token', order.accessToken!)
      .expect(201);
    expect(cancelled.body.status).toBe('CANCELLED');
    const history = await t.prisma.orderStatusHistory.findFirstOrThrow({
      where: { orderId: order.id, status: 'CANCELLED' },
    });
    expect(history.actorUserId).toBeNull();
  });

  it('UC-07.1/AC25 chong bom COD theo SDT ap cho khach vang lai', async () => {
    const first = randomUUID();
    await fillCart(first);
    await place(first, { phone: '0987654321' });

    const second = randomUUID();
    await fillCart(second);
    const quote = await preview(second, {
      email: 'nguoi.khac@fixture.test',
      address: address('0987654321'),
    }).expect(201);
    const cod = quote.body.gateways.find((gateway: { code: string }) => gateway.code === 'COD');
    expect(cod.configured).toBe(false);
    expect(cod.unavailableReason).toContain('Số điện thoại nhận hàng này');
  });

  it('UC-07.1/AC27 ADR-236: hai khach vang lai cung SDT dat COD dong thoi thi chi mot don duoc tao', async () => {
    const phone = '0911222333';
    const carts = [randomUUID(), randomUUID()];
    for (const cart of carts) await fillCart(cart);
    const body = (n: number) => ({ email: `dong-thoi-${n}@fixture.test`, address: address(phone) });
    // Ca hai bao gia (lan luot) khi chua co don nao, nen deu thay COD dung duoc (tran 1 don COD cho).
    const quotes: { body: { fingerprint: string } }[] = [];
    for (const [n, cart] of carts.entries()) quotes.push(await preview(cart, body(n)).expect(201));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const holding = new Promise<void>((resolve) => (locked = resolve));
    const holder = t.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${codPhoneLockKey(phone)}, 0))`;
        locked();
        await held;
      },
      { timeout: 20_000 },
    );
    await holding;
    const responses = Promise.all(
      carts.map((cart, n) =>
        t.http
          .post('/api/checkout/guest/orders')
          .set('x-guest-token', cart)
          .send({
            ...body(n),
            gateway: 'COD',
            fingerprint: quotes[n]!.body.fingerprint,
            idempotencyKey: randomUUID(),
            dataConsent: true,
          }),
      ),
    );
    for (let waited = 0; ; waited += 50) {
      const [{ waiting }] = await t.prisma.$queryRaw<{ waiting: number }[]>`
        SELECT count(*)::int AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`;
      if (waiting >= 2) break;
      if (waited > 10_000) throw new Error(`chi ${waiting} request cho khoa SDT`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    release();
    await holder;
    const statuses = (await responses).map((response) => response.status).sort();
    expect(statuses).toEqual([201, 409]);
    const blocked = (await responses).find((response) => response.status === 409)!;
    expect(blocked.body.code).toBe('COD_UNAVAILABLE');
    expect(await t.prisma.order.count({ where: { status: 'PENDING_CONFIRMATION' } })).toBe(1);
  });

  it('UC-07.3/AC13 tra cuu: ma don + email -> OTP qua email -> ma truy cap 60 phut; sai 5 lan bi khoa', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const order = await place(cart);
    // Email xac nhan don da nam trong hang doi: gui truoc de chi dem email OTP.
    await t.app.get(EmailOutboxService).tick();
    t.mail.sent.length = 0;

    const unknown = await t.http
      .post('/api/order-lookup/request')
      .send({ orderCode: 'FR261221AAAAAAAA', email: guestEmail })
      .expect(202);
    const accepted = await t.http
      .post('/api/order-lookup/request')
      .send({ orderCode: order.orderCode.toLowerCase(), email: guestEmail.toUpperCase() })
      .expect(202);
    expect(accepted.body).toEqual(unknown.body);
    const code = await lookupCode();
    expect(code).toMatch(/^\d{6}$/);
    expect(t.mail.sent).toHaveLength(1);

    const wrong = code === '000000' ? '111111' : '000000';
    const verify = (value: string) =>
      t.http
        .post('/api/order-lookup/verify')
        .send({ orderCode: order.orderCode, email: guestEmail, code: value });
    for (let attempt = 1; attempt < 5; attempt++)
      expect((await verify(wrong).expect(422)).body.code).toBe('LOOKUP_CODE_INVALID');
    expect((await verify(wrong).expect(422)).body.code).toBe('LOOKUP_CODE_INVALID');
    // Het luot, ma het han hay cap ma don + email khong co that deu tra y het nhau: khong lo don co that.
    const locked = (await verify(code!).expect(422)).body;
    const absent = (
      await t.http
        .post('/api/order-lookup/verify')
        .send({ orderCode: 'FR261221AAAAAAAA', email: guestEmail, code: wrong })
        .expect(422)
    ).body;
    expect(locked).toMatchObject({ code: 'LOOKUP_CODE_INVALID', message: absent.message });
    expect(absent.code).toBe('LOOKUP_CODE_INVALID');
    await t.prisma.otpCode.updateMany({
      where: { email: guestEmail, purpose: 'ORDER_LOOKUP' },
      data: { attemptCount: 0, expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await verify(code!).expect(422)).body).toMatchObject({
      code: absent.code,
      message: absent.message,
    });

    // Qua 60 giay moi gui lai duoc ma moi.
    await t.prisma.otpCode.updateMany({
      where: { email: guestEmail, purpose: 'ORDER_LOOKUP' },
      data: { createdAt: new Date(Date.now() - 2 * 60_000) },
    });
    await t.http
      .post('/api/order-lookup/request')
      .send({ orderCode: order.orderCode, email: guestEmail })
      .expect(202);
    const fresh = await lookupCode();
    expect(fresh).not.toBe(code);
    const granted = await verify(fresh!).expect(201);
    expect(granted.body).toMatchObject({ orderId: order.id });
    const expiresIn = new Date(granted.body.expiresAt).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(59 * 60_000);
    expect(expiresIn).toBeLessThanOrEqual(60 * 60_000);
    await open(order.id, granted.body.accessToken).expect(200);

    await t.prisma.guestOrderToken.updateMany({
      where: { tokenHash: hashGuestOrderToken(granted.body.accessToken) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await open(order.id, granted.body.accessToken).expect(404);
  });

  it('UC-07.3/AC14 gan don khach vao tai khoan chi khi email da xac minh', async () => {
    const cart = randomUUID();
    await fillCart(cart);
    const order = await place(cart);
    const login = async (verified: boolean) => {
      const user = await t.prisma.user.create({
        data: {
          email: verified ? guestEmail.toUpperCase() : 'chua.xac.minh@fixture.test',
          passwordHash: 'not-used',
          status: 'ACTIVE',
          emailVerifiedAt: verified ? new Date() : null,
        },
      });
      const token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: 0 });
      return { user, auth: { Authorization: `Bearer ${token}` } };
    };

    const stranger = await login(false);
    const denied = await t.http.post('/api/orders/claim').set(stranger.auth).expect(403);
    expect(denied.body.code).toBe('EMAIL_NOT_VERIFIED');

    const owner = await login(true);
    const claimed = await t.http.post('/api/orders/claim').set(owner.auth).expect(200);
    expect(claimed.body).toEqual({ claimed: 1, orderIds: [order.id] });
    expect((await t.http.post('/api/orders/claim').set(owner.auth).expect(200)).body.claimed).toBe(
      0,
    );
    await t.http.get(`/api/orders/${order.id}`).set(owner.auth).expect(200);
    await open(order.id, order.accessToken).expect(404);
    const row = await t.prisma.guestOrder.findUniqueOrThrow({ where: { orderId: order.id } });
    expect(row.claimedAt).toBeInstanceOf(Date);
  });
});
