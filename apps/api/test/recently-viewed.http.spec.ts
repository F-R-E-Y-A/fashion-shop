import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PRODUCTS } from './fixtures/catalog-products.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

interface Actor {
  id: string;
  auth: { Authorization: string };
}

const SLUGS = PRODUCTS.map((product) => product.slug);
const [A, B, C] = SLUGS;

describe('UC-03.4 Đã xem gần đây (HTTP)', () => {
  let t: TestApp;
  let alice: Actor;
  let bob: Actor;
  let productId: Map<string, string>;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
    const jwt = t.app.get(JwtService);
    const actor = async (email: string): Promise<Actor> => {
      const user = await t.prisma.user.create({
        data: { email, passwordHash: 'not-used', status: 'ACTIVE' },
      });
      const token = await jwt.signAsync({ sub: user.id, ver: 0 });
      return { id: user.id, auth: { Authorization: `Bearer ${token}` } };
    };
    alice = await actor('alice@fixture.test');
    bob = await actor('bob@fixture.test');
    const rows = await t.prisma.product.findMany({ select: { id: true, slug: true } });
    productId = new Map(rows.map((row) => [row.slug, row.id]));
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.prisma.recentlyViewed.deleteMany();
  });

  /** Dat thang gio xem: hai lan ghi sat nhau co the trung mili giay, thu tu se khong on dinh. */
  const seen = (actor: Actor, slug: string, at: string) =>
    t.prisma.recentlyViewed.create({
      data: { userId: actor.id, productId: productId.get(slug)!, viewedAt: new Date(at) },
    });
  const listed = async (actor: Actor, query: Record<string, string | number> = {}) => {
    const res = await t.http.get('/api/recently-viewed').query(query).set(actor.auth).expect(200);
    return (res.body as Array<{ slug: string }>).map((row) => row.slug);
  };
  const record = (actor: Actor, slug: string) =>
    t.http.post('/api/recently-viewed').set(actor.auth).send({ slug });

  it('UC-03.4/AC9 chưa đăng nhập: đọc và ghi đều 401, không ghi dòng nào', async () => {
    await t.http.get('/api/recently-viewed').expect(401);
    await t.http.post('/api/recently-viewed').send({ slug: A }).expect(401);

    expect(await t.prisma.recentlyViewed.count()).toBe(0);
  });

  it('UC-03.4/AC8 ghi rồi đọc lại: 204, trả thẻ sản phẩm, khách khác không thấy', async () => {
    const written = await record(alice, A).expect(204);
    expect(written.body).toEqual({});

    const res = await t.http.get('/api/recently-viewed').set(alice.auth).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      id: productId.get(A),
      slug: A,
      name: PRODUCTS[0].name,
      categorySlug: PRODUCTS[0].categorySlug,
    });
    expect(typeof res.body[0].price).toBe('string');
    expect(typeof res.body[0].imageUrl).toBe('string');
    expect(['IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN']).toContain(res.body[0].stockStatus);

    expect(await listed(bob)).toEqual([]);
  });

  it('UC-03.4/AC8 mới nhất trước; mặc định 8, tối đa theo limit', async () => {
    const nine = SLUGS.slice(0, 9);
    // Chen khong theo thu tu thoi gian: thu tu tra ve phai theo viewed_at, khong theo luc chen.
    for (const [index, slug] of [...nine.entries()].reverse()) {
      await seen(alice, slug, `2026-11-0${index + 1}T08:00:00.000Z`);
    }
    const newestFirst = [...nine].reverse();

    expect(await listed(alice)).toEqual(newestFirst.slice(0, 8));
    expect(await listed(alice, { limit: 12 })).toEqual(newestFirst);
    expect(await listed(alice, { limit: 2 })).toEqual(newestFirst.slice(0, 2));
  });

  it('UC-03.4/AC10 xem lại một sản phẩm: vẫn một dòng, lên đầu danh sách', async () => {
    await seen(alice, A, '2026-11-01T08:00:00.000Z');
    await seen(alice, B, '2026-11-02T08:00:00.000Z');
    expect(await listed(alice)).toEqual([B, A]);

    await record(alice, A).expect(204);

    expect(await listed(alice)).toEqual([A, B]);
    expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(2);
  });

  it('UC-03.4/AC10 hai lần ghi cùng lúc chỉ để lại một dòng', async () => {
    const results = await Promise.all([record(alice, A), record(alice, A), record(alice, A)]);

    expect(results.map((res) => res.status)).toEqual([204, 204, 204]);
    expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(1);
  });

  it('UC-03.4/AC9 sản phẩm đã ẩn: rời danh sách, không chiếm chỗ của limit, ghi thì 404', async () => {
    await seen(alice, C, '2026-11-01T08:00:00.000Z');
    await seen(alice, B, '2026-11-02T08:00:00.000Z');
    await seen(alice, A, '2026-11-03T08:00:00.000Z');
    const hidden = productId.get(A)!;
    await t.prisma.product.update({ where: { id: hidden }, data: { isActive: false } });
    try {
      expect(await listed(alice, { limit: 2 })).toEqual([B, C]);

      const res = await record(alice, A).expect(404);
      expect(res.body).toMatchObject({
        statusCode: 404,
        code: 'NOT_FOUND',
        path: '/api/recently-viewed',
      });
      const row = await t.prisma.recentlyViewed.findFirstOrThrow({
        where: { userId: alice.id, productId: hidden },
      });
      expect(row.viewedAt.toISOString()).toBe('2026-11-03T08:00:00.000Z');
    } finally {
      await t.prisma.product.update({ where: { id: hidden }, data: { isActive: true } });
    }
    // Mo ban lai thi san pham tro ve dung cho cu.
    expect(await listed(alice)).toEqual([A, B, C]);
  });

  it('UC-03.4/AC9 tham số sai trả 400, slug không tồn tại trả 404, đều không ghi', async () => {
    for (const limit of ['0', '13', '1.5', 'abc']) {
      await t.http.get('/api/recently-viewed').query({ limit }).set(alice.auth).expect(400);
    }
    await t.http.post('/api/recently-viewed').set(alice.auth).send({}).expect(400);
    await t.http
      .post('/api/recently-viewed')
      .set(alice.auth)
      .send({ slug: 'Sai Dang' })
      .expect(400);
    await t.http
      .post('/api/recently-viewed')
      .set(alice.auth)
      .send({ slug: A, userId: bob.id })
      .expect(400);
    await record(alice, 'khong-ton-tai').expect(404);

    expect(await t.prisma.recentlyViewed.count()).toBe(0);
  });

  it('UC-03.4/AC11 giữ 50 lượt xem mới nhất: xem lại không cắt, xem món mới thì bỏ món cũ nhất', async () => {
    // Fixture it hon 50 san pham: them san pham tran (khong bien the, khong anh: an khoi cua hang)
    // cho du 50 dong, chua lai san pham dau tien de ghi sau. Dong cua san pham an van tinh vao 50.
    const { categoryId } = await t.prisma.product.findFirstOrThrow({
      select: { categoryId: true },
    });
    const bare = Array.from(
      { length: 50 - (SLUGS.length - 1) },
      (_, i) => `rv-cap-${String(i).padStart(2, '0')}`,
    );
    await t.prisma.product.createMany({
      data: bare.map((slug) => ({ categoryId, name: slug, slug, priceFrom: 100000 })),
    });
    try {
      const rows = await t.prisma.product.findMany({
        where: { slug: { in: bare } },
        select: { id: true, slug: true },
      });
      const ids = new Map([...productId, ...rows.map((row) => [row.slug, row.id] as const)]);
      const history = [...SLUGS.slice(1), ...bare];
      expect(history).toHaveLength(50);
      await t.prisma.recentlyViewed.createMany({
        data: history.map((slug, i) => ({
          userId: alice.id,
          productId: ids.get(slug)!,
          viewedAt: new Date(Date.UTC(2026, 0, 1, 0, i)),
        })),
      });
      await seen(bob, SLUGS[1], '2026-01-01T00:00:00.000Z');
      const [oldest, secondOldest] = history;
      const has = (slug: string) =>
        t.prisma.recentlyViewed.count({ where: { userId: alice.id, productId: ids.get(slug)! } });

      await record(alice, secondOldest).expect(204);
      expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(50);
      expect(await has(oldest)).toBe(1);

      await record(alice, A).expect(204);
      expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(50);
      expect(await has(oldest)).toBe(0);
      expect(await has(A)).toBe(1);
      expect(await t.prisma.recentlyViewed.count({ where: { userId: bob.id } })).toBe(1);

      // Hai lan ghi sat nhau co the trung mili giay: chi kiem tap hai cai dau, khong kiem thu tu.
      const top = await listed(alice, { limit: 3 });
      expect(new Set(top.slice(0, 2))).toEqual(new Set([A, secondOldest]));
      // Dong moi nhat con lai la san pham tran (an): danh sach bo qua, lay fixture moi nhat.
      expect(top[2]).toBe(SLUGS.at(-1));
    } finally {
      await t.prisma.product.deleteMany({ where: { slug: { in: bare } } });
    }
  });

  it('UC-03.4/AC12 xoá lịch sử: 204, chỉ dòng của mình, gọi lại vẫn 204; chưa đăng nhập 401', async () => {
    await seen(alice, A, '2026-11-01T08:00:00.000Z');
    await seen(alice, B, '2026-11-02T08:00:00.000Z');
    await seen(bob, A, '2026-11-01T08:00:00.000Z');

    await t.http.delete('/api/recently-viewed').expect(401);
    expect(await t.prisma.recentlyViewed.count()).toBe(3);

    const res = await t.http.delete('/api/recently-viewed').set(alice.auth).expect(204);
    expect(res.body).toEqual({});
    expect(await listed(alice)).toEqual([]);
    expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(0);
    expect(await listed(bob)).toEqual([A]);

    await t.http.delete('/api/recently-viewed').set(alice.auth).expect(204);
  });

  it('UC-03.4/AC12 xoá lịch sử gồm cả sản phẩm đang ẩn: mở bán lại cũng không hiện lại', async () => {
    await seen(alice, A, '2026-11-01T08:00:00.000Z');
    await seen(alice, B, '2026-11-02T08:00:00.000Z');
    const hidden = productId.get(A)!;
    await t.prisma.product.update({ where: { id: hidden }, data: { isActive: false } });
    try {
      await t.http.delete('/api/recently-viewed').set(alice.auth).expect(204);
    } finally {
      await t.prisma.product.update({ where: { id: hidden }, data: { isActive: true } });
    }

    expect(await listed(alice)).toEqual([]);
    expect(await t.prisma.recentlyViewed.count({ where: { userId: alice.id } })).toBe(0);
  });
});
