import { randomUUID } from 'node:crypto';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { UTF8_BOM } from '../src/common/csv/csv.util.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

describe('PH-03 (#197) vận hành đơn, tồn kho và doanh thu HTTP PostgreSQL', () => {
  let t: TestApp;
  let adminId: string;
  let adminToken: string;
  let customerId: string;
  let customerToken: string;
  let variantId: string;
  let variantSku: string;

  const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });
  const asCustomer = () => ({ Authorization: `Bearer ${customerToken}` });

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();

    const admin = await t.prisma.user.create({
      data: { email: 'ops-admin@example.test', passwordHash: 'hash', status: 'ACTIVE' },
    });
    adminId = admin.id;
    await grantAdminRole(t.prisma, admin.email);
    adminToken = await t.app.get(JwtService).signAsync({ sub: admin.id, ver: admin.authVersion });

    const customer = await t.prisma.user.create({
      data: { email: 'ops-customer@example.test', passwordHash: 'hash', status: 'ACTIVE' },
    });
    customerId = customer.id;
    customerToken = await t.app
      .get(JwtService)
      .signAsync({ sub: customer.id, ver: customer.authVersion });

    const variant = await t.prisma.productVariant.findFirstOrThrow();
    variantId = variant.id;
    variantSku = variant.sku;
  });

  async function seedOrder(params: {
    orderCode: string;
    status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';
    totalAmount: string;
    createdAt: Date;
    internalNote?: string | null;
    paidAt?: Date | null;
    gateway?: 'VNPAY' | 'COD';
  }) {
    const order = await t.prisma.order.create({
      data: {
        userId: customerId,
        orderCode: params.orderCode,
        customerEmail: 'ops-customer@example.test',
        status: params.status,
        subtotalAmount: params.totalAmount,
        discountAmount: '0.00',
        shippingFeeAmount: '0.00',
        totalAmount: params.totalAmount,
        internalNote: params.internalNote ?? null,
        createdAt: params.createdAt,
        shippingAddressSnapshot: {
          recipientName: 'Nguyễn Minh Quân',
          phone: '0909123456',
          detailAddress: '12 Nguyễn Huệ',
          commune: 'Bến Nghé',
          province: 'TP. Hồ Chí Minh',
        },
        items: {
          create: {
            productVariantId: variantId,
            quantity: 1,
            unitPrice: params.totalAmount,
            productSnapshot: {
              name: 'Áo sơ mi lụa',
              variantLabel: 'Trắng / M',
              imageUrl: null,
              productSlug: 'ao-so-mi-lua',
            },
          },
        },
        statusHistory: {
          create: {
            status: params.status,
            actorUserId: customerId,
            createdAt: params.createdAt,
          },
        },
      },
    });

    if (params.paidAt) {
      const gateway = params.gateway ?? 'VNPAY';
      const externalId =
        gateway === 'COD'
          ? `COD:${params.orderCode}:12345678`
          : `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      await t.prisma.payment.create({
        data: {
          orderId: order.id,
          method: gateway === 'COD' ? 'COD' : 'ONLINE',
          gateway,
          amount: params.totalAmount,
          status: 'SUCCEEDED',
          reference: `REF-${params.orderCode}-${randomUUID().slice(0, 6)}`,
          createdAt: params.paidAt,
          transactions: {
            create: {
              gateway,
              externalTransactionId: externalId,
              status: 'PROCESSED',
              payload: { source: 'test' },
              createdAt: params.paidAt,
            },
          },
        },
      });
    }

    return order;
  }

  it('Việc 84: lọc đơn theo ngày (giờ VN) + trạng thái, ghi chú nội bộ không lộ cho khách, và xuất CSV UTF-8 BOM chống công thức', async () => {
    // 2026-12-03 17:30Z = 2026-12-04 00:30+07:00 (thuoc ngay 2026-12-04 gio VN)
    const inRange = await seedOrder({
      orderCode: 'FR261204A001',
      status: 'DELIVERED',
      totalAmount: '450000.00',
      createdAt: new Date('2026-12-03T17:30:00.000Z'),
    });
    // 2026-12-01 05:00Z = 2026-12-01 12:00+07:00 (ngoai khoang 2026-12-04)
    await seedOrder({
      orderCode: 'FR261201B002',
      status: 'DELIVERED',
      totalAmount: '300000.00',
      createdAt: new Date('2026-12-01T05:00:00.000Z'),
    });

    // Ghi chu noi bo: chan CUSTOMER (403) va cho ADMIN luu + ghi audit log
    await t.http
      .patch(`/api/admin/orders/${inRange.id}/internal-note`)
      .set(asCustomer())
      .send({ internalNote: 'Khách không được sửa' })
      .expect(403);

    const patched = await t.http
      .patch(`/api/admin/orders/${inRange.id}/internal-note`)
      .set(asAdmin())
      .send({ internalNote: '=SUM(A1:A2) Giao giờ hành chính, gọi trước' })
      .expect(200);
    expect(patched.body.internalNote).toBe('=SUM(A1:A2) Giao giờ hành chính, gọi trước');
    expect(patched.body.items[0].sku).toBe(variantSku);

    const audit = await t.prisma.auditLog.findFirst({
      where: {
        actorUserId: adminId,
        action: 'ORDER_INTERNAL_NOTE_UPDATED',
        entityId: inRange.id,
      },
    });
    expect(audit).not.toBeNull();

    // Khach xem don cua minh KHONG duoc lo internalNote
    const customerOrder = await t.http
      .get(`/api/orders/${inRange.id}`)
      .set(asCustomer())
      .expect(200);
    expect('internalNote' in customerOrder.body).toBe(false);

    // Loc theo ngay 2026-12-04 gio VN chi tra dung 1 don
    const filtered = await t.http
      .get('/api/admin/orders?from=2026-12-04&to=2026-12-04&status=DELIVERED')
      .set(asAdmin())
      .expect(200);
    expect(filtered.body.total).toBe(1);
    expect(filtered.body.items[0].orderCode).toBe('FR261204A001');

    // Chan ngay sai lich / from > to
    await t.http.get('/api/admin/orders?from=2026-12-05&to=2026-12-04').set(asAdmin()).expect(400);

    // Xuat CSV phai co UTF-8 BOM, tieng Viet, trung hoa cong thuc va khop bo loc
    const csvRes = await t.http
      .get('/api/admin/orders/export?from=2026-12-04&to=2026-12-04&status=DELIVERED')
      .set(asAdmin())
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-type']).toContain('charset=utf-8');
    expect(csvRes.headers['cache-control']).toBe('no-store');
    expect(csvRes.headers['content-disposition']).toContain('don-hang-2026-12-04_2026-12-04.csv');
    expect(csvRes.text.startsWith(UTF8_BOM)).toBe(true);
    expect(csvRes.text).toContain('Mã đơn,Ngày đặt (VN),Trạng thái');
    expect(csvRes.text).toContain('FR261204A001');
    expect(csvRes.text).toContain('Nguyễn Minh Quân');
    expect(csvRes.text).toContain('Đã giao hàng');
    expect(csvRes.text).toContain(`"'=SUM(A1:A2) Giao giờ hành chính, gọi trước"`);
    expect(csvRes.text).not.toContain('FR261201B002');
  });

  it('Việc 83: tìm theo SKU/tên và lọc danh sách sắp hết đầy đủ trên GET /api/admin/inventory', async () => {
    const variants = await t.prisma.productVariant.findMany({ take: 4, orderBy: { sku: 'asc' } });
    expect(variants.length).toBeGreaterThanOrEqual(3);

    // Dat 1 bien the het hang (0), 1 bien the sap het (3), 1 bien the con nhieu (25)
    await t.prisma.inventory.upsert({
      where: { productVariantId: variants[0]!.id },
      create: { productVariantId: variants[0]!.id, quantityOnHand: 0 },
      update: { quantityOnHand: 0 },
    });
    await t.prisma.inventory.upsert({
      where: { productVariantId: variants[1]!.id },
      create: { productVariantId: variants[1]!.id, quantityOnHand: 3 },
      update: { quantityOnHand: 3 },
    });
    await t.prisma.inventory.upsert({
      where: { productVariantId: variants[2]!.id },
      create: { productVariantId: variants[2]!.id, quantityOnHand: 25 },
      update: { quantityOnHand: 25 },
    });

    // Tim dung theo SKU
    const bySku = await t.http
      .get(`/api/admin/inventory?q=${encodeURIComponent(variants[1]!.sku)}`)
      .set(asAdmin())
      .expect(200);
    expect(bySku.body.items.some((r: { id: string }) => r.id === variants[1]!.id)).toBe(true);

    // Loc low_or_out voi nguong 5 va sap xep kha dung tang dan: het hang (0) dung truoc sap het (3), khong co bien the 25
    const lowOrOut = await t.http
      .get('/api/admin/inventory?stockStatus=low_or_out&threshold=5&sort=available_asc&pageSize=60')
      .set(asAdmin())
      .expect(200);
    const ids = lowOrOut.body.items.map((r: { id: string }) => r.id);
    expect(ids).toContain(variants[0]!.id);
    expect(ids).toContain(variants[1]!.id);
    expect(ids).not.toContain(variants[2]!.id);
    expect(lowOrOut.body.items[0].availableQuantity).toBe(0);

    // Loc out_of_stock chi chua kha dung = 0
    const outOnly = await t.http
      .get('/api/admin/inventory?stockStatus=out_of_stock&pageSize=60')
      .set(asAdmin())
      .expect(200);
    expect(
      outOnly.body.items.every((r: { availableQuantity: number }) => r.availableQuantity === 0),
    ).toBe(true);

    // Endpoint chi tiet :id van chan tham so la nhu q
    await t.http.get(`/api/admin/inventory/${variants[0]!.id}?q=abc`).set(asAdmin()).expect(400);
  });

  it('Việc 85: POST /admin/reports/refresh + GET /summary + GET /export khớp đúng tổng các đơn đã thanh toán trong khoảng ngày', async () => {
    // 2 don da thanh toan trong ngay 2026-12-03 gio VN: 400k (VNPAY) + 250k (COD) = 650k
    await seedOrder({
      orderCode: `FR261203P1${randomUUID().slice(0, 4).toUpperCase()}`,
      status: 'CONFIRMED',
      totalAmount: '400000.00',
      createdAt: new Date('2026-12-03T03:00:00.000Z'),
      paidAt: new Date('2026-12-03T03:05:00.000Z'),
      gateway: 'VNPAY',
    });
    await seedOrder({
      orderCode: `FR261203P2${randomUUID().slice(0, 4).toUpperCase()}`,
      status: 'DELIVERED',
      totalAmount: '250000.00',
      createdAt: new Date('2026-12-03T08:00:00.000Z'),
      paidAt: new Date('2026-12-03T09:00:00.000Z'),
      gateway: 'COD',
    });
    // Don chua thanh toan trong cung ngay -> KHONG cong doanh thu
    await seedOrder({
      orderCode: `FR261203U1${randomUUID().slice(0, 4).toUpperCase()}`,
      status: 'PENDING_PAYMENT',
      totalAmount: '999000.00',
      createdAt: new Date('2026-12-03T04:00:00.000Z'),
      paidAt: null,
    });
    // Don da thanh toan NGOAI khoang ngay (2026-11-20) -> KHONG cong vao khoang 2026-12-01..2026-12-04
    await seedOrder({
      orderCode: `FR261120O1${randomUUID().slice(0, 4).toUpperCase()}`,
      status: 'DELIVERED',
      totalAmount: '800000.00',
      createdAt: new Date('2026-11-20T05:00:00.000Z'),
      paidAt: new Date('2026-11-20T05:10:00.000Z'),
      gateway: 'VNPAY',
    });

    // Lam moi snapshot qua HTTP
    const refreshed = await t.http.post('/api/admin/reports/refresh').set(asAdmin()).expect(200);
    expect(refreshed.body.status).toBe('READY');

    // Summary khop dung 650.000,00 va 2 don da thanh toan
    const summaryRes = await t.http
      .get('/api/admin/reports/summary?from=2026-12-01&to=2026-12-04')
      .set(asAdmin())
      .expect(200);
    expect(summaryRes.body.status).toBe('READY');
    expect(summaryRes.body.summary).toMatchObject({
      totalCollectedAmount: '650000.00',
      totalRefundedAmount: '0.00',
      netRevenueAmount: '650000.00',
      paidOrderCount: 2,
      averageOrderValue: '325000.00',
    });

    // Export CSV cung khoang ngay khop dung so doanh thu va mo duoc tieng Viet trong Excel (UTF-8 BOM)
    const exportRes = await t.http
      .get('/api/admin/reports/export?from=2026-12-01&to=2026-12-04')
      .set(asAdmin())
      .expect(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.headers['content-disposition']).toContain(
      'doanh-thu-2026-12-01_2026-12-04.csv',
    );
    expect(exportRes.text.startsWith(UTF8_BOM)).toBe(true);
    expect(exportRes.text).toContain('Ngày,Số đơn đã thanh toán,Tiền đã thu (VND)');
    expect(exportRes.text).toContain('2026-12-03,2,650000.00,0.00,650000.00');
    expect(exportRes.text).toContain(
      'Tổng cộng (2026-12-01 -> 2026-12-04),2,650000.00,0.00,650000.00',
    );
  });
});
