import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';

import { ConfigService } from '@nestjs/config';
import { Decimal } from 'decimal.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Env } from '../src/infra/config/env.js';
import { CheckoutService } from '../src/modules/checkout/index.js';
import {
  hmac,
  pipeString,
  refundResponseFields,
  type VnpParams,
} from '../src/modules/payments/vnpay-signature.js';
import { RefundAccountService } from '../src/modules/returns/refund-account.service.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { FakeImageStorage } from './helpers/fake-image-storage.js';
import { type Actor, type ReviewWorld, setupReviewWorld } from './helpers/review-flow.js';
import { membersUseGuestFreeShipThreshold } from './helpers/settings.js';

const DAY_MS = 86_400_000;
const secret = 'isolated-test-secret-not-a-merchant-credential';
const merchant = 'TESTONLY';
const account = {
  bankName: '970436',
  consent: true,
  accountNumber: '0123 4567 89',
  accountHolder: 'NGUYEN THI MINH ANH',
};

describe('UC-14.1, UC-14.2 tra hang va hoan tien (PostgreSQL + cong VNPAY gia)', () => {
  const storage = new FakeImageStorage();
  let t: TestApp;
  let w: ReviewWorld;
  let server: Server;
  let gateway: 'ok' | 'drop' = 'ok';
  let receiptNo = 15123456;
  /** So lan cong gia nhan lenh hoan: bang chung tien ra khoi cong may lan. */
  let refundCalls = 0;

  const submit = (actor: Actor, orderId: string, body: Record<string, unknown>) =>
    t.http.post(`/api/orders/${orderId}/returns`).set(actor.auth).send(body);
  const admin = (path: string, body: Record<string, unknown> = {}) =>
    t.http.post(`/api/admin/returns/${path}`).set(w.admin.auth).send(body);
  const onHand = async (orderItemId: string) => {
    const { productVariantId } = await t.prisma.orderItem.findUniqueOrThrow({
      where: { id: orderItemId },
    });
    return (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId } }))
      .quantityOnHand;
  };
  const photo = async (actor: Actor) => {
    const ticket = await t.http
      .post('/api/uploads/tickets')
      .set(actor.auth)
      .send({ purpose: 'return' })
      .expect(200);
    storage.put(ticket.body.key as string, {});
    return ticket.body.key as string;
  };
  /** Doi moc giao cua don ve qua khu: lich su DELIVERED la nguon cua han 15 ngay. */
  const deliveredDaysAgo = (orderId: string, days: number) =>
    t.prisma.orderStatusHistory.updateMany({
      where: { orderId, status: 'DELIVERED' },
      data: { createdAt: new Date(Date.now() - days * DAY_MS) },
    });
  /** Don COD da giao, khach gui tra 1 mon ly do co khong vua, ADMIN duyet. */
  const approvedCodReturn = async (quantity = 1) => {
    const placed = await w.deliveredItem(quantity);
    const created = await submit(w.buyer, placed.orderId, {
      items: [{ orderItemId: placed.orderItemId, quantity }],
      reasonCode: 'SIZE_MISMATCH',
      refundAccount: account,
    }).expect(201);
    await admin(`${created.body.id}/approve`, { note: 'Gửi hàng về kho Q1.' }).expect(200);
    return { ...placed, returnId: created.body.id as string };
  };

  /** Yeu cau tra 1 mon cua don VNPAY, da duyet va da nhan hang: san sang hoan tien. */
  const receivedVnpayReturn = async () => {
    await w.deliveredItem();
    const order = await deliveredVnpayOrder();
    const created = await submit(w.buyer, order.orderId, {
      items: [{ orderItemId: order.orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
    }).expect(201);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    return { ...order, returnId: created.body.id as string };
  };
  /**
   * Giu khoa don bang chinh withOrder cua app cho toi khi goi ham tra ve. Request gui trong luc do
   * xep hang sau khoa theo thu tu den, nen test chon duoc thao tac nao chay truoc, thao tac nao chen
   * vao giua hai transaction cua thao tac kia (Promise.all tran khong ep duoc thu tu nay).
   */
  const holdOrder = async (orderId: string) => {
    let release!: () => void;
    let held!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const locked = new Promise<void>((done) => (held = done));
    const closed = t.app.get(CheckoutService).withOrder(orderId, w.buyer.id, async () => {
      held();
      await gate;
    });
    await locked;
    return async () => {
      release();
      await closed;
    };
  };
  /** Cho toi khi du `count` ket noi dang cho khoa trong DB test: request da thuc su xep hang. */
  const queued = async (count: number) => {
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const [row] = await t.prisma.$queryRaw<{ waiting: bigint }[]>`
        SELECT count(*) AS waiting FROM pg_locks
        WHERE NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
      if (Number(row!.waiting) >= count) return;
      await new Promise((done) => setTimeout(done, 25));
    }
    throw new Error(`Khong du ${count} request cho khoa don.`);
  };
  /**
   * Chan moi lenh GHI vao so cong (payment_transactions) cho toi khi goi ham tra ve; lenh DOC van
   * chay. Hai request song song vi vay cung qua buoc kiem tra trung roi moi cung ghi: dung thu tu
   * xau nhat cua hai transaction READ COMMITTED.
   */
  const holdLedgerWrites = async () => {
    let release!: () => void;
    let held!: () => void;
    const gate = new Promise<void>((done) => (release = done));
    const locked = new Promise<void>((done) => (held = done));
    const closed = t.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`LOCK TABLE payment_transactions IN SHARE MODE`;
        held();
        await gate;
      },
      { timeout: 15_000 },
    );
    await locked;
    return async () => {
      release();
      await closed;
    };
  };
  const refundedAmounts = async (paymentId: string) =>
    (
      await t.prisma.paymentTransaction.findMany({
        where: { paymentId, externalTransactionId: { startsWith: 'REFUND:' } },
      })
    ).map((row) => (row.payload as { refundedAmount: string }).refundedAmount);

  /** Don VNPAY that qua API, danh dau da thu tien roi giao xong qua duong ADMIN. */
  const deliveredVnpayOrder = async () => {
    const { productVariantId } = await t.prisma.orderItem.findFirstOrThrow({
      where: { order: { userId: w.buyer.id } },
    });
    const addressId = (await t.prisma.address.findFirstOrThrow({ where: { userId: w.buyer.id } }))
      .id;
    await t.http
      .post('/api/cart/items')
      .set(w.buyer.auth)
      .send({ variantId: productVariantId, quantity: 2 })
      .expect(201);
    const quote = await t.http
      .post('/api/checkout/preview')
      .set(w.buyer.auth)
      .send({ addressId })
      .expect(201);
    const order = await t.http
      .post('/api/checkout/orders')
      .set(w.buyer.auth)
      .send({ addressId, fingerprint: quote.body.fingerprint, idempotencyKey: randomUUID() })
      .expect(201);
    const paymentId = order.body.payments[0].id as string;
    await t.prisma.payment.update({ where: { id: paymentId }, data: { status: 'SUCCEEDED' } });
    await t.prisma.paymentTransaction.create({
      data: {
        paymentId,
        gateway: 'VNPAY',
        externalTransactionId: String(receiptNo++),
        status: 'PROCESSED',
        payload: {},
      },
    });
    await t.prisma.order.update({ where: { id: order.body.id }, data: { status: 'CONFIRMED' } });
    const adminOrder = (path: string) =>
      t.http.post(`/api/admin/orders/${order.body.id}/${path}`).set(w.admin.auth).send({});
    await adminOrder('start-processing').expect(201);
    await adminOrder('delivered').expect(201);
    const orderItemId = (
      await t.prisma.orderItem.findFirstOrThrow({ where: { orderId: order.body.id } })
    ).id;
    return { orderId: order.body.id as string, orderItemId, paymentId };
  };

  beforeAll(async () => {
    server = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += String(chunk);
      const request = JSON.parse(body) as VnpParams;
      if (gateway === 'drop') {
        req.socket.destroy();
        return;
      }
      refundCalls += 1;
      const reply: VnpParams = {
        vnp_ResponseId: randomUUID().replaceAll('-', ''),
        vnp_Command: 'refund',
        vnp_ResponseCode: '00',
        vnp_Message: 'Refund success',
        vnp_TmnCode: merchant,
        vnp_TxnRef: request.vnp_TxnRef!,
        vnp_Amount: request.vnp_Amount!,
        vnp_BankCode: 'NCB',
        vnp_PayDate: request.vnp_CreateDate!,
        vnp_TransactionNo: request.vnp_TransactionNo ?? '',
        vnp_TransactionType: request.vnp_TransactionType!,
        vnp_TransactionStatus: '05',
        vnp_OrderInfo: request.vnp_OrderInfo!,
      };
      reply.vnp_SecureHash = hmac(secret, pipeString(reply, refundResponseFields));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(reply));
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const port = (server.address() as { port: number }).port;
    t = await createTestApp({
      imageStorage: storage,
      config: {
        REFUND_ACCOUNT_KEY: randomBytes(32).toString('base64'),
        VNPAY_TMN_CODE: merchant,
        VNPAY_HASH_SECRET: secret,
        VNPAY_REFUND_URL: `http://127.0.0.1:${port}/refund`,
      } as Partial<Env>,
    });
  });
  beforeEach(async () => {
    gateway = 'ok';
    refundCalls = 0;
    storage.reset();
    w = await setupReviewWorld(t);
    await membersUseGuestFreeShipThreshold(t.prisma);
  });
  afterAll(async () => {
    await t?.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  it('UC-14.1/AC1, AC7 don COD: thieu tai khoan 400; du thi 201 REQUESTED, khach khong doc lai so tai khoan', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const stock = await onHand(orderItemId);
    const eligibility = await t.http
      .get(`/api/orders/${orderId}/returns/eligibility`)
      .set(w.buyer.auth)
      .expect(200);
    expect(eligibility.headers['cache-control']).toBe('no-store');
    expect(eligibility.body).toMatchObject({
      eligible: true,
      blocker: null,
      refundMethod: 'BANK_TRANSFER',
      windowDays: 15,
      items: [{ orderItemId, quantity: 1 }],
    });

    const line = { items: [{ orderItemId, quantity: 1 }], reasonCode: 'SIZE_MISMATCH' };
    const missing = await submit(w.buyer, orderId, line).expect(400);
    expect(missing.body.code).toBe('REFUND_ACCOUNT_REQUIRED');

    const created = await submit(w.buyer, orderId, { ...line, refundAccount: account }).expect(201);
    expect(created.body).toMatchObject({
      status: 'REQUESTED',
      orderId,
      reasonCode: 'SIZE_MISMATCH',
      refundAmount: '200000.00',
      refundShipping: '0.00',
      refundMethod: 'BANK_TRANSFER',
      shopPaysReturnShipping: false,
      hasRefundAccount: true,
      canCancel: true,
    });
    const mine = await t.http.get('/api/returns').set(w.buyer.auth).expect(200);
    expect(JSON.stringify(created.body) + JSON.stringify(mine.body)).not.toContain('0123456789');
    const stored = await t.prisma.return.findUniqueOrThrow({ where: { id: created.body.id } });
    expect(stored.refundAccountNumber).toBeNull();
    expect(
      await t.prisma.refund.findFirstOrThrow({ where: { returnId: created.body.id } }),
    ).toMatchObject({
      accountLast4: '6789',
      channel: 'BANK_TRANSFER',
      consentAt: expect.any(Date),
    });
    expect(await onHand(orderItemId)).toBe(stock);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'DELIVERED',
    );
  });

  it('UC-14.1/AC2 dung 15 ngay van gui duoc; qua han thi 409 va trang don khong mo nut', async () => {
    const first = await w.deliveredItem();
    await deliveredDaysAgo(first.orderId, 15);
    // Moc 15 ngay tinh tu lich su; vai mili giay chay test van nam trong han.
    await t.prisma.orderStatusHistory.updateMany({
      where: { orderId: first.orderId, status: 'DELIVERED' },
      data: { createdAt: new Date(Date.now() - 15 * DAY_MS + 60_000) },
    });
    await submit(w.buyer, first.orderId, {
      items: [{ orderItemId: first.orderItemId, quantity: 1 }],
      reasonCode: 'CHANGED_MIND',
      refundAccount: account,
    }).expect(201);

    const late = await w.deliveredItem();
    await deliveredDaysAgo(late.orderId, 16);
    const closed = await submit(w.buyer, late.orderId, {
      items: [{ orderItemId: late.orderItemId, quantity: 1 }],
      reasonCode: 'CHANGED_MIND',
      refundAccount: account,
    }).expect(409);
    expect(closed.body.code).toBe('RETURN_WINDOW_CLOSED');
    const eligibility = await t.http
      .get(`/api/orders/${late.orderId}/returns/eligibility`)
      .set(w.buyer.auth)
      .expect(200);
    expect(eligibility.body).toMatchObject({ eligible: false, blocker: 'WINDOW_CLOSED' });
  });

  it('UC-14.1/AC3 don chua giao: 409; don cua khach khac: 404', async () => {
    const placed = await w.placeOrder();
    const body = {
      items: [{ orderItemId: placed.orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
      refundAccount: account,
    };
    expect((await submit(w.buyer, placed.orderId, body).expect(409)).body.code).toBe(
      'RETURN_NOT_ALLOWED',
    );
    await w.markDelivered(placed.orderId);
    await submit(w.other, placed.orderId, body).expect(404);
    expect(await t.prisma.return.count()).toBe(0);
  });

  it('UC-14.1/AC4, UC-14.2/AC2 yeu cau thu hai 409; tu choi khong ly do 400, co ly do thi khach thay va gui lai duoc', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const body = {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'NOT_AS_EXPECTED',
      refundAccount: account,
    };
    const first = await submit(w.buyer, orderId, body).expect(201);
    expect((await submit(w.buyer, orderId, body).expect(409)).body.code).toBe('RETURN_EXISTS');

    await admin(`${first.body.id}/reject`, {}).expect(400);
    await admin(`${first.body.id}/reject`, { note: '   ' }).expect(400);
    const rejected = await admin(`${first.body.id}/reject`, {
      note: 'Sản phẩm đã qua sử dụng, không đủ điều kiện.',
    }).expect(200);
    expect(rejected.body).toMatchObject({ status: 'REJECTED', refundAccount: null });
    const seen = await t.http.get(`/api/returns/${first.body.id}`).set(w.buyer.auth).expect(200);
    expect(seen.body.decisionNote).toBe('Sản phẩm đã qua sử dụng, không đủ điều kiện.');

    await submit(w.buyer, orderId, body).expect(201);
  });

  it('UC-14.1/AC5 tra nhieu hon so da mua, mon khong thuoc don, mot mon hai dong: 400', async () => {
    const { orderId, orderItemId } = await w.deliveredItem(2);
    const other = await w.deliveredItem();
    const send = (items: unknown[]) =>
      submit(w.buyer, orderId, { items, reasonCode: 'SIZE_MISMATCH', refundAccount: account });
    expect((await send([{ orderItemId, quantity: 3 }]).expect(400)).body.code).toBe(
      'INVALID_RETURN_ITEMS',
    );
    await send([{ orderItemId: other.orderItemId, quantity: 1 }]).expect(400);
    await send([
      { orderItemId, quantity: 1 },
      { orderItemId, quantity: 1 },
    ]).expect(400);
    await send([{ orderItemId, quantity: 0 }]).expect(400);
    await send([]).expect(400);
    expect(await t.prisma.return.count()).toBe(0);
  });

  it('UC-14.1/AC6 loi/hu khong anh: 400; co 1 anh thi 201, shop chiu phi gui tra; anh nguoi khac 422', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const body = {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'DEFECTIVE',
      refundAccount: account,
    };
    expect((await submit(w.buyer, orderId, body).expect(400)).body.code).toBe(
      'RETURN_PHOTO_REQUIRED',
    );
    const foreign = await photo(w.other);
    await submit(w.buyer, orderId, { ...body, mediaKeys: [foreign] }).expect(422);

    const key = await photo(w.buyer);
    const created = await submit(w.buyer, orderId, { ...body, mediaKeys: [key] }).expect(201);
    expect(created.body).toMatchObject({
      shopPaysReturnShipping: true,
      media: [{ url: `https://cdn.test/${key}.jpg` }],
    });
    expect(await t.prisma.mediaUpload.count({ where: { storageKey: key } })).toBe(0);
  });

  it('UC-14.1/AC8 khach huy khi REQUESTED; da duyet thi 409; khach khac khong xem duoc', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const body = {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
      refundAccount: account,
    };
    const first = await submit(w.buyer, orderId, body).expect(201);
    await t.http.get(`/api/returns/${first.body.id}`).set(w.other.auth).expect(404);
    const cancelled = await t.http
      .post(`/api/returns/${first.body.id}/cancel`)
      .set(w.buyer.auth)
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', hasRefundAccount: false });

    const second = await submit(w.buyer, orderId, body).expect(201);
    await admin(`${second.body.id}/approve`).expect(200);
    const late = await t.http
      .post(`/api/returns/${second.body.id}/cancel`)
      .set(w.buyer.auth)
      .expect(409);
    expect(late.body.code).toBe('RETURN_STATE_CHANGED');
  });

  it('BUG-066 khach huy yeu cau co anh: anh vao hang xoa (DISCARDED), yeu cau khong con tro toi anh', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const key = await photo(w.buyer);
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'DEFECTIVE',
      refundAccount: account,
      mediaKeys: [key],
    }).expect(201);
    expect(await t.prisma.mediaUpload.count({ where: { storageKey: key } })).toBe(0);

    const cancelled = await t.http
      .post(`/api/returns/${created.body.id}/cancel`)
      .set(w.buyer.auth)
      .expect(200);
    expect(
      await t.prisma.mediaUpload.findMany({
        where: { storageKey: key },
        select: { storageKey: true, status: true },
      }),
    ).toEqual([{ storageKey: key, status: 'DISCARDED' }]);
    expect(cancelled.body).toMatchObject({ status: 'CANCELLED', media: [] });
  });

  it('BUG-064 orderItemId viet hoa van tao duoc yeu cau tra; hai dong cung mon khac hoa thuong la trung', async () => {
    const { orderId, orderItemId } = await w.deliveredItem(2);
    const send = (items: unknown[]) =>
      submit(w.buyer, orderId, { items, reasonCode: 'SIZE_MISMATCH', refundAccount: account });
    const created = await send([{ orderItemId: orderItemId.toUpperCase(), quantity: 1 }]);
    expect({ status: created.status, message: created.body.message }).toEqual({
      status: 201,
      message: undefined,
    });
    expect(created.body.items).toMatchObject([{ orderItemId, quantity: 1 }]);
    // Kiem trung dong chay truoc kiem RETURN_EXISTS nen van thay duoc tren cung don.
    const twice = await send([
      { orderItemId, quantity: 1 },
      { orderItemId: orderItemId.toUpperCase(), quantity: 1 },
    ]).expect(400);
    expect(twice.body.message).toBe('Mỗi món chỉ chọn một lần.');
  });

  it('BUG-064 ADMIN thao tac qua id yeu cau viet hoa: hoan qua cong van dung mot dong refunds khoa return:<id>', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId } = await deliveredVnpayOrder();
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
    }).expect(201);
    const id = created.body.id as string;
    const upper = id.toUpperCase();
    await admin(`${upper}/approve`).expect(200);
    await admin(`${upper}/receive`).expect(200);
    const done = await admin(`${upper}/refund`).expect(200);
    expect(done.body).toMatchObject({ id, status: 'COMPLETED', refund: { status: 'SUCCEEDED' } });
    expect(
      (await t.prisma.refund.findMany({ where: { returnId: id } })).map(
        (row) => row.idempotencyKey,
      ),
    ).toEqual([`return:${id}`]);
  });

  it('BUG-065 lenh hoan trang don con treo: khach khong gui duoc yeu cau tra (409 REFUND_PENDING); chot lenh xong thi gui duoc', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    gateway = 'drop';
    await t.http
      .post(`/api/admin/payments/${paymentId}/refund`)
      .set(w.admin.auth)
      .send({ amount: '50000' })
      .expect(503);
    gateway = 'ok';

    const eligibility = await t.http
      .get(`/api/orders/${orderId}/returns/eligibility`)
      .set(w.buyer.auth)
      .expect(200);
    expect(eligibility.body).toMatchObject({ eligible: false, blocker: 'REFUND_PENDING' });
    const body = { items: [{ orderItemId, quantity: 1 }], reasonCode: 'SIZE_MISMATCH' };
    const blocked = await submit(w.buyer, orderId, body);
    expect({ status: blocked.status, code: blocked.body.code }).toEqual({
      status: 409,
      code: 'REFUND_PENDING',
    });
    expect(await t.prisma.return.count({ where: { orderId } })).toBe(0);

    await t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(w.admin.auth)
      .send({ outcome: 'FAILED', note: 'Merchant portal không có giao dịch hoàn.' })
      .expect(201);
    await submit(w.buyer, orderId, body).expect(201);
  });

  it('UC-14.3/AC16 hoàn COD bằng voucher riêng bằng số hoàn và phát đúng một lần', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const row = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
      channel: 'VOUCHER',
    }).expect(201);
    const id = row.body.id;
    await admin(id + '/approve').expect(200);
    await admin(id + '/receive').expect(200);
    const done = await admin(id + '/refund').expect(200);
    expect(done.body.refundMethod).toBe('VOUCHER');
    const voucher = await t.prisma.voucher.findUniqueOrThrow({
      where: { code: done.body.voucherCode },
    });
    expect(voucher.discountValue.toFixed(2)).toBe(done.body.refundAmount);
    expect(voucher.usageLimit).toBe(1);
    const service = t.app.get(CheckoutService).promotions;
    await t.prisma.voucher.create({
      data: {
        code: 'HT-SHOP',
        status: 'ACTIVE',
        discountType: 'FIXED_AMOUNT',
        discountValue: '10000',
      },
    });
    const publicCodes = (await service.getAvailableVouchers()).map((row) => row.code);
    expect(publicCodes).toContain('HT-SHOP');
    expect(publicCodes).not.toContain(voucher.code);
    // Bao gia gio (L11) khong lo hay tu ap ma hoan tien cua nguoi khac; chu don van thay ma cua minh.
    const cart = { subtotal: '500000', items: [] };
    const offered = async (userId: string) =>
      (await service.quoteCartOffers(cart, userId)).offers.map((offer) => offer.voucher.code);
    expect(await offered(w.admin.id)).not.toContain(voucher.code);
    expect(await offered(w.buyer.id)).toContain(voucher.code);
    const typed = await service.quoteCartOffers(cart, w.admin.id, voucher.code);
    expect(typed.requestedVoucher?.eligible).toBe(false);
    await expect(service.validateVoucher(voucher.code, '500000', w.admin.id)).rejects.toThrow();
    expect((await service.validateVoucher(voucher.code, '500000', w.buyer.id)).code).toBe(
      voucher.code,
    );
    const usage = { orderId, voucherId: voucher.id, discountAmount: done.body.refundAmount };
    await expect(service.recordVoucherUsage({ ...usage, userId: w.admin.id })).rejects.toThrow();
    await service.recordVoucherUsage({ ...usage, userId: w.buyer.id });
    await expect(service.recordVoucherUsage({ ...usage, userId: w.buyer.id })).rejects.toThrow();
    await admin(id + '/refund').expect(409);
  });

  it('UC-14.2/AC1, AC3, AC4, AC6, UC-15.1/AC4, UC-15.1/AC5 duyệt COD có thông báo, nhận hàng song song chỉ cộng kho một lần, hoàn tay xoá tài khoản', async () => {
    const { orderId, orderItemId, returnId } = await approvedCodReturn(2);
    const approved = await t.http
      .get(`/api/admin/returns/${returnId}`)
      .set(w.admin.auth)
      .expect(200);
    expect(approved.body).toMatchObject({
      status: 'APPROVED',
      decisionNote: 'Gửi hàng về kho Q1.',
      customerEmail: w.buyer.email,
      refundAccount: { accountNumber: '••••6789' },
      paymentGateway: 'COD',
    });
    const adminInbox = await t.http
      .get('/api/admin/notifications?type=RETURN_REQUESTED')
      .set(w.admin.auth)
      .expect(200);
    expect(adminInbox.body).toMatchObject({
      total: 1,
      items: [{ link: `/admin/returns/${returnId}` }],
    });
    const customerInbox = await t.http
      .get('/api/notifications?type=RETURN_APPROVED')
      .set(w.buyer.auth)
      .expect(200);
    expect(customerInbox.body).toMatchObject({
      total: 1,
      items: [{ link: `/tai-khoan/tra-hang/${returnId}` }],
    });
    const stock = await onHand(orderItemId);

    const [a, b] = await Promise.all([admin(`${returnId}/receive`), admin(`${returnId}/receive`)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await onHand(orderItemId)).toBe(stock + 2);
    expect(await t.prisma.stockMovement.count({ where: { orderId, movementType: 'RETURN' } })).toBe(
      1,
    );

    expect((await admin(`${returnId}/refund`).expect(400)).body.code).toBe(
      'TRANSFER_REFERENCE_REQUIRED',
    );
    const accountPath = '/api/admin/returns/refunds/' + approved.body.refundId + '/account';
    await t.http.post(accountPath).set(w.buyer.auth).expect(403);
    const revealed = await t.http.post(accountPath).set(w.admin.auth).expect(200);
    expect(revealed.body.accountNumber).toBe('0123456789');
    expect(revealed.body.qrUrl).toContain('970436-0123456789');
    expect(
      await t.prisma.auditLog.count({
        where: { entityId: approved.body.refundId, action: 'VIEW_REFUND_ACCOUNT' },
      }),
    ).toBe(1);
    const done = await admin(`${returnId}/refund`, {
      transferReference: 'FT26318ABC',
      receiptKey: await photo(w.admin),
    }).expect(200);
    expect(done.body).toMatchObject({
      status: 'COMPLETED',
      refundAccount: null,
      refund: { status: 'SUCCEEDED', amount: '400000.00', reference: 'REFUND:MANUAL:FT26318ABC' },
    });
    const stored = await t.prisma.return.findUniqueOrThrow({ where: { id: returnId } });
    expect([stored.refundBankName, stored.refundAccountNumber, stored.refundAccountHolder]).toEqual(
      [null, null, null],
    );
    const order = await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    // Tra ca don vi co khong vua: hoan tien hang, khong hoan phi giao nen don con mot phan.
    expect(order.status).toBe('PARTIALLY_REFUNDED');
    const ledger = await t.prisma.paymentTransaction.findFirstOrThrow({
      where: { externalTransactionId: 'REFUND:MANUAL:FT26318ABC' },
    });
    expect(ledger).toMatchObject({ gateway: 'COD', status: 'PROCESSED' });
    expect((ledger.payload as { refundedAmount: string }).refundedAmount).toBe('400000.00');
    const where = { id: approved.body.refundId as string };
    const accountBeforePurge = await t.prisma.refund.update({
      where,
      data: { eraseAfter: new Date(0) },
    });
    expect(accountBeforePurge.accountCipher).toBeTruthy();
    await t.app.get(RefundAccountService).purge();
    expect(await t.prisma.refund.findUniqueOrThrow({ where })).toMatchObject({
      accountCipher: null,
      accountIv: null,
      accountTag: null,
      accountLast4: null,
      bankBin: null,
      accountHolder: null,
      transferReference: 'FT26318ABC',
    });

    await admin(`${returnId}/refund`, {
      transferReference: 'FT26318ABD',
      receiptKey: await photo(w.admin),
    }).expect(409);
  });

  it('UC-14.2/AC14 sau khi giao admin doi gia, doi ten, ngung ban: tra hang van theo don gia va ban chup luc mua', async () => {
    const { orderId, orderItemId } = await w.deliveredItem(2);
    const line = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
    const product = await t.prisma.product.findUniqueOrThrow({ where: { id: w.productId } });
    const variant = await t.prisma.productVariant.findUniqueOrThrow({
      where: { id: line.productVariantId },
    });
    const adminPatch = (path: string, body: Record<string, unknown>) =>
      t.http
        .patch(`/api/admin/products/${w.productId}/${path}`)
        .set(w.admin.auth)
        .send(body)
        .expect(200);
    await adminPatch(`variants/${variant.id}`, {
      listPrice: '999000',
      salePrice: null,
      expectedUpdatedAt: variant.updatedAt.toISOString(),
    });
    await adminPatch('content', {
      name: 'Tên mới sau khi giao',
      description: product.description,
      material: product.material,
      careInstructions: product.careInstructions,
      expectedVersion: product.contentVersion,
    });
    await adminPatch('status', { adminDisabled: true, expectedVersion: product.statusVersion });
    await t.http.get(`/api/products/${w.productSlug}`).expect(404);
    const live = await t.prisma.productVariant.findUniqueOrThrow({
      where: { id: variant.id },
      select: { listPrice: true, product: { select: { name: true, isActive: true } } },
    });
    expect([live.listPrice.toFixed(2), live.product.name, live.product.isActive]).toEqual([
      '999000.00',
      'Tên mới sau khi giao',
      false,
    ]);
    const stock = await onHand(orderItemId);

    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 2 }],
      reasonCode: 'SIZE_MISMATCH',
      refundAccount: account,
    }).expect(201);
    const snapshot = line.productSnapshot as { name: string };
    expect(snapshot.name).not.toBe('Tên mới sau khi giao');
    expect(created.body).toMatchObject({
      refundAmount: '400000.00',
      items: [
        {
          orderItemId,
          name: snapshot.name,
          unitPrice: '200000.00',
          quantity: 2,
          refundAmount: '400000.00',
        },
      ],
    });
    await admin(`${created.body.id}/approve`, { note: 'Nhận lại hàng.' }).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    // Bien the da ngung ban van duoc cong kho tra.
    expect(await onHand(orderItemId)).toBe(stock + 2);
    const done = await admin(`${created.body.id}/refund`, {
      transferReference: 'FT26326XYZ',
      receiptKey: await photo(w.admin),
    }).expect(200);
    expect(done.body.refund).toMatchObject({ status: 'SUCCEEDED', amount: '400000.00' });
    expect(await t.prisma.orderItem.findUniqueOrThrow({ where: { id: orderItemId } })).toEqual(
      line,
    );
  });

  it('BUG-055 don 3 x 100.000 giam 10.000: tra ca don hoan dung 290.000, yeu cau COMPLETED', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const bought = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
    const variants = await t.prisma.productVariant.findMany({
      where: { id: { not: bought.productVariantId } },
      orderBy: { id: 'asc' },
      take: 2,
      select: { id: true },
    });
    await t.prisma.inventory.createMany({
      data: variants.map(({ id }) => ({ productVariantId: id, quantityOnHand: 5 })),
    });
    await t.prisma.orderItem.update({
      where: { id: orderItemId },
      data: { quantity: 1, unitPrice: '100000' },
    });
    await t.prisma.orderItem.createMany({
      data: variants.map(({ id }) => ({
        orderId,
        productVariantId: id,
        quantity: 1,
        unitPrice: '100000',
        productSnapshot: {},
      })),
    });
    await t.prisma.order.update({
      where: { id: orderId },
      data: {
        subtotalAmount: '300000',
        discountAmount: '10000',
        shippingFeeAmount: '0',
        totalAmount: '290000',
      },
    });
    await t.prisma.payment.update({ where: { id: paymentId }, data: { amount: '290000' } });
    const items = await t.prisma.orderItem.findMany({ where: { orderId } });

    const created = await submit(w.buyer, orderId, {
      items: items.map((item) => ({ orderItemId: item.id, quantity: 1 })),
      reasonCode: 'SIZE_MISMATCH',
    }).expect(201);
    expect(created.body.refundAmount).toBe('290000.00');
    expect(
      created.body.items.map((item: { refundAmount: string }) => item.refundAmount).sort(),
    ).toEqual(['96666.00', '96667.00', '96667.00']);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    const done = await admin(`${created.body.id}/refund`).expect(200);
    expect(done.body.status).toBe('COMPLETED');
    expect(await refundedAmounts(paymentId)).toEqual(['290000.00']);
  });

  /** Don 3 mon x 100.000 voi giam gia va phi giao cho truoc (review #220: giam gan het tien hang). */
  const threeShirtOrder = async (discount: string, shipping: string) => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const bought = await t.prisma.orderItem.findUniqueOrThrow({ where: { id: orderItemId } });
    const variants = await t.prisma.productVariant.findMany({
      where: { id: { not: bought.productVariantId } },
      orderBy: { id: 'asc' },
      take: 2,
      select: { id: true },
    });
    await t.prisma.orderItem.update({
      where: { id: orderItemId },
      data: { quantity: 1, unitPrice: '100000' },
    });
    await t.prisma.orderItem.createMany({
      data: variants.map(({ id }) => ({
        orderId,
        productVariantId: id,
        quantity: 1,
        unitPrice: '100000',
        productSnapshot: {},
      })),
    });
    const total = new Decimal(300000).minus(discount).plus(shipping).toFixed(2);
    await t.prisma.order.update({
      where: { id: orderId },
      data: {
        subtotalAmount: '300000',
        discountAmount: discount,
        shippingFeeAmount: shipping,
        totalAmount: total,
      },
    });
    await t.prisma.payment.update({ where: { id: paymentId }, data: { amount: total } });
    const items = await t.prisma.orderItem.findMany({ where: { orderId } });
    return { orderId, items: items.map((item) => ({ orderItemId: item.id, quantity: 1 })) };
  };

  it('review #220 giam 299.998 tren 300.000: mon ra 0 dong khong ghi refund_items, khong 500', async () => {
    const { orderId, items } = await threeShirtOrder('299998', '30000');
    const created = await submit(w.buyer, orderId, { items, reasonCode: 'SIZE_MISMATCH' }).expect(
      201,
    );
    expect(created.body.refundAmount).toBe('2.00');
    expect(
      created.body.items.map((item: { refundAmount: string }) => item.refundAmount).sort(),
    ).toEqual(['0.00', '1.00', '1.00']);
    const rows = await t.prisma.refundItem.findMany({
      where: { refund: { returnId: created.body.id } },
    });
    expect(rows.map((row) => row.amount.toFixed(2))).toEqual(['1.00', '1.00']);
  });

  it('review #220 giam toan bo tien hang, ly do khong phai loi shop: 422 NOTHING_TO_REFUND', async () => {
    const { orderId, items } = await threeShirtOrder('300000', '30000');
    const refused = await submit(w.buyer, orderId, { items, reasonCode: 'SIZE_MISMATCH' }).expect(
      422,
    );
    expect(refused.body.code).toBe('NOTHING_TO_REFUND');
    expect(await t.prisma.return.count({ where: { orderId } })).toBe(0);
  });

  it('BUG-056 don nguoi khac, don chua giao, khoa anh khong co phieu: tu choi ma khong hoi kho anh', async () => {
    const placed = await w.placeOrder();
    const body = (key: string) => ({
      items: [{ orderItemId: placed.orderItemId, quantity: 1 }],
      reasonCode: 'DEFECTIVE',
      refundAccount: account,
      mediaKeys: [key],
    });
    const mine = await photo(w.buyer);
    const foreign = await photo(w.other);
    const inspect = vi.spyOn(storage, 'inspect');
    try {
      await submit(w.other, placed.orderId, body(foreign)).expect(404);
      await submit(w.buyer, placed.orderId, body(mine)).expect(409);
      await w.markDelivered(placed.orderId);
      const forged = await submit(
        w.buyer,
        placed.orderId,
        body(`freya/returns/${w.buyer.id}/khong-co-phieu`),
      ).expect(422);
      expect(forged.body.code).toBe('INVALID_MEDIA');
      expect(inspect).not.toHaveBeenCalled();
      await submit(w.buyer, placed.orderId, body(mine)).expect(201);
      expect(inspect).toHaveBeenCalledTimes(1);
    } finally {
      inspect.mockRestore();
    }
  });

  it('UC-14.2/AC7 sai thu tu: nhan hang khi chua duyet, hoan khi chua nhan: 409, kho va tien khong doi', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
      refundAccount: account,
    }).expect(201);
    const stock = await onHand(orderItemId);
    await admin(`${created.body.id}/receive`).expect(409);
    await admin(`${created.body.id}/refund`, {
      transferReference: 'FT0001',
      receiptKey: await photo(w.admin),
    }).expect(409);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/refund`, {
      transferReference: 'FT0001',
      receiptKey: await photo(w.admin),
    }).expect(409);
    expect(await onHand(orderItemId)).toBe(stock);
    expect(await t.prisma.refund.count({ where: { status: 'SUCCEEDED' } })).toBe(0);
  });

  it('UC-14.2/AC8 khach goi API quan tri tra hang: 403', async () => {
    const { returnId } = await approvedCodReturn();
    await t.http.get('/api/admin/returns').set(w.buyer.auth).expect(403);
    await t.http.post(`/api/admin/returns/${returnId}/receive`).set(w.buyer.auth).expect(403);
    const queue = await t.http
      .get('/api/admin/returns?status=APPROVED')
      .set(w.admin.auth)
      .expect(200);
    expect(queue.body).toMatchObject({ total: 1, items: [{ id: returnId }] });
  });

  it('UC-14.2/AC5 don VNPAY: hoan qua cong dung tien mon tra, don PARTIALLY_REFUNDED, yeu cau COMPLETED', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const eligibility = await t.http
      .get(`/api/orders/${orderId}/returns/eligibility`)
      .set(w.buyer.auth)
      .expect(200);
    expect(eligibility.body.refundMethod).toBe('GATEWAY');
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'NOT_AS_EXPECTED',
    }).expect(201);
    expect(created.body.hasRefundAccount).toBe(false);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);

    const done = await admin(`${created.body.id}/refund`).expect(200);
    expect(done.body).toMatchObject({
      status: 'COMPLETED',
      refund: { status: 'SUCCEEDED', amount: '200000.00' },
    });
    expect(done.body.refund.reference).toMatch(/^REFUND:/);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'PARTIALLY_REFUNDED',
    );
    const refunded = await t.prisma.paymentTransaction.findMany({
      where: { paymentId, externalTransactionId: { startsWith: 'REFUND:' } },
    });
    expect(refunded).toHaveLength(1);
    expect((refunded[0]!.payload as { refundedAmount: string }).refundedAmount).toBe('200000.00');
  });

  it('UC-14.2/AC15 don tung thu thua: tien hoan mon tra di ra tu luot con giu tien, khong tu luot da hoan het', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    // Luot thu thua da hoan het (ADR-165) van SUCCEEDED va moi hon luot dang giu tien.
    const holding = await t.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const spent = await t.prisma.payment.create({
      data: {
        orderId,
        method: holding.method,
        status: 'SUCCEEDED',
        amount: holding.amount,
        gateway: 'VNPAY',
        reference: `SURPLUS-${randomUUID().slice(0, 8)}`,
        createdAt: new Date(holding.createdAt.getTime() + 60_000),
      },
    });
    await t.prisma.paymentTransaction.create({
      data: {
        paymentId: spent.id,
        gateway: 'VNPAY',
        externalTransactionId: 'REFUND:MANUAL:FT26112204',
        status: 'PROCESSED',
        payload: { refundedAmount: holding.amount.toFixed(2), manual: true },
      },
    });
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'NOT_AS_EXPECTED',
    }).expect(201);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    const done = await admin(`${created.body.id}/refund`).expect(200);
    expect(done.body).toMatchObject({
      status: 'COMPLETED',
      refund: { status: 'SUCCEEDED', amount: '200000.00' },
    });
    const refunds = (id: string) =>
      t.prisma.paymentTransaction.count({
        where: { paymentId: id, externalTransactionId: { startsWith: 'REFUND:' } },
      });
    expect(await refunds(paymentId)).toBe(1);
    expect(await refunds(spent.id)).toBe(1);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'PARTIALLY_REFUNDED',
    );
  });

  it('UC-14.2/E3 cong mat ket noi: giu RECEIVED; chot FAILED o trang don roi bam lai thi hoan bang lenh moi', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 2 }],
      reasonCode: 'CHANGED_MIND',
    }).expect(201);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);

    gateway = 'drop';
    await admin(`${created.body.id}/refund`).expect(503);
    const pending = await t.http
      .get(`/api/admin/returns/${created.body.id}`)
      .set(w.admin.auth)
      .expect(200);
    expect(pending.body).toMatchObject({ status: 'RECEIVED', refund: { status: 'PROCESSING' } });
    expect((await admin(`${created.body.id}/refund`).expect(409)).body.code).toBe('REFUND_PENDING');

    await t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(w.admin.auth)
      .send({ outcome: 'FAILED', note: 'Merchant portal không có giao dịch hoàn.' })
      .expect(201);
    gateway = 'ok';
    const done = await admin(`${created.body.id}/refund`).expect(200);
    expect(done.body).toMatchObject({ status: 'COMPLETED', refund: { status: 'SUCCEEDED' } });
    expect(await t.prisma.refund.count()).toBe(1);
    expect(
      await t.prisma.paymentTransaction.count({
        where: { paymentId, externalTransactionId: { startsWith: 'REFUND:' } },
      }),
    ).toBe(1);
  });

  it('UC-14.2/E3 lenh treo duoc chot SUCCEEDED o trang don: yeu cau tra tu dong COMPLETED', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'SIZE_MISMATCH',
    }).expect(201);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    gateway = 'drop';
    await admin(`${created.body.id}/refund`).expect(503);

    await t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(w.admin.auth)
      .send({ outcome: 'SUCCEEDED', note: 'Merchant portal báo đã hoàn.' })
      .expect(201);
    const seen = await t.http.get(`/api/returns/${created.body.id}`).set(w.buyer.auth).expect(200);
    expect(seen.body.status).toBe('COMPLETED');
    const refund = await t.prisma.refund.findFirstOrThrow({ where: { returnId: created.body.id } });
    expect(refund.status).toBe('SUCCEEDED');
    expect(refund.externalRefundId).toMatch(/^REFUND:MANUAL:/);
  });

  it('UC-14.2/E3 ADR-111 cong treo: chot FAILED roi nhap ma chuyen khoan, yeu cau COMPLETED, mot dong refunds', async () => {
    await w.deliveredItem();
    const { orderId, orderItemId, paymentId } = await deliveredVnpayOrder();
    const created = await submit(w.buyer, orderId, {
      items: [{ orderItemId, quantity: 1 }],
      reasonCode: 'NOT_AS_EXPECTED',
      mediaKeys: [await photo(w.buyer)],
    }).expect(201);
    await admin(`${created.body.id}/approve`).expect(200);
    await admin(`${created.body.id}/receive`).expect(200);
    gateway = 'drop';
    await admin(`${created.body.id}/refund`).expect(503);
    await admin(`${created.body.id}/refund`, {
      transferReference: 'FT26112003',
      receiptKey: await photo(w.admin),
    }).expect(409);
    await t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(w.admin.auth)
      .send({ outcome: 'FAILED', note: 'Merchant portal không có giao dịch hoàn.' })
      .expect(201);
    const done = await admin(`${created.body.id}/refund`, {
      transferReference: 'FT26112003',
      receiptKey: await photo(w.admin),
    }).expect(200);
    expect(done.body).toMatchObject({ status: 'COMPLETED', refund: { status: 'SUCCEEDED' } });
    const rows = await t.prisma.refund.findMany({ where: { returnId: created.body.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.externalRefundId).toBe('REFUND:MANUAL:FT26112003');
  });

  it('UC-14.2/AC9 hoan qua cong va nhap ma chuyen khoan cung luc tren mot yeu cau: tien ra dung mot lan', async () => {
    const { orderId, paymentId, returnId } = await receivedVnpayReturn();

    const release = await holdOrder(orderId);
    const viaGateway = admin(`${returnId}/refund`).then((response) => response);
    await queued(1);
    const viaTransfer = admin(`${returnId}/refund`, {
      transferReference: 'FT26112101',
      receiptKey: await photo(w.admin),
    }).then((response) => response);
    await queued(2);
    await release();
    const [gatewayReply, transferReply] = await Promise.all([viaGateway, viaTransfer]);

    expect({
      gateway: gatewayReply.status,
      transfer: transferReply.status,
      transferCode: transferReply.body.code,
      gatewayCalls: refundCalls,
      refunded: await refundedAmounts(paymentId),
    }).toEqual({
      gateway: 200,
      transfer: 409,
      transferCode: 'REFUND_PENDING',
      gatewayCalls: 1,
      refunded: ['200000.00'],
    });
    expect(gatewayReply.body).toMatchObject({
      status: 'COMPLETED',
      refund: { status: 'SUCCEEDED', amount: '200000.00' },
    });
    expect(await t.prisma.refund.count({ where: { returnId } })).toBe(1);
  });

  it('UC-14.2/AC10 hai lan bam hoan qua cong cung luc: cong nhan mot lenh, yeu cau COMPLETED, bam nua khong hoan them', async () => {
    const { orderId, paymentId, returnId } = await receivedVnpayReturn();

    const release = await holdOrder(orderId);
    const first = admin(`${returnId}/refund`).then((response) => response);
    await queued(1);
    const second = admin(`${returnId}/refund`).then((response) => response);
    await queued(2);
    await release();
    const [firstReply, secondReply] = await Promise.all([first, second]);
    const again = await admin(`${returnId}/refund`);

    expect({
      first: firstReply.status,
      second: secondReply.status,
      secondCode: secondReply.body.code,
      again: again.status,
      gatewayCalls: refundCalls,
      refunded: await refundedAmounts(paymentId),
      returnStatus: (await t.prisma.return.findUniqueOrThrow({ where: { id: returnId } })).status,
    }).toEqual({
      first: 200,
      second: 409,
      secondCode: 'REFUND_PENDING',
      again: 409,
      gatewayCalls: 1,
      refunded: ['200000.00'],
      returnStatus: 'COMPLETED',
    });
  });

  it('UC-14.2/AC11 ma chuyen khoan da ghi cho don COD khong ghi lai duoc cho don VNPAY', async () => {
    const cod = await approvedCodReturn();
    await admin(`${cod.returnId}/receive`).expect(200);
    await admin(`${cod.returnId}/refund`, {
      transferReference: 'FT26112201',
      receiptKey: await photo(w.admin),
    }).expect(200);
    const vnpay = await receivedVnpayReturn();

    const reused = await admin(`${vnpay.returnId}/refund`, {
      transferReference: 'FT26112201',
      receiptKey: await photo(w.admin),
    });
    expect({
      status: reused.status,
      message: reused.body.message,
      refunded: await refundedAmounts(vnpay.paymentId),
      returnStatus: (await t.prisma.return.findUniqueOrThrow({ where: { id: vnpay.returnId } }))
        .status,
    }).toEqual({
      status: 409,
      message: 'Mã giao dịch này đã được ghi cho một lần hoàn khác.',
      refunded: [],
      returnStatus: 'RECEIVED',
    });

    const fresh = await admin(`${vnpay.returnId}/refund`, {
      transferReference: 'FT26112202',
      receiptKey: await photo(w.admin),
    }).expect(200);
    expect(fresh.body).toMatchObject({
      status: 'COMPLETED',
      refund: { status: 'SUCCEEDED', reference: 'REFUND:MANUAL:FT26112202' },
    });
  });

  it('UC-14.2/AC11 hai ADMIN nhap cung mot ma chuyen khoan cho hai don khac cong cung luc: chi mot lan duoc ghi', async () => {
    const cod = await approvedCodReturn();
    await admin(`${cod.returnId}/receive`).expect(200);
    const vnpay = await receivedVnpayReturn();
    // Hai don cung chu da xep hang san sau khoa gio cua chu (withOrder). Doi chu don VNPAY de hai lan
    // hoan chay song song that, nhu don cua hai khach khac nhau.
    await t.prisma.order.update({ where: { id: vnpay.orderId }, data: { userId: w.other.id } });

    const release = await holdLedgerWrites();
    const first = admin(`${cod.returnId}/refund`, {
      transferReference: 'FT26112203',
      receiptKey: await photo(w.admin),
    }).then((response) => response);
    const second = admin(`${vnpay.returnId}/refund`, {
      transferReference: 'FT26112203',
      receiptKey: await photo(w.admin),
    }).then((response) => response);
    await queued(2);
    await release();
    const replies = await Promise.all([first, second]);

    expect({
      statuses: replies.map((reply) => reply.status).sort(),
      ledgerRows: await t.prisma.paymentTransaction.count({
        where: { externalTransactionId: 'REFUND:MANUAL:FT26112203' },
      }),
      completed: await t.prisma.return.count({
        where: { id: { in: [cod.returnId, vnpay.returnId] }, status: 'COMPLETED' },
      }),
    }).toEqual({ statuses: [200, 409], ledgerRows: 1, completed: 1 });
  });

  it('UC-14.2/AC12 con lenh hoan cho cong: chi tiet va danh sach bao refundPending du moi truong da chuyen sang hoan tay; chot FAILED thi het', async () => {
    const { paymentId, returnId } = await receivedVnpayReturn();
    const detail = async () =>
      (await t.http.get(`/api/admin/returns/${returnId}`).set(w.admin.auth).expect(200)).body;
    expect(await detail()).toMatchObject({ refundMethod: 'GATEWAY', refundPending: false });

    gateway = 'drop';
    await admin(`${returnId}/refund`).expect(503);
    // Moi truong tat hoan VNPAY qua cong SAU khi lenh da gui (staging doi REFUND_GATEWAYS luc con lenh
    // treo): man hinh chuyen sang "chuyen khoan" trong khi cong van co the tra tien.
    const config = t.app.get(ConfigService);
    const original = config.get.bind(config) as (key: string, ...rest: unknown[]) => unknown;
    const manualOnly = vi
      .spyOn(config, 'get')
      .mockImplementation(((key: string, ...rest: unknown[]) =>
        key === 'REFUND_GATEWAYS' ? 'none' : original(key, ...rest)) as typeof config.get);
    try {
      expect(await detail()).toMatchObject({
        status: 'RECEIVED',
        refundMethod: 'BANK_TRANSFER',
        refundPending: true,
        refund: { status: 'PROCESSING' },
      });
      const listed = await t.http
        .get('/api/admin/returns?status=RECEIVED')
        .set(w.admin.auth)
        .expect(200);
      expect(
        (listed.body.items as { id: string; refundPending: boolean }[]).find(
          (row) => row.id === returnId,
        ),
      ).toMatchObject({ refundPending: true });
      expect(
        (
          await admin(`${returnId}/refund`, {
            transferReference: 'FT26112204',
            receiptKey: await photo(w.admin),
          }).expect(409)
        ).body.code,
      ).toBe('REFUND_PENDING');

      await t.http
        .post(`/api/admin/payments/${paymentId}/refund/resolve`)
        .set(w.admin.auth)
        .send({ outcome: 'FAILED', note: 'Merchant portal không có giao dịch hoàn.' })
        .expect(201);
      expect(await detail()).toMatchObject({ refundMethod: 'BANK_TRANSFER', refundPending: false });
      const done = await admin(`${returnId}/refund`, {
        transferReference: 'FT26112204',
        receiptKey: await photo(w.admin),
      }).expect(200);
      expect(done.body).toMatchObject({
        status: 'COMPLETED',
        refundPending: false,
        refund: { status: 'SUCCEEDED', reference: 'REFUND:MANUAL:FT26112204' },
      });
    } finally {
      manualOnly.mockRestore();
    }
  });

  it('UC-14.2/AC13 don con yeu cau tra chua dong: trang don khong hoan (qua cong hay chuyen khoan) 409 RETURN_OPEN; hoan o trang tra hang van dong yeu cau', async () => {
    const { paymentId, returnId } = await receivedVnpayReturn();
    const orderPageRefund = (body: Record<string, unknown> = {}) =>
      t.http.post(`/api/admin/payments/${paymentId}/refund`).set(w.admin.auth).send(body);
    const calls = refundCalls;
    expect((await orderPageRefund().expect(409)).body.code).toBe('RETURN_OPEN');
    expect(refundCalls).toBe(calls);

    const config = t.app.get(ConfigService);
    const original = config.get.bind(config) as (key: string, ...rest: unknown[]) => unknown;
    const manualOnly = vi
      .spyOn(config, 'get')
      .mockImplementation(((key: string, ...rest: unknown[]) =>
        key === 'REFUND_GATEWAYS' ? 'none' : original(key, ...rest)) as typeof config.get);
    try {
      // Review PR #158: hoan tay o trang don lam don REFUNDED ma yeu cau tra ket o RECEIVED.
      expect(
        (await orderPageRefund({ transferReference: 'FT26112205' }).expect(409)).body.code,
      ).toBe('RETURN_OPEN');
      expect(await refundedAmounts(paymentId)).toEqual([]);
      const done = await admin(`${returnId}/refund`, {
        transferReference: 'FT26112205',
        receiptKey: await photo(w.admin),
      }).expect(200);
      expect(done.body).toMatchObject({
        status: 'COMPLETED',
        refund: { status: 'SUCCEEDED', reference: 'REFUND:MANUAL:FT26112205' },
      });
    } finally {
      manualOnly.mockRestore();
    }
  });
});
