import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

interface PublicLook {
  slug: string;
  audience: string | null;
  occasion: { code: string; name: string } | null;
  coverImageUrl: string | null;
  items: Array<{
    product: { slug: string; stockStatus: string; price: string };
    colorCode: string | null;
    sortOrder: number;
    available: boolean;
  }>;
}

describe('ADR-217 bộ phối công khai và quản trị HTTP PostgreSQL', () => {
  let t: TestApp;
  let adminToken: string;
  let customerToken: string;
  const ids: Record<string, string> = {};

  const adminAuth = () => ({ Authorization: `Bearer ${adminToken}` });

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
      data: { email: 'looks-admin@example.test', passwordHash: 'test-only', status: 'ACTIVE' },
    });
    await grantAdminRole(t.prisma, admin.email);
    adminToken = await t.app.get(JwtService).signAsync({ sub: admin.id, ver: admin.authVersion });
    const customer = await t.prisma.user.create({
      data: { email: 'looks-customer@example.test', passwordHash: 'test-only', status: 'ACTIVE' },
    });
    customerToken = await t.app
      .get(JwtService)
      .signAsync({ sub: customer.id, ver: customer.authVersion });
    for (const p of await t.prisma.product.findMany({ select: { id: true, slug: true } })) {
      ids[p.slug] = p.id;
    }
  });

  const createLook = (body: Record<string, unknown>) =>
    t.http.post('/api/admin/looks').set(adminAuth()).send(body);

  it('ADR-217/RBAC chặn 401/403 trên /admin/looks, endpoint công khai không cần đăng nhập', async () => {
    await t.http.get('/api/admin/looks').expect(401);
    await t.http
      .get('/api/admin/looks')
      .set({ Authorization: `Bearer ${customerToken}` })
      .expect(403);
    await t.http.post('/api/admin/looks').send({}).expect(401);
    const res = await t.http.get('/api/looks').expect(200);
    expect(res.body).toEqual([]);
  });

  it('ADR-217 tạo bộ phối nguồn ADMIN, đọc công khai theo đối tượng, dịp và theo sản phẩm', async () => {
    const created = await createLook({
      title: 'Công sở · Nữ',
      audience: 'nu',
      occasionCode: 'cong-so',
      items: [
        { productId: ids['ao-so-mi-lua-mem'], colorCode: 'be' },
        { productId: ids['quan-tay-cong-so'] },
      ],
    }).expect(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(created.body).toMatchObject({
      slug: 'cong-so-nu',
      source: 'ADMIN',
      isActive: true,
      publiclyVisible: true,
      occasion: { code: 'CONG_SO' },
      items: [
        { productSlug: 'ao-so-mi-lua-mem', colorCode: 'be', sortOrder: 0 },
        { productSlug: 'quan-tay-cong-so', colorCode: null, sortOrder: 1 },
      ],
    });
    await createLook({
      title: 'Thể thao · Nam',
      audience: 'nam',
      occasionCode: 'THE_THAO',
      items: [
        { productId: ids['ao-polo-cotton-pique'] },
        { productId: ids['quan-short-the-thao'] },
      ],
    }).expect(201);

    const all = await t.http.get('/api/looks').expect(200);
    expect((all.body as PublicLook[]).map((l) => l.slug)).toEqual(['cong-so-nu', 'the-thao-nam']);
    const [look] = all.body as PublicLook[];
    expect(look).toMatchObject({
      audience: 'nu',
      occasion: { code: 'CONG_SO', name: 'Công sở' },
      items: [
        { colorCode: 'be', sortOrder: 0, available: true },
        { colorCode: null, sortOrder: 1, available: true },
      ],
    });
    // Anh bia trong -> anh mon dau; the san pham cung hinh dang GET /products
    expect(look!.coverImageUrl).toContain('ao-so-mi-lua-mem');
    const list = await t.http.get('/api/products').query({ pageSize: 50 }).expect(200);
    const card = (list.body.items as Array<{ slug: string }>).find(
      (p) => p.slug === 'ao-so-mi-lua-mem',
    );
    expect(Object.keys(look!.items[0]!.product).sort()).toEqual(Object.keys(card!).sort());

    const nam = await t.http.get('/api/looks').query({ audience: 'nam' }).expect(200);
    expect((nam.body as PublicLook[]).map((l) => l.slug)).toEqual(['the-thao-nam']);
    const congSo = await t.http.get('/api/looks').query({ occasion: 'cong-so' }).expect(200);
    expect((congSo.body as PublicLook[]).map((l) => l.slug)).toEqual(['cong-so-nu']);
    await t.http.get('/api/looks').query({ limit: 0 }).expect(400);
    await t.http.get('/api/looks').query({ audience: 'tre-em' }).expect(400);

    const byProduct = await t.http.get('/api/products/quan-tay-cong-so/looks').expect(200);
    expect((byProduct.body as PublicLook[]).map((l) => l.slug)).toEqual(['cong-so-nu']);
    const none = await t.http.get('/api/products/ao-thun-co-tron-basic/looks').expect(200);
    expect(none.body).toEqual([]);
    await t.http.get('/api/products/khong-co-san-pham-nay/looks').expect(404);
  });

  it('ADR-217 món hết hàng vẫn hiện với available=false; món bị ẩn làm bộ phối biến khỏi trang công khai', async () => {
    await createLook({
      title: 'Hằng ngày',
      audience: 'nu',
      items: [
        { productId: ids['ao-thun-gan-co'], colorCode: 'trang' },
        { productId: ids['quan-dai-ong-rong'] },
      ],
    }).expect(201);
    const trang = await t.prisma.productVariant.findMany({
      where: { productId: ids['ao-thun-gan-co'], color: { code: 'trang' } },
      select: { id: true },
    });
    for (const v of trang) {
      await t.prisma.inventory.create({ data: { productVariantId: v.id, quantityOnHand: 0 } });
    }
    const res = await t.http.get('/api/looks').expect(200);
    const [look] = res.body as PublicLook[];
    // Mau trang het, mau den chua co dong ton (chua biet) -> mon con, nhung mau cua bo thi het
    expect(look!.items.map((i) => i.available)).toEqual([false, true]);

    await t.prisma.product.update({
      where: { id: ids['quan-dai-ong-rong'] },
      data: { isActive: false },
    });
    expect((await t.http.get('/api/looks').expect(200)).body).toEqual([]);
    const admin = await t.http.get('/api/admin/looks').set(adminAuth()).expect(200);
    expect(admin.body.items[0]).toMatchObject({ publiclyVisible: false, isActive: true });
    expect(admin.body.items[0].items[1]).toMatchObject({ productVisible: false });
  });

  it('ADR-217 kiểm dữ liệu: 422 món/màu/dịp sai, 400 thiếu món hay trùng món, 409 trùng slug', async () => {
    const two = [{ productId: ids['ao-thun-gan-co'] }, { productId: ids['quan-dai-ong-rong'] }];
    const missing = await createLook({
      title: 'Sai',
      items: [two[0], { productId: '00000000-0000-4000-8000-000000000000' }],
    }).expect(422);
    expect(missing.body.code).toBe('LOOK_PRODUCT_NOT_FOUND');
    const color = await createLook({
      title: 'Sai màu',
      items: [{ productId: ids['ao-thun-gan-co'], colorCode: 'xanh-navy' }, two[1]],
    }).expect(422);
    expect(color.body.code).toBe('LOOK_COLOR_NOT_FOUND');
    await t.prisma.occasion.update({ where: { code: 'DU_LICH' }, data: { isActive: false } });
    const occasion = await createLook({
      title: 'Du lịch',
      occasionCode: 'DU_LICH',
      items: two,
    }).expect(422);
    expect(occasion.body.code).toBe('OCCASION_NOT_FOUND');
    await createLook({ title: 'Một món', items: [two[0]] }).expect(400);
    await createLook({ title: 'Trùng', items: [two[0], two[0]] }).expect(400);
    await createLook({ title: 'Lạ', items: two, story: 'x' }).expect(400);

    await createLook({ title: 'Bộ A', slug: 'bo-a', items: two }).expect(201);
    const taken = await createLook({ title: 'Bộ B', slug: 'bo-a', items: two }).expect(409);
    expect(taken.body.code).toBe('LOOK_SLUG_TAKEN');
    // Khong truyen slug: tu sinh tu ten va tranh trung
    const auto = await createLook({ title: 'Bộ A', items: two }).expect(201);
    expect(auto.body.slug).toBe('bo-a-2');
  });

  it('ADR-217 sửa có kiểm xung đột, thay danh sách món; xoá là tắt mềm, bật lại bằng PATCH', async () => {
    await t.prisma.look.create({
      data: {
        slug: 'cong-so-nam-01',
        title: 'Công sở · Nam 01',
        audience: 'nam',
        source: 'RULE',
        items: {
          create: [
            { productId: ids['ao-so-mi-linen-tay-dai']!, sortOrder: 0 },
            { productId: ids['quan-tay-ly-dung']!, sortOrder: 1 },
          ],
        },
      },
    });
    const page = await t.http.get('/api/admin/looks').set(adminAuth()).expect(200);
    expect(page.body).toMatchObject({ total: 1, page: 1 });
    const look = page.body.items[0];
    expect(look.source).toBe('RULE');

    const patched = await t.http
      .patch(`/api/admin/looks/${look.id}`)
      .set(adminAuth())
      .send({
        title: 'Công sở · Nam',
        note: 'Admin soạn lại',
        expectedUpdatedAt: look.updatedAt,
        items: [
          { productId: ids['quan-tay-ly-dung'] },
          { productId: ids['ao-so-mi-linen-tay-dai'], colorCode: 'trang' },
          { productId: ids['that-lung-da-bo'] },
        ],
      })
      .expect(200);
    expect(patched.body).toMatchObject({
      title: 'Công sở · Nam',
      source: 'ADMIN',
      note: 'Admin soạn lại',
    });
    expect(patched.body.items.map((i: { productSlug: string }) => i.productSlug)).toEqual([
      'quan-tay-ly-dung',
      'ao-so-mi-linen-tay-dai',
      'that-lung-da-bo',
    ]);
    const stale = await t.http
      .patch(`/api/admin/looks/${look.id}`)
      .set(adminAuth())
      .send({ title: 'Cũ', expectedUpdatedAt: look.updatedAt })
      .expect(409);
    expect(stale.body.code).toBe('LOOK_CONFLICT');

    const removed = await t.http.delete(`/api/admin/looks/${look.id}`).set(adminAuth()).expect(200);
    expect(removed.body).toMatchObject({ isActive: false, publiclyVisible: false });
    expect((await t.http.get('/api/looks').expect(200)).body).toEqual([]);
    expect(await t.prisma.look.count()).toBe(1);
    const inactive = await t.http
      .get('/api/admin/looks')
      .query({ status: 'inactive' })
      .set(adminAuth())
      .expect(200);
    expect(inactive.body.total).toBe(1);

    await t.http
      .patch(`/api/admin/looks/${look.id}`)
      .set(adminAuth())
      .send({ isActive: true })
      .expect(200);
    expect((await t.http.get('/api/looks').expect(200)).body).toHaveLength(1);
    await t.http
      .get('/api/admin/looks/00000000-0000-4000-8000-000000000000')
      .set(adminAuth())
      .expect(404);
    await t.http.get('/api/admin/looks/khong-phai-uuid').set(adminAuth()).expect(400);
  });
});
