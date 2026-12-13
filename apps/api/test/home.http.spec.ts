import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { PRODUCTS } from './fixtures/catalog-products.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

describe('ADR-218 GET /home HTTP PostgreSQL', () => {
  let t: TestApp;
  let adminToken: string;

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
      data: { email: 'home-admin@example.test', passwordHash: 'test-only', status: 'ACTIVE' },
    });
    await grantAdminRole(t.prisma, admin.email);
    adminToken = await t.app.get(JwtService).signAsync({ sub: admin.id, ver: admin.authVersion });
  });

  async function tagOccasion(slugs: string[], code: string) {
    const occasion = await t.prisma.occasion.findUniqueOrThrow({ where: { code } });
    for (const slug of slugs) {
      const product = await t.prisma.product.findUniqueOrThrow({ where: { slug } });
      await t.prisma.productOccasion.create({
        data: { productId: product.id, occasionId: occasion.id, source: 'ADMIN' },
      });
    }
  }

  it('ADR-218 công khai, đủ khối: hero, số liệu, ô dịp theo cấu hình, ô danh mục, bộ phối, khối sản phẩm', async () => {
    await tagOccasion(
      ['ao-so-mi-lua-mem', 'quan-tay-cong-so', 'ao-so-mi-linen-tay-dai'],
      'CONG_SO',
    );
    const ao = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'ao' } });
    await t.prisma.category.update({
      where: { id: ao.id },
      data: { imageUrl: 'https://cdn.example.test/ao.webp', imageAlt: 'Áo' },
    });
    const look = await t.prisma.look.create({
      data: {
        slug: 'cong-so-nu-01',
        title: 'Công sở · Nữ 01',
        audience: 'nu',
        source: 'RULE',
        items: {
          create: [
            {
              productId: (
                await t.prisma.product.findUniqueOrThrow({ where: { slug: 'ao-so-mi-lua-mem' } })
              ).id,
              sortOrder: 0,
            },
            {
              productId: (
                await t.prisma.product.findUniqueOrThrow({ where: { slug: 'quan-tay-cong-so' } })
              ).id,
              sortOrder: 1,
            },
          ],
        },
      },
    });

    const res = await t.http.get('/api/home').expect(200);
    const body = res.body;
    expect(Object.keys(body).sort()).toEqual(
      ['blocks', 'categoryTiles', 'hero', 'looks', 'occasionTiles', 'summary', 'visibility'].sort(),
    );
    const audienceCount = (a: string) => PRODUCTS.filter((p) => p.audience === a).length;
    expect(body.summary.productCount).toBe(PRODUCTS.length);
    // Cung so voi facet audience cua tim kiem: mon unisex khong dem vao doi tuong nao
    expect(body.summary.audiences).toEqual([
      { value: 'nu', label: 'Nữ', count: audienceCount('nu') },
      { value: 'nam', label: 'Nam', count: audienceCount('nam') },
    ]);
    expect(body.hero.imageUrl).toBe('');
    expect(body.visibility).toEqual({
      showOccasionTiles: true,
      showLooks: true,
      showCategoryTiles: true,
      showAudienceLinks: true,
    });

    // Bon o dip mac dinh; dip khong co mon van tra count 0 va anh null
    expect(body.occasionTiles.map((o: { id: string }) => o.id)).toEqual([
      'cong-so',
      'hang-ngay',
      'the-thao',
      'du-lich',
    ]);
    expect(body.occasionTiles[0]).toMatchObject({
      occasion: { code: 'CONG_SO', name: 'Công sở' },
      label: 'Công sở',
      count: 3,
      href: '/tim-kiem?occasions=cong-so',
    });
    expect(body.occasionTiles[0].imageUrl).toMatch(/^https:\/\/picsum\.photos\//);
    expect(body.occasionTiles[1]).toMatchObject({ count: 0, imageUrl: null });

    const tile = (slug: string) =>
      body.categoryTiles.find((c: { slug: string }) => c.slug === slug);
    expect(body.categoryTiles.map((c: { slug: string }) => c.slug)).toEqual([
      'ao',
      'quan',
      'phu-kien',
    ]);
    expect(tile('ao')).toMatchObject({
      imageUrl: 'https://cdn.example.test/ao.webp',
      imageAlt: 'Áo',
      productCount: PRODUCTS.filter((p) => p.categorySlug.startsWith('ao-')).length,
    });
    expect(tile('quan').imageUrl).toMatch(/^https:\/\/picsum\.photos\//);
    expect(tile('quan').imageAlt).toBeNull();
    expect(
      tile('ao')
        .children.map((c: { slug: string }) => c.slug)
        .sort(),
    ).toEqual(['ao-khoac', 'ao-so-mi', 'ao-thun'].sort());

    expect(body.looks.map((l: { id: string }) => l.id)).toEqual([look.id]);
    expect(body.blocks.map((b: { id: string }) => b.id)).toEqual(['newest', 'featured']);
    expect(body.blocks[0].items.length).toBeGreaterThan(0);
    expect(
      body.blocks[1].items.every(
        (p: { slug: string }) => PRODUCTS.find((x) => x.slug === p.slug)?.isFeatured,
      ),
    ).toBe(true);
  });

  it('ADR-218 theo cấu hình: tắt khối, đổi ô dịp, ảnh ô cấu hình, dịp đang tắt bị bỏ; khối rỗng vẫn trả', async () => {
    await t.http
      .patch('/api/admin/settings')
      .set({ Authorization: `Bearer ${adminToken}` })
      .send({
        homepage: {
          visibility: { showLooks: false },
          occasionTiles: [
            {
              id: 'di-choi',
              occasionCode: 'DU_LICH',
              label: 'Đi chơi',
              imageUrl: '/images/du-lich.webp',
            },
            { id: 'cong-so', occasionCode: 'CONG_SO' },
          ],
          productBlocks: [
            {
              id: 'rong',
              title: 'Không có món',
              eyebrow: '',
              source: 'category',
              query: 'khong-co-danh-muc',
              limit: 4,
              enabled: true,
              linkUrl: '',
              linkLabel: '',
            },
            {
              id: 'tat',
              title: 'Đang tắt',
              eyebrow: '',
              source: 'newest',
              query: '',
              limit: 4,
              enabled: false,
              linkUrl: '',
              linkLabel: '',
            },
          ],
        },
      })
      .expect(200);
    await t.prisma.occasion.update({ where: { code: 'CONG_SO' }, data: { isActive: false } });

    const res = await t.http.get('/api/home').expect(200);
    expect(res.body.visibility.showLooks).toBe(false);
    expect(res.body.occasionTiles).toEqual([
      {
        id: 'di-choi',
        occasion: { code: 'DU_LICH', name: 'Du lịch' },
        label: 'Đi chơi',
        count: 0,
        imageUrl: '/images/du-lich.webp',
        href: '/tim-kiem?occasions=du-lich',
      },
    ]);
    expect(res.body.blocks).toEqual([
      { id: 'rong', title: 'Không có món', eyebrow: '', linkUrl: '', linkLabel: '', items: [] },
    ]);
  });
});
