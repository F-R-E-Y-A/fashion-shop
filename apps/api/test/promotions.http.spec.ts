import { Decimal } from 'decimal.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { PromotionsService } from '../src/modules/promotions/promotions.service.js';
import { DiscountType, VoucherStatus } from '../src/modules/promotions/promotions.types.js';
import { authFlows } from './helpers/auth-flow.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

const ADMIN_EMAIL = 'admin.promotions@example.test';
const CUSTOMER_EMAIL = 'customer.promotions@example.test';

describe('UC-07.2 & UC-10.1 & UC-10.2 Promotions & Vouchers HTTP & Concurrency', () => {
  let t: TestApp;
  let flows: ReturnType<typeof authFlows>;
  let service: PromotionsService;

  beforeAll(async () => {
    t = await createTestApp();
    flows = authFlows(t);
    service = t.app.get(PromotionsService);
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
  });

  afterAll(async () => {
    await t.close();
  });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function adminSession() {
    const session = await flows.activateAndLogin(ADMIN_EMAIL);
    expect(await grantAdminRole(t.prisma, ADMIN_EMAIL)).toEqual({
      outcome: 'GRANTED',
      userId: session.id,
    });
    return session;
  }

  async function customerSession() {
    return flows.activateAndLogin(CUSTOMER_EMAIL);
  }

  async function createDummyOrder(
    codeSuffix: string,
    customerEmail = 'khach@example.test',
    userId?: string,
    status: 'PENDING_CONFIRMATION' | 'CONFIRMED' | 'DELIVERED' = 'PENDING_CONFIRMATION',
    totalAmount = new Decimal(530000),
  ) {
    return t.prisma.order.create({
      data: {
        orderCode: `ORD-${Date.now()}-${codeSuffix}`,
        customerEmail,
        userId: userId ?? null,
        status,
        shippingAddressSnapshot: {},
        subtotalAmount: totalAmount.sub(30000),
        discountAmount: new Decimal(0),
        shippingFeeAmount: new Decimal(30000),
        totalAmount,
      },
    });
  }

  describe('Validation & DTO Regressions (P1 & P2 review comments)', () => {
    it('chặn cấu hình tiền âm khi tạo voucher qua POST /api/admin/vouchers', async () => {
      const admin = await adminSession();

      const res = await t.http.post('/api/admin/vouchers').set(bearer(admin.accessToken)).send({
        code: 'NEG_VOUCHER',
        discountType: DiscountType.PERCENTAGE,
        discountValue: '10',
        maxDiscountAmount: '-50000',
      });

      expect(res.status).toBe(400);
    });

    it('chặn đổi discountType sang PERCENTAGE khi discountValue hiện tại > 100', async () => {
      const admin = await adminSession();

      const created = await t.prisma.voucher.create({
        data: {
          code: 'FIXED50K',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(50000),
        },
      });

      const res = await t.http
        .patch(`/api/admin/vouchers/${created.id}`)
        .set(bearer(admin.accessToken))
        .send({
          discountType: DiscountType.PERCENTAGE,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('100%');
    });

    it('chặn trường lạ và discountType INVALID trong PATCH /api/admin/promotions/:id (UpdatePromotionDto)', async () => {
      const admin = await adminSession();

      const promo = await t.prisma.promotion.create({
        data: {
          name: 'Khuyến mãi hè',
          discountType: DiscountType.PERCENTAGE,
          discountValue: new Decimal(10),
          status: 'ACTIVE',
        },
      });

      const resInvalidEnum = await t.http
        .patch(`/api/admin/promotions/${promo.id}`)
        .set(bearer(admin.accessToken))
        .send({
          discountType: 'INVALID',
        });
      expect(resInvalidEnum.status).toBe(400);

      const resUnexpectedField = await t.http
        .patch(`/api/admin/promotions/${promo.id}`)
        .set(bearer(admin.accessToken))
        .send({
          unexpectedField: 'something',
        });
      expect(resUnexpectedField.status).toBe(400);

      const resDiscountOverflow = await t.http
        .patch(`/api/admin/promotions/${promo.id}`)
        .set(bearer(admin.accessToken))
        .send({
          discountValue: '999',
        });
      expect(resDiscountOverflow.status).toBe(400);
    });

    it('chặn subtotal âm khi khách áp dụng voucher POST /api/promotions/vouchers/apply', async () => {
      const res = await t.http.post('/api/promotions/vouchers/apply').send({
        code: 'FREYA10',
        subtotal: '-500000',
      });

      expect(res.status).toBe(400);
    });
  });

  describe('Concurrency & Atomic Quota Enforcement in recordVoucherUsage', () => {
    it('bảo vệ quota tổng (usageLimit=1) khi có 2 transaction đồng thời', async () => {
      const voucher = await t.prisma.voucher.create({
        data: {
          code: 'RACE_TOTAL',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(20000),
          usageLimit: 1,
        },
      });

      const order1 = await createDummyOrder('RACE-1');
      const order2 = await createDummyOrder('RACE-2');

      const results = await Promise.allSettled([
        t.prisma.$transaction(async (tx) => {
          return service.recordVoucherUsage(
            {
              voucherId: voucher.id,
              orderId: order1.id,
              discountAmount: '20000',
            },
            tx,
          );
        }),
        t.prisma.$transaction(async (tx) => {
          return service.recordVoucherUsage(
            {
              voucherId: voucher.id,
              orderId: order2.id,
              discountAmount: '20000',
            },
            tx,
          );
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const usages = await t.prisma.voucherUsage.findMany({
        where: { voucherId: voucher.id },
      });
      expect(usages).toHaveLength(1);
    });

    it('bảo vệ quota người dùng (perUserLimit=1) khi cùng một user gọi đồng thời', async () => {
      const customer = await customerSession();

      const voucher = await t.prisma.voucher.create({
        data: {
          code: 'RACE_USER',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(20000),
          usageLimit: 10,
          perUserLimit: 1,
        },
      });

      const order1 = await createDummyOrder('USER-1', CUSTOMER_EMAIL);
      const order2 = await createDummyOrder('USER-2', CUSTOMER_EMAIL);

      const results = await Promise.allSettled([
        t.prisma.$transaction(async (tx) => {
          return service.recordVoucherUsage(
            {
              voucherId: voucher.id,
              orderId: order1.id,
              userId: customer.id,
              discountAmount: '20000',
            },
            tx,
          );
        }),
        t.prisma.$transaction(async (tx) => {
          return service.recordVoucherUsage(
            {
              voucherId: voucher.id,
              orderId: order2.id,
              userId: customer.id,
              discountAmount: '20000',
            },
            tx,
          );
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const usages = await t.prisma.voucherUsage.findMany({
        where: { voucherId: voucher.id, userId: customer.id },
      });
      expect(usages).toHaveLength(1);
    });
  });

  describe('Customer Segmentation Engine (NEW_CUSTOMER & VIP_CUSTOMER)', () => {
    it('áp dụng thành công CHAOBANMOI cho khách hàng mới (0 đơn hàng)', async () => {
      const customer = await customerSession();

      await t.prisma.voucher.create({
        data: {
          code: 'CHAOBANMOI',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(30000),
          minOrderAmount: new Decimal(150000),
        },
      });

      const res = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({
          code: 'CHAOBANMOI',
          subtotal: '200000',
        });

      expect(res.status).toBe(200);
      expect(res.body.valid).toBe(true);
      expect(res.body.discountAmount).toBe('30000');
    });

    it('từ chối CHAOBANMOI khi khách hàng đã có đơn hàng hoàn tất', async () => {
      const customer = await customerSession();

      await t.prisma.voucher.create({
        data: {
          code: 'CHAOBANMOI',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(30000),
          minOrderAmount: new Decimal(150000),
        },
      });

      await createDummyOrder('OLD-CUST', CUSTOMER_EMAIL, customer.id, 'DELIVERED');

      const res = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({
          code: 'CHAOBANMOI',
          subtotal: '200000',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('đơn hàng đầu tiên');
    });

    it('từ chối FREYAVIP khi khách chưa đạt điều kiện chi tiêu VIP', async () => {
      const customer = await customerSession();

      await t.prisma.voucher.create({
        data: {
          code: 'FREYAVIP',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.PERCENTAGE,
          discountValue: new Decimal(20),
          maxDiscountAmount: new Decimal(100000),
          minOrderAmount: new Decimal(400000),
        },
      });

      // Đã có đơn nhưng chỉ 500k (< 2M)
      await createDummyOrder(
        'SMALL-ORD',
        CUSTOMER_EMAIL,
        customer.id,
        'DELIVERED',
        new Decimal(500000),
      );

      const res = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({
          code: 'FREYAVIP',
          subtotal: '500000',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('VIP');
    });

    it('áp dụng thành công FREYAVIP khi khách hàng đã chi tiêu >= 2.000.000đ', async () => {
      const customer = await customerSession();

      await t.prisma.voucher.create({
        data: {
          code: 'FREYAVIP',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.PERCENTAGE,
          discountValue: new Decimal(20),
          maxDiscountAmount: new Decimal(100000),
          minOrderAmount: new Decimal(400000),
        },
      });

      // Đạt 2.500.000đ chi tiêu
      await createDummyOrder(
        'BIG-ORD',
        CUSTOMER_EMAIL,
        customer.id,
        'DELIVERED',
        new Decimal(2500000),
      );

      const res = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({
          code: 'FREYAVIP',
          subtotal: '600000',
        });

      expect(res.status).toBe(200);
      expect(res.body.valid).toBe(true);
      expect(res.body.discountAmount).toBe('100000'); // 20% cua 600k la 120k, bi cap 100k
    });
  });

  describe('Dynamic Cart Evaluation (POST /api/promotions/evaluate)', () => {
    it('tính toán khuyến mãi động nhiều bậc (TieredDiscountStrategy) cho giỏ hàng', async () => {
      await t.prisma.promotion.create({
        data: {
          name: 'Khuyến mãi bậc thang mùa đông',
          status: 'ACTIVE',
          discountType: DiscountType.PERCENTAGE,
          discountValue: new Decimal(10),
          conditions: {
            type: 'AND',
            rules: [{ type: 'CATEGORY', categorySlugs: ['ao-khoac'] }],
            tiers: [
              { minAmount: 300000, discount: 30000 },
              { minAmount: 600000, discount: 70000 },
              { minAmount: 1000000, discount: 150000 },
            ],
          },
        },
      });

      // Mức 1: Tạm tính 400.000đ -> nhận giảm 30.000đ
      const resTier1 = await t.http.post('/api/promotions/evaluate').send({
        subtotal: '400000',
        items: [
          {
            variantId: '00000000-0000-4000-8000-000000000001',
            categorySlug: 'ao-khoac',
            price: '400000',
            quantity: 1,
          },
        ],
      });

      expect(resTier1.status).toBe(200);
      expect(resTier1.body.applicablePromotions).toHaveLength(1);
      expect(resTier1.body.bestPromotion.discountAmount).toBe('30000');
      expect(resTier1.body.bestPromotion.finalAmount).toBe('370000');

      // Mức 2: Tạm tính 700.000đ -> nhận giảm 70.000đ
      const resTier2 = await t.http.post('/api/promotions/evaluate').send({
        subtotal: '700000',
        items: [
          {
            variantId: '00000000-0000-4000-8000-000000000001',
            categorySlug: 'ao-khoac',
            price: '700000',
            quantity: 1,
          },
        ],
      });

      expect(resTier2.status).toBe(200);
      expect(resTier2.body.bestPromotion.discountAmount).toBe('70000');

      // Trường hợp không có sản phẩm khớp danh mục quy định
      const resNoMatch = await t.http.post('/api/promotions/evaluate').send({
        subtotal: '700000',
        items: [
          {
            variantId: '00000000-0000-4000-8000-000000000002',
            categorySlug: 'phu-kien',
            price: '700000',
            quantity: 1,
          },
        ],
      });

      expect(resNoMatch.status).toBe(200);
      expect(resNoMatch.body.applicablePromotions).toHaveLength(0);
      expect(resNoMatch.body.bestPromotion).toBeNull();
    });
  });

  describe('Admin Promotion CRUD & Dynamic Conditions Management (UC-10.1)', () => {
    it('Admin tạo, xem chi tiết và ngưng kích hoạt khuyến mãi với conditions JSON', async () => {
      const admin = await adminSession();

      // 1. Tạo khuyến mãi với JSONB conditions
      const createRes = await t.http
        .post('/api/admin/promotions')
        .set(bearer(admin.accessToken))
        .send({
          name: 'Flash Sale Black Friday',
          discountType: DiscountType.PERCENTAGE,
          discountValue: '25',
          maxDiscountAmount: '200000',
          minOrderAmount: '500000',
          conditions: {
            type: 'AND',
            rules: [
              { type: 'MIN_ITEM_COUNT', minItems: 2 },
              { type: 'CUSTOMER_SEGMENT', segment: 'VIP_CUSTOMER' },
            ],
          },
        });

      expect(createRes.status).toBe(201);
      const promoId = createRes.body.id;
      expect(createRes.body.conditions.type).toBe('AND');

      // 2. Lấy chi tiết khuyến mãi
      const getRes = await t.http
        .get(`/api/admin/promotions/${promoId}`)
        .set(bearer(admin.accessToken));

      expect(getRes.status).toBe(200);
      expect(getRes.body.name).toBe('Flash Sale Black Friday');

      // 3. Ngưng kích hoạt qua DELETE
      const deleteRes = await t.http
        .delete(`/api/admin/promotions/${promoId}`)
        .set(bearer(admin.accessToken));

      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.ok).toBe(true);

      const checkInactive = await t.prisma.promotion.findUnique({ where: { id: promoId } });
      expect(checkInactive?.status).toBe('INACTIVE');
    });
  });

  describe('P1 Audit Fixes (Issue #203: BUG-025, BUG-027, BUG-082)', () => {
    it('BUG-025: khuyến mãi giảm theo bậc phần trăm không vượt quá maxDiscountAmount', async () => {
      await t.prisma.promotion.create({
        data: {
          name: 'Giảm theo bậc có trần 10k',
          status: 'ACTIVE',
          discountType: DiscountType.PERCENTAGE,
          discountValue: new Decimal(50),
          maxDiscountAmount: new Decimal(10000),
          conditions: {
            tiers: [{ minAmount: 500000, discount: 50, isPercentage: true }],
          },
        },
      });

      const res = await t.http.post('/api/promotions/evaluate').send({
        subtotal: '1000000',
      });
      expect(res.status).toBe(200);
      expect(res.body.bestPromotion.discountAmount).toBe('10000');
      expect(res.body.bestPromotion.finalAmount).toBe('990000');
    });

    it('BUG-027: khách đã có đơn COD chờ xác nhận (PENDING_CONFIRMATION) không được áp dụng CHAOBANMOI hay khuyến mãi NEW_CUSTOMER; đơn đã hủy vẫn là khách mới', async () => {
      const customer = await customerSession();
      await t.prisma.voucher.create({
        data: {
          code: 'CHAOBANMOI',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(30000),
          minOrderAmount: new Decimal(150000),
        },
      });
      await t.prisma.promotion.create({
        data: {
          name: 'Ưu đãi khách mới',
          status: 'ACTIVE',
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(25000),
          conditions: { type: 'CUSTOMER_SEGMENT', segment: 'NEW_CUSTOMER' },
        },
      });

      // Có 1 đơn COD chờ xác nhận -> không còn là khách mới
      const pendingCod = await createDummyOrder(
        'PENDING-COD',
        CUSTOMER_EMAIL,
        customer.id,
        'PENDING_CONFIRMATION',
      );

      const voucherRes = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({ code: 'CHAOBANMOI', subtotal: '200000' });
      expect(voucherRes.status).toBe(400);

      const promoRes = await t.http
        .post('/api/promotions/evaluate')
        .set(bearer(customer.accessToken))
        .send({ subtotal: '200000' });
      expect(promoRes.status).toBe(200);
      expect(promoRes.body.applicablePromotions).toHaveLength(0);

      // Khi đơn đó bị hủy -> quay lại đủ điều kiện khách mới
      await t.prisma.order.update({
        where: { id: pendingCod.id },
        data: { status: 'CANCELLED' },
      });
      const voucherAfterCancel = await t.http
        .post('/api/promotions/vouchers/apply')
        .set(bearer(customer.accessToken))
        .send({ code: 'CHAOBANMOI', subtotal: '200000' });
      expect(voucherAfterCancel.status).toBe(200);
      expect(voucherAfterCancel.body.valid).toBe(true);
    });

    it('BUG-082: seedPromotions chạy lại không chặn boot khi admin đổi mã FREYA10 và không ghi đè trạng thái INACTIVE', async () => {
      const { seedPromotions, SAMPLE_VOUCHERS, SAMPLE_PROMOTIONS } =
        await import('../prisma/seed/promotions.seed.js');

      await seedPromotions(t.prisma);

      // Admin đổi mã FREYA10 -> FREYA10_CUSTOM và tắt promotion mẫu sang INACTIVE
      const freya10Id = SAMPLE_VOUCHERS[0]!.id;
      const samplePromoId = SAMPLE_PROMOTIONS[0]!.id;
      await t.prisma.voucher.update({
        where: { id: freya10Id },
        data: { code: 'FREYA10_CUSTOM', status: VoucherStatus.INACTIVE },
      });
      await t.prisma.promotion.update({
        where: { id: samplePromoId },
        data: { status: 'INACTIVE' },
      });

      // Chạy lại seed khi khởi động -> không crash đụng PK và giữ nguyên chỉnh sửa của admin
      await expect(seedPromotions(t.prisma)).resolves.toBeDefined();

      const keptVoucher = await t.prisma.voucher.findUniqueOrThrow({ where: { id: freya10Id } });
      expect(keptVoucher.code).toBe('FREYA10_CUSTOM');
      expect(keptVoucher.status).toBe(VoucherStatus.INACTIVE);

      const keptPromo = await t.prisma.promotion.findUniqueOrThrow({
        where: { id: samplePromoId },
      });
      expect(keptPromo.status).toBe('INACTIVE');
    });

    it('BUG-028, BUG-029, BUG-035, BUG-041: chặn conditions sai & vượt miền số (400), CategoryRule fail-closed, và endpoint công khai không 401 khi JWT hết hạn', async () => {
      const admin = await adminSession();

      // BUG-028: tao promotion voi conditions.type sai kieu -> 400
      const badCondRes = await t.http
        .post('/api/admin/promotions')
        .set(bearer(admin.accessToken))
        .send({
          name: 'KM Loi Cau Truc',
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: '10000',
          conditions: { type: 999 },
        });
      expect(badCondRes.status).toBe(400);

      // BUG-035: vuot mien Decimal(12,2), quota Int32 va page -> 400 thay vi 500
      const overflowMoney = await t.http
        .post('/api/admin/vouchers')
        .set(bearer(admin.accessToken))
        .send({
          code: 'OVERFLOW99',
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: '99999999999999',
        });
      expect(overflowMoney.status).toBe(400);

      const overflowQuota = await t.http
        .post('/api/admin/vouchers')
        .set(bearer(admin.accessToken))
        .send({
          code: 'OVERQUOTA99',
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: '10000',
          usageLimit: 3_000_000_000,
        });
      expect(overflowQuota.status).toBe(400);

      const overflowPage = await t.http
        .get('/api/admin/vouchers?page=200000')
        .set(bearer(admin.accessToken));
      expect(overflowPage.status).toBe(400);

      const overflowPromoPage = await t.http
        .get('/api/admin/promotions?page=200000')
        .set(bearer(admin.accessToken));
      expect(overflowPromoPage.status).toBe(400);

      // BUG-029: CATEGORY promotion phai fail-closed khi evaluate khong gui items
      await t.prisma.promotion.create({
        data: {
          name: 'KM Chi Danh Muc Ao Khoac',
          status: 'ACTIVE',
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(50000),
          conditions: { type: 'CATEGORY', categorySlugs: ['ao-khoac'] },
        },
      });
      const evalEmptyItems = await t.http
        .post('/api/promotions/evaluate')
        .send({ subtotal: '500000' });
      expect(evalEmptyItems.status).toBe(200);
      expect(evalEmptyItems.body.applicablePromotions).toHaveLength(0);

      // BUG-041: GET cong khai /vouchers/available va /active van tra 200 du gui Bearer het han/sai
      const availRes = await t.http
        .get('/api/promotions/vouchers/available')
        .set('Authorization', 'Bearer expired.invalid.jwt');
      expect(availRes.status).toBe(200);

      const activeRes = await t.http
        .get('/api/promotions/active')
        .set('Authorization', 'Bearer expired.invalid.jwt');
      expect(activeRes.status).toBe(200);
    });

    it('BUG-034: 55 voucher mới hơn đã hết lượt không đẩy voucher cũ còn lượt khỏi GET /api/promotions/vouchers/available', async () => {
      const oldAvailable = await t.prisma.voucher.create({
        data: {
          code: 'OLDER_OK',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(20000),
          usageLimit: 10,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
      });

      const customer = await customerSession();
      for (let i = 0; i < 55; i += 1) {
        const exhausted = await t.prisma.voucher.create({
          data: {
            code: `EXHAUSTED_${String(i).padStart(2, '0')}`,
            status: VoucherStatus.ACTIVE,
            discountType: DiscountType.FIXED_AMOUNT,
            discountValue: new Decimal(10000),
            usageLimit: 1,
            createdAt: new Date(Date.now() + i * 1000),
          },
        });
        const order = await createDummyOrder(`EXH-${i}`, CUSTOMER_EMAIL, customer.id, 'DELIVERED');
        await t.prisma.voucherUsage.create({
          data: {
            voucherId: exhausted.id,
            orderId: order.id,
            userId: customer.id,
            discountAmount: new Decimal(10000),
          },
        });
      }

      const res = await t.http.get('/api/promotions/vouchers/available').expect(200);
      const codes = (res.body as Array<{ code: string }>).map((v) => v.code);
      expect(codes).toContain(oldAvailable.code);
      expect(codes.some((c) => c.startsWith('EXHAUSTED_'))).toBe(false);
    });

    it('BUG-037: xóa voucher hoàn tiền đang gắn với Refund (0 lượt dùng) chuyển INACTIVE sạch trên Postgres thật, không lỗi 500 25P02', async () => {
      const admin = await adminSession();
      const customer = await customerSession();

      const refundVoucher = await t.prisma.voucher.create({
        data: {
          code: 'REFUND_RESTRICT_50K',
          status: VoucherStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: new Decimal(50000),
        },
      });
      const order = await createDummyOrder('REF-DEL-1', CUSTOMER_EMAIL, customer.id, 'DELIVERED');
      const payment = await t.prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'COD',
          status: 'SUCCEEDED',
          amount: new Decimal(100000),
        },
      });
      await t.prisma.refund.create({
        data: {
          paymentId: payment.id,
          amount: new Decimal(50000),
          idempotencyKey: 'refund-del-voucher-bug037',
          channel: 'VOUCHER',
          voucherCode: refundVoucher.code,
        },
      });

      const delRes = await t.http
        .delete(`/api/admin/vouchers/${refundVoucher.id}`)
        .set(bearer(admin.accessToken));
      expect(delRes.status).toBe(200);
      expect(delRes.body.ok).toBe(true);

      const stored = await t.prisma.voucher.findUnique({ where: { id: refundVoucher.id } });
      expect(stored?.status).toBe(VoucherStatus.INACTIVE);
    });
  });
});
