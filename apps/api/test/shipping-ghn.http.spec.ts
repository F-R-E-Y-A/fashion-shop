import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { membersUseGuestFreeShipThreshold } from './helpers/settings.js';

describe('PH-02 Shipping GHN Sandbox, du phong mo phong va webhook (PostgreSQL)', () => {
  const originalWebhookSecret = process.env.SHIPPING_WEBHOOK_SECRET;
  let t: TestApp;
  let customerToken: string;
  let adminToken: string;
  let addressId: string;
  let variantId: string;

  const customerAuth = () => ({ Authorization: `Bearer ${customerToken}` });
  const adminAuth = () => ({ Authorization: `Bearer ${adminToken}` });

  async function createProcessingCodOrder() {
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
    const orderCode = created.body.orderCode as string;
    await t.http
      .post(`/api/admin/orders/${orderId}/confirm-cod`)
      .set(adminAuth())
      .send({})
      .expect(201);
    return { orderId, orderCode };
  }

  beforeAll(async () => {
    process.env.SHIPPING_WEBHOOK_SECRET = 'test-ghn-webhook-secret';
    t = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await membersUseGuestFreeShipThreshold(t.prisma);
    const customer = await t.prisma.user.create({
      data: { email: 'ship-customer@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    const admin = await t.prisma.user.create({
      data: { email: 'ship-admin@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    expect((await grantAdminRole(t.prisma, 'ship-admin@fixture.test')).outcome).toBe('GRANTED');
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
          recipientName: 'Khách giao hàng',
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
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 10 } });
    await t.http
      .post('/api/cart/items')
      .set(customerAuth())
      .send({ variantId, quantity: 2 })
      .expect(201);
  });

  afterAll(async () => {
    await t?.close();
    if (originalWebhookSecret !== undefined) {
      process.env.SHIPPING_WEBHOOK_SECRET = originalWebhookSecret;
    } else {
      delete process.env.SHIPPING_WEBHOOK_SECRET;
    }
  });

  describe('ánh xạ địa giới GHN', () => {
    const HCM = {
      _id: 1000001,
      name: 'Hồ Chí Minh',
      extension_names: ['hồ chí minh', 'thành phố hồ chí minh'],
      status: 1,
    };
    // Ten GHN khac ten trong snapshot don, de thay van don lay ten tu bang anh xa chu khong tu snapshot.
    const BEN_NGHE = {
      _id: 1003001,
      name: 'P. Bến Nghé',
      extension_names: ['phường bến nghé'],
      parent_id: HCM._id,
      status: 1,
    };
    const VUNG_TAU = { _id: 1003646, name: 'Phường Vũng Tàu', parent_id: HCM._id, status: 1 };
    const isGhnUrl = (url: unknown) => String(url).includes('ghn.vn');

    async function ghnGateway() {
      const { GhnCarrierGateway } = await import('../src/modules/shipping/ghn.carrier.js');
      return t.app.get(GhnCarrierGateway);
    }

    /** Chan moi lenh goi GHN that; chi tra `respond` khi test cho phep tao don. */
    function stubGhnFetch(respond?: () => Response) {
      const realFetch = globalThis.fetch;
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (!isGhnUrl(url)) return realFetch(url, init);
        if (!respond) throw new Error('Test nay khong cho goi GHN');
        return respond();
      });
      return { spy, ghnCalls: () => spy.mock.calls.filter(([url]) => isGhnUrl(url)) };
    }

    it('UC-12.2/AC5 + AC4 thiếu ánh xạ trả 422 kèm cách sửa, không gọi GHN; đồng bộ xong tạo lại bằng tên trong bảng', async () => {
      const { orderId } = await createProcessingCodOrder();
      const { syncGhnAreas } = await import('../src/modules/shipping/ghn-area-sync.js');
      const gateway = await ghnGateway();
      const configured = vi.spyOn(gateway, 'configured').mockReturnValue(true);
      const lookup = vi.spyOn(gateway, 'queryOrderByClientCode');
      const fetchStub = stubGhnFetch(
        () =>
          new Response(
            JSON.stringify({
              code: 200,
              message: 'Success',
              data: { order_code: 'L5GHN144', expected_delivery_time: '2026-11-30T10:00:00Z' },
            }),
            { status: 200 },
          ),
      );
      try {
        const missing = await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'AUTO' })
          .expect(422);
        expect(missing.body.message).toContain(
          'Phường Bến Nghé, Thành phố Hồ Chí Minh (mã S0101) chưa có mã GHN',
        );
        // ADR-239: cau chinh noi viec can lam; lenh dong bo nam o truong detail.
        expect(missing.body.message).not.toContain('npm');
        expect(missing.body.detail).toContain('npm run ghn:sync-areas');
        expect(fetchStub.ghnCalls()).toEqual([]);
        expect(lookup).not.toHaveBeenCalled();
        // Intent da duoc don: lan tao sau khong bi chan boi ban ghi giu cho cu.
        expect(await t.prisma.shipment.count({ where: { orderId } })).toBe(0);

        const plan = await syncGhnAreas({
          prisma: t.prisma,
          source: gateway.mappingSource(),
          catalog: { provinces: [HCM], wards: [BEN_NGHE] },
        });
        expect(plan.unmatched).toEqual([]);

        await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'AUTO' })
          .expect(201);
        const calls = fetchStub.ghnCalls();
        expect(calls.map(([url]) => String(url))).toEqual([
          expect.stringMatching(/\/v2\/shipping-order\/create$/u),
        ]);
        const payload = JSON.parse(String(calls[0]?.[1]?.body)) as Record<string, unknown>;
        expect(payload).toMatchObject({
          is_new_to_address: true,
          to_province_name: 'Hồ Chí Minh',
          to_ward_name: 'P. Bến Nghé',
        });
        const shipment = await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } });
        expect(shipment).toMatchObject({ trackingNumber: 'L5GHN144', isMock: false });
      } finally {
        configured.mockRestore();
        lookup.mockRestore();
        fetchStub.spy.mockRestore();
      }
    });

    it('UC-12.2/AC6 đơn lưu địa chỉ trước khi có mã xã: 422 hướng dẫn dùng mô phỏng, mô phỏng vẫn tạo được', async () => {
      const { orderId } = await createProcessingCodOrder();
      const order = await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
      const legacy = { ...(order.shippingAddressSnapshot as Record<string, unknown>) };
      delete legacy.administrativeAreaId;
      await t.prisma.order.update({
        where: { id: orderId },
        data: { shippingAddressSnapshot: legacy as Prisma.InputJsonObject },
      });
      const gateway = await ghnGateway();
      const configured = vi.spyOn(gateway, 'configured').mockReturnValue(true);
      const fetchStub = stubGhnFetch();
      try {
        const res = await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'AUTO' })
          .expect(422);
        expect(res.body.message).toContain('được lưu trước khi có mã xã/phường');
        expect(res.body.message).toContain('tạo vận đơn mô phỏng (Dự phòng)');
        expect(fetchStub.ghnCalls()).toEqual([]);

        const mock = await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'MOCK' })
          .expect(201);
        expect(mock.body).toMatchObject({ isMock: true });
      } finally {
        configured.mockRestore();
        fetchStub.spy.mockRestore();
      }
    });

    it('UC-12.2/AC7 đồng bộ chạy lại ra cùng bảng, giữ hiệu chỉnh tay, báo xã chưa khớp; hiệu chỉnh sai hay chạy thử không ghi', async () => {
      const { syncGhnAreas } = await import('../src/modules/shipping/ghn-area-sync.js');
      const province = await t.prisma.administrativeArea.findUniqueOrThrow({
        where: { code: 'S01' },
      });
      await t.prisma.administrativeArea.createMany({
        data: [
          { code: 'S0102', name: 'Phường Vũng Tàu', level: 'COMMUNE', parentId: province.id },
          { code: 'S0103', name: 'Phường Không Có', level: 'COMMUNE', parentId: province.id },
          { code: 'S0104', name: 'Phường Sửa Tay', level: 'COMMUNE', parentId: province.id },
        ],
      });
      const source = 'dev-online-gateway.ghn.vn';
      const catalog = {
        provinces: [HCM],
        wards: [
          BEN_NGHE,
          VUNG_TAU,
          { _id: 1003002, name: 'Phường Đích Tay', parent_id: HCM._id, status: 1 },
        ],
      };
      const rows = () =>
        t.prisma.ghnAreaMapping.findMany({
          where: { source },
          orderBy: { wardId: 'asc' },
          select: {
            area: { select: { code: true } },
            provinceName: true,
            wardId: true,
            wardName: true,
            districtId: true,
            legacyWardCode: true,
            manual: true,
          },
        });

      const first = await syncGhnAreas({
        prisma: t.prisma,
        source,
        catalog,
        overrides: {
          S0104: {
            provinceId: HCM._id,
            wardId: 1003002,
            districtId: 1442,
            legacyWardCode: '20109',
          },
        },
      });
      expect(first.unmatched).toEqual([
        expect.objectContaining({ code: 'S0103', reason: 'ward_not_found' }),
      ]);
      const afterFirst = await rows();
      expect(afterFirst.map((r) => [r.area.code, r.wardId, r.manual, r.districtId])).toEqual([
        ['S0101', 1003001, false, null],
        ['S0104', 1003002, true, 1442],
        ['S0102', 1003646, false, null],
      ]);

      // Lan hai khong kem tep hieu chinh: hang tay van con, bang khong doi.
      const second = await syncGhnAreas({ prisma: t.prisma, source, catalog });
      expect(second.mappings).toEqual(first.mappings);
      expect(await rows()).toEqual(afterFirst);

      await expect(
        syncGhnAreas({
          prisma: t.prisma,
          source,
          catalog,
          overrides: { S0103: { provinceId: HCM._id, wardId: 999 } },
        }),
      ).rejects.toThrow('Hieu chinh cho xa S0103');
      const dry = await syncGhnAreas({
        prisma: t.prisma,
        source,
        catalog,
        overrides: { S0104: null },
        dryRun: true,
      });
      expect(dry.unmatched.map((u) => u.code)).toEqual(['S0103', 'S0104']);
      expect(await rows()).toEqual(afterFirst);
    });
  });

  it('P1-1 + P2-7 + P1-3: van don GHN that chan mo phong 409, giu picking o PENDING, giao lai tu FAILED sang DELIVERED va chot COD', async () => {
    const { orderId, orderCode } = await createProcessingCodOrder();
    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4REAL001',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: 'Chờ lấy hàng',
      },
    });

    // P1-1: Admin không được dùng endpoint mô phỏng trên vận đơn GHN thật
    await t.http
      .patch(`/api/admin/orders/${orderId}/shipment/status`)
      .set(adminAuth())
      .send({ status: 'DELIVERED', note: 'Thử bấm mô phỏng' })
      .expect(409);

    // P2-7: Webhook GHN 'picking' chỉ cập nhật sub-status trong PENDING, chưa sang SHIPPED
    const pickingRes = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4REAL001', ClientOrderCode: orderCode, Status: 'picking' })
      .expect(200);
    expect(pickingRes.body).toMatchObject({
      processed: true,
      status: 'PENDING',
      carrierStatus: 'picking',
    });
    const orderAfterPicking = await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(orderAfterPicking.status).toBe('PROCESSING');

    // 'picked' mới bàn giao -> IN_TRANSIT & Order.SHIPPED
    await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4REAL001', Status: 'picked' })
      .expect(200);
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'SHIPPED',
    );

    // 'waiting_to_return' -> FAILED, chưa hủy đơn hay hoàn kho
    await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4REAL001', Status: 'waiting_to_return' })
      .expect(200);
    expect((await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } })).status).toBe(
      'FAILED',
    );

    // P1-3: Giao lại thành công ('delivered') từ FAILED -> DELIVERED + chốt COD SUCCEEDED
    const redelivered = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4REAL001', Status: 'delivered', Description: 'Giao lại thành công' })
      .expect(200);
    expect(redelivered.body).toMatchObject({ processed: true, status: 'DELIVERED' });

    const finalOrder = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true, shipment: true },
    });
    expect(finalOrder.status).toBe('DELIVERED');
    expect(finalOrder.shipment?.status).toBe('DELIVERED');
    expect(finalOrder.payments[0]?.status).toBe('SUCCEEDED');
  });

  it('P1-4 + P2-6: webhook scrap KHONG cong lai ton kho; webhook ClientOrderCode bo qua ban ghi mock hoac lech ma van don', async () => {
    const { orderId, orderCode } = await createProcessingCodOrder();
    const stockBefore = (
      await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } })
    ).quantityOnHand;
    expect(stockBefore).toBe(8); // 10 - 2 sau khi confirm-cod chốt kho

    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4REAL002',
        status: 'IN_TRANSIT',
        isMock: false,
        carrierStatus: 'delivering',
      },
    });

    // P2-6: OrderCode khác vận đơn hiện tại nhưng trùng ClientOrderCode -> phải bị bỏ qua
    const mismatchRes = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4STALE999', ClientOrderCode: orderCode, Status: 'delivered' })
      .expect(200);
    expect(mismatchRes.body).toMatchObject({ processed: false, ignored: true });

    // P1-4: 'scrap' đi vào FAILED, KHÔNG gọi restock tồn kho và KHÔNG hủy COD tự động
    const scrapRes = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4REAL002', Status: 'scrap' })
      .expect(200);
    expect(scrapRes.body).toMatchObject({
      processed: true,
      status: 'FAILED',
      carrierStatus: 'scrap',
    });

    const stockAfterScrap = (
      await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } })
    ).quantityOnHand;
    expect(stockAfterScrap).toBe(8);
    const orderAfterScrap = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    expect(orderAfterScrap.status).toBe('PROCESSING');
    expect(orderAfterScrap.payments[0]?.status).toBe('PENDING');

    // P2-6 (nhánh mock): tạo đơn mới với vận đơn mô phỏng -> webhook GHN trùng ClientOrderCode phải bỏ qua
    await t.http
      .post('/api/cart/items')
      .set(customerAuth())
      .send({ variantId, quantity: 1 })
      .expect(201);
    const second = await createProcessingCodOrder();
    await t.http
      .post(`/api/admin/orders/${second.orderId}/shipment`)
      .set(adminAuth())
      .send({ mode: 'MOCK' })
      .expect(201);

    const mockIgnored = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4FOREIGN', ClientOrderCode: second.orderCode, Status: 'delivered' })
      .expect(200);
    expect(mockIgnored.body).toMatchObject({ processed: false, ignored: true });
    expect(
      (await t.prisma.shipment.findUniqueOrThrow({ where: { orderId: second.orderId } })).status,
    ).toBe('PENDING');

    // Trong khi đó vận đơn mô phỏng vẫn cho phép admin mô phỏng bình thường
    await t.http
      .patch(`/api/admin/orders/${second.orderId}/shipment/status`)
      .set(adminAuth())
      .send({ status: 'IN_TRANSIT', note: 'Mô phỏng lấy hàng' })
      .expect(200);
  });

  it('R2-P1.1 + R2-P1.3 + R2-P2.5: chan route deliver/delivery-failed va ghi de MOCK tren van don GHN that, chan webhook cu ghi de FAILED', async () => {
    const { orderId } = await createProcessingCodOrder();
    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4REAL003',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: 'Chờ lấy hàng',
      },
    });

    // R2-P1.1: GET chi tiết đơn trả actions.markDelivered=false & deliveryFailed=false
    const detailRes = await t.http.get(`/api/admin/orders/${orderId}`).set(adminAuth()).expect(200);
    expect(detailRes.body.actions.markDelivered).toBe(false);
    expect(detailRes.body.actions.deliveryFailed).toBe(false);

    // R2-P1.1: Hai route quản trị thủ công cũ đều phải bị chặn 409 khi đã có vận đơn GHN thật
    await t.http
      .post(`/api/admin/orders/${orderId}/delivered`)
      .set(adminAuth())
      .send({})
      .expect(409);
    await t.http
      .post(`/api/admin/orders/${orderId}/delivery-failed`)
      .set(adminAuth())
      .send({ reason: 'Thử chốt tay khi có GHN thật' })
      .expect(409);

    const stockUnchanged = (
      await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } })
    ).quantityOnHand;
    expect(stockUnchanged).toBe(8);
    const orderUnchanged = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    expect(orderUnchanged.status).toBe('PROCESSING');
    expect(orderUnchanged.payments[0]?.status).toBe('PENDING');

    // R2-P1.3: Request tạo MOCK từ tab cũ không được ghi đè vận đơn GHN thật đang ở PENDING
    await t.http
      .post(`/api/admin/orders/${orderId}/shipment`)
      .set(adminAuth())
      .send({ mode: 'MOCK' })
      .expect(409);
    const shipmentPreserved = await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } });
    expect(shipmentPreserved.trackingNumber).toBe('L4REAL003');
    expect(shipmentPreserved.isMock).toBe(false);

    // R2-P2.5: Webhook waiting_to_return có mốc Time mới hơn -> FAILED; webhook delivering cũ hơn bị bỏ qua
    await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({
        OrderCode: 'L4REAL003',
        Status: 'waiting_to_return',
        Time: '2026-11-20T01:05:00Z',
      })
      .expect(200);

    const staleWebhook = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({
        OrderCode: 'L4REAL003',
        Status: 'delivering',
        Time: '2026-11-20T01:00:00Z',
      })
      .expect(200);
    expect(staleWebhook.body).toMatchObject({ processed: false, ignored: true });
    expect((await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } })).status).toBe(
      'FAILED',
    );

    // Sự kiện giao lại có Time mới hơn (01:10 > 01:05) được chấp nhận
    const newerRedelivery = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({
        OrderCode: 'L4REAL003',
        Status: 'delivering',
        Time: '2026-11-20T01:10:00Z',
      })
      .expect(200);
    expect(newerRedelivery.body).toMatchObject({ processed: true, status: 'IN_TRANSIT' });
    const afterRedelivery = await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } });
    expect(afterRedelivery.status).toBe('IN_TRANSIT');
    expect(afterRedelivery.carrierUpdatedAt?.toISOString()).toBe('2026-11-20T01:10:00.000Z');
  });

  it('R3-P1.1: tao van don GHN ghi intent va chot PROCESSING duoi khoa truoc khi goi GHN, chan dong thoi khach huy / admin cancel-refund / tao MOCK / tao trung', async () => {
    const { GhnCarrierGateway } = await import('../src/modules/shipping/ghn.carrier.js');
    const { PaymentsService } = await import('../src/modules/payments/index.js');
    const ghnGateway = t.app.get(GhnCarrierGateway);
    const vnpay = t.app.get(PaymentsService).gateways.get('VNPAY');
    const origVnpConfigured = vnpay.configured.bind(vnpay);
    const origVnpRefund = vnpay.refund?.bind(vnpay);
    vnpay.configured = () => true;
    vnpay.refund = async () => ({
      requestId: randomUUID(),
      receipt: `REFUND:VNPAY:${randomUUID()}`,
      payload: {},
    });

    // Tạo đơn trả trước CONFIRMED (khách thường có quyền tự hủy + hoàn tiền ở trạng thái CONFIRMED)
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
    const orderCode = created.body.orderCode as string;
    // Đưa đơn sang CONFIRMED kèm thanh toán trả trước SUCCEEDED để mô phỏng đơn trả trước có thể tự hủy
    await t.prisma.order.update({ where: { id: orderId }, data: { status: 'CONFIRMED' } });
    await t.prisma.payment.updateMany({
      where: { orderId },
      data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
    });

    let ghnEntered!: () => void;
    const ghnStarted = new Promise<void>((resolve) => {
      ghnEntered = resolve;
    });
    let releaseGhn!: (value: {
      carrierName: string;
      trackingNumber: string;
      isMock: boolean;
      status: 'PENDING';
      carrierStatus: string;
      statusNote: string;
      expectedDeliveryAt: null;
    }) => void;
    const ghnDeferred = new Promise<{
      carrierName: string;
      trackingNumber: string;
      isMock: boolean;
      status: 'PENDING';
      carrierStatus: string;
      statusNote: string;
      expectedDeliveryAt: null;
    }>((resolve) => {
      releaseGhn = resolve;
    });

    const origConfigured = ghnGateway.configured.bind(ghnGateway);
    const origCreateOrder = ghnGateway.createOrder.bind(ghnGateway);
    ghnGateway.configured = () => true;
    ghnGateway.createOrder = async () => {
      ghnEntered();
      return ghnDeferred;
    };

    try {
      const createPromise = t.http
        .post(`/api/admin/orders/${orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'AUTO' })
        .then((res) => res);

      // Chờ đúng thời điểm Pha 1 đã commit và đang gọi GHN ngoài lock
      await ghnStarted;

      // Lúc này đơn vẫn giữ ở CONFIRMED nhưng đã có bản ghi giữ chỗ `creating#<attemptId>` (isMock=false, trackingNumber=null)
      const midOrder = await t.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { shipment: true },
      });
      expect(midOrder.status).toBe('CONFIRMED');
      expect(midOrder.shipment?.isMock).toBe(false);
      expect(midOrder.shipment?.trackingNumber).toBeNull();
      expect(midOrder.shipment?.carrierStatus).toMatch(/^creating#[0-9a-f]{8}$/);

      // 1. Khách xem chi tiết đơn thấy canCancel=false, gọi tự hủy đơn -> bị chặn 409 (không trả kho, không hoàn tiền)
      const customerMidView = await t.http
        .get(`/api/orders/${orderId}`)
        .set(customerAuth())
        .expect(200);
      expect(customerMidView.body.canCancel).toBe(false);
      expect(customerMidView.body.cancelRefunds).toBe(false);
      // UC-07.3/AC8 (ADR-122): khach khong thay ma giu cho creating#... hay ghi chu noi bo.
      expect(customerMidView.body.shipment.carrierStatus).toBeNull();
      expect(customerMidView.body.shipment.statusNote).toBe(
        'Shop đang tạo vận đơn với đơn vị vận chuyển; mã vận đơn sẽ sớm được cập nhật.',
      );
      // Fixture dat CONFIRMED thang bang prisma (dong 386) nen lich su chi co moc tao don.
      expect(customerMidView.body.history).toEqual([
        { status: 'PENDING_CONFIRMATION', at: expect.any(String) },
      ]);
      await t.http.post(`/api/orders/${orderId}/cancel`).set(customerAuth()).send({}).expect(409);

      // 2. Admin gọi cancel-refund hoặc start-processing -> đều bị chặn 409
      await t.http
        .post(`/api/admin/orders/${orderId}/cancel-refund`)
        .set(adminAuth())
        .send({ reason: 'Thử hủy khi đang tạo GHN' })
        .expect(409);
      await t.http
        .post(`/api/admin/orders/${orderId}/start-processing`)
        .set(adminAuth())
        .send({})
        .expect(409);

      // 3. Admin tab khác bấm tạo MOCK hoặc tạo AUTO trùng -> đều bị chặn 409
      await t.http
        .post(`/api/admin/orders/${orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'MOCK' })
        .expect(409);
      await t.http
        .post(`/api/admin/orders/${orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'AUTO' })
        .expect(409);

      // 4. Webhook đúng ClientOrderCode đến trong lúc đang tạo -> trả 503 để GHN tự động retry sau 5 giây (không mất sự kiện)
      await t.http
        .post('/api/shipping/webhook/ghn')
        .set('x-carrier-token', 'test-ghn-webhook-secret')
        .send({ OrderCode: 'L4CONCURRENT', ClientOrderCode: orderCode, Status: 'picked' })
        .expect(503);

      // Giải phóng GHN trả về mã vận đơn thật -> Pha 2 lưu sạch vào PostgreSQL và chuyển đơn sang PROCESSING
      releaseGhn({
        carrierName: 'GHN',
        trackingNumber: 'L4CONCURRENT',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'Đã tạo vận đơn GHN thành công',
        expectedDeliveryAt: null,
      });

      const finalCreateRes = await createPromise;
      expect(finalCreateRes.status).toBe(201);
      expect(finalCreateRes.body).toMatchObject({
        trackingNumber: 'L4CONCURRENT',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
      });

      const finalOrder = await t.prisma.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { shipment: true },
      });
      expect(finalOrder.status).toBe('PROCESSING');
      expect(finalOrder.shipment?.trackingNumber).toBe('L4CONCURRENT');
      expect(finalOrder.shipment?.carrierStatus).toBe('ready_to_pick');

      // 5. Khi GHN retry lại đúng webhook 'picked' vừa nhận 503 trước đó -> cập nhật thành công lên IN_TRANSIT / SHIPPED
      const retriedWebhook = await t.http
        .post('/api/shipping/webhook/ghn')
        .set('x-carrier-token', 'test-ghn-webhook-secret')
        .send({ OrderCode: 'L4CONCURRENT', ClientOrderCode: orderCode, Status: 'picked' })
        .expect(200);
      expect(retriedWebhook.body).toMatchObject({
        processed: true,
        status: 'IN_TRANSIT',
        carrierStatus: 'picked',
      });
      expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
        'SHIPPED',
      );
    } finally {
      ghnGateway.configured = origConfigured;
      ghnGateway.createOrder = origCreateOrder;
      vnpay.configured = origVnpConfigured;
      vnpay.refund = origVnpRefund;
    }
  });

  it('R3-P2.3: don COD bi GHN huy truoc luc lay hang (cancel) khong bi ket: admin duoc phep huy COD hoan kho hoac tao van don thay the', async () => {
    // Nhánh A: Admin hủy đơn COD & hoàn kho sau khi GHN báo cancel trước lúc lấy hàng
    const { orderId } = await createProcessingCodOrder();
    expect(
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand,
    ).toBe(8);

    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4CANCEL01',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
      },
    });

    await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4CANCEL01', Status: 'cancel' })
      .expect(200);

    // GET chi tiết đơn: vẫn chặn markDelivered, nhưng MỞ deliveryFailed
    const detail = await t.http.get(`/api/admin/orders/${orderId}`).set(adminAuth()).expect(200);
    expect(detail.body.actions.markDelivered).toBe(false);
    expect(detail.body.actions.deliveryFailed).toBe(true);

    // Chốt giao thành công thủ công vẫn bị chặn 409
    await t.http
      .post(`/api/admin/orders/${orderId}/delivered`)
      .set(adminAuth())
      .send({})
      .expect(409);

    // Chốt giao thất bại / hủy COD hoàn kho thành công (hàng vẫn tại kho)
    await t.http
      .post(`/api/admin/orders/${orderId}/delivery-failed`)
      .set(adminAuth())
      .send({ reason: 'GHN hủy vận đơn trước khi lấy hàng, đã kiểm tra hàng còn tại kho' })
      .expect(201);

    expect(
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand,
    ).toBe(10);
    const cancelledOrder = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    expect(cancelledOrder.status).toBe('CANCELLED');
    expect(cancelledOrder.payments[0]?.status).toBe('FAILED');

    // Nhánh B: Đơn thứ 2 bị GHN hủy trước lúc lấy hàng -> Admin tạo vận đơn thay thế thành công
    await t.http
      .post('/api/cart/items')
      .set(customerAuth())
      .send({ variantId, quantity: 1 })
      .expect(201);
    const second = await createProcessingCodOrder();
    await t.prisma.shipment.create({
      data: {
        orderId: second.orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4CANCEL02',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
      },
    });
    await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4CANCEL02', Status: 'cancel' })
      .expect(200);

    const replaced = await t.http
      .post(`/api/admin/orders/${second.orderId}/shipment`)
      .set(adminAuth())
      .send({ mode: 'MOCK' })
      .expect(201);
    expect(replaced.body).toMatchObject({
      status: 'PENDING',
      isMock: true,
    });
    expect(replaced.body.trackingNumber).not.toBe('L4CANCEL02');

    // Webhook muộn của mã GHN đã hủy trước đó phải bị bỏ qua
    const staleOldCancel = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({ OrderCode: 'L4CANCEL02', ClientOrderCode: second.orderCode, Status: 'cancel' })
      .expect(200);
    expect(staleOldCancel.body).toMatchObject({ processed: false, ignored: true });
  });

  it('R4-P1.1 + R4-P2.2 + R4-P2.3: mode GHN that bai giu nguyen quyen khach tu huy CONFIRMED; luot cu (A) sau 45s khong xoa duoc ban ghi giu cho cua luot moi (B); webhook doi soat create_uncertain chuyen CONFIRMED sang PROCESSING', async () => {
    const { GhnCarrierGateway, GhnApiRejectedError } =
      await import('../src/modules/shipping/ghn.carrier.js');
    const { PaymentsService } = await import('../src/modules/payments/index.js');
    const ghnGateway = t.app.get(GhnCarrierGateway);
    const vnpay = t.app.get(PaymentsService).gateways.get('VNPAY');
    const origConfigured = ghnGateway.configured.bind(ghnGateway);
    const origCreateOrder = ghnGateway.createOrder.bind(ghnGateway);
    const origQueryByClientCode = ghnGateway.queryOrderByClientCode.bind(ghnGateway);
    const origVnpConfigured = vnpay.configured.bind(vnpay);
    const origVnpRefund = vnpay.refund?.bind(vnpay);
    vnpay.configured = () => true;
    vnpay.refund = async () => ({
      requestId: randomUUID(),
      receipt: `REFUND:VNPAY:${randomUUID()}`,
      payload: {},
    });

    // Helper tạo đơn trả trước CONFIRMED (đã chốt tồn kho SALE và payment VNPAY SUCCEEDED)
    async function createConfirmedPrepaidOrder() {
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
      const orderCode = created.body.orderCode as string;
      // Chốt kho thông qua confirm-cod rồi đặt về CONFIRMED + VNPAY SUCCEEDED để khớp đơn online đã trả tiền
      await t.http
        .post(`/api/admin/orders/${orderId}/confirm-cod`)
        .set(adminAuth())
        .send({})
        .expect(201);
      await t.prisma.order.update({ where: { id: orderId }, data: { status: 'CONFIRMED' } });
      await t.prisma.payment.updateMany({
        where: { orderId },
        data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
      });
      return { orderId, orderCode };
    }

    try {
      // === Phần 1 (R4-P2.2): mode='GHN' bị từ chối và GHN xác nhận chưa tạo đơn -> xóa intent, giữ đơn ở CONFIRMED, khách vẫn tự hủy & trả kho được ===
      const order1 = await createConfirmedPrepaidOrder();
      expect(
        (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
          .quantityOnHand,
      ).toBe(8);

      ghnGateway.configured = () => true;
      ghnGateway.createOrder = async () => {
        throw new GhnApiRejectedError('Địa chỉ không hợp lệ bên GHN', 400, 400);
      };
      ghnGateway.queryOrderByClientCode = async () => null;

      await t.http
        .post(`/api/admin/orders/${order1.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'GHN' })
        .expect(503);

      const afterFail = await t.prisma.order.findUniqueOrThrow({
        where: { id: order1.orderId },
        include: { shipment: true },
      });
      expect(afterFail.status).toBe('CONFIRMED');
      expect(afterFail.shipment).toBeNull();

      // Khách kiểm tra đơn: canCancel vẫn là true!
      const customerViewAfterFail = await t.http
        .get(`/api/orders/${order1.orderId}`)
        .set(customerAuth())
        .expect(200);
      expect(customerViewAfterFail.body.canCancel).toBe(true);

      // Khách bấm tự hủy đơn thành công -> đơn tự hủy + hoàn tiền tự động (REFUNDED) và hàng hoàn về kho (8 -> 10)
      const cancelRes = await t.http
        .post(`/api/orders/${order1.orderId}/cancel`)
        .set(customerAuth())
        .send({})
        .expect(201);
      expect(['CANCELLED', 'REFUNDED']).toContain(cancelRes.body.status);
      expect(
        (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
          .quantityOnHand,
      ).toBe(10);

      // === Phần 2 (R4-P1.1): Lượt A treo quá 45s, lượt B tiếp quản; khi A thất bại KHÔNG được xóa bản ghi giữ chỗ của B ===
      await t.http
        .post('/api/cart/items')
        .set(customerAuth())
        .send({ variantId, quantity: 1 })
        .expect(201);
      const order2 = await createConfirmedPrepaidOrder();

      let enteredA!: () => void;
      const startedA = new Promise<void>((r) => {
        enteredA = r;
      });
      let rejectA!: (err: unknown) => void;
      const deferredA = new Promise<never>((_r, rej) => {
        rejectA = rej;
      });

      let enteredB!: () => void;
      const startedB = new Promise<void>((r) => {
        enteredB = r;
      });
      let resolveB!: (val: {
        carrierName: string;
        trackingNumber: string;
        isMock: boolean;
        status: 'PENDING';
        carrierStatus: string;
        statusNote: string;
        expectedDeliveryAt: null;
      }) => void;
      const deferredB = new Promise<{
        carrierName: string;
        trackingNumber: string;
        isMock: boolean;
        status: 'PENDING';
        carrierStatus: string;
        statusNote: string;
        expectedDeliveryAt: null;
      }>((r) => {
        resolveB = r;
      });

      let ghnCallCount = 0;
      ghnGateway.createOrder = async () => {
        ghnCallCount += 1;
        if (ghnCallCount === 1) {
          enteredA();
          return deferredA;
        }
        enteredB();
        return deferredB;
      };
      ghnGateway.queryOrderByClientCode = async () => null;

      // Lượt A bắt đầu (mode: GHN)
      const reqA = t.http
        .post(`/api/admin/orders/${order2.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'GHN' })
        .then((res) => res);
      await startedA;

      const shipA = await t.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order2.orderId },
      });
      expect(shipA.carrierStatus).toMatch(/^creating#[0-9a-f]{8}$/);

      // Tua lùi updatedAt 46 giây để mô phỏng lượt A đã quá hạn 45 giây
      await t.prisma.$executeRaw`
        UPDATE public.shipments
        SET updated_at = NOW() - INTERVAL '46 seconds'
        WHERE order_id = ${order2.orderId}::uuid
      `;

      // Lượt B tiếp quản hợp lệ
      const reqB = t.http
        .post(`/api/admin/orders/${order2.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'AUTO' })
        .then((res) => res);
      await startedB;

      const shipB = await t.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order2.orderId },
      });
      expect(shipB.carrierStatus).toMatch(/^creating#[0-9a-f]{8}$/);
      expect(shipB.carrierStatus).not.toBe(shipA.carrierStatus);

      // Lượt A thất bại muộn -> không được xóa bản ghi giữ chỗ của lượt B!
      rejectA(new GhnApiRejectedError('A timeout/fail late', 400, 400));
      const resA = await reqA;
      expect(resA.status).toBe(503);

      const shipStillB = await t.prisma.shipment.findUnique({
        where: { orderId: order2.orderId },
      });
      expect(shipStillB?.carrierStatus).toBe(shipB.carrierStatus);

      // Trong khi B vẫn đang chờ GHN, khách bấm hủy hoặc admin tạo MOCK đều tiếp tục bị chặn 409!
      await t.http
        .post(`/api/orders/${order2.orderId}/cancel`)
        .set(customerAuth())
        .send({})
        .expect(409);
      await t.http
        .post(`/api/admin/orders/${order2.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'MOCK' })
        .expect(409);

      // Lượt B hoàn tất -> ghi vận đơn thật và chuyển đơn sang PROCESSING
      resolveB({
        carrierName: 'GHN',
        trackingNumber: 'L4TAKEOVER_B',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'Lượt B thành công',
        expectedDeliveryAt: null,
      });
      const resB = await reqB;
      expect(resB.status).toBe(201);
      expect(resB.body.trackingNumber).toBe('L4TAKEOVER_B');
      expect(
        (await t.prisma.order.findUniqueOrThrow({ where: { id: order2.orderId } })).status,
      ).toBe('PROCESSING');

      // === Phần 3 (R4-P2.3): Đơn CONFIRMED đang ở create_uncertain nhận webhook ready_to_pick -> điền trackingNumber và chuyển đơn sang PROCESSING ===
      await t.http
        .post('/api/cart/items')
        .set(customerAuth())
        .send({ variantId, quantity: 1 })
        .expect(201);
      const order3 = await createConfirmedPrepaidOrder();
      await t.prisma.shipment.create({
        data: {
          orderId: order3.orderId,
          carrierName: 'GHN',
          trackingNumber: null,
          status: 'PENDING',
          isMock: false,
          carrierStatus: 'create_uncertain',
          statusNote: 'Chờ đối soát',
        },
      });

      const whReconciled = await t.http
        .post('/api/shipping/webhook/ghn')
        .set('x-carrier-token', 'test-ghn-webhook-secret')
        .send({
          OrderCode: 'L4WHRECONCILE',
          ClientOrderCode: order3.orderCode,
          Status: 'ready_to_pick',
        })
        .expect(200);
      expect(whReconciled.body).toMatchObject({
        processed: true,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
      });
      const order3AfterWh = await t.prisma.order.findUniqueOrThrow({
        where: { id: order3.orderId },
        include: { shipment: true },
      });
      expect(order3AfterWh.status).toBe('PROCESSING');
      expect(order3AfterWh.shipment?.trackingNumber).toBe('L4WHRECONCILE');

      // === Phần 4 (R5-P1 & R5-P2): Chặn hai chiều giữa POST /admin/payments/:id/refund và tạo vận đơn GHN; không ghi lùi carrierStatus khi lượt cũ về muộn trùng mã ===
      await t.http
        .post('/api/cart/items')
        .set(customerAuth())
        .send({ variantId, quantity: 1 })
        .expect(201);
      const order4 = await createConfirmedPrepaidOrder();
      const payment4 = await t.prisma.payment.findFirstOrThrow({
        where: { orderId: order4.orderId, status: 'SUCCEEDED' },
      });

      let vnpayRefundCalls = 0;
      vnpay.refund = async () => {
        vnpayRefundCalls += 1;
        return {
          requestId: 'VNP_R5_REFUND',
          receipt: 'VNP_R5_RECEIPT',
          payload: { vnp_ResponseCode: '00' },
        };
      };

      let resolveGhn4A!: (res: Awaited<ReturnType<typeof origCreateOrder>>) => void;
      const startedGhn4A = new Promise<void>((resolve) => {
        ghnGateway.createOrder = () => {
          resolve();
          return new Promise<Awaited<ReturnType<typeof origCreateOrder>>>((res) => {
            resolveGhn4A = res;
          });
        };
      });

      // 4a. Trong lúc GHN đang tạo vận đơn (creating#...), POST /admin/payments/:id/refund phải bị chặn 409 và không gọi cổng thanh toán
      const reqShip4A = t.http
        .post(`/api/admin/orders/${order4.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'GHN' })
        .then((res) => res);
      await startedGhn4A;

      await t.http
        .post(`/api/admin/payments/${payment4.id}/refund`)
        .set(adminAuth())
        .send({ reason: 'Hoàn tiền trực tiếp khi đang tạo GHN' })
        .expect(409);
      expect(vnpayRefundCalls).toBe(0);

      // 4b. Tua lùi 46 giây để lượt 4B tiếp quản và đối soát thấy vận đơn đã ở trạng thái picking (mốc 10:05)
      await t.prisma.$executeRaw`
        UPDATE public.shipments
        SET updated_at = NOW() - INTERVAL '46 seconds'
        WHERE order_id = ${order4.orderId}::uuid
      `;
      ghnGateway.queryOrderByClientCode = async () => ({
        carrierName: 'GHN',
        trackingNumber: 'L4R5_SAME_TRACK',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'picking',
        statusNote: 'Tài xế GHN đang đến lấy hàng',
        expectedDeliveryAt: null,
        occurredAt: '2026-11-20T10:05:00.000Z',
      });

      const resShip4B = await t.http
        .post(`/api/admin/orders/${order4.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'AUTO' })
        .expect(201);
      expect(resShip4B.body).toMatchObject({
        trackingNumber: 'L4R5_SAME_TRACK',
        status: 'PENDING',
        carrierStatus: 'picking',
      });

      // Lượt 4A trả về muộn cùng mã L4R5_SAME_TRACK nhưng carrierStatus = ready_to_pick (không có occurredAt)
      resolveGhn4A({
        carrierName: 'GHN',
        trackingNumber: 'L4R5_SAME_TRACK',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'Đã tạo vận đơn trên GHN',
        expectedDeliveryAt: null,
      });
      const resShip4A = await reqShip4A;
      expect(resShip4A.status).toBe(201);
      // Không được ghi lùi carrierStatus từ picking về ready_to_pick!
      expect(resShip4A.body.carrierStatus).toBe('picking');
      const ship4InDb = await t.prisma.shipment.findUniqueOrThrow({
        where: { orderId: order4.orderId },
      });
      expect(ship4InDb.carrierStatus).toBe('picking');
      expect(ship4InDb.carrierUpdatedAt?.toISOString()).toBe('2026-11-20T10:05:00.000Z');

      // 4c. Chiều ngược lại: Đơn đang có lệnh hoàn tiền chờ kết quả (REFUND-INTENT RECEIVED) thì từ chối tạo vận đơn (cả GHN và MOCK)
      await t.http
        .post('/api/cart/items')
        .set(customerAuth())
        .send({ variantId, quantity: 1 })
        .expect(201);
      const order5 = await createConfirmedPrepaidOrder();
      const payment5 = await t.prisma.payment.findFirstOrThrow({
        where: { orderId: order5.orderId, status: 'SUCCEEDED' },
      });

      let ghnCallsForOrder5 = 0;
      ghnGateway.createOrder = async () => {
        ghnCallsForOrder5 += 1;
        return {
          carrierName: 'GHN',
          trackingNumber: 'L4R5_SHOULD_NOT_CREATE',
          isMock: false,
          status: 'PENDING',
          carrierStatus: 'ready_to_pick',
          statusNote: 'Không được gọi',
          expectedDeliveryAt: null,
        };
      };

      // Lệnh hoàn còn chờ đối soát; đơn CONFIRMED không hoàn thẳng qua API được nữa (BUG-044) nên ghi thẳng vào sổ.
      await t.prisma.paymentTransaction.create({
        data: {
          paymentId: payment5.id,
          gateway: 'VNPAY',
          externalTransactionId: `REFUND-INTENT:${randomUUID()}`,
          status: 'RECEIVED',
          payload: { amount: payment5.amount.toFixed(2), reason: 'Hoàn tiền bị treo chờ đối soát' },
        },
      });

      // Khi REFUND-INTENT đang RECEIVED, mọi yêu cầu tạo vận đơn (GHN, AUTO, MOCK) đều bị chặn 409 dưới khóa đơn
      await t.http
        .post(`/api/admin/orders/${order5.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'GHN' })
        .expect(409);
      await t.http
        .post(`/api/admin/orders/${order5.orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'MOCK' })
        .expect(409);
      expect(ghnCallsForOrder5).toBe(0);
    } finally {
      ghnGateway.configured = origConfigured;
      ghnGateway.createOrder = origCreateOrder;
      ghnGateway.queryOrderByClientCode = origQueryByClientCode;
      vnpay.configured = origVnpConfigured;
      vnpay.refund = origVnpRefund;
    }
  });

  describe('vận hành GHN: in nhãn, poll, production', () => {
    const isGhnUrl = (url: unknown) => String(url).includes('ghn.vn');

    async function ghnGateway() {
      const { GhnCarrierGateway } = await import('../src/modules/shipping/ghn.carrier.js');
      return t.app.get(GhnCarrierGateway);
    }

    function stubGhnFetch(respond: (url: string) => Response) {
      const realFetch = globalThis.fetch;
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (!isGhnUrl(url)) return realFetch(url, init);
        return respond(String(url));
      });
      return { spy, ghnCalls: () => spy.mock.calls.filter(([url]) => isGhnUrl(url)) };
    }

    async function realShipment(orderId: string, trackingNumber: string) {
      await t.prisma.shipment.create({
        data: {
          orderId,
          carrierName: 'GHN',
          trackingNumber,
          status: 'PENDING',
          isMock: false,
          carrierStatus: 'ready_to_pick',
        },
      });
    }

    async function asProduction() {
      const { ConfigService } = await import('@nestjs/config');
      const config = t.app.get(ConfigService);
      const original = config.get.bind(config);
      return vi
        .spyOn(config, 'get')
        .mockImplementation(((key: string, options?: unknown) =>
          key === 'NODE_ENV' ? 'production' : original(key, options)) as typeof config.get);
    }

    it('UC-12.2/AC8 in nhãn A5 lấy token GHN cho vận đơn thật; vận đơn mô phỏng trả 409', async () => {
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L81LABEL');
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      const fetchStub = stubGhnFetch(
        () =>
          new Response(JSON.stringify({ code: 200, data: { token: 'tok-a5' } }), { status: 200 }),
      );
      try {
        const res = await t.http
          .get(`/api/admin/orders/${orderId}/shipment/label`)
          .set(adminAuth())
          .expect(200);
        expect(res.body.url).toBe(
          'https://dev-online-gateway.ghn.vn/a5/public-api/printA5?token=tok-a5',
        );
        const [[url, init]] = fetchStub.ghnCalls();
        expect(String(url)).toMatch(/\/v2\/a5\/gen-token$/);
        expect(JSON.parse(String(init?.body))).toEqual({ order_codes: ['L81LABEL'] });

        await t.prisma.shipment.update({ where: { orderId }, data: { isMock: true } });
        await t.http
          .get(`/api/admin/orders/${orderId}/shipment/label`)
          .set(adminAuth())
          .expect(409);
        expect(fetchStub.ghnCalls()).toHaveLength(1);
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });

    it('UC-12.2/AC9 poll hỏi GHN vận đơn thật chưa kết thúc, cập nhật trạng thái; lỗi GHN chỉ đếm, bỏ qua vận đơn mô phỏng', async () => {
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L81POLL');
      await t.http
        .post('/api/cart/items')
        .set(customerAuth())
        .send({ variantId, quantity: 2 })
        .expect(201);
      const second = await createProcessingCodOrder();
      const { ShippingService } = await import('../src/modules/shipping/shipping.service.js');
      const shipping = t.app.get(ShippingService);
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      let reply: () => Response = () =>
        new Response(
          JSON.stringify({ code: 200, data: { order_code: 'L81POLL', status: 'picked' } }),
          { status: 200 },
        );
      const fetchStub = stubGhnFetch(() => reply());
      try {
        expect(await shipping.pollActiveShipments()).toEqual({ checked: 1, changed: 1, failed: 0 });
        const order = await t.prisma.order.findUniqueOrThrow({
          where: { id: orderId },
          include: { shipment: true },
        });
        expect(order.shipment?.status).toBe('IN_TRANSIT');
        expect(order.status).toBe('SHIPPED');

        reply = () => new Response('gateway down', { status: 502 });
        expect(await shipping.pollActiveShipments()).toEqual({ checked: 1, changed: 0, failed: 1 });
        expect((await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } })).status).toBe(
          'IN_TRANSIT',
        );

        // Hai van don con lai: mot chua co carrierStatus (NULL) van duoc hoi; lo 1 dong van duyet het.
        await realShipment(second.orderId, 'L81POLL2');
        await t.prisma.shipment.update({
          where: { orderId: second.orderId },
          data: { carrierStatus: null },
        });
        reply = () => new Response('gateway down', { status: 502 });
        expect(await shipping.pollActiveShipments({ batchSize: 1 })).toEqual({
          checked: 2,
          changed: 0,
          failed: 2,
        });
        expect(await shipping.pollActiveShipments({ batchSize: 1, maxPerRun: 1 })).toEqual({
          checked: 1,
          changed: 0,
          failed: 1,
        });

        // GHN da huy (cancel) la trang thai cuoi: khong hoi lai.
        await t.prisma.shipment.update({
          where: { orderId: second.orderId },
          data: { status: 'FAILED', carrierStatus: 'cancel' },
        });
        await t.prisma.shipment.update({ where: { orderId }, data: { isMock: true } });
        const callsBefore = fetchStub.ghnCalls().length;
        expect(await shipping.pollActiveShipments()).toEqual({ checked: 0, changed: 0, failed: 0 });
        expect(fetchStub.ghnCalls()).toHaveLength(callsBefore);
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });

    it('UC-12.2/AC10 production không tạo vận đơn mô phỏng hay nhập tay, không cập nhật mô phỏng', async () => {
      const { orderId } = await createProcessingCodOrder();
      const production = await asProduction();
      try {
        const config = await t.http
          .get('/api/admin/orders/shipping/config')
          .set(adminAuth())
          .expect(200);
        expect(config.body.mockAllowed).toBe(false);
        await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'MOCK' })
          .expect(409);
        await t.http
          .post(`/api/admin/orders/${orderId}/shipment`)
          .set(adminAuth())
          .send({ mode: 'AUTO' })
          .expect(409);
        expect(await t.prisma.shipment.count({ where: { orderId } })).toBe(0);
      } finally {
        production.mockRestore();
      }

      await t.http
        .post(`/api/admin/orders/${orderId}/shipment`)
        .set(adminAuth())
        .send({ mode: 'MOCK' })
        .expect(201);
      const again = await asProduction();
      try {
        await t.http
          .patch(`/api/admin/orders/${orderId}/shipment/status`)
          .set(adminAuth())
          .send({ status: 'IN_TRANSIT' })
          .expect(409);
      } finally {
        again.mockRestore();
      }
      expect((await t.prisma.shipment.findUniqueOrThrow({ where: { orderId } })).status).toBe(
        'PENDING',
      );
    });

    /** GHN gia: switch-status tra `result` theo `accept`, detail tra trang thai `status`. */
    function ghnLifecycle(code: string, state: { accept: boolean; status: string }) {
      return stubGhnFetch((url) => {
        if (url.includes('/v2/switch-status/'))
          return new Response(
            JSON.stringify({
              code: 200,
              data: [
                {
                  order_code: code,
                  result: state.accept,
                  message: state.accept ? 'OK' : 'Không được phép cập nhật picked => cancel',
                },
              ],
            }),
            { status: 200 },
          );
        return new Response(
          JSON.stringify({ code: 200, data: { order_code: code, status: state.status } }),
          { status: 200 },
        );
      });
    }

    const stockOf = async () =>
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand;

    /** Don trong hang doi can xu ly va so hoan con lai khac null: admin hoan duoc o day. */
    async function expectInRefundQueue(orderId: string) {
      const page = (
        await t.http.get('/api/admin/orders?attention=true').set(adminAuth()).expect(200)
      ).body;
      expect(page.items.map((row: { id: string }) => row.id)).toContain(orderId);
      const detail = (await t.http.get(`/api/admin/orders/${orderId}`).set(adminAuth())).body;
      expect(detail.ledgers[0]?.refundableAmount).not.toBeNull();
    }

    it('UC-12.2/AC11 admin huỷ đơn COD có vận đơn GHN chưa lấy: huỷ trên GHN rồi trả kho, COD không tính bom hàng; GHN từ chối thì giữ nguyên', async () => {
      const before = await stockOf();
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L145CANCEL');
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      const state = { accept: false, status: 'picking' };
      const fetchStub = ghnLifecycle('L145CANCEL', state);
      try {
        const detail = await t.http
          .get(`/api/admin/orders/${orderId}`)
          .set(adminAuth())
          .expect(200);
        expect(detail.body.actions.cancelWithCarrier).toBe(true);

        const refused = await t.http
          .post(`/api/admin/orders/${orderId}/cancel-with-carrier`)
          .set(adminAuth())
          .send({ reason: 'Khách gọi huỷ' })
          .expect(409);
        expect(refused.body.message).toContain('Không được phép cập nhật');
        expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
          'PROCESSING',
        );
        expect(await stockOf()).toBe(before - 2);

        state.accept = true;
        state.status = 'cancel';
        const res = await t.http
          .post(`/api/admin/orders/${orderId}/cancel-with-carrier`)
          .set(adminAuth())
          .send({ reason: 'Khách gọi huỷ' })
          .expect(201);
        expect(res.body.status).toBe('CANCELLED');
        const switchCalls = fetchStub
          .ghnCalls()
          .filter(([url]) => String(url).includes('/v2/switch-status/cancel'));
        expect(switchCalls).toHaveLength(2);
        expect(JSON.parse(String(switchCalls[1]![1]?.body))).toEqual({
          order_codes: ['L145CANCEL'],
        });
        const order = await t.prisma.order.findUniqueOrThrow({
          where: { id: orderId },
          include: { shipment: true, payments: true },
        });
        expect(order.shipment).toMatchObject({ status: 'FAILED', carrierStatus: 'cancel' });
        expect(order.payments[0]?.status).toBe('CANCELLED');
        expect(await stockOf()).toBe(before);
        // Viec 145: shop huy van don khong phai giao that bai; khach chi nhan thong bao huy.
        const titles = (
          await t.prisma.notification.findMany({
            where: { orderId, forAdmin: false },
            orderBy: { createdAt: 'asc' },
          })
        ).map((n) => n.title);
        expect(titles.some((title) => title.includes('giao hàng chưa thành công'))).toBe(false);
        expect(titles.some((title) => /huỷ|hủy/i.test(title))).toBe(true);
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });

    it('UC-12.2/AC11 admin huỷ đơn trả trước có vận đơn GHN chưa lấy: đơn huỷ, tiền giữ nguyên và vào hàng đợi hoàn tiền', async () => {
      const before = await stockOf();
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L145PAID');
      await t.prisma.payment.updateMany({
        where: { orderId },
        data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
      });
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      const fetchStub = ghnLifecycle('L145PAID', { accept: true, status: 'cancel' });
      try {
        await t.http
          .post(`/api/admin/orders/${orderId}/cancel-with-carrier`)
          .set(adminAuth())
          .send({ reason: 'Hết hàng mẫu' })
          .expect(201);
        const order = await t.prisma.order.findUniqueOrThrow({
          where: { id: orderId },
          include: { payments: true },
        });
        expect(order.status).toBe('CANCELLED');
        expect(order.payments[0]?.status).toBe('SUCCEEDED');
        expect(await stockOf()).toBe(before);
        await expectInRefundQueue(orderId);
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });

    it('UC-12.2/AC12 đơn trả trước giao thất bại: yêu cầu hoàn về shop, hàng về kho thì cộng tồn và huỷ đơn để hoàn tiền; phát lại không cộng hai lần', async () => {
      const before = await stockOf();
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L145RETURN');
      await t.prisma.shipment.update({
        where: { orderId },
        data: { status: 'FAILED', carrierStatus: 'waiting_to_return' },
      });
      await t.prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED' } });
      await t.prisma.payment.updateMany({
        where: { orderId },
        data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
      });
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      const state = { accept: true, status: 'return' };
      const fetchStub = ghnLifecycle('L145RETURN', state);
      try {
        await t.http
          .post(`/api/admin/orders/${orderId}/shipment/return`)
          .set(adminAuth())
          .expect(201);
        expect(
          fetchStub.ghnCalls().some(([url]) => String(url).includes('/v2/switch-status/return')),
        ).toBe(true);
        expect((await t.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
          'SHIPPED',
        );

        state.status = 'returned';
        await t.http
          .post(`/api/admin/orders/${orderId}/shipment/sync`)
          .set(adminAuth())
          .expect(201);
        const order = await t.prisma.order.findUniqueOrThrow({
          where: { id: orderId },
          include: { shipment: true, payments: true },
        });
        expect(order.status).toBe('CANCELLED');
        expect(order.shipment?.status).toBe('RETURNED');
        expect(order.payments[0]?.status).toBe('SUCCEEDED');
        expect(await stockOf()).toBe(before);
        await expectInRefundQueue(orderId);

        await t.http
          .post(`/api/admin/orders/${orderId}/shipment/sync`)
          .set(adminAuth())
          .expect(201);
        expect(await stockOf()).toBe(before);
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });

    it('UC-12.2/AC13 giao lại vận đơn đang lưu kho GHN; lệnh không hợp trạng thái GHN trả 409 mà không gọi GHN', async () => {
      const { orderId } = await createProcessingCodOrder();
      await realShipment(orderId, 'L145AGAIN');
      await t.prisma.shipment.update({
        where: { orderId },
        data: { status: 'IN_TRANSIT', carrierStatus: 'storing' },
      });
      const configured = vi.spyOn(await ghnGateway(), 'configured').mockReturnValue(true);
      const state = { accept: true, status: 'storing' };
      const fetchStub = ghnLifecycle('L145AGAIN', state);
      try {
        await t.http
          .post(`/api/admin/orders/${orderId}/shipment/cancel`)
          .set(adminAuth())
          .expect(409);
        expect(fetchStub.ghnCalls()).toHaveLength(0);

        await t.http
          .post(`/api/admin/orders/${orderId}/shipment/redeliver`)
          .set(adminAuth())
          .expect(201);
        const [[url, init]] = fetchStub.ghnCalls();
        expect(String(url)).toMatch(/\/v2\/switch-status\/storing$/);
        expect(JSON.parse(String(init?.body))).toEqual({ order_codes: ['L145AGAIN'] });
      } finally {
        fetchStub.spy.mockRestore();
        configured.mockRestore();
      }
    });
  });

  it('BUG-045: đơn trả trước (VNPAY SUCCEEDED) bị GHN hoàn hàng (returned) trả kho, nhả voucher, chuyển CANCELLED vào ?attention=true và mở khóa hoàn tiền', async () => {
    const voucher = await t.prisma.voucher.create({
      data: {
        code: 'PREPAIDRETURN50K',
        status: 'ACTIVE',
        discountType: 'FIXED_AMOUNT',
        discountValue: '50000.00',
        usageLimit: 1,
        perUserLimit: 1,
      },
    });

    const quote = await t.http
      .post('/api/checkout/preview')
      .set(customerAuth())
      .send({ addressId, voucherCode: voucher.code })
      .expect(201);
    const created = await t.http
      .post('/api/checkout/orders')
      .set(customerAuth())
      .send({
        addressId,
        voucherCode: voucher.code,
        fingerprint: quote.body.fingerprint,
        idempotencyKey: randomUUID(),
        gateway: 'COD',
      })
      .expect(201);
    const orderId = created.body.id as string;
    const orderCode = created.body.orderCode as string;

    await t.http
      .post(`/api/admin/orders/${orderId}/confirm-cod`)
      .set(adminAuth())
      .send({})
      .expect(201);
    // Giả lập đơn trả trước VNPAY SUCCEEDED đang SHIPPED với vận đơn GHN thật
    await t.prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED' } });
    await t.prisma.payment.updateMany({
      where: { orderId },
      data: { gateway: 'VNPAY', status: 'SUCCEEDED' },
    });
    await t.prisma.shipment.create({
      data: {
        orderId,
        carrierName: 'GHN',
        trackingNumber: 'L4PREPAIDRET01',
        status: 'FAILED',
        isMock: false,
        carrierStatus: 'returning',
      },
    });

    expect(
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand,
    ).toBe(8);
    expect(await t.prisma.voucherUsage.count({ where: { orderId } })).toBe(1);

    // GHN gửi webhook `returned` (hàng đã hoàn về tới kho shop)
    const webhookRes = await t.http
      .post('/api/shipping/webhook/ghn')
      .set('x-carrier-token', 'test-ghn-webhook-secret')
      .send({
        OrderCode: 'L4PREPAIDRET01',
        ClientOrderCode: orderCode,
        Status: 'returned',
        Description: 'Đã hoàn hàng về kho shop',
      })
      .expect(200);
    expect(webhookRes.body).toMatchObject({
      processed: true,
      status: 'RETURNED',
      carrierStatus: 'returned',
    });

    // 1. Tồn kho được hoàn lại đủ (8 -> 10) và lượt voucher được nhả (1 -> 0)
    expect(
      (await t.prisma.inventory.findUniqueOrThrow({ where: { productVariantId: variantId } }))
        .quantityOnHand,
    ).toBe(10);
    expect(await t.prisma.voucherUsage.count({ where: { orderId } })).toBe(0);

    // 2. Đơn chuyển CANCELLED, payment vẫn SUCCEEDED để admin/khách xử lý hoàn tiền
    const updatedOrder = await t.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { payments: true },
    });
    expect(updatedOrder.status).toBe('CANCELLED');
    expect(updatedOrder.payments[0]?.status).toBe('SUCCEEDED');

    // 3. Xuất hiện trong hàng đợi cần xử lý của admin (?attention=true)
    const attentionRes = await t.http
      .get('/api/admin/orders?attention=true')
      .set(adminAuth())
      .expect(200);
    expect(attentionRes.body.items.some((item: { id: string }) => item.id === orderId)).toBe(true);

    // 4. Luồng chọn kênh hoàn tiền đã mở khóa (không còn kẹt 0đ / 409)
    const optionsRes = await t.http
      .get(`/api/orders/${orderId}/returns/refund-options`)
      .set(customerAuth())
      .expect(200);
    expect(optionsRes.body.items).toHaveLength(1);
    expect(Number(optionsRes.body.items[0].amount)).toBeGreaterThan(0);
  });

  it('BUG-047 / RT-15: OrdersService.lock chuẩn hóa UUID hoa/thường dùng chung khóa advisory trên PostgreSQL thật', async () => {
    const { OrdersService } = await import('../src/modules/orders/orders.service.js');
    const ordersService = t.app.get(OrdersService);
    const { orderId } = await createProcessingCodOrder();
    const upperId = orderId.toUpperCase();
    const lowerId = orderId.toLowerCase();
    expect(upperId).not.toBe(lowerId);

    const timeline: string[] = [];
    let releaseFirst!: () => void;
    const firstAcquired = new Promise<void>((resolve) => {
      void t.prisma.$transaction(async (tx) => {
        await ordersService.lock(upperId, tx);
        timeline.push('first-acquired');
        resolve();
        await new Promise<void>((done) => {
          releaseFirst = done;
        });
        timeline.push('first-releasing');
      });
    });

    await firstAcquired;
    const secondTx = t.prisma.$transaction(async (tx) => {
      await ordersService.lock(lowerId, tx);
      timeline.push('second-acquired');
    });

    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(timeline).toEqual(['first-acquired']);
    releaseFirst();
    await secondTx;
    expect(timeline).toEqual(['first-acquired', 'first-releasing', 'second-acquired']);
  });

  describe('PH-02 Issue #194: báo giá phí ship GHN, QUOTE_CHANGED, rơi về bảng phí và lưu cước vào đơn', () => {
    it('tính phí GHN khác nhau theo hai xã ở hai tỉnh, lưu cước thật vào đơn, trả QUOTE_CHANGED khi phí đổi và rơi về bảng phí khi GHN lỗi', async () => {
      const { GhnCarrierGateway } = await import('../src/modules/shipping/ghn.carrier.js');
      const { ShippingService } = await import('../src/modules/shipping/shipping.service.js');
      const { syncGhnAreas } = await import('../src/modules/shipping/ghn-area-sync.js');

      const gateway = t.app.get(GhnCarrierGateway);
      const shippingService = t.app.get(ShippingService);

      // Tạo thêm một tỉnh/xã thứ hai (Hà Nội) và gán vào cùng zone nội địa
      const hanoi = await t.prisma.administrativeArea.create({
        data: { code: 'S02', name: 'Thành phố Hà Nội', level: 'PROVINCE' },
      });
      const hoanKiem = await t.prisma.administrativeArea.create({
        data: { code: 'S0201', name: 'Phường Hoàn Kiếm', level: 'COMMUNE', parentId: hanoi.id },
      });
      const customer = await t.prisma.user.findUniqueOrThrow({
        where: { email: 'ship-customer@fixture.test' },
      });
      const hanoiAddress = await t.prisma.address.create({
        data: {
          userId: customer.id,
          administrativeAreaId: hoanKiem.id,
          recipientName: 'Khách Hà Nội',
          phone: '0909888777',
          detailAddress: '10 Đinh Tiên Hoàng',
          isDefault: false,
        },
      });
      await seedShipping(t.prisma);

      await syncGhnAreas({
        prisma: t.prisma,
        source: gateway.mappingSource(),
        catalog: {
          provinces: [
            { _id: 1000001, name: 'Thành phố Hồ Chí Minh', status: 1 },
            { _id: 1000002, name: 'Thành phố Hà Nội', status: 1 },
          ],
          wards: [
            { _id: 1003001, name: 'Phường Bến Nghé', parent_id: 1000001, status: 1 },
            { _id: 1004001, name: 'Phường Hoàn Kiếm', parent_id: 1000002, status: 1 },
          ],
        },
      });

      const configuredSpy = vi.spyOn(gateway, 'configured').mockReturnValue(true);
      let hcmFee = 22000;
      let ghnShouldFail = false;
      const realFetch = globalThis.fetch;
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const str = String(url);
        if (!str.includes('ghn.vn')) return realFetch(url, init);
        if (ghnShouldFail) {
          return new Response(JSON.stringify({ code: 500, message: 'GHN down' }), { status: 500 });
        }
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
        if (str.endsWith('/v2/shipping-order/fee')) {
          const total = body.to_ward_id_v2 === 1004001 ? 38000 : hcmFee;
          return new Response(JSON.stringify({ code: 200, data: { total } }), { status: 200 });
        }
        if (str.endsWith('/v2/shipping-order/leadtime')) {
          const estimate =
            body.to_ward_id_v2 === 1004001 ? '2026-12-08T10:00:00Z' : '2026-12-05T10:00:00Z';
          return new Response(
            JSON.stringify({ code: 200, data: { leadtime_order: { to_estimate_date: estimate } } }),
            { status: 200 },
          );
        }
        throw new Error(`Unexpected GHN URL: ${str}`);
      });

      try {
        shippingService.clearQuoteCache();

        // 1. Hai xã ở hai tỉnh nhận phí GHN và ngày giao dự kiến khác nhau
        const hcmPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId })
          .expect(201);
        expect(hcmPreview.body).toMatchObject({
          shippingFeeAmount: '22000.00',
          shippingFeeSource: 'GHN',
          estimatedDeliveryAt: '2026-12-05T10:00:00.000Z',
          totalAmount: '422000.00',
        });

        const hnPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId: hanoiAddress.id })
          .expect(201);
        expect(hnPreview.body).toMatchObject({
          shippingFeeAmount: '38000.00',
          shippingFeeSource: 'GHN',
          estimatedDeliveryAt: '2026-12-08T10:00:00.000Z',
          totalAmount: '438000.00',
        });

        // 2. Phí GHN thay đổi giữa preview và create -> 409 QUOTE_CHANGED
        hcmFee = 29000;
        shippingService.clearQuoteCache();
        const changedRes = await t.http
          .post('/api/checkout/orders')
          .set(customerAuth())
          .send({
            addressId,
            fingerprint: hcmPreview.body.fingerprint,
            idempotencyKey: randomUUID(),
            gateway: 'COD',
          })
          .expect(409);
        expect(changedRes.body.code).toBe('QUOTE_CHANGED');

        // Preview lại nhận phí mới 29000 -> đặt đơn thành công và lưu cước vào bảng orders
        const freshPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId })
          .expect(201);
        expect(freshPreview.body.shippingFeeAmount).toBe('29000.00');
        const createdOrder = await t.http
          .post('/api/checkout/orders')
          .set(customerAuth())
          .send({
            addressId,
            fingerprint: freshPreview.body.fingerprint,
            idempotencyKey: randomUUID(),
            gateway: 'COD',
          })
          .expect(201);
        expect(createdOrder.body).toMatchObject({
          shippingFeeAmount: '29000.00',
          shippingFeeSource: 'GHN',
          estimatedDeliveryAt: '2026-12-05T10:00:00.000Z',
        });
        expect(createdOrder.body.carrierShippingFee).toBeUndefined();

        const adminDetail = await t.http
          .get(`/api/admin/orders/${createdOrder.body.id}`)
          .set(adminAuth())
          .expect(200);
        expect(adminDetail.body).toMatchObject({
          shippingFeeAmount: '29000.00',
          carrierShippingFee: '29000.00',
          shippingFeeSource: 'GHN',
          estimatedDeliveryAt: '2026-12-05T10:00:00.000Z',
        });

        // 3. Tắt/lỗi GHN -> rơi về biểu phí 30.000đ và đặt hàng vẫn thành công
        ghnShouldFail = true;
        shippingService.clearQuoteCache();
        const fallbackPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId: hanoiAddress.id })
          .expect(201);
        expect(fallbackPreview.body).toMatchObject({
          shippingFeeAmount: '30000.00',
          shippingFeeSource: 'RATE_TABLE',
          estimatedDeliveryAt: null,
          totalAmount: '430000.00',
        });
        const fallbackOrder = await t.http
          .post('/api/checkout/orders')
          .set(customerAuth())
          .send({
            addressId: hanoiAddress.id,
            fingerprint: fallbackPreview.body.fingerprint,
            idempotencyKey: randomUUID(),
            gateway: 'COD',
          })
          .expect(201);
        expect(fallbackOrder.body).toMatchObject({
          shippingFeeAmount: '30000.00',
          shippingFeeSource: 'RATE_TABLE',
          estimatedDeliveryAt: null,
        });

        // 4. Đơn đạt ngưỡng miễn phí ship (>= 500k): khách trả 0đ, admin vẫn thấy cước GHN thật để đối chiếu
        ghnShouldFail = false;
        shippingService.clearQuoteCache();
        await t.http
          .post('/api/cart/items')
          .set(customerAuth())
          .send({ variantId, quantity: 1 })
          .expect(201); // tổng 3 món * 200k = 600k >= 500k
        const freePreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId: hanoiAddress.id })
          .expect(201);
        expect(freePreview.body).toMatchObject({
          subtotalAmount: '600000.00',
          shippingFeeAmount: '0.00',
          shippingFeeSource: 'GHN',
          totalAmount: '600000.00',
        });
        const freeOrder = await t.http
          .post('/api/checkout/orders')
          .set(customerAuth())
          .send({
            addressId: hanoiAddress.id,
            fingerprint: freePreview.body.fingerprint,
            idempotencyKey: randomUUID(),
            gateway: 'COD',
          })
          .expect(201);
        const freeAdminDetail = await t.http
          .get(`/api/admin/orders/${freeOrder.body.id}`)
          .set(adminAuth())
          .expect(200);
        expect(freeAdminDetail.body).toMatchObject({
          shippingFeeAmount: '0.00',
          carrierShippingFee: '38000.00',
          shippingFeeSource: 'GHN',
        });

        // 5. Đổi ngưỡng freeship động qua cài đặt shop (#196): tăng lên 700k -> tính lại phí GHN; đặt 0 -> freeship mọi đơn
        await t.http
          .patch('/api/admin/settings')
          .set(adminAuth())
          .send({ freeShipThreshold: 700_000 })
          .expect(200);
        const raisedPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId: hanoiAddress.id })
          .expect(201);
        expect(raisedPreview.body).toMatchObject({
          subtotalAmount: '600000.00',
          shippingFeeAmount: '38000.00',
          shippingFeeSource: 'GHN',
          freeShippingThreshold: 700_000,
          totalAmount: '638000.00',
        });

        await t.http
          .patch('/api/admin/settings')
          .set(adminAuth())
          .send({ freeShipThreshold: 0 })
          .expect(200);
        const zeroThresholdPreview = await t.http
          .post('/api/checkout/preview')
          .set(customerAuth())
          .send({ addressId: hanoiAddress.id })
          .expect(201);
        expect(zeroThresholdPreview.body).toMatchObject({
          subtotalAmount: '600000.00',
          shippingFeeAmount: '0.00',
          shippingFeeSource: 'GHN',
          freeShippingThreshold: 0,
          totalAmount: '600000.00',
        });
      } finally {
        shippingService.clearQuoteCache();
        configuredSpy.mockRestore();
        fetchSpy.mockRestore();
      }
    });
  });
});
