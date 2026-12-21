import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedShipping } from '../prisma/seed/shipping.seed.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

describe('PH-03 cài đặt shop và CMS trang chủ HTTP PostgreSQL', () => {
  let t: TestApp;
  let adminToken: string;
  let customerToken: string;
  let addressId: string;

  const adminAuth = () => ({ Authorization: `Bearer ${adminToken}` });
  const customerAuth = () => ({ Authorization: `Bearer ${customerToken}` });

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
      data: { email: 'settings-admin@example.test', passwordHash: 'test-only', status: 'ACTIVE' },
    });
    await grantAdminRole(t.prisma, admin.email);
    adminToken = await t.app.get(JwtService).signAsync({ sub: admin.id, ver: admin.authVersion });

    const customer = await t.prisma.user.create({
      data: {
        email: 'settings-customer@example.test',
        passwordHash: 'test-only',
        status: 'ACTIVE',
      },
    });
    customerToken = await t.app
      .get(JwtService)
      .signAsync({ sub: customer.id, ver: customer.authVersion });

    const province = await t.prisma.administrativeArea.create({
      data: { code: 'P79', name: 'TP. Hồ Chí Minh', level: 'PROVINCE' },
    });
    const commune = await t.prisma.administrativeArea.create({
      data: { code: 'P7901', name: 'Phường Bến Nghé', level: 'COMMUNE', parentId: province.id },
    });
    await seedShipping(t.prisma);

    addressId = (
      await t.prisma.address.create({
        data: {
          userId: customer.id,
          administrativeAreaId: commune.id,
          recipientName: 'Khách hàng thử',
          phone: '0901234567',
          detailAddress: '123 Lê Lợi',
          isDefault: true,
        },
      })
    ).id;
  });

  it('PH-03/RBAC chặn 401/403 trên admin settings, đặt no-store và ẩn lowStockThreshold ở endpoint public', async () => {
    await t.http.get('/api/admin/settings').expect(401);
    await t.http.patch('/api/admin/settings').send({ shopName: 'Hacked' }).expect(401);
    await t.http.get('/api/admin/settings').set(customerAuth()).expect(403);
    await t.http
      .patch('/api/admin/settings')
      .set(customerAuth())
      .send({ shopName: 'Hacked' })
      .expect(403);

    const adminRes = await t.http.get('/api/admin/settings').set(adminAuth()).expect(200);
    expect(adminRes.headers['cache-control']).toBe('no-store');
    expect(adminRes.body).toMatchObject({
      shopName: 'F.R.E.Y.A.',
      freeShipThreshold: '500000.00',
      lowStockThreshold: 5,
    });

    const pubRes = await t.http.get('/api/settings/public').expect(200);
    expect(pubRes.body).toMatchObject({
      shopName: 'F.R.E.Y.A.',
      freeShipThreshold: '500000.00',
      memberFreeShipThreshold: '350000.00',
    });
    expect('lowStockThreshold' in pubRes.body).toBe(false);
  });

  it('PH-03/AC1 đổi ngưỡng freeship trên admin thì báo giá checkout dùng ngay giá trị mới', async () => {
    const variant = await t.prisma.productVariant.findFirstOrThrow({ orderBy: { id: 'asc' } });
    await t.prisma.productVariant.update({
      where: { id: variant.id },
      data: { listPrice: '340000.00', salePrice: null },
    });
    await t.prisma.inventory.create({
      data: { productVariantId: variant.id, quantityOnHand: 10 },
    });
    await t.http
      .post('/api/cart/items')
      .set(customerAuth())
      .send({ variantId: variant.id, quantity: 1 })
      .expect(201);

    // Don dat bang tai khoan: nguong thanh vien mac dinh 350.000d -> don 340.000d tinh phi 30.000d
    const before = await t.http
      .post('/api/checkout/preview')
      .set(customerAuth())
      .send({ addressId })
      .expect(201);
    expect(before.body.shippingFeeAmount).toBe('30000.00');

    // Admin ha nguong chung xuong 300.000d -> nguong thanh vien keo theo (ADR-244), bao gia 0.00 ngay
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({ freeShipThreshold: 300_000 })
      .expect(200);

    const lowered = await t.http
      .post('/api/checkout/preview')
      .set(customerAuth())
      .send({ addressId })
      .expect(201);
    expect(lowered.body.shippingFeeAmount).toBe('0.00');

    // Admin tang nguong chung len 600.000d -> nguong thanh vien ve 350.000d, bao gia tinh phi tro lai
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({ freeShipThreshold: 600_000 })
      .expect(200);

    const raised = await t.http
      .post('/api/checkout/preview')
      .set(customerAuth())
      .send({ addressId })
      .expect(201);
    expect(raised.body.shippingFeeAmount).toBe('30000.00');
  });

  it('PH-03/AC2 đổi thông tin shop, ngưỡng tồn thấp, CMS trang chủ và kiểm soát xung đột + URL an toàn', async () => {
    const first = await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({
        shopName: 'FREYA Flagship',
        taxCode: '0312345678',
        hotline: '1900 6868',
        lowStockThreshold: 12,
        homepage: {
          announcement: {
            enabled: true,
            text: 'Ưu đãi mùa mới — Freeship đơn từ 300.000đ',
            linkUrl: '/tim-kiem',
          },
          hero: {
            title: 'Bộ sưu tập Thu Đông',
            ctaLabel: 'Xem ngay',
            ctaUrl: '/danh-muc/ao',
          },
        },
      })
      .expect(200);

    const pub = await t.http.get('/api/settings/public').expect(200);
    expect(pub.body).toMatchObject({
      shopName: 'FREYA Flagship',
      taxCode: '0312345678',
      hotline: '1900 6868',
    });
    expect(pub.body.homepage.announcement).toMatchObject({
      enabled: true,
      text: 'Ưu đãi mùa mới — Freeship đơn từ 300.000đ',
      linkUrl: '/tim-kiem',
    });
    expect(pub.body.homepage.hero).toMatchObject({
      title: 'Bộ sưu tập Thu Đông',
      ctaLabel: 'Xem ngay',
      ctaUrl: '/danh-muc/ao',
    });

    // Nguong ton thap dong ap dung ngay khi goi low-stock khong truyen ?threshold
    const lowStock = await t.http
      .get('/api/admin/inventory/low-stock')
      .set(adminAuth())
      .expect(200);
    expect(lowStock.body.threshold).toBe(12);

    // Kiem soat xung dot expectedUpdatedAt (409)
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({
        shopName: 'Stale Write',
        expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
      })
      .expect(409);

    // Chan URL doc hai (400)
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({
        homepage: {
          hero: { imageUrl: 'javascript:alert(1)' },
        },
      })
      .expect(400);

    // AuditLog duoc ghi trong Postgres
    const audits = await t.prisma.auditLog.findMany({
      where: { action: 'SHOP_SETTINGS_UPDATED' },
    });
    expect(audits).toHaveLength(1);
    expect(first.body.updatedAt).toBeTruthy();

    // Chan null va mang sai kieu (400 thay vi 500)
    await t.http.patch('/api/admin/settings').set(adminAuth()).send({ shopName: null }).expect(400);
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({ homepage: { productBlocks: [[]] } })
      .expect(400);

    // Hai request PATCH dong thoi cung expectedUpdatedAt -> dung 1 thanh cong (200) va 1 xung dot (409)
    const [r1, r2] = await Promise.all([
      t.http
        .patch('/api/admin/settings')
        .set(adminAuth())
        .send({ shopName: 'Race A', expectedUpdatedAt: first.body.updatedAt }),
      t.http
        .patch('/api/admin/settings')
        .set(adminAuth())
        .send({ shopName: 'Race B', expectedUpdatedAt: first.body.updatedAt }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });

  it('ADR-218 cấu hình trang chủ v2: đọc dạng cũ, chỉ ghi dạng mới, ô dịp phải là dịp đang bật', async () => {
    // Dong cu trong DB: 4 khoa visibility cu, anh hero cu, chua co occasionTiles
    await t.prisma.shopSetting.create({
      data: {
        id: 'default',
        homepageConfig: {
          hero: { title: 'Cũ', imageUrl: '/images/home/hero.webp' },
          visibility: {
            showCategoryBento: false,
            showAudienceDuo: true,
            showCategoryMarquee: true,
            showMaterialStory: true,
          },
        },
      },
    });
    const legacy = await t.http.get('/api/settings/public').expect(200);
    expect(legacy.body.homepage.hero).toMatchObject({ title: 'Cũ', imageUrl: '' });
    expect(legacy.body.homepage.visibility).toEqual({
      showOccasionTiles: true,
      showLooks: true,
      showCategoryTiles: false,
      showAudienceLinks: true,
      // Ban sao cho web cu, suy tu khoa moi
      showCategoryBento: false,
      showAudienceDuo: true,
      showCategoryMarquee: false,
      showMaterialStory: false,
    });
    expect(
      legacy.body.homepage.occasionTiles.map((x: { occasionCode: string }) => x.occasionCode),
    ).toEqual(['CONG_SO', 'HANG_NGAY', 'THE_THAO', 'DU_LICH']);

    // Admin cu gui khoa cu van duoc nhan; DB chi luu khoa moi
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({
        homepage: {
          visibility: { showAudienceDuo: false, showLooks: false },
          occasionTiles: [
            { id: 'di-lam', occasionCode: 'cong-so', label: 'Đi làm' },
            { id: 'the-thao', occasionCode: 'THE_THAO' },
          ],
        },
      })
      .expect(200);
    const row = await t.prisma.shopSetting.findUniqueOrThrow({ where: { id: 'default' } });
    const stored = row.homepageConfig as {
      visibility: Record<string, boolean>;
      occasionTiles: unknown[];
    };
    expect(Object.keys(stored.visibility).sort()).toEqual([
      'showAudienceLinks',
      'showCategoryTiles',
      'showLooks',
      'showOccasionTiles',
    ]);
    expect(stored.visibility).toMatchObject({ showAudienceLinks: false, showLooks: false });
    expect(stored.occasionTiles).toEqual([
      { id: 'di-lam', occasionCode: 'CONG_SO', label: 'Đi làm', imageUrl: '' },
      { id: 'the-thao', occasionCode: 'THE_THAO', label: '', imageUrl: '' },
    ]);

    // Dip dang tat hoac khong co -> 422; trung dip -> 400
    await t.prisma.occasion.update({ where: { code: 'DU_LICH' }, data: { isActive: false } });
    const inactive = await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({ homepage: { occasionTiles: [{ id: 'x', occasionCode: 'DU_LICH' }] } })
      .expect(422);
    expect(inactive.body.code).toBe('OCCASION_NOT_FOUND');
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({
        homepage: {
          occasionTiles: [
            { id: 'a', occasionCode: 'CONG_SO' },
            { id: 'b', occasionCode: 'cong_so' },
          ],
        },
      })
      .expect(400);
    await t.http
      .patch('/api/admin/settings')
      .set(adminAuth())
      .send({ homepage: { occasionTiles: [{ id: 'x', occasionCode: 'cong so!' }] } })
      .expect(400);
  });
});
