import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

describe('ADR-219 GET /cart/suggestions HTTP PostgreSQL', () => {
  let t: TestApp;
  const guestToken = 'guest-suggest-token-0001';
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.close();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
    for (const p of await t.prisma.product.findMany({ select: { id: true, slug: true } })) {
      ids[p.slug] = p.id;
    }
  });

  const variantOf = async (slug: string) =>
    (
      await t.prisma.productVariant.findFirstOrThrow({
        where: { product: { slug } },
        orderBy: { sku: 'asc' },
      })
    ).id;

  const addToCart = async (slug: string, headers: Record<string, string>) =>
    t.http
      .post('/api/cart/items')
      .set(headers)
      .send({ variantId: await variantOf(slug), quantity: 1 })
      .expect(201);

  const slugs = (body: Array<{ slug: string }>) => body.map((p) => p.slug);

  it('ADR-219 khách thiếu định danh 400; giỏ trống trả []; limit sai 400', async () => {
    await t.http.get('/api/cart/suggestions').expect(400);
    const empty = await t.http
      .get('/api/cart/suggestions')
      .set('x-guest-token', guestToken)
      .expect(200);
    expect(empty.headers['cache-control']).toBe('no-store');
    expect(empty.body).toEqual([]);
    await t.http
      .get('/api/cart/suggestions')
      .query({ limit: 0 })
      .set('x-guest-token', guestToken)
      .expect(400);
  });

  it('ADR-219 ưu tiên món cùng bộ phối, rồi món danh mục gốc khác cùng đối tượng; bỏ món trong giỏ và món hết hàng', async () => {
    // Bo phoi: ao so mi lua (nu) + quan dai ong rong (nu) + mu bucket (unisex)
    await t.prisma.look.create({
      data: {
        slug: 'hang-ngay-nu-01',
        title: 'Hằng ngày · Nữ 01',
        audience: 'nu',
        source: 'RULE',
        items: {
          create: [
            { productId: ids['ao-so-mi-lua-mem']!, sortOrder: 0 },
            { productId: ids['quan-dai-ong-rong']!, sortOrder: 1 },
            { productId: ids['mu-bucket-canvas']!, sortOrder: 2 },
          ],
        },
      },
    });
    // Quan short linen (nu) het hang moi bien the -> khong goi y
    for (const v of await t.prisma.productVariant.findMany({
      where: { productId: ids['quan-short-linen'] },
    })) {
      await t.prisma.inventory.create({ data: { productVariantId: v.id, quantityOnHand: 0 } });
    }
    await addToCart('ao-so-mi-lua-mem', { 'x-guest-token': guestToken });

    const res = await t.http
      .get('/api/cart/suggestions')
      .query({ limit: 12 })
      .set('x-guest-token', guestToken)
      .expect(200);
    const got = slugs(res.body);
    expect(got.slice(0, 2)).toEqual(['quan-dai-ong-rong', 'mu-bucket-canvas']);
    expect(got).not.toContain('ao-so-mi-lua-mem');
    expect(got).not.toContain('quan-short-linen');
    // Gio co ao nu: khong goi y mon nam; ao (danh muc gio da co) chi dung sau moi mon danh muc khac (ADR-226)
    const audienceOf = new Map(
      (
        await t.prisma.product.findMany({
          select: {
            slug: true,
            audience: true,
            category: { select: { parent: { select: { slug: true } } } },
          },
        })
      ).map((p) => [p.slug, { audience: p.audience, root: p.category.parent?.slug }]),
    );
    for (const slug of got) {
      expect(audienceOf.get(slug)?.audience).not.toBe('nam');
    }
    const firstAo = got.findIndex((slug) => audienceOf.get(slug)?.root === 'ao');
    if (firstAo >= 0) {
      for (const slug of got.slice(firstAo)) expect(audienceOf.get(slug)?.root).toBe('ao');
    }
    expect(new Set(got).size).toBe(got.length);
    // The cung hinh dang GET /products
    expect(res.body[0]).toHaveProperty('stockStatus');
    expect(res.body[0]).toHaveProperty('colorSwatches');

    const four = await t.http
      .get('/api/cart/suggestions')
      .set('x-guest-token', guestToken)
      .expect(200);
    expect(four.body).toHaveLength(4);
  });

  it('ADR-219 khách đăng nhập dùng giỏ theo JWT; giỏ khác người không lẫn', async () => {
    const user = await t.prisma.user.create({
      data: { email: 'suggest-user@example.test', passwordHash: 'test-only', status: 'ACTIVE' },
    });
    const token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: user.authVersion });
    const auth = { Authorization: `Bearer ${token}` };
    await addToCart('quan-jean-ong-suong', auth);

    const res = await t.http.get('/api/cart/suggestions').set(auth).expect(200);
    const got = slugs(res.body);
    expect(got.length).toBeGreaterThan(0);
    const roots = await t.prisma.product.findMany({
      where: { slug: { in: got } },
      select: { audience: true, category: { select: { parent: { select: { slug: true } } } } },
    });
    // Gio co quan nam: goi y ao/phu kien nam hoac unisex, khong goi y quan
    expect(roots.every((p) => p.category.parent?.slug !== 'quan')).toBe(true);
    expect(roots.every((p) => p.audience !== 'nu')).toBe(true);

    // Gio khach cung luc van trong
    const guest = await t.http
      .get('/api/cart/suggestions')
      .set('x-guest-token', guestToken)
      .expect(200);
    expect(guest.body).toEqual([]);
  });
});
