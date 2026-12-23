import { randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import type { Env } from '../src/infra/config/env.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { CheckoutService } from '../src/modules/checkout/index.js';
import { InventoryService } from '../src/modules/inventory/index.js';
import {
  hmac,
  pipeString,
  queryString,
  refundResponseFields,
  type VnpParams,
} from '../src/modules/payments/vnpay-signature.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { FakeImageStorage } from './helpers/fake-image-storage.js';

const secret = 'isolated-test-secret-not-a-merchant-credential';
const merchant = 'TESTONLY';
type Mode = 'ok' | 'drop' | 'reject';

describe('PH-11 hoàn tiền: khoá đơn, sổ hoàn và đối soát tay (PostgreSQL + cổng VNPAY giả)', () => {
  const storage = new FakeImageStorage();
  async function proof() {
    const ticket = await t.http
      .post('/api/uploads/tickets')
      .set(as(adminToken))
      .send({ purpose: 'return' })
      .expect(200);
    storage.put(ticket.body.key, {});
    return ticket.body.key as string;
  }
  let t: TestApp;
  let server: Server;
  let token: string;
  let adminToken: string;
  let addressId: string;
  let mode: Mode = 'ok';
  let delayMs = 0;
  let sent: VnpParams[] = [];
  let receiptNo = 14123456;
  const as = (bearer: string) => ({ Authorization: `Bearer ${bearer}` });
  const refund = (paymentId: string, body: { amount?: string; reason?: string } = {}) =>
    t.http.post(`/api/admin/payments/${paymentId}/refund`).set(as(adminToken)).send(body);
  const resolve = (paymentId: string, outcome: 'SUCCEEDED' | 'FAILED') =>
    t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(as(adminToken))
      .send({ outcome, note: 'Đối chiếu merchant portal trong bài kiểm thử.' });
  const intents = (status?: 'RECEIVED' | 'PROCESSED' | 'FAILED') =>
    t.prisma.paymentTransaction.findMany({
      where: { externalTransactionId: { startsWith: 'REFUND-INTENT:' }, status },
    });
  const ledger = () =>
    t.prisma.paymentTransaction.findMany({
      where: { externalTransactionId: { startsWith: 'REFUND:' } },
    });

  /** Dat don VNPAY qua API that roi danh dau da thu tien: refund chi can trang thai sau IPN. */
  async function paidOrder(status: 'CONFIRMED' | 'DELIVERED' = 'CONFIRMED') {
    const quote = (
      await t.http.post('/api/checkout/preview').set(as(token)).send({ addressId }).expect(201)
    ).body;
    const order = (
      await t.http
        .post('/api/checkout/orders')
        .set(as(token))
        .send({ addressId, fingerprint: quote.fingerprint, idempotencyKey: randomUUID() })
        .expect(201)
    ).body as { id: string; payments: { id: string }[] };
    const paymentId = order.payments[0]!.id;
    await t.prisma.payment.update({ where: { id: paymentId }, data: { status: 'SUCCEEDED' } });
    // Receipt settle ghi khi IPN/QueryDR thanh cong: so giao dich cua cong.
    await t.prisma.paymentTransaction.create({
      data: {
        paymentId,
        gateway: 'VNPAY',
        externalTransactionId: String(receiptNo++),
        status: 'PROCESSED',
        payload: {},
      },
    });
    await t.prisma.order.update({ where: { id: order.id }, data: { status } });
    return { orderId: order.id, paymentId };
  }
  const orderStatus = async (id: string) =>
    (await t.prisma.order.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    server = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += String(chunk);
      const request = JSON.parse(body) as VnpParams;
      sent.push(request);
      if (delayMs) await new Promise((done) => setTimeout(done, delayMs));
      if (mode === 'drop') {
        req.socket.destroy();
        return;
      }
      const reply: VnpParams = {
        vnp_ResponseId: randomUUID().replaceAll('-', ''),
        vnp_Command: 'refund',
        vnp_ResponseCode: mode === 'ok' ? '00' : '99',
        vnp_Message: mode === 'ok' ? 'Refund success' : 'Loi khac',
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
    mode = 'ok';
    delayMs = 0;
    sent = [];
    receiptNo = 14123456;
    await resetDatabase(t.prisma);
    const jwt = t.app.get(JwtService);
    const customer = await t.prisma.user.create({
      data: { email: 'refund-buyer@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    token = await jwt.signAsync({ sub: customer.id, ver: 0 });
    const admin = await t.prisma.user.create({
      data: { email: 'refund-admin@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    expect((await grantAdminRole(t.prisma, 'refund-admin@fixture.test')).outcome).toBe('GRANTED');
    adminToken = await jwt.signAsync({ sub: admin.id, ver: 0 });
    const province = await t.prisma.administrativeArea.create({
      data: { code: 'T01', name: 'Tỉnh thử', level: 'PROVINCE' },
    });
    const commune = await t.prisma.administrativeArea.create({
      data: { code: 'T0101', name: 'Phường thử', level: 'COMMUNE', parentId: province.id },
    });
    addressId = (
      await t.prisma.address.create({
        data: {
          userId: customer.id,
          administrativeAreaId: commune.id,
          recipientName: 'Khách thử',
          phone: '0901234567',
          detailAddress: 'Địa chỉ kiểm thử',
          isDefault: true,
        },
      })
    ).id;
    await seedShipping(t.prisma);
    const variantId = (await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } }))
      .id;
    await t.prisma.productVariant.update({
      where: { id: variantId },
      data: { listPrice: '200000', salePrice: null },
    });
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 10 } });
    await t.http
      .post('/api/cart/items')
      .set(as(token))
      .send({ variantId, quantity: 1 })
      .expect(201);
  });
  afterAll(async () => {
    await t?.close();
    await new Promise<void>((done) => server.close(() => done()));
  });

  it('UC-14.3/AC1 admin bấm hoàn hai lần song song: cổng nhận đúng một lệnh, đơn REFUNDED một lần', async () => {
    const { orderId, paymentId } = await paidOrder('DELIVERED');
    delayMs = 300;
    const results = await Promise.all([refund(paymentId), refund(paymentId)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      vnp_Amount: '23000000',
      vnp_TransactionType: '02',
      vnp_TransactionNo: '14123456',
    });
    expect(await orderStatus(orderId)).toBe('REFUNDED');
    expect(await ledger()).toHaveLength(1);
    expect(await intents('RECEIVED')).toHaveLength(0);
  });

  it('UC-14.3/AC2 hoàn một phần hai lần: PARTIALLY_REFUNDED rồi REFUNDED, tổng theo sổ, lần ba 409', async () => {
    const { orderId, paymentId } = await paidOrder('DELIVERED');
    await refund(paymentId, { amount: '230000.01' }).expect(409);
    await refund(paymentId, { amount: '100000', reason: 'Thiếu phụ kiện' }).expect(201);
    expect(sent[0]).toMatchObject({ vnp_Amount: '10000000', vnp_TransactionType: '03' });
    expect(await orderStatus(orderId)).toBe('PARTIALLY_REFUNDED');
    await refund(paymentId).expect(201);
    // Phan con lai sau mot lan hoan mot phan van la hoan mot phan giao dich (03).
    expect(sent[1]).toMatchObject({ vnp_Amount: '13000000', vnp_TransactionType: '03' });
    expect(await orderStatus(orderId)).toBe('REFUNDED');
    const rows = await ledger();
    expect(
      rows.map((row) => (row.payload as { refundedAmount: string }).refundedAmount).sort(),
    ).toEqual(['100000.00', '130000.00']);
    expect((await refund(paymentId).expect(409)).body.message).toContain('trạng thái');
    expect(sent).toHaveLength(2);
  });

  it('UC-14.3/AC3 cổng mất kết nối: giữ lệnh chờ đối soát, chặn lệnh mới; chốt FAILED rồi hoàn lại được', async () => {
    const { orderId, paymentId } = await paidOrder('DELIVERED');
    mode = 'drop';
    expect((await refund(paymentId).expect(503)).body.code).toBe('REFUND_PENDING');
    const [pending] = await intents('RECEIVED');
    expect((pending!.payload as { lastError?: string }).lastError).toBeTruthy();
    mode = 'ok';
    expect((await refund(paymentId).expect(409)).body.code).toBe('REFUND_PENDING');
    expect(sent).toHaveLength(1);
    await resolve(paymentId, 'FAILED').expect(201);
    expect(await intents('FAILED')).toHaveLength(1);
    expect(await orderStatus(orderId)).toBe('DELIVERED');
    await refund(paymentId).expect(201);
    expect(sent).toHaveLength(2);
    expect(await orderStatus(orderId)).toBe('REFUNDED');
  });

  it('UC-14.3/AC4 cổng trả mã lỗi vẫn giữ chờ đối soát; chốt SUCCEEDED ghi sổ mà không gọi cổng lại', async () => {
    const { orderId, paymentId } = await paidOrder('DELIVERED');
    mode = 'reject';
    expect((await refund(paymentId).expect(503)).body.code).toBe('REFUND_PENDING');
    await resolve(paymentId, 'SUCCEEDED').expect(201);
    expect(sent).toHaveLength(1);
    expect(await orderStatus(orderId)).toBe('REFUNDED');
    const [row] = await ledger();
    expect(row!.externalTransactionId).toMatch(/^REFUND:MANUAL:/u);
    expect((row!.payload as { refundedAmount: string }).refundedAmount).toBe('230000.00');
    await resolve(paymentId, 'SUCCEEDED').expect(409);
    await refund(paymentId).expect(409);
  });

  it('UC-14.3/AC5 không chốt được lệnh đang chờ cổng; lệnh treo quá hạn (process sập giữa chừng) thì chốt được', async () => {
    const { orderId, paymentId } = await paidOrder('DELIVERED');
    delayMs = 1500;
    const inFlight = refund(paymentId).then((response) => response);
    while (!(await intents('RECEIVED')).length) await new Promise((done) => setTimeout(done, 50));
    expect((await resolve(paymentId, 'FAILED').expect(409)).body.code).toBe('REFUND_IN_FLIGHT');
    expect((await inFlight).status).toBe(201);
    expect(await orderStatus(orderId)).toBe('REFUNDED');
    expect(await intents('FAILED')).toHaveLength(0);

    const second = await paidOrder('DELIVERED');
    await t.prisma.paymentTransaction.create({
      data: {
        paymentId: second.paymentId,
        gateway: 'VNPAY',
        externalTransactionId: `REFUND-INTENT:${randomUUID()}`,
        status: 'RECEIVED',
        payload: { amount: '230000.00', actor: 'crashed', reason: null, full: true },
        createdAt: new Date(Date.now() - 120_000),
      },
    });
    await resolve(second.paymentId, 'FAILED').expect(201);
  });

  it('UC-14.3/AC6 chỉ ADMIN hoàn và chốt; khách gọi bị 403, không tạo lệnh', async () => {
    const { paymentId } = await paidOrder();
    await t.http
      .post(`/api/admin/payments/${paymentId}/refund`)
      .set(as(token))
      .send({})
      .expect(403);
    await t.http
      .post(`/api/admin/payments/${paymentId}/refund/resolve`)
      .set(as(token))
      .send({ outcome: 'FAILED', note: 'x' })
      .expect(403);
    await resolve(paymentId, 'FAILED').expect(409);
    expect(await intents()).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  describe('ADR-038: khách tự hủy đơn đã trả trước khi shop xử lý', () => {
    /** Don da tra va da chot kho (SALE) nhu sau settlement that. */
    async function soldOrder() {
      const paid = await paidOrder();
      const order = await t.prisma.order.findUniqueOrThrow({
        where: { id: paid.orderId },
        include: { items: true },
      });
      const items = order.items.map((item) => ({
        variantId: item.productVariantId,
        quantity: item.quantity,
      }));
      await t.prisma.$transaction(async (tx) => {
        expect(await t.app.get(InventoryService).commit(order.id, items, tx)).toBe(true);
      });
      return { ...paid, variantId: items[0]!.variantId };
    }
    const stock = async (variantId: string) =>
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand;
    const cancel = (orderId: string) => t.http.post(`/api/orders/${orderId}/cancel`).set(as(token));

    it('UC-07.4/AC4 hủy → hàng về kho một lần, hoàn toàn bộ (02), đơn CANCELLED rồi REFUNDED', async () => {
      const { orderId, variantId } = await soldOrder();
      expect(await stock(variantId)).toBe(9);
      const view = (await t.http.get(`/api/orders/${orderId}`).set(as(token)).expect(200)).body;
      expect(view).toMatchObject({ canCancel: true, cancelRefunds: true, refundedAmount: '0.00' });
      const after = (await cancel(orderId).expect(201)).body;
      expect(after).toMatchObject({
        status: 'REFUNDED',
        refundedAmount: '230000.00',
        refundPending: false,
        canCancel: false,
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ vnp_Amount: '23000000', vnp_TransactionType: '02' });
      expect(await stock(variantId)).toBe(10);
      const history = await t.prisma.orderStatusHistory.findMany({
        where: { orderId },
        orderBy: { createdAt: 'asc' },
      });
      expect(history.map((row) => row.status).slice(-2)).toEqual(['CANCELLED', 'REFUNDED']);
      // Hủy lại không trả kho lần hai, không gọi cổng lần hai.
      await cancel(orderId).expect(409);
      expect(await stock(variantId)).toBe(10);
      expect(sent).toHaveLength(1);
    });

    it('UC-07.4/AC9 khách vãng lai hủy đơn đã trả: cổng hoàn xong thì sổ chốt REFUNDED, lịch sử không gắn tài khoản', async () => {
      const guestToken = randomUUID();
      const { administrativeAreaId } = await t.prisma.address.findUniqueOrThrow({
        where: { id: addressId },
      });
      const { id: variantId } = await t.prisma.productVariant.findFirstOrThrow({
        orderBy: { id: 'asc' },
      });
      await t.http
        .post('/api/cart/items')
        .set('x-guest-token', guestToken)
        .send({ variantId, quantity: 1 })
        .expect(201);
      const body = {
        email: 'khach.vang.lai@fixture.test',
        address: {
          recipientName: 'Khách vãng lai',
          phone: '0912345678',
          administrativeAreaId,
          detailAddress: '12 Đường Thử',
        },
      };
      const quote = (
        await t.http
          .post('/api/checkout/guest/preview')
          .set('x-guest-token', guestToken)
          .send(body)
          .expect(201)
      ).body;
      const order = (
        await t.http
          .post('/api/checkout/guest/orders')
          .set('x-guest-token', guestToken)
          .send({
            ...body,
            gateway: 'VNPAY',
            fingerprint: quote.fingerprint,
            idempotencyKey: randomUUID(),
            dataConsent: true,
          })
          .expect(201)
      ).body as { id: string; accessToken: string; payments: { reference: string }[] };
      const ipn: VnpParams = {
        vnp_TmnCode: merchant,
        vnp_TxnRef: order.payments[0]!.reference,
        vnp_Amount: '23000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: '14999001',
      };
      await t.http
        .get('/api/payments/vnpay/ipn')
        .query({ ...ipn, vnp_SecureHash: hmac(secret, queryString(ipn)) })
        .expect(200);
      expect(await orderStatus(order.id)).toBe('CONFIRMED');

      const after = (
        await t.http
          .post(`/api/guest-orders/${order.id}/cancel`)
          .set('x-order-token', order.accessToken)
          .expect(201)
      ).body;
      expect(sent).toHaveLength(1);
      expect(after).toMatchObject({
        status: 'REFUNDED',
        refundedAmount: '230000.00',
        refundPending: false,
      });
      expect(await intents('RECEIVED')).toHaveLength(0);
      const history = await t.prisma.orderStatusHistory.findMany({
        where: { orderId: order.id, status: { in: ['CANCELLED', 'REFUNDED'] } },
      });
      expect(history).toHaveLength(2);
      expect(history.every((row) => row.actorUserId === null)).toBe(true);
    });

    it('UC-07.4/AC5 cổng từ chối: đơn vẫn hủy, lệnh hoàn chờ đối soát và hiện ở tab cần xử lý của admin', async () => {
      const { orderId, paymentId } = await soldOrder();
      mode = 'reject';
      const after = (await cancel(orderId).expect(201)).body;
      expect(after).toMatchObject({ status: 'CANCELLED', refundPending: true, canCancel: false });
      const page = (
        await t.http.get('/api/admin/orders?attention=true').set(as(adminToken)).expect(200)
      ).body;
      expect(page.items.map((row: { id: string }) => row.id)).toContain(orderId);
      const detail = (await t.http.get(`/api/admin/orders/${orderId}`).set(as(adminToken))).body;
      expect(detail.ledgers[0]).toMatchObject({
        paymentId,
        refundableAmount: null,
        pendingRefund: { resolvable: true },
      });
      await resolve(paymentId, 'FAILED').expect(201);
      mode = 'ok';
      await refund(paymentId).expect(201);
      expect(await orderStatus(orderId)).toBe('REFUNDED');
    });

    it('UC-14.3/AC7 admin hủy và hoàn đơn CONFIRMED: hàng về kho, REFUNDED; không có nút hoàn tay từng phần', async () => {
      const { orderId, variantId } = await soldOrder();
      const before = (
        await t.http.get(`/api/admin/orders/${orderId}`).set(as(adminToken)).expect(200)
      ).body;
      expect(before.actions).toMatchObject({ cancelRefund: true, startProcessing: true });
      expect(before.ledgers[0].refundableAmount).toBeNull();
      await t.http
        .post(`/api/admin/orders/${orderId}/cancel-refund`)
        .set(as(token))
        .send({ reason: 'x' })
        .expect(403);
      const after = (
        await t.http
          .post(`/api/admin/orders/${orderId}/cancel-refund`)
          .set(as(adminToken))
          .send({ reason: 'Khách gọi báo hủy' })
          .expect(201)
      ).body;
      expect(after).toMatchObject({ status: 'REFUNDED', actions: { cancelRefund: false } });
      expect(await stock(variantId)).toBe(10);
      expect(sent[0]).toMatchObject({ vnp_TransactionType: '02' });
    });

    it('BUG-044 hoàn thẳng qua cổng đơn CONFIRMED: 409, không tạo lệnh, kho không đổi; hủy và hoàn thì hàng về kho, voucher được nhả', async () => {
      const { orderId, paymentId, variantId } = await soldOrder();
      const order = await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      const voucher = await t.prisma.voucher.create({
        data: {
          code: 'BUG044',
          status: 'ACTIVE',
          discountType: 'FIXED_AMOUNT',
          discountValue: '10000',
          usages: { create: { orderId, userId: order.userId!, discountAmount: '10000' } },
        },
      });
      const used = () => t.prisma.voucherUsage.count({ where: { voucherId: voucher.id } });
      expect((await refund(paymentId).expect(409)).body.message).toContain('Hủy và hoàn tiền');
      await refund(paymentId, { amount: '100000' }).expect(409);
      expect(await intents()).toHaveLength(0);
      expect(sent).toHaveLength(0);
      expect(await orderStatus(orderId)).toBe('CONFIRMED');
      expect(await stock(variantId)).toBe(9);
      expect(await used()).toBe(1);
      await t.http
        .post(`/api/admin/orders/${orderId}/cancel-refund`)
        .set(as(adminToken))
        .send({ reason: 'Khách gọi báo hủy' })
        .expect(201);
      expect(await orderStatus(orderId)).toBe('REFUNDED');
      expect(await stock(variantId)).toBe(10);
      expect(await used()).toBe(0);
    });

    it('UC-07.4/AC6 shop đã bắt đầu xử lý: khách không tự hủy được nữa', async () => {
      const { orderId } = await soldOrder();
      const started = (
        await t.http
          .post(`/api/admin/orders/${orderId}/start-processing`)
          .set(as(adminToken))
          .expect(201)
      ).body;
      expect(started).toMatchObject({ status: 'PROCESSING', canCancel: false });
      await cancel(orderId).expect(409);
      expect(sent).toHaveLength(0);
    });
  });

  describe('ADR-111: hoàn tay đơn trả trước bằng mã chuyển khoản', () => {
    const manual = (http: TestApp['http'], paymentId: string, body: Record<string, string>) =>
      http.post(`/api/admin/payments/${paymentId}/refund`).set(as(adminToken)).send(body);
    const delivered = (orderId: string) =>
      t.prisma.order.update({ where: { id: orderId }, data: { status: 'DELIVERED' } });

    it('cổng treo: lệnh chờ chặn hoàn tay; chốt FAILED rồi nhập mã thì REFUNDED, cổng chỉ nhận một lệnh', async () => {
      const { orderId, paymentId } = await paidOrder();
      await delivered(orderId);
      mode = 'drop';
      await refund(paymentId).expect(503);
      const blocked = await manual(t.http, paymentId, {
        transferReference: 'FT26112001',
        receiptKey: await proof(),
      });
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe('REFUND_PENDING');
      await resolve(paymentId, 'FAILED').expect(201);
      await manual(t.http, paymentId, {
        transferReference: 'FT26112001',
        receiptKey: await proof(),
      }).expect(201);
      expect(await orderStatus(orderId)).toBe('REFUNDED');
      expect(sent).toHaveLength(1);
      const [row] = await ledger();
      expect(row!.externalTransactionId).toBe('REFUND:MANUAL:FT26112001');
      expect((row!.payload as { refundedAmount: string }).refundedAmount).toBe('230000.00');
    });

    it('mã chuyển khoản sai dạng 400; đơn CONFIRMED (hàng chưa rời kho) 409', async () => {
      const { orderId, paymentId } = await paidOrder();
      await manual(t.http, paymentId, { transferReference: 'x y' }).expect(400);
      await manual(t.http, paymentId, {
        transferReference: 'FT26112009',
        receiptKey: await proof(),
      }).expect(409);
      expect(await orderStatus(orderId)).toBe('CONFIRMED');
      expect(await ledger()).toHaveLength(0);
    });

    it('payment COD không hoàn tay ở đây (đi luồng trả hàng): 409', async () => {
      const { orderId, paymentId } = await paidOrder();
      await delivered(orderId);
      await t.prisma.payment.update({ where: { id: paymentId }, data: { gateway: 'COD' } });
      expect(
        (
          await manual(t.http, paymentId, {
            transferReference: 'FT26112010',
            receiptKey: await proof(),
          }).expect(409)
        ).body.message,
      ).toContain('trả hàng');
      expect(await ledger()).toHaveLength(0);
    });

    describe('REFUND_GATEWAYS=none: môi trường tắt hoàn qua cổng', () => {
      let off: TestApp;
      beforeAll(async () => {
        off = await createTestApp({
          imageStorage: storage,
          config: {
            REFUND_ACCOUNT_KEY: randomBytes(32).toString('base64'),
            VNPAY_TMN_CODE: merchant,
            VNPAY_HASH_SECRET: secret,
            VNPAY_REFUND_URL: 'http://127.0.0.1:9/refund',
            REFUND_GATEWAYS: 'none',
          } as Partial<Env>,
        });
      });
      afterAll(async () => {
        await off?.close();
      });

      it('trang admin báo MANUAL; không mã thì 409; hai lần hoàn tay một phần, mã trùng 409, không gọi cổng', async () => {
        const { orderId, paymentId } = await paidOrder();
        await delivered(orderId);
        const detail = (
          await off.http.get(`/api/admin/orders/${orderId}`).set(as(adminToken)).expect(200)
        ).body;
        expect(detail.ledgers[0]).toMatchObject({
          refundableAmount: '230000.00',
          refundMode: 'MANUAL',
        });
        expect((await manual(off.http, paymentId, {}).expect(409)).body.message).toContain(
          'nhập mã giao dịch',
        );
        await manual(off.http, paymentId, {
          amount: '100000',
          transferReference: 'FT26112101',
          receiptKey: await proof(),
        }).expect(201);
        expect(await orderStatus(orderId)).toBe('PARTIALLY_REFUNDED');
        await manual(off.http, paymentId, {
          transferReference: 'FT26112101',
          receiptKey: await proof(),
        }).expect(409);
        await manual(off.http, paymentId, {
          transferReference: 'FT26112102',
          receiptKey: await proof(),
        }).expect(201);
        expect(await orderStatus(orderId)).toBe('REFUNDED');
        expect(
          (await ledger())
            .map((row) => (row.payload as { refundedAmount: string }).refundedAmount)
            .sort(),
        ).toEqual(['100000.00', '130000.00']);
        expect(sent).toHaveLength(0);
      });

      it('khách và ADMIN không hủy-hoàn được đơn CONFIRMED khi cổng không hoàn tự động', async () => {
        const { orderId } = await paidOrder();
        const view = (await off.http.get(`/api/orders/${orderId}`).set(as(token)).expect(200)).body;
        expect(view).toMatchObject({ canCancel: false, cancelRefunds: false });
        const detail = (
          await off.http.get(`/api/admin/orders/${orderId}`).set(as(adminToken)).expect(200)
        ).body;
        expect(detail.actions.cancelRefund).toBe(false);
        await off.http.post(`/api/orders/${orderId}/cancel`).set(as(token)).expect(409);
        await off.http
          .post(`/api/admin/orders/${orderId}/cancel-refund`)
          .set(as(adminToken))
          .send({ reason: 'Thử hủy khi cổng tắt hoàn' })
          .expect(409);
        expect(await orderStatus(orderId)).toBe('CONFIRMED');
        expect(sent).toHaveLength(0);
      });
    });
  });

  describe('ADR-165: hai lượt cùng thu tiền trên một đơn', () => {
    type Placed = {
      id: string;
      totalAmount: string;
      payments: { id: string; reference: string }[];
    };
    const ipn = (order: Placed, success: boolean, receipt = '0') => {
      const params: VnpParams = {
        vnp_TmnCode: merchant,
        vnp_TxnRef: order.payments[0]!.reference,
        vnp_Amount: String(Number(order.totalAmount) * 100),
        vnp_ResponseCode: success ? '00' : '24',
        vnp_TransactionStatus: success ? '00' : '02',
        vnp_TransactionNo: receipt,
      };
      return t.http
        .get('/api/payments/vnpay/ipn')
        .query({ ...params, vnp_SecureHash: hmac(secret, queryString(params)) })
        .expect(200);
    };
    /** Luot dau that bai, khach mo luot hai: hai luot cua cung mot don, chua luot nao thu tien. */
    async function twoAttempts() {
      const quote = (
        await t.http.post('/api/checkout/preview').set(as(token)).send({ addressId }).expect(201)
      ).body;
      const first = (
        await t.http
          .post('/api/checkout/orders')
          .set(as(token))
          .send({ addressId, fingerprint: quote.fingerprint, idempotencyKey: randomUUID() })
          .expect(201)
      ).body as Placed;
      await ipn(first, false);
      const second = (
        await t.http
          .post(`/api/orders/${first.id}/payments`)
          .set(as(token))
          .send({ idempotencyKey: randomUUID() })
          .expect(201)
      ).body as Placed;
      return {
        orderId: first.id,
        first,
        second,
        older: first.payments[0]!.id,
        newer: second.payments[0]!.id,
      };
    }
    /** IPN co chu ky nhu that: luot hai chot don va tru kho, luot dau ve tien muon (UC-08.2/AC7). */
    async function overpaidOrder() {
      const order = await twoAttempts();
      expect(order.newer).not.toBe(order.older);
      await ipn(order.second, true, '22222222');
      expect(await orderStatus(order.orderId)).toBe('CONFIRMED');
      await ipn(order.first, true, '11111111');
      expect(await orderStatus(order.orderId)).toBe('PAYMENT_REVIEW');
      return order;
    }
    const detail = async (orderId: string) =>
      (await t.http.get(`/api/admin/orders/${orderId}`).set(as(adminToken)).expect(200)).body;
    const adminStep = (orderId: string, path: string, body: object = {}) =>
      t.http.post(`/api/admin/orders/${orderId}/${path}`).set(as(adminToken)).send(body);
    const manual = (paymentId: string, body: Record<string, string>) =>
      t.http.post(`/api/admin/payments/${paymentId}/refund`).set(as(adminToken)).send(body);
    const onHand = async () => (await t.prisma.inventory.findFirstOrThrow()).quantityOnHand;

    it('UC-14.3/AC10 hoàn tay trọn lượt về muộn: đơn trở lại CONFIRMED, kho không đổi, xử lý tiếp được', async () => {
      const { orderId, older } = await overpaidOrder();
      expect(await detail(orderId)).toMatchObject({
        status: 'PAYMENT_REVIEW',
        surplusAmount: '230000.00',
        actions: { startProcessing: false },
      });
      await manual(older, { transferReference: 'FT26112201', receiptKey: await proof() }).expect(
        201,
      );
      const after = await detail(orderId);
      expect(after).toMatchObject({
        status: 'CONFIRMED',
        surplusAmount: null,
        actions: { startProcessing: true, cancelRefund: true },
      });
      expect(after.history.map((row: { status: string }) => row.status).slice(-3)).toEqual([
        'CONFIRMED',
        'PAYMENT_REVIEW',
        'CONFIRMED',
      ]);
      expect(await t.prisma.stockMovement.count()).toBe(1);
      expect(await onHand()).toBe(9);
      await adminStep(orderId, 'start-processing').expect(201);
      expect(await orderStatus(orderId)).toBe('PROCESSING');
      expect(sent).toHaveLength(0);
    });

    it('UC-14.3/AC11 hoàn chưa hết khoản thừa hoặc còn lệnh hoàn chờ đối soát: đơn ở lại PAYMENT_REVIEW', async () => {
      const { orderId, older, newer } = await overpaidOrder();
      await manual(older, {
        amount: '100000',
        transferReference: 'FT26112202',
        receiptKey: await proof(),
      }).expect(201);
      expect(await detail(orderId)).toMatchObject({
        status: 'PAYMENT_REVIEW',
        surplusAmount: '130000.00',
      });
      // Lenh hoan qua cong cua luot kia treo: tien co the da ra hoac chua, don chua duoc di tiep.
      mode = 'drop';
      await refund(newer, { amount: '130000' }).expect(503);
      await manual(older, { transferReference: 'FT26112203', receiptKey: await proof() }).expect(
        201,
      );
      expect(await detail(orderId)).toMatchObject({
        status: 'PAYMENT_REVIEW',
        surplusAmount: null,
      });
      await resolve(newer, 'FAILED').expect(201);
      expect(await orderStatus(orderId)).toBe('CONFIRMED');
      expect(await onHand()).toBe(9);
    });

    it('UC-14.3/AC12 hoàn qua cổng lượt đã chốt đơn rồi hủy và hoàn: lệnh sau đi vào lượt còn giữ tiền', async () => {
      const { orderId, first, second, newer } = await overpaidOrder();
      await refund(newer).expect(201);
      expect(await orderStatus(orderId)).toBe('CONFIRMED');
      expect(
        (await t.http.get(`/api/orders/${orderId}`).set(as(token)).expect(200)).body,
      ).toMatchObject({ canCancel: true, cancelRefunds: true });
      const after = (
        await adminStep(orderId, 'cancel-refund', { reason: 'Khách gọi báo hủy' }).expect(201)
      ).body;
      expect(after).toMatchObject({ status: 'REFUNDED', actions: { cancelRefund: false } });
      expect(sent.map((row) => row.vnp_TxnRef)).toEqual([
        second.payments[0]!.reference,
        first.payments[0]!.reference,
      ]);
      expect(await onHand()).toBe(10);
    });

    it('UC-14.3/AC12 đơn đang xử lý nhận thêm tiền: hoàn khoản thừa thì trở lại PROCESSING và giao tiếp được', async () => {
      const { orderId, first, second, older } = await twoAttempts();
      await ipn(second, true, '22222222');
      await adminStep(orderId, 'start-processing').expect(201);
      await ipn(first, true, '11111111');
      expect(await orderStatus(orderId)).toBe('PAYMENT_REVIEW');
      await refund(older).expect(201);
      expect(await orderStatus(orderId)).toBe('PROCESSING');
      await adminStep(orderId, 'delivered').expect(201);
      expect(await orderStatus(orderId)).toBe('DELIVERED');
      expect(
        await t.prisma.orderStatusHistory.count({ where: { orderId, status: 'DELIVERED' } }),
      ).toBe(1);
      expect(await onHand()).toBe(9);
    });

    it.each(['ok', 'reject'] as const)(
      'UC-08.2/AC11 hủy khi link sống, IPN lặp, hoàn qua cổng %s đúng một lần',
      async (outcome) => {
        const { first, orderId } = await twoAttempts();
        await t.http.post(`/api/orders/${orderId}/cancel`).set(as(token)).expect(201);
        mode = outcome;
        expect((await ipn(first, true, '11111111')).body.RspCode).toBe('00');
        expect((await ipn(first, true, '11111111')).body.RspCode).toBe('02');
        expect(sent).toHaveLength(1);
        expect(await orderStatus(orderId)).toBe(outcome === 'ok' ? 'REFUNDED' : 'PAYMENT_REVIEW');
        expect(await intents(outcome === 'ok' ? 'PROCESSED' : 'RECEIVED')).toHaveLength(1);
        expect(await ledger()).toHaveLength(outcome === 'ok' ? 1 : 0);
        expect(await t.prisma.stockMovement.count()).toBe(0);
      },
    );

    it('UC-14.3/AC17 hoàn dự phòng sau hủy: chỉ chủ đơn chọn kênh, chỉ admin phát voucher một lần', async () => {
      const { first, orderId, older } = await twoAttempts();
      await t.http
        .post('/api/orders/' + orderId + '/cancel')
        .set(as(token))
        .expect(201);
      mode = 'reject';
      await ipn(first, true, '32111111');
      const url = '/api/orders/' + orderId + '/returns/refund-options/' + older;
      await t.http.post(url).set(as(token)).send({ channel: 'VOUCHER' }).expect(409);
      await resolve(older, 'FAILED').expect(201);
      await t.http.post(url).set(as(adminToken)).send({ channel: 'VOUCHER' }).expect(404);
      const selected = await t.http
        .post(url)
        .set(as(token))
        .send({ channel: 'VOUCHER' })
        .expect(201);
      const queue = await t.http
        .get('/api/admin/orders?attention=true')
        .set(as(adminToken))
        .expect(200);
      expect(
        queue.body.items.find((row: { id: string }) => row.id === orderId)?.refundChannel,
      ).toBe('VOUCHER');
      const instruction = selected.body.items.find(
        (i: { paymentId: string }) => i.paymentId === older,
      ).instruction;
      const finish = '/api/admin/returns/refunds/' + instruction.id + '/complete';
      await t.http.post(finish).set(as(token)).send({}).expect(403);
      const completed = await t.http.post(finish).set(as(adminToken)).send({}).expect(201);
      expect(completed.body.items[0].instruction.voucherCode).toMatch(/^HT-/);
      await t.http.post(finish).set(as(adminToken)).send({}).expect(409);
      expect((await ledger()).length).toBe(1);
      expect(await orderStatus(orderId)).toBe('REFUNDED');
    });
    it('UC-14.3/AC13 hai lượt cùng về sau khi hết hạn giữ hàng: hoàn hết một lượt là PARTIALLY_REFUNDED, hoàn nốt mới REFUNDED', async () => {
      const { orderId, first, second, older, newer } = await twoAttempts();
      const auto = vi.spyOn(t.app.get(CheckoutService), 'autoRefund').mockReturnValue(false);
      const past = new Date(Date.now() - 1000);
      await t.prisma.order.update({ where: { id: orderId }, data: { paymentDueAt: past } });
      await t.prisma.inventoryReservation.updateMany({
        where: { orderId },
        data: { expiresAt: past, createdAt: new Date(past.getTime() - 15 * 60_000) },
      });
      await ipn(second, true, '22222222');
      await ipn(first, true, '11111111');
      auto.mockRestore();
      // Hang da nha, khong co don dang chay de tro lai: ca hai luot deu phai hoan.
      expect(await detail(orderId)).toMatchObject({
        status: 'PAYMENT_REVIEW',
        surplusAmount: null,
      });
      await refund(older).expect(201);
      const partly = await detail(orderId);
      expect(partly.status).toBe('PARTIALLY_REFUNDED');
      expect(
        partly.ledgers.find((row: { paymentId: string }) => row.paymentId === newer),
      ).toMatchObject({ refundableAmount: '230000.00' });
      await refund(newer).expect(201);
      expect(await orderStatus(orderId)).toBe('REFUNDED');
      expect(await t.prisma.stockMovement.count()).toBe(0);
      expect(await onHand()).toBe(10);
    });
  });
});
