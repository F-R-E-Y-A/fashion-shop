import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seedCatalog } from '../prisma/seed/catalog.seed.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { FakeImageStorage } from './helpers/fake-image-storage.js';

describe('ADR-218 ảnh ô danh mục: imageKey từ phiếu tải ảnh quản trị, seed không ghi đè ảnh', () => {
  const storage = new FakeImageStorage();
  let t: TestApp;
  let adminToken: string;
  let otherAdminToken: string;

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    t = await createTestApp({ imageStorage: storage });
  });

  afterAll(async () => {
    await t?.close();
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
    storage.reset();
    const tokens: string[] = [];
    for (const email of ['cat-image-admin@example.test', 'cat-image-admin2@example.test']) {
      const user = await t.prisma.user.create({
        data: { email, passwordHash: 'test-only', status: 'ACTIVE' },
      });
      await grantAdminRole(t.prisma, user.email);
      tokens.push(await t.app.get(JwtService).signAsync({ sub: user.id, ver: user.authVersion }));
    }
    [adminToken, otherAdminToken] = tokens as [string, string];
  });

  async function uploadedKey(token: string): Promise<string> {
    const res = await t.http
      .post('/api/admin/products/upload-tickets')
      .set(auth(token))
      .send({})
      .expect(200);
    storage.put(res.body.key);
    return res.body.key as string;
  }

  const patchAo = async (body: Record<string, unknown>, status: number, token = adminToken) => {
    const cat = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'ao' } });
    return t.http
      .patch(`/api/admin/categories/${cat.id}`)
      .set(auth(token))
      .send({ ...body, expectedUpdatedAt: cat.updatedAt.toISOString() })
      .expect(status);
  };

  it('ADR-218 imageKey đổi ra URL giao ảnh, gắn phiếu; ô danh mục trên /home dùng ảnh đó', async () => {
    const key = await uploadedKey(adminToken);
    const res = await patchAo({ imageKey: key, imageAlt: 'Áo sơ mi trắng' }, 200);
    expect(res.body).toMatchObject({
      imageUrl: `https://cdn.test/${key}.jpg`,
      imageAlt: 'Áo sơ mi trắng',
    });
    expect(await t.prisma.mediaUpload.count({ where: { storageKey: key } })).toBe(0);
    const home = await t.http.get('/api/home').expect(200);
    expect(home.body.categoryTiles[0]).toMatchObject({
      slug: 'ao',
      imageUrl: `https://cdn.test/${key}.jpg`,
      imageAlt: 'Áo sơ mi trắng',
    });
    // Phieu da gan: gui lai cung khoa thi 422 (anh da dung)
    const reused = await patchAo({ imageKey: key }, 422);
    expect(reused.body.code).toBe('INVALID_MEDIA');
    // imageUrl van dung duoc nhu truoc
    await patchAo({ imageUrl: 'https://cdn.example.test/ao.webp' }, 200);
  });

  it('ADR-218 imageKey sai: gửi cùng imageUrl 400, khoá của admin khác hay chưa tải lên 422, giữ nguyên ảnh cũ', async () => {
    const key = await uploadedKey(adminToken);
    await patchAo({ imageKey: key, imageUrl: 'https://cdn.example.test/ao.webp' }, 400);
    await patchAo({ imageKey: '' }, 400);
    const foreign = await patchAo({ imageKey: key }, 422, otherAdminToken);
    expect(foreign.body.code).toBe('INVALID_MEDIA');

    const ticket = await t.http
      .post('/api/admin/products/upload-tickets')
      .set(auth(adminToken))
      .send({})
      .expect(200);
    const missing = await patchAo({ imageKey: ticket.body.key }, 422);
    expect(missing.body.code).toBe('INVALID_MEDIA');
    const ao = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'ao' } });
    expect(ao.imageUrl).toBeNull();
    // Phieu chua dung van con PENDING, dung lai duoc
    expect(
      await t.prisma.mediaUpload.count({ where: { storageKey: key, status: 'PENDING' } }),
    ).toBe(1);
  });

  it('ADR-218 seedCatalog chạy lại không ghi đè image_url/image_alt quản trị đã đặt, kể cả khi seed sửa tên', async () => {
    const key = await uploadedKey(adminToken);
    await patchAo({ imageKey: key, imageAlt: 'Ảnh quản trị' }, 200);
    const quan = await t.prisma.category.findUniqueOrThrow({ where: { slug: 'quan' } });
    await t.http
      .patch(`/api/admin/categories/${quan.id}`)
      .set(auth(adminToken))
      .send({
        imageUrl: 'https://cdn.example.test/quan.webp',
        imageAlt: 'Quần',
        expectedUpdatedAt: quan.updatedAt.toISOString(),
      })
      .expect(200);
    // Ten lech taxonomy chuan -> seed se UPDATE dong nay (name khong do admin dat)
    await t.prisma.category.update({ where: { slug: 'quan' }, data: { name: 'Quần cũ' } });

    await seedCatalog(t.prisma);
    await seedCatalog(t.prisma);

    const [ao, quanAfter] = await Promise.all([
      t.prisma.category.findUniqueOrThrow({ where: { slug: 'ao' } }),
      t.prisma.category.findUniqueOrThrow({ where: { slug: 'quan' } }),
    ]);
    expect(ao).toMatchObject({ imageUrl: `https://cdn.test/${key}.jpg`, imageAlt: 'Ảnh quản trị' });
    expect(quanAfter).toMatchObject({
      name: 'Quần',
      imageUrl: 'https://cdn.example.test/quan.webp',
      imageAlt: 'Quần',
    });
  });
});
