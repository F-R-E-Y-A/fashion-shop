import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Prisma, UserStatus } from '../src/generated/prisma/client.js';
import { createCartTestApp } from './helpers/create-cart-test-app.js';
import { resetDatabase } from './helpers/db.js';

// PostgreSQL, JWT, AuthGuard, controller va CartService that; khong can Redis/SMTP.
describe('PH-02 regression: merge atomically with real PostgreSQL', () => {
  let t: Awaited<ReturnType<typeof createCartTestApp>>;
  let variants: string[];

  beforeAll(async () => {
    t = await createCartTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    variants = (await t.prisma.productVariant.findMany({ take: 2, orderBy: { id: 'asc' } })).map(
      (variant) => variant.id,
    );
    expect(variants).toHaveLength(2);
  });
  afterAll(async () => {
    await t?.app.close();
  });

  async function account(label: string) {
    const user = await t.prisma.user.create({
      data: {
        email: `${label}@cart.test`,
        passwordHash: 'not-for-login',
        status: UserStatus.ACTIVE,
      },
    });
    return {
      id: user.id,
      headers: { Authorization: `Bearer ${await t.tokens.signAccessToken(user.id, 0)}` },
    };
  }

  function guest(token = 'guest-token', quantity = 2) {
    return t.prisma.cart.create({
      data: {
        guestToken: token,
        items: { create: { productVariantId: variants[0]!, quantity } },
      },
    });
  }

  function merge(
    user: Awaited<ReturnType<typeof account>>,
    token = 'guest-token',
    body?: Record<string, unknown>,
  ) {
    const request = t.http.post('/api/cart/merge').set(user.headers).set('x-guest-token', token);
    return body ? request.send(body) : request;
  }

  function setStock(variantId: string, quantityOnHand: number) {
    return t.prisma.inventory.upsert({
      where: { productVariantId: variantId },
      create: { productVariantId: variantId, quantityOnHand },
      update: { quantityOnHand },
    });
  }

  async function stored(userId: string) {
    return t.prisma.cart.findUnique({ where: { userId }, include: { items: true } });
  }

  it('CRUD PostgreSQL tach guest va account ngay request dau, khong doi chu hay sua gio khac', async () => {
    const a = await account('crud');
    const source = await guest();
    const first = await t.http
      .get('/api/cart')
      .set(a.headers)
      .set('x-guest-token', 'guest-token')
      .expect(200);
    expect(first.body.cartId).not.toBe(source.id);
    expect(first.body.items).toEqual([]);
    expect(await stored(a.id)).toBeNull();
    const headers = { ...a.headers, 'x-guest-token': 'guest-token' };
    await t.http
      .post('/api/cart/items')
      .set(headers)
      .send({ variantId: variants[0], quantity: 3 })
      .expect(201);
    expect((await stored(a.id))?.guestToken).toBeNull();
    expect(
      (
        await t.http
          .patch(`/api/cart/items/${variants[0]}`)
          .set(headers)
          .send({ quantity: 4 })
          .expect(200)
      ).body.itemCount,
    ).toBe(4);
    await t.http.delete(`/api/cart/items/${variants[0]}`).set(headers).expect(200);
    await t.http
      .post('/api/cart/items')
      .set(headers)
      .send({ variantId: variants[0], quantity: 1 })
      .expect(201);
    await t.http.delete('/api/cart').set(headers).expect(200);
    expect((await t.http.get('/api/cart').set(headers).expect(200)).body.itemCount).toBe(0);
    expect(await t.prisma.cartItem.findMany({ where: { cartId: source.id } })).toMatchObject([
      { quantity: 2 },
    ]);
    await t.http
      .get('/api/cart')
      .set('Authorization', '')
      .set('x-guest-token', 'guest-token')
      .expect(401);
  });

  it('UC-05.5/AC2 AC4 gop variants trung (lay so lon hon, ADR-237) va rieng, xoa nguon, retry tuan tu khong cong lai', async () => {
    const a = await account('merge');
    const source = await guest();
    await t.prisma.cartItem.create({
      data: { cartId: source.id, productVariantId: variants[1]!, quantity: 4 },
    });
    await t.prisma.cart.create({
      data: { userId: a.id, items: { create: { productVariantId: variants[0]!, quantity: 3 } } },
    });
    const first = await merge(a).expect(201);
    expect(first.body.itemCount).toBe(7);
    expect(first.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variantId: variants[0], quantity: 3 }),
        expect.objectContaining({ variantId: variants[1], quantity: 4 }),
      ]),
    );
    expect(first.body.merge).toEqual({
      intent: 'browse',
      mergedLines: 2,
      selectedLines: 0,
      reducedLines: [],
    });
    expect(await t.prisma.cart.findUnique({ where: { id: source.id } })).toBeNull();
    const { merge: _summary, ...cart } = first.body;
    const retry = await merge(a).expect(201);
    expect(retry.body).toMatchObject(cart);
    expect(retry.body.merge.mergedLines).toBe(0);
    expect((await stored(a.id))?.guestToken).toBeNull();
  });

  it.each([false, true])(
    'token legacy (cung account: %s) tra 409, khong thay doi gio nao',
    async (same) => {
      const a = await account('a');
      const owner = same ? a : await account('b');
      const legacy = await t.prisma.cart.create({
        data: {
          userId: owner.id,
          guestToken: 'legacy-token',
          items: { create: { productVariantId: variants[0]!, quantity: 7 } },
        },
      });
      await merge(a, 'legacy-token').expect(409);
      expect(
        await t.prisma.cart.findUnique({ where: { id: legacy.id }, include: { items: true } }),
      ).toMatchObject({
        userId: owner.id,
        guestToken: 'legacy-token',
        items: [{ quantity: 7 }],
      });
      if (!same) expect(await stored(a.id)).toBeNull();
    },
  );

  it('8 merge dong thoi cung nguon/dich chi cong mot lan va khong 500', async () => {
    const a = await account('same-owner');
    await guest();
    const replies = await Promise.all(Array.from({ length: 8 }, () => merge(a)));
    expect(replies.map((reply) => reply.status)).toEqual(Array(8).fill(201));
    expect((await stored(a.id))?.items).toMatchObject([{ quantity: 2 }]);
    expect(await t.prisma.cart.count({ where: { guestToken: 'guest-token' } })).toBe(0);
  });

  it('hai account tranh mot nguon: chi mot account nhan hang', async () => {
    const a = await account('a');
    const b = await account('b');
    await guest();
    expect((await Promise.all([merge(a), merge(b)])).map((reply) => reply.status)).toEqual([
      201, 201,
    ]);
    const counts = await Promise.all([stored(a.id), stored(b.id)]);
    expect(counts.filter((cart) => cart === null)).toHaveLength(1);
    expect(
      counts
        .map((cart) => (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0))
        .sort(),
    ).toEqual([0, 2]);
  });

  it('hai nguon merge dong thoi cung account chua co gio: mot dich, mon trung lay so lon hon', async () => {
    const a = await account('two-sources');
    await guest('guest-one', 2);
    await guest('guest-two', 3);
    const replies = await Promise.all([merge(a, 'guest-one'), merge(a, 'guest-two')]);
    expect(replies.map((reply) => reply.status)).toEqual([201, 201]);
    expect(await t.prisma.cart.count({ where: { userId: a.id } })).toBe(1);
    expect((await stored(a.id))?.items).toMatchObject([{ quantity: 3 }]);
  });

  it('loi sau khi ghi va xoa nguon van rollback ca dich moi va nguon', async () => {
    const a = await account('rollback');
    const source = await guest();
    const original = t.prisma.$transaction.bind(t.prisma);
    const failBeforeCommit = async (run: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
      original(async (tx) => {
        await run(tx);
        throw new Error('injected error before commit');
      });
    const spy = vi
      .spyOn(t.prisma, '$transaction')
      .mockImplementationOnce(failBeforeCommit as unknown as typeof t.prisma.$transaction);
    try {
      await merge(a).expect(500);
    } finally {
      spy.mockRestore();
    }
    expect(await stored(a.id)).toBeNull();
    expect(
      await t.prisma.cart.findUnique({ where: { id: source.id }, include: { items: true } }),
    ).toMatchObject({
      userId: null,
      guestToken: 'guest-token',
      items: [{ quantity: 2 }],
    });
    expect((await merge(a).expect(201)).body.itemCount).toBe(2);
  });

  it('ADR-237 lay so lon hon nen dich o tran Int van gop duoc, giu so dich, xoa nguon', async () => {
    const a = await account('overflow');
    const source = await guest();
    await t.prisma.cart.create({
      data: {
        userId: a.id,
        items: { create: { productVariantId: variants[0]!, quantity: 2_147_483_647 } },
      },
    });
    await merge(a).expect(201);
    expect((await stored(a.id))?.items).toMatchObject([{ quantity: 2_147_483_647 }]);
    expect(await t.prisma.cart.findUnique({ where: { id: source.id } })).toBeNull();
  });

  it('UC-05.5/AC5 vuot ton bi kep va bao lai; khong ha so tai khoan da co', async () => {
    const a = await account('clamp');
    await setStock(variants[0]!, 4);
    await setStock(variants[1]!, 5);
    const source = await guest('guest-token', 6);
    await t.prisma.cartItem.create({
      data: { cartId: source.id, productVariantId: variants[1]!, quantity: 2 },
    });
    await t.prisma.cart.create({
      data: { userId: a.id, items: { create: { productVariantId: variants[1]!, quantity: 7 } } },
    });
    const body = (await merge(a).expect(201)).body;
    expect(body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variantId: variants[0], quantity: 4 }),
        expect.objectContaining({ variantId: variants[1], quantity: 7 }),
      ]),
    );
    expect(body.merge.reducedLines).toEqual([
      { variantId: variants[0], requested: 6, quantity: 4 },
    ]);
  });

  it('UC-05.5/AC6 intent checkout (Mua ngay roi dang nhap): chi mon dang chon cua phien khach duoc chon, dung so luong; mon cu bo chon nhung con trong gio', async () => {
    const a = await account('checkout-intent');
    await setStock(variants[0]!, 10);
    await setStock(variants[1]!, 10);
    await t.prisma.cart.create({
      data: {
        userId: a.id,
        items: {
          create: [
            { productVariantId: variants[0]!, quantity: 3, isSelected: true },
            { productVariantId: variants[1]!, quantity: 2, isSelected: true },
          ],
        },
      },
    });
    await t.prisma.cart.create({
      data: {
        guestToken: 'guest-token',
        items: { create: { productVariantId: variants[0]!, quantity: 1, isSelected: true } },
      },
    });
    const body = (await merge(a, 'guest-token', { intent: 'checkout' }).expect(201)).body;
    expect(body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ variantId: variants[0], quantity: 1, isSelected: true }),
        expect.objectContaining({ variantId: variants[1], quantity: 2, isSelected: false }),
      ]),
    );
    expect(body).toMatchObject({ selectedItemCount: 1, itemCount: 3 });
    expect(body.merge).toMatchObject({ intent: 'checkout', mergedLines: 1, selectedLines: 1 });
  });

  it('intent la tra 400 va khong dong vao hai gio', async () => {
    const a = await account('bad-intent');
    const source = await guest();
    await merge(a, 'guest-token', { intent: 'buy-now' }).expect(400);
    await merge(a, 'guest-token', { intent: 'browse', extra: true }).expect(400);
    expect(await t.prisma.cart.findUnique({ where: { id: source.id } })).not.toBeNull();
    expect(await stored(a.id)).toBeNull();
  });

  it('guest add va merge dong thoi khong mat/copy trung hang hoac loi FK', async () => {
    const a = await account('concurrent-add');
    for (let iteration = 0; iteration < 5; iteration += 1) {
      await t.prisma.cart.deleteMany();
      await guest();
      const replies = await Promise.all([
        t.http
          .post('/api/cart/items')
          .set('x-guest-token', 'guest-token')
          .send({ variantId: variants[0], quantity: 1 }),
        merge(a),
      ]);
      expect(replies.map((reply) => reply.status)).toEqual([201, 201]);
      // Hai thu tu hop le: add truoc merge -> 3 account; merge truoc add -> 2 account + 1 guest moi.
      const all = await t.prisma.cartItem.findMany();
      expect(all.reduce((sum, item) => sum + item.quantity, 0)).toBe(3);
    }
  });

  it('UC-05.5/AC1 khong co nguon, nguon rong va thieu header la no-op; token sai 400, chua auth 401', async () => {
    const a = await account('empty');
    await merge(a, 'absent-token').expect(201);
    await t.prisma.cart.create({ data: { guestToken: 'empty-token' } });
    expect((await merge(a, 'empty-token').expect(201)).body.itemCount).toBe(0);
    await t.http.post('/api/cart/merge').set(a.headers).expect(201);
    for (const token of ['', 'invalid token', 'x'.repeat(65)]) await merge(a, token).expect(400);
    await t.http.post('/api/cart/merge').set('x-guest-token', 'absent-token').expect(401);
    await t.http
      .post('/api/cart/merge')
      .set('Authorization', 'Bearer invalid')
      .set('x-guest-token', 'absent-token')
      .expect(401);
  });

  it('guest CRUD bi chan voi token legacy, principal hop le van truy cap dung gio minh', async () => {
    const a = await account('legacy-crud');
    await t.prisma.cart.create({
      data: {
        userId: a.id,
        guestToken: 'legacy-token',
        items: { create: { productVariantId: variants[0]!, quantity: 7 } },
      },
    });
    const requests = [
      t.http.get('/api/cart'),
      t.http.post('/api/cart/items').send({ variantId: variants[0], quantity: 1 }),
      t.http.patch(`/api/cart/items/${variants[0]}`).send({ quantity: 9 }),
      t.http.delete(`/api/cart/items/${variants[0]}`),
      t.http.delete('/api/cart'),
    ];
    for (const request of requests) await request.set('x-guest-token', 'legacy-token').expect(409);
    expect(
      (
        await t.http
          .get('/api/cart')
          .set(a.headers)
          .set('x-guest-token', 'invalid token')
          .expect(200)
      ).body.itemCount,
    ).toBe(7);
  });
});
