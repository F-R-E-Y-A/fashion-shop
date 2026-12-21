import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { GhnCarrierGateway } from '../src/modules/shipping/ghn.carrier.js';
import { ShippingDestinationService, ShippingService } from '../src/modules/shipping/index.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { membersUseGuestFreeShipThreshold } from './helpers/settings.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ghnError = (code_message: string, message: string) =>
  json({ code: 400, code_message, message }, 400);

/**
 * ADR-239 kiểm địa chỉ giao với GHN ngay lúc nhập. Chặn mọi lệnh gọi GHN thật: `preview` và `create`
 * do từng test quyết định, `/fee` luôn trả 22 000 để thấy phí vẫn lấy từ API tính phí như Issue #194.
 */
describe('UC-01.6 + UC-07.1 ADR-239 kiểm địa chỉ với GHN (PostgreSQL)', () => {
  let t: TestApp;
  let customerToken: string;
  let adminToken: string;
  let customerId: string;
  let provinceId: string;
  let benNgheId: string;
  let vungTauId: string;
  let variantId: string;
  let preview: () => Response | Promise<Response>;
  let create: () => Response | Promise<Response>;
  const ghnCalls: string[] = [];

  const customer = () => ({ Authorization: `Bearer ${customerToken}` });
  const admin = () => ({ Authorization: `Bearer ${adminToken}` });
  const previewCalls = () => ghnCalls.filter((path) => path.endsWith('/preview')).length;
  const validAddress = (patch: Record<string, unknown> = {}) => ({
    recipientName: 'Khách giao hàng',
    phone: '0901234567',
    administrativeAreaId: benNgheId,
    detailAddress: '72 Lê Thánh Tôn',
    ...patch,
  });
  const resetCaches = () => {
    t.app.get(ShippingDestinationService).clearCache();
    t.app.get(ShippingService).clearQuoteCache();
  };

  beforeAll(async () => {
    t = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await membersUseGuestFreeShipThreshold(t.prisma);
    await t.resetRateLimits();
    ghnCalls.length = 0;
    preview = () => json({ code: 200, data: { order_code: '', total_fee: 22000 } });
    create = () => json({ code: 200, data: { order_code: 'L5ADC001' } });

    const user = await t.prisma.user.create({
      data: { email: 'adc-customer@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    await t.prisma.user.create({
      data: { email: 'adc-admin@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    expect((await grantAdminRole(t.prisma, 'adc-admin@fixture.test')).outcome).toBe('GRANTED');
    const jwt = t.app.get(JwtService);
    customerId = user.id;
    customerToken = await jwt.signAsync({ sub: user.id, ver: 0 });
    adminToken = await jwt.signAsync({
      sub: (await t.prisma.user.findUniqueOrThrow({ where: { email: 'adc-admin@fixture.test' } }))
        .id,
      ver: 0,
    });

    provinceId = (
      await t.prisma.administrativeArea.create({
        data: { code: 'S01', name: 'Thành phố Hồ Chí Minh', level: 'PROVINCE' },
      })
    ).id;
    benNgheId = (
      await t.prisma.administrativeArea.create({
        data: { code: 'S0101', name: 'Phường Bến Nghé', level: 'COMMUNE', parentId: provinceId },
      })
    ).id;
    vungTauId = (
      await t.prisma.administrativeArea.create({
        data: { code: 'S0102', name: 'Phường Vũng Tàu', level: 'COMMUNE', parentId: provinceId },
      })
    ).id;
    await seedShipping(t.prisma);

    const gateway = t.app.get(GhnCarrierGateway);
    vi.spyOn(gateway, 'configured').mockReturnValue(true);
    // Chỉ Bến Nghé có mã GHN; Vũng Tàu chưa khớp danh mục GHN.
    await t.prisma.ghnAreaMapping.create({
      data: {
        areaId: benNgheId,
        source: gateway.mappingSource(),
        provinceId: 1000001,
        provinceName: 'Hồ Chí Minh',
        wardId: 1003001,
        wardName: 'Phường Bến Nghé',
      },
    });

    const realFetch = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url);
      if (!path.includes('ghn.vn')) return realFetch(url, init);
      ghnCalls.push(new URL(path).pathname);
      if (path.endsWith('/v2/shipping-order/preview')) return preview();
      if (path.endsWith('/v2/shipping-order/create')) return create();
      if (path.endsWith('/v2/shipping-order/fee'))
        return json({ code: 200, data: { total: 22000 } });
      if (path.endsWith('/v2/shipping-order/leadtime')) return json({ code: 200, data: {} });
      return ghnError('ORDER_NOT_FOUND', 'Order not found');
    });
    resetCaches();

    variantId = (await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    await t.prisma.productVariant.update({
      where: { id: variantId },
      data: { listPrice: '200000', salePrice: null },
    });
    await t.prisma.inventory.create({ data: { productVariantId: variantId, quantityOnHand: 10 } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await t?.close();
  });

  it('danh sách xã chỉ trả xã đã có mã GHN; GHN tắt hay chưa đồng bộ xã nào thì trả đủ', async () => {
    const list = async () =>
      (
        await t.http.get('/api/administrative-areas').query({ parentId: provinceId }).expect(200)
      ).body.map((area: { name: string }) => area.name);

    expect(await list()).toEqual(['Phường Bến Nghé']);

    // Chưa đồng bộ xã nào: lọc thì không ai nhập được địa chỉ, nên trả đủ.
    await t.prisma.ghnAreaMapping.deleteMany();
    resetCaches();
    expect(await list()).toEqual(['Phường Bến Nghé', 'Phường Vũng Tàu']);
  });

  it('lưu địa chỉ: GHN từ chối số thì 422 chỉ ô số, không lưu; GHN không trả lời thì vẫn lưu', async () => {
    preview = () => ghnError('PHONE_INVALID', 'Số điện thoại không hợp lệ');
    const rejected = await t.http
      .post('/api/users/me/addresses')
      .set(customer())
      .send(validAddress())
      .expect(422);
    expect(rejected.body.code).toBe('ADDRESS_PHONE_REJECTED');
    expect(rejected.body.message).not.toMatch(/Sandbox|npm|PHONE_INVALID/u);
    expect(rejected.body).not.toHaveProperty('detail');
    expect(await t.prisma.address.count({ where: { userId: customerId } })).toBe(0);

    preview = () => {
      throw new TypeError('fetch failed');
    };
    resetCaches();
    const saved = await t.http
      .post('/api/users/me/addresses')
      .set(customer())
      .send(validAddress())
      .expect(201);

    // Chỉ đổi mã bưu chính: bốn trường GHN đọc không đổi nên không hỏi lại GHN.
    const before = previewCalls();
    await t.http
      .patch(`/api/users/me/addresses/${saved.body.id}`)
      .set(customer())
      .send({ postalCode: '700000' })
      .expect(200);
    expect(previewCalls()).toBe(before);
  });

  it('lưu địa chỉ ở xã chưa có mã GHN: 422 chỉ ô xã, không gọi GHN', async () => {
    const res = await t.http
      .post('/api/users/me/addresses')
      .set(customer())
      .send(validAddress({ administrativeAreaId: vungTauId }))
      .expect(422);
    expect(res.body.code).toBe('ADDRESS_AREA_REJECTED');
    expect(previewCalls()).toBe(0);
  });

  it('luật tại chỗ: số cố định hay đầu số không cấp cho di động, địa chỉ quá ngắn hay không có chữ thì 400, không hỏi GHN', async () => {
    for (const patch of [
      { phone: '0212345678' },
      { phone: '0412345678' },
      { detailAddress: '12' },
      { detailAddress: '12345' },
    ]) {
      await t.http
        .post('/api/users/me/addresses')
        .set(customer())
        .send(validAddress(patch))
        .expect(400);
    }
    expect(ghnCalls).toEqual([]);
  });

  it('thanh toán: địa chỉ cũ bị GHN từ chối thì xem trước và đặt đơn 422 đúng mã; GHN không trả lời thì vẫn báo giá theo phí GHN', async () => {
    // Địa chỉ lưu trước A-DC, chưa qua GHN.
    const addressId = (
      await t.prisma.address.create({
        data: { userId: customerId, ...validAddress(), isDefault: true },
      })
    ).id;
    await t.http
      .post('/api/cart/items')
      .set(customer())
      .send({ variantId, quantity: 2 })
      .expect(201);

    preview = () => ghnError('ROUTE_NOT_FOUND_SERVICE', 'route not found service');
    const blocked = await t.http
      .post('/api/checkout/preview')
      .set(customer())
      .send({ addressId })
      .expect(422);
    expect(blocked.body.code).toBe('ADDRESS_AREA_REJECTED');

    const order = await t.http
      .post('/api/checkout/orders')
      .set(customer())
      .send({
        addressId,
        fingerprint: 'a'.repeat(64),
        idempotencyKey: randomUUID(),
        gateway: 'COD',
      })
      .expect(422);
    expect(order.body.code).toBe('ADDRESS_AREA_REJECTED');
    expect(await t.prisma.order.count()).toBe(0);

    preview = () => {
      throw new TypeError('fetch failed');
    };
    resetCaches();
    const quoted = await t.http
      .post('/api/checkout/preview')
      .set(customer())
      .send({ addressId })
      .expect(201);
    expect(quoted.body).toMatchObject({ shippingFeeAmount: '22000.00', shippingFeeSource: 'GHN' });
  });

  it('admin tạo vận đơn bị GHN từ chối số: 422 kèm câu cho admin, nguyên văn GHN ở detail, không giữ vận đơn', async () => {
    const addressId = (
      await t.prisma.address.create({
        data: { userId: customerId, ...validAddress(), isDefault: true },
      })
    ).id;
    await t.http
      .post('/api/cart/items')
      .set(customer())
      .send({ variantId, quantity: 1 })
      .expect(201);
    const quote = await t.http
      .post('/api/checkout/preview')
      .set(customer())
      .send({ addressId })
      .expect(201);
    const created = await t.http
      .post('/api/checkout/orders')
      .set(customer())
      .send({
        addressId,
        fingerprint: quote.body.fingerprint,
        idempotencyKey: randomUUID(),
        gateway: 'COD',
      })
      .expect(201);
    const orderId = created.body.id as string;
    await t.http.post(`/api/admin/orders/${orderId}/confirm-cod`).set(admin()).send({}).expect(201);

    create = () => ghnError('PHONE_INVALID', 'Số điện thoại không hợp lệ');
    const res = await t.http
      .post(`/api/admin/orders/${orderId}/shipment`)
      .set(admin())
      .send({ mode: 'GHN' })
      .expect(422);
    expect(res.body.code).toBe('ADDRESS_PHONE_REJECTED');
    expect(res.body.message).toBe(
      'GHN từ chối số điện thoại người nhận. Liên hệ khách lấy số di động đúng rồi tạo lại vận đơn.',
    );
    expect(res.body.detail).toBe('PHONE_INVALID: Số điện thoại không hợp lệ');
    expect(await t.prisma.shipment.count({ where: { orderId } })).toBe(0);

    // Nút "Tạo vận đơn GHN" của trang quản trị gửi AUTO: GHN từ chối rõ dữ liệu người nhận thì cũng
    // 422, không rơi về vận đơn mô phỏng dù môi trường cho phép mô phỏng.
    const auto = await t.http
      .post(`/api/admin/orders/${orderId}/shipment`)
      .set(admin())
      .send({ carrierName: 'GHN', mode: 'AUTO' })
      .expect(422);
    expect(auto.body.code).toBe('ADDRESS_PHONE_REJECTED');
    expect(await t.prisma.shipment.count({ where: { orderId } })).toBe(0);

    // GHN lỗi không rõ ô (máy chủ) thì AUTO vẫn dự phòng mô phỏng như trước.
    create = () => json({ code: 500, code_message: 'SERVER_ERROR_COMMON', message: 'down' }, 500);
    const fallback = await t.http
      .post(`/api/admin/orders/${orderId}/shipment`)
      .set(admin())
      .send({ carrierName: 'GHN', mode: 'AUTO' })
      .expect(201);
    expect(fallback.body.isMock).toBe(true);
  });

  it('GHN bật: xã không hợp lệ vẫn 422 INVALID_ADMINISTRATIVE_AREA, bỏ mặc định của địa chỉ mặc định vẫn 409, đều không hỏi GHN', async () => {
    for (const administrativeAreaId of [provinceId, randomUUID()]) {
      const res = await t.http
        .post('/api/users/me/addresses')
        .set(customer())
        .send(validAddress({ administrativeAreaId }))
        .expect(422);
      expect(res.body.code).toBe('INVALID_ADMINISTRATIVE_AREA');
    }
    await t.prisma.administrativeArea.update({
      where: { id: benNgheId },
      data: { isActive: false },
    });
    const inactive = await t.http
      .post('/api/users/me/addresses')
      .set(customer())
      .send(validAddress())
      .expect(422);
    expect(inactive.body.code).toBe('INVALID_ADMINISTRATIVE_AREA');
    await t.prisma.administrativeArea.update({
      where: { id: benNgheId },
      data: { isActive: true },
    });
    expect(previewCalls()).toBe(0);

    const saved = await t.http
      .post('/api/users/me/addresses')
      .set(customer())
      .send(validAddress())
      .expect(201);
    const before = previewCalls();
    const kept = await t.http
      .patch(`/api/users/me/addresses/${saved.body.id}`)
      .set(customer())
      .send({ isDefault: false, phone: '0907654321' })
      .expect(409);
    expect(kept.body.code).toBe('DEFAULT_ADDRESS_REQUIRED');
    const badArea = await t.http
      .patch(`/api/users/me/addresses/${saved.body.id}`)
      .set(customer())
      .send({ administrativeAreaId: provinceId })
      .expect(422);
    expect(badArea.body.code).toBe('INVALID_ADMINISTRATIVE_AREA');
    expect(previewCalls()).toBe(before);
  });
});
