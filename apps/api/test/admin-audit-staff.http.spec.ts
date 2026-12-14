import { randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Env } from '../src/infra/config/env.js';
import { authFlows } from './helpers/auth-flow.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { FakeImageStorage } from './helpers/fake-image-storage.js';
import { type ReviewWorld, setupReviewWorld } from './helpers/review-flow.js';

const BANK_ACCOUNT = {
  bankName: '970436',
  consent: true,
  accountNumber: '0123 4567 89',
  accountHolder: 'NGUYEN THI MINH ANH',
};

describe('PH-03 #198: Audit log day du, vai STAFF RBAC, sua hang loat & nhap CSV', () => {
  const storage = new FakeImageStorage();
  let t: TestApp;
  let w: ReviewWorld;
  let flows: ReturnType<typeof authFlows>;

  beforeAll(async () => {
    t = await createTestApp({
      imageStorage: storage,
      config: {
        REFUND_ACCOUNT_KEY: randomBytes(32).toString('base64'),
      } as Partial<Env>,
    });
    flows = authFlows(t);
  });

  beforeEach(async () => {
    storage.reset();
    w = await setupReviewWorld(t);
  });

  afterAll(async () => {
    await t.close();
  });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createStaffUser(email = 'nhan.vien@example.test') {
    const session = await flows.activateAndLogin(email);
    await t.http.post(`/api/admin/users/${session.id}/grant-staff`).set(w.admin.auth).expect(200);
    return session;
  }

  describe('AC1: Audit log day du (xem TK hoan tien, sua gia, doi trang thai don, giao dien audit-logs)', () => {
    it('moi lan xem TK ngan hang hoan tien deu ghi 1 dong VIEW_REFUND_ACCOUNT va xem duoc qua GET /api/admin/audit-logs', async () => {
      const placed = await w.deliveredItem(1);
      const created = await t.http
        .post(`/api/orders/${placed.orderId}/returns`)
        .set(w.buyer.auth)
        .send({
          items: [{ orderItemId: placed.orderItemId, quantity: 1 }],
          reasonCode: 'SIZE_MISMATCH',
          refundAccount: BANK_ACCOUNT,
        })
        .expect(201);

      await t.http
        .post(`/api/admin/returns/${created.body.id}/approve`)
        .set(w.admin.auth)
        .send({ note: 'Duyệt trả hàng' })
        .expect(200);

      await t.http
        .post(`/api/admin/returns/${created.body.id}/receive`)
        .set(w.admin.auth)
        .expect(200);

      const received = await t.http
        .get(`/api/admin/returns/${created.body.id}`)
        .set(w.admin.auth)
        .expect(200);

      const accountPath = `/api/admin/returns/refunds/${received.body.refundId}/account`;
      await t.http.post(accountPath).set(w.admin.auth).expect(200);
      await t.http.post(accountPath).set(w.admin.auth).expect(200);

      const logsRes = await t.http
        .get('/api/admin/audit-logs?action=VIEW_REFUND_ACCOUNT')
        .set(w.admin.auth)
        .expect(200);

      expect(logsRes.body.total).toBe(2);
      expect(logsRes.body.items).toHaveLength(2);
      expect(logsRes.body.items[0]).toMatchObject({
        action: 'VIEW_REFUND_ACCOUNT',
        entityType: 'REFUND',
        entityId: received.body.refundId,
        metadata: {
          returnId: created.body.id,
          bankBin: '970436',
          accountLast4: '6789',
        },
      });
      // Dam bao khong lo so tai khoan day du trong metadata
      expect(JSON.stringify(logsRes.body.items[0].metadata)).not.toContain('0123456789');
    });

    it('ghi log VARIANT_PRICE_UPDATED khi sua gia bien the va ORDER_STATUS_CHANGED khi doi trang thai don', async () => {
      const variant = await t.prisma.productVariant.findFirstOrThrow({
        select: { id: true, productId: true, updatedAt: true, listPrice: true },
      });

      await t.http
        .patch(`/api/admin/products/${variant.productId}/variants/${variant.id}`)
        .set(w.admin.auth)
        .send({
          listPrice: '499000',
          expectedUpdatedAt: variant.updatedAt.toISOString(),
        })
        .expect(200);

      const priceLogs = await t.http
        .get('/api/admin/audit-logs?action=VARIANT_PRICE_UPDATED')
        .set(w.admin.auth)
        .expect(200);
      expect(priceLogs.body.total).toBeGreaterThanOrEqual(1);
      expect(priceLogs.body.items[0]).toMatchObject({
        action: 'VARIANT_PRICE_UPDATED',
        entityType: 'PRODUCT_VARIANT',
        entityId: variant.id,
        metadata: {
          after: { listPrice: '499000.00' },
        },
      });

      await w.deliveredItem(1);
      const orderLogs = await t.http
        .get('/api/admin/audit-logs?action=ORDER_STATUS_CHANGED')
        .set(w.admin.auth)
        .expect(200);
      expect(orderLogs.body.total).toBeGreaterThanOrEqual(1);
      expect(orderLogs.body.items[0]).toMatchObject({
        action: 'ORDER_STATUS_CHANGED',
        entityType: 'ORDER',
      });
    });
  });

  describe('AC2: Vai STAFF vao duoc van hanh, KHONG vao duoc hoan tien/tra hang/users/audit-logs', () => {
    it('cap va go vai STAFF ghi audit log; STAFF bi chan 403 o cac API nhay cam', async () => {
      const staff = await createStaffUser();

      // Kiem tra audit log GRANT_STAFF_ROLE
      const grantLogs = await t.http
        .get('/api/admin/audit-logs?action=GRANT_STAFF_ROLE')
        .set(w.admin.auth)
        .expect(200);
      expect(grantLogs.body.total).toBe(1);
      expect(grantLogs.body.items[0].entityId).toBe(staff.id);

      // STAFF vao duoc cac API van hanh
      await t.http.get('/api/admin/products').set(bearer(staff.accessToken)).expect(200);
      await t.http.get('/api/admin/orders').set(bearer(staff.accessToken)).expect(200);
      await t.http.get('/api/admin/inventory').set(bearer(staff.accessToken)).expect(200);
      await t.http.get('/api/admin/reports/summary').set(bearer(staff.accessToken)).expect(200);
      await t.http.get('/api/admin/notifications').set(bearer(staff.accessToken)).expect(200);
      // Khuyen mai cong khai van mo cho STAFF; ma giam gia chi ADMIN (ADR-224)
      await t.http.get('/api/admin/promotions').set(bearer(staff.accessToken)).expect(200);
      await t.http.get('/api/admin/vouchers').set(bearer(staff.accessToken)).expect(403);
      await t.http
        .post('/api/admin/vouchers')
        .set(bearer(staff.accessToken))
        .send({ code: 'STAFF100', discountType: 'PERCENTAGE', discountValue: 100 })
        .expect(403);
      await t.http.get('/api/admin/vouchers').set(w.admin.auth).expect(200);

      // STAFF KHONG vao duoc hoan tien, tra hang, nguoi dung, nhat ky he thong
      await t.http.get('/api/admin/returns').set(bearer(staff.accessToken)).expect(403);
      await t.http
        .post(`/api/admin/returns/refunds/${randomUUID()}/account`)
        .set(bearer(staff.accessToken))
        .expect(403);
      await t.http
        .post(`/api/admin/payments/${randomUUID()}/refund`)
        .set(bearer(staff.accessToken))
        .send({ reason: 'Thu truy cap' })
        .expect(403);
      await t.http
        .post(`/api/admin/orders/${randomUUID()}/cancel-refund`)
        .set(bearer(staff.accessToken))
        .send({ reason: 'Thu huy hoan' })
        .expect(403);
      await t.http.get('/api/admin/users').set(bearer(staff.accessToken)).expect(403);
      await t.http.get('/api/admin/audit-logs').set(bearer(staff.accessToken)).expect(403);

      // Go vai STAFF -> mat quyen ngay lap tuc va ghi REVOKE_STAFF_ROLE
      await t.http.post(`/api/admin/users/${staff.id}/revoke-staff`).set(w.admin.auth).expect(200);

      await t.http.get('/api/admin/products').set(bearer(staff.accessToken)).expect(403);

      const revokeLogs = await t.http
        .get('/api/admin/audit-logs?action=REVOKE_STAFF_ROLE')
        .set(w.admin.auth)
        .expect(200);
      expect(revokeLogs.body.total).toBe(1);
      expect(revokeLogs.body.items[0].entityId).toBe(staff.id);
    });
  });

  describe('Viec 87: Sua san pham hang loat & Nhap CSV san pham', () => {
    it('PATCH /api/admin/products/bulk dieu chinh gia va trang thai hang loat + ghi audit log', async () => {
      const staff = await createStaffUser('staff.bulk@example.test');
      const products = await t.prisma.product.findMany({
        take: 2,
        select: { id: true, variants: { select: { id: true, listPrice: true } } },
      });
      expect(products.length).toBeGreaterThanOrEqual(1);
      const targetIds = products.map((p) => p.id);

      const res = await t.http
        .patch('/api/admin/products/bulk')
        .set(bearer(staff.accessToken))
        .send({
          productIds: targetIds,
          priceAdjustment: { mode: 'PERCENT', value: 10, target: 'LIST_PRICE' },
        })
        .expect(200);

      expect(res.body.updatedCount).toBe(targetIds.length);
      expect(res.body.variantsUpdated).toBeGreaterThanOrEqual(1);
      expect(res.body.errors).toEqual([]);

      const bulkLogs = await t.http
        .get('/api/admin/audit-logs?action=PRODUCT_BULK_UPDATED')
        .set(w.admin.auth)
        .expect(200);
      expect(bulkLogs.body.total).toBe(targetIds.length);
    });

    it('POST /api/admin/products/import-csv ho tro dryRun va tao/cap nhat san pham that', async () => {
      const leafCategory = await t.prisma.category.findFirstOrThrow({
        where: { children: { none: {} } },
        select: { slug: true },
      });
      const color = await t.prisma.color.findFirstOrThrow({ select: { code: true } });
      const size = await t.prisma.size.findFirstOrThrow({ select: { code: true } });

      const csv = [
        'name,slug,category_slug,sku,color_code,size_code,list_price,sale_price,is_active,stock',
        `Áo sơ mi CSV,ao-so-mi-csv-test,${leafCategory.slug},SKU-CSV-001,${color.code},${size.code},350000,299000,true,25`,
        `Áo lỗi danh mục,ao-loi-cat,khong-ton-tai,SKU-CSV-ERR,${color.code},${size.code},200000,,false,5`,
      ].join('\n');

      const preview = await t.http
        .post('/api/admin/products/import-csv')
        .set(w.admin.auth)
        .send({ csv, dryRun: true })
        .expect(200);
      expect(preview.body).toMatchObject({
        dryRun: true,
        totalRows: 2,
        createdCount: 1,
        updatedCount: 0,
        errorCount: 1,
      });
      expect(
        await t.prisma.product.findUnique({ where: { slug: 'ao-so-mi-csv-test' } }),
      ).toBeNull();

      const committed = await t.http
        .post('/api/admin/products/import-csv')
        .set(w.admin.auth)
        .send({ csv, dryRun: false })
        .expect(200);
      expect(committed.body).toMatchObject({
        dryRun: false,
        totalRows: 2,
        createdCount: 1,
        updatedCount: 0,
        errorCount: 1,
      });

      const createdProduct = await t.prisma.product.findUniqueOrThrow({
        where: { slug: 'ao-so-mi-csv-test' },
        include: { variants: { include: { inventory: true, stockMovements: true } } },
      });
      expect(createdProduct.isActive).toBe(false);
      expect(createdProduct.adminDisabled).toBe(true);
      expect(createdProduct.variants[0]?.sku).toBe('SKU-CSV-001');
      expect(createdProduct.variants[0]?.inventory?.quantityOnHand).toBe(25);
      expect(createdProduct.variants[0]?.stockMovements).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            movementType: 'ADJUSTMENT',
            quantityDelta: 25,
            afterQuantity: 25,
          }),
        ]),
      );
    });
  });
});
