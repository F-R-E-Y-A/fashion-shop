import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { CodReconciliationService } from '../src/modules/shipping/cod-reconciliation.service.js';
import { GhnCarrierGateway } from '../src/modules/shipping/ghn.carrier.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

/** Viec 146 (ADR-204): doi soat tien thu ho voi chi tiet van don GHN gia lap. */
describe('PH-02 doi soat COD GHN (PostgreSQL)', () => {
  let t: TestApp;
  let customerToken: string;
  let adminToken: string;
  let addressId: string;
  let variantId: string;
  let ghnCod: Record<string, unknown>;
  const restores: Array<() => void> = [];

  const customerAuth = () => ({ Authorization: `Bearer ${customerToken}` });
  const adminAuth = () => ({ Authorization: `Bearer ${adminToken}` });

  function stubGhn() {
    const configured = vi.spyOn(t.app.get(GhnCarrierGateway), 'configured').mockReturnValue(true);
    restores.push(() => configured.mockRestore());
    const realFetch = globalThis.fetch;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (!String(url).includes('ghn.vn')) return realFetch(url, init);
      const code = new URL(String(url)).searchParams.get('order_code');
      return new Response(
        JSON.stringify({ code: 200, data: { order_code: code, status: 'delivered', ...ghnCod } }),
        { status: 200 },
      );
    });
    restores.push(() => spy.mockRestore());
    return () => spy.mock.calls.filter(([url]) => String(url).includes('ghn.vn')).length;
  }

  async function deliveredOrder(trackingNumber: string, options: { isMock?: boolean } = {}) {
    const quote = await t.http
      .post('/api/checkout/preview')
      .set(customerAuth())
      .send({ addressId })
      .expect(201);
    const created = await t.http
      .post('/api/checkout/orders')
      .set(customerAuth())
      .send({
        addressId,
        fingerprint: quote.body.fingerprint,
        idempotencyKey: randomUUID(),
        gateway: 'COD',
      })
      .expect(201);
    const orderId = created.body.id as string;
    await t.prisma.order.update({ where: { id: orderId }, data: { status: 'DELIVERED' } });
    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber,
        status: 'DELIVERED',
        isMock: options.isMock ?? false,
        carrierStatus: 'delivered',
      },
    });
    const payment = await t.prisma.payment.findFirstOrThrow({ where: { orderId } });
    return { orderId, amount: Math.round(Number(payment.amount)) };
  }

  const snapshot = async (orderId: string) => {
    const order = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    return {
      status: order.status,
      payments: order.payments.map((p) => [
        p.status,
        p.amount.toFixed(2),
        p.updatedAt.toISOString(),
      ]),
    };
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    const customer = await t.prisma.user.create({
      data: { email: 'cod-customer@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    const admin = await t.prisma.user.create({
      data: { email: 'cod-admin@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    expect((await grantAdminRole(t.prisma, 'cod-admin@fixture.test')).outcome).toBe('GRANTED');
    const jwt = t.app.get(JwtService);
    customerToken = await jwt.signAsync({ sub: customer.id, ver: 0 });
    adminToken = await jwt.signAsync({ sub: admin.id, ver: 0 });

    const province = await t.prisma.administrativeArea.create({
      data: { code: 'S01', name: 'Thành phố Hồ Chí Minh', level: 'PROVINCE' },
    });
    const commune = await t.prisma.administrativeArea.create({
      data: { code: 'S0101', name: 'Phường Bến Nghé', level: 'COMMUNE', parentId: province.id },
    });
    addressId = (
      await t.prisma.address.create({
        data: {
          userId: customer.id,
          administrativeAreaId: commune.id,
          recipientName: 'Khách COD',
          phone: '0901234567',
          detailAddress: '72 Lê Thánh Tôn',
          isDefault: true,
        },
      })
    ).id;
    await seedShipping(t.prisma);
    variantId = (await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    await t.prisma.productVariant.update({
      where: { id: variantId },
      data: { listPrice: '200000', salePrice: null },
    });
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 50 } });
    ghnCod = {};
  });

  afterEach(() => {
    while (restores.length) restores.pop()!();
  });

  afterAll(async () => {
    await t?.close();
  });

  async function addToCart() {
    await t.http
      .post('/api/cart/items')
      .set(customerAuth())
      .send({ variantId, quantity: 2 })
      .expect(201);
  }

  it('UC-12.2/AC14 GHN thu khác số shop gửi: vào danh sách lệch; GHN sửa và chuyển tiền thì hỏi lại ra khớp', async () => {
    await addToCart();
    const { orderId, amount } = await deliveredOrder('L146DIFF');
    await t.prisma.payment.updateMany({ where: { orderId }, data: { status: 'SUCCEEDED' } });
    stubGhn();

    ghnCod = {
      cod_amount: amount - 10_000,
      is_cod_collected: true,
      cod_collect_date: '2026-11-28T09:00:00Z',
    };
    const first = await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/recheck`)
      .set(adminAuth())
      .expect(201);
    expect(first.body).toMatchObject({
      status: 'MISMATCH',
      issue: 'AMOUNT_DIFF',
      expectedAmount: `${amount}.00`,
      carrierCodAmount: `${amount - 10_000}.00`,
      carrierCollected: true,
    });
    const list = await t.http
      .get('/api/admin/cod-reconciliations?status=MISMATCH')
      .set(adminAuth())
      .expect(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.items.map((row: { orderId: string }) => row.orderId)).toEqual([orderId]);
    expect(list.body.counts).toMatchObject({ MISMATCH: 1, MATCHED: 0 });

    ghnCod = {
      cod_amount: amount,
      is_cod_collected: true,
      cod_collect_date: '2026-11-28T09:00:00Z',
      is_cod_transferred: true,
      cod_transfer_date: '2026-11-29T02:00:00Z',
    };
    const second = await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/recheck`)
      .set(adminAuth())
      .expect(201);
    expect(second.body).toMatchObject({ status: 'MATCHED', issue: null, carrierTransferred: true });
    expect(await t.prisma.codReconciliation.count()).toBe(1);
  });

  it('UC-12.2/AC16 admin đánh dấu khoản lệch đã xử lý kèm ghi chú: không đổi tiền hay đơn; GHN vẫn lệch thì giữ đã xử lý', async () => {
    await addToCart();
    const { orderId, amount } = await deliveredOrder('L146RES');
    stubGhn();
    ghnCod = {
      cod_amount: amount,
      is_cod_collected: true,
      cod_collect_date: '2026-11-28T09:00:00Z',
    };
    await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/recheck`)
      .set(adminAuth())
      .expect(201)
      .expect((res) => expect(res.body.issue).toBe('COLLECTED_NOT_RECORDED'));
    const before = await snapshot(orderId);

    await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/resolve`)
      .set(adminAuth())
      .send({ note: '' })
      .expect(400);
    await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/resolve`)
      .set(adminAuth())
      .send({ note: '   ' })
      .expect(400);
    await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/resolve`)
      .set(customerAuth())
      .send({ note: 'x' })
      .expect(403);
    const resolved = await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/resolve`)
      .set(adminAuth())
      .send({ note: 'Đã xác nhận với GHN, ghi nhận thu tay' })
      .expect(201);
    expect(resolved.body).toMatchObject({
      status: 'RESOLVED',
      resolutionNote: 'Đã xác nhận với GHN, ghi nhận thu tay',
    });
    expect(resolved.body.resolvedAt).toEqual(expect.any(String));
    expect(await snapshot(orderId)).toEqual(before);

    await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/resolve`)
      .set(adminAuth())
      .send({ note: 'lần hai' })
      .expect(409);
    const again = await t.http
      .post(`/api/admin/cod-reconciliations/${orderId}/recheck`)
      .set(adminAuth())
      .expect(201);
    expect(again.body.status).toBe('RESOLVED');
  });

  it('UC-12.2/AC14 + AC15 lượt chạy định kỳ: bắt đơn trả trước mà GHN thu hộ khác 0, bỏ vận đơn mô phỏng, không hỏi lại dòng đã khớp', async () => {
    await addToCart();
    const prepaid = await deliveredOrder('L146PAID');
    await t.prisma.payment.updateMany({
      where: { orderId: prepaid.orderId },
      data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
    });
    await addToCart();
    const mock = await deliveredOrder('MOCK146', { isMock: true });
    const ghnCalls = stubGhn();
    ghnCod = { cod_amount: prepaid.amount };

    const service = t.app.get(CodReconciliationService);
    expect(await service.reconcilePending()).toEqual({ checked: 1, mismatched: 1, failed: 0 });
    const row = await t.prisma.codReconciliation.findUniqueOrThrow({
      where: { orderId: prepaid.orderId },
    });
    expect(row).toMatchObject({ status: 'MISMATCH', issue: 'AMOUNT_DIFF' });
    expect(row.expectedAmount.toFixed(2)).toBe('0.00');

    // Dong vua cham chua qua 6 gio nen khong hoi lai.
    expect(await service.reconcilePending()).toEqual({ checked: 0, mismatched: 0, failed: 0 });
    ghnCod = { cod_amount: 0 };
    const later = new Date(Date.now() + 7 * 3_600_000);
    expect(await service.reconcilePending({ now: later })).toEqual({
      checked: 1,
      mismatched: 0,
      failed: 0,
    });
    expect(
      (await t.prisma.codReconciliation.findUniqueOrThrow({ where: { orderId: prepaid.orderId } }))
        .status,
    ).toBe('MATCHED');
    const callsBefore = ghnCalls();
    expect(await service.reconcilePending({ now: new Date(Date.now() + 30 * 3_600_000) })).toEqual({
      checked: 0,
      mismatched: 0,
      failed: 0,
    });
    expect(ghnCalls()).toBe(callsBefore);

    await t.http
      .post(`/api/admin/cod-reconciliations/${mock.orderId}/recheck`)
      .set(adminAuth())
      .expect(409);
  });

  it('UC-12.2/AC14 hỏi lại chỉ nhận vận đơn đã giao của đơn chưa huỷ: đơn đang giao hoặc đã huỷ trả 409, không hỏi GHN, không sinh dòng lệch giả', async () => {
    await addToCart();
    const transit = await deliveredOrder('L146TRANSIT');
    await addToCart();
    const returned = await deliveredOrder('L146RETURN');
    await addToCart();
    const cancelledDelivered = await deliveredOrder('L146CANCELDLV');
    await t.prisma.order.update({ where: { id: transit.orderId }, data: { status: 'SHIPPED' } });
    await t.prisma.shipment.update({
      where: { orderId: transit.orderId },
      data: { status: 'IN_TRANSIT', carrierStatus: 'delivering' },
    });
    // Don huy: thanh toan COD da CANCELLED nen so shop can thu la 0, con GHN van tra cod_amount.
    for (const id of [returned.orderId, cancelledDelivered.orderId]) {
      await t.prisma.order.update({ where: { id }, data: { status: 'CANCELLED' } });
      await t.prisma.payment.updateMany({ where: { orderId: id }, data: { status: 'CANCELLED' } });
    }
    // Mot don huy co van don hoan ve, don kia van ghi DELIVERED (du lieu lech pha).
    await t.prisma.shipment.update({
      where: { orderId: returned.orderId },
      data: { status: 'RETURNED', carrierStatus: 'returned' },
    });
    const ghnCalls = stubGhn();
    ghnCod = { cod_amount: returned.amount };

    for (const orderId of [transit.orderId, returned.orderId, cancelledDelivered.orderId]) {
      const res = await t.http
        .post(`/api/admin/cod-reconciliations/${orderId}/recheck`)
        .set(adminAuth())
        .expect(409);
      expect(res.body.message).toBe(
        'Chỉ đối soát tiền thu hộ của vận đơn đã giao và đơn chưa huỷ.',
      );
    }
    expect(ghnCalls()).toBe(0);
    expect(await t.prisma.codReconciliation.count()).toBe(0);
  });
});
