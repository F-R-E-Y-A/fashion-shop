import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MediaCleanupService } from '../src/modules/uploads/media-cleanup.service.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { FakeImageStorage } from './helpers/fake-image-storage.js';
import {
  type Actor,
  type ReviewWorld,
  setupReviewWorld,
  uploadPhoto,
} from './helpers/review-flow.js';

const DAY_MS = 86_400_000;

describe('UC-11.1 viet va sua danh gia san pham (PostgreSQL)', () => {
  const storage = new FakeImageStorage();
  let t: TestApp;
  let w: ReviewWorld;
  const post = (actor: Actor, body: Record<string, unknown>) =>
    t.http.post('/api/reviews').set(actor.auth).send(body);
  const eligible = async (actor: Actor) =>
    (await t.http.get('/api/reviews/eligible').set(actor.auth).expect(200)).body as {
      orderItemId: string;
    }[];
  const product = async () => (await t.http.get(`/api/products/${w.productSlug}`).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp({ imageStorage: storage });
  });
  beforeEach(async () => {
    storage.reset();
    w = await setupReviewWorld(t);
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-11.1/AC1 chi dong don da giao moi danh gia duoc; danh sach cho danh gia kem han 30 ngay', async () => {
    const { orderId, orderItemId } = await w.placeOrder();
    expect(await eligible(w.buyer)).toEqual([]);
    const early = await post(w.buyer, { orderItemId, rating: 5 }).expect(422);
    expect(early.body.code).toBe('REVIEW_NOT_ALLOWED');

    await w.markDelivered(orderId);
    const response = await t.http.get('/api/reviews/eligible').set(w.buyer.auth).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toHaveLength(1);
    const [item] = response.body;
    expect(item).toMatchObject({ orderItemId, orderId, product: { slug: w.productSlug } });
    expect(Date.parse(item.reviewDeadline) - Date.parse(item.deliveredAt)).toBe(30 * DAY_MS);
    await t.http.get('/api/reviews/eligible').expect(401);
  });

  it('UC-11.1/AC2 chu sach khong anh: hien ngay, cap nhat diem san pham; moi dong don mot danh gia', async () => {
    const { orderItemId } = await w.deliveredItem();
    const created = await post(w.buyer, {
      orderItemId,
      rating: 4,
      content: '  Vải mát, mặc vừa người.  ',
      fitFeedback: 'TRUE_TO_SIZE',
      heightCm: 160,
      weightKg: 50,
    }).expect(201);
    expect(created.body).toMatchObject({
      status: 'APPROVED',
      rating: 4,
      content: 'Vải mát, mặc vừa người.',
      fitFeedback: 'TRUE_TO_SIZE',
      heightCm: 160,
      weightKg: 50,
      reviewerName: 'Minh Anh',
      canEdit: true,
      moderationNote: null,
    });
    expect(await product()).toMatchObject({ ratingAverage: 4, ratingCount: 1 });
    expect(await eligible(w.buyer)).toEqual([]);

    const again = await post(w.buyer, { orderItemId, rating: 5 }).expect(409);
    expect(again.body.code).toBe('REVIEW_ALREADY_EXISTS');
    expect(await t.prisma.review.count()).toBe(1);
  });

  it('UC-11.1/AC1 hoan tien sau giao: PARTIALLY_REFUNDED van viet duoc; REFUNDED, PAYMENT_REVIEW thi 422 (E2)', async () => {
    // Dat thang trang thai hien tai cua don: luat xet trang thai hien tai cung lan giao (BR1).
    const setStatus = (
      orderId: string,
      status: 'PARTIALLY_REFUNDED' | 'REFUNDED' | 'PAYMENT_REVIEW',
    ) => t.prisma.order.update({ where: { id: orderId }, data: { status } });
    const partial = await w.deliveredItem();
    const refunded = await w.deliveredItem();
    const inReview = await w.deliveredItem();
    await setStatus(partial.orderId, 'PARTIALLY_REFUNDED');
    await setStatus(refunded.orderId, 'REFUNDED');
    await setStatus(inReview.orderId, 'PAYMENT_REVIEW');

    expect((await eligible(w.buyer)).map((item) => item.orderItemId)).toEqual([
      partial.orderItemId,
    ]);
    for (const blocked of [refunded, inReview]) {
      const response = await post(w.buyer, { orderItemId: blocked.orderItemId, rating: 5 }).expect(
        422,
      );
      expect(response.body.code).toBe('REVIEW_NOT_ALLOWED');
    }
    await post(w.buyer, { orderItemId: partial.orderItemId, rating: 4 }).expect(201);
  });

  it('UC-11.1/AC2 gui hai lan cung luc cung mot dong don: mot 201, mot 409, chi mot danh gia', async () => {
    const { orderItemId } = await w.deliveredItem();
    const responses = await Promise.all([
      post(w.buyer, { orderItemId, rating: 5 }),
      post(w.buyer, { orderItemId, rating: 4 }),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(responses.find((response) => response.status === 409)?.body.code).toBe(
      'REVIEW_ALREADY_EXISTS',
    );
    expect(await t.prisma.review.count()).toBe(1);
  });

  it('UC-11.1/AC2 danh gia da xoa mem van giu cho dong don: khong vao lai danh sach cho, viet lai 409', async () => {
    const { orderItemId } = await w.deliveredItem();
    const created = await post(w.buyer, { orderItemId, rating: 5 }).expect(201);
    await t.prisma.review.update({
      where: { id: created.body.id },
      data: { deletedAt: new Date() },
    });
    expect(await eligible(w.buyer)).toEqual([]);
    const again = await post(w.buyer, { orderItemId, rating: 4 }).expect(409);
    expect(again.body.code).toBe('REVIEW_ALREADY_EXISTS');
  });

  it('UC-11.1/AC3 dong don cua nguoi khac: 404, khong lo dong don do co ton tai', async () => {
    const { orderItemId } = await w.deliveredItem();
    const response = await post(w.other, { orderItemId, rating: 5 }).expect(404);
    expect(response.body.code).toBe('ORDER_ITEM_NOT_FOUND');
  });

  it('UC-11.1/AC4 qua 30 ngay ke tu luc giao: het han, khong con trong danh sach cho', async () => {
    const { orderId, orderItemId } = await w.deliveredItem();
    await t.prisma.orderStatusHistory.updateMany({
      where: { orderId, status: 'DELIVERED' },
      data: { createdAt: new Date(Date.now() - 31 * DAY_MS) },
    });
    expect(await eligible(w.buyer)).toEqual([]);
    const late = await post(w.buyer, { orderItemId, rating: 5 }).expect(422);
    expect(late.body.code).toBe('REVIEW_WINDOW_CLOSED');
  });

  it('UC-11.1/AC5 anh: chi anh trong thu muc cua minh, da tai xong, dung dinh dang; co anh thi cho duyet', async () => {
    const { orderItemId } = await w.deliveredItem();
    const ticket = await t.http
      .post('/api/uploads/tickets')
      .set(w.buyer.auth)
      .send({ purpose: 'review' })
      .expect(200);
    expect(ticket.body).toMatchObject({
      maxBytes: 5 * 1024 * 1024,
      formats: ['jpg', 'png', 'webp'],
    });
    expect(ticket.body.key).toBe(`freya/reviews/${w.buyer.id}/img1`);
    expect(
      await t.prisma.mediaUpload.findUnique({ where: { storageKey: ticket.body.key } }),
    ).toMatchObject({ ownerId: w.buyer.id, status: 'PENDING' });
    const prefix = `freya/reviews/${w.buyer.id}/`;

    const foreign = `freya/reviews/${w.other.id}/stolen`;
    storage.put(foreign);
    const stolen = await post(w.buyer, { orderItemId, rating: 5, media: [{ key: foreign }] });
    expect([stolen.status, stolen.body.code]).toEqual([422, 'INVALID_MEDIA']);
    const missing = await post(w.buyer, {
      orderItemId,
      rating: 5,
      media: [{ key: `${prefix}missing` }],
    });
    expect([missing.status, missing.body.code]).toEqual([422, 'INVALID_MEDIA']);
    // Anh sai dinh dang vao hang xoa (ADR-056): khong goi kho ngay, luot don sau xoa theo lo.
    const anim = await uploadPhoto(t, storage, w.buyer, { format: 'gif' });
    const gif = await post(w.buyer, { orderItemId, rating: 5, media: [{ key: anim }] });
    expect([gif.status, gif.body.code]).toEqual([422, 'INVALID_MEDIA']);
    expect(storage.removed).toEqual([]);
    expect(await t.prisma.mediaUpload.findUnique({ where: { storageKey: anim } })).toMatchObject({
      status: 'DISCARDED',
    });
    await t.app.get(MediaCleanupService).sweep();
    expect(storage.removed).toEqual([anim]);

    const photo = await uploadPhoto(t, storage, w.buyer);
    const created = await post(w.buyer, {
      orderItemId,
      rating: 5,
      content: 'Đẹp như hình',
      media: [{ key: photo }],
    }).expect(201);
    expect(created.body).toMatchObject({
      status: 'PENDING',
      media: [
        {
          url: `https://cdn.test/${photo}.jpg`,
          thumbnailUrl: `https://cdn.test/thumb/${photo}.jpg`,
        },
      ],
    });
    // Gan xong thi dong cho trong so bien mat: worker khong bao gio xoa anh da gan.
    expect(await t.prisma.mediaUpload.count({ where: { storageKey: photo } })).toBe(0);
    const list = await t.http.get(`/api/products/${w.productSlug}/reviews`).expect(200);
    expect(list.body.total).toBe(0);
    expect((await product()).ratingCount).toBe(0);
  });

  it('UC-11.1/AC5 kho anh loi khi kiem: 503 UPLOADS_UNAVAILABLE, khong tao danh gia', async () => {
    const { orderItemId } = await w.deliveredItem();
    const key = await uploadPhoto(t, storage, w.buyer);
    storage.failInspect = true;
    const response = await post(w.buyer, { orderItemId, rating: 5, media: [{ key }] }).expect(503);
    expect(response.body.code).toBe('UPLOADS_UNAVAILABLE');
    expect(await t.prisma.review.count()).toBe(0);
  });

  it('UC-11.1/AC6 chu co so dien thoai, link hay tu tuc: cho duyet thay vi hien ngay', async () => {
    const contents = [
      'Inbox Zalo 0901 234 567 để mua rẻ hơn',
      'Xem thêm tại https://shop-khac.vn nhé',
      'Hàng như đéo gì vậy',
    ];
    for (const content of contents) {
      const { orderItemId } = await w.deliveredItem();
      const created = await post(w.buyer, { orderItemId, rating: 1, content }).expect(201);
      expect(created.body.status).toBe('PENDING');
    }
    expect((await product()).ratingCount).toBe(0);
  });

  it('UC-11.1/AC7 sua mot lan trong han: duyet lai, thay anh thi anh cu vao hang xoa; lan hai bi chan', async () => {
    const original = await uploadPhoto(t, storage, w.buyer);
    const replacement = await uploadPhoto(t, storage, w.buyer);
    const { orderItemId } = await w.deliveredItem();
    const created = (
      await post(w.buyer, {
        orderItemId,
        rating: 3,
        content: 'Tạm được',
        media: [{ key: original }],
      }).expect(201)
    ).body;

    await t.http
      .patch(`/api/reviews/${created.id}`)
      .set(w.other.auth)
      .send({ rating: 1 })
      .expect(404);
    const edited = await t.http
      .patch(`/api/reviews/${created.id}`)
      .set(w.buyer.auth)
      .send({ rating: 5, content: null, media: [{ key: replacement }] })
      .expect(200);
    expect(edited.body).toMatchObject({
      rating: 5,
      content: null,
      status: 'PENDING',
      canEdit: false,
      media: [{ url: `https://cdn.test/${replacement}.jpg` }],
    });
    expect(edited.body.editedAt).not.toBeNull();
    // Anh bi thay vao hang xoa cung giao dich sua; anh moi da gan nen khong con dong cho.
    expect(storage.removed).toEqual([]);
    expect(
      await t.prisma.mediaUpload.findMany({ select: { storageKey: true, status: true } }),
    ).toEqual([{ storageKey: original, status: 'DISCARDED' }]);
    await t.app.get(MediaCleanupService).sweep();
    expect(storage.removed).toEqual([original]);

    const second = await t.http
      .patch(`/api/reviews/${created.id}`)
      .set(w.buyer.auth)
      .send({ rating: 4 })
      .expect(422);
    expect(second.body.code).toBe('REVIEW_NOT_EDITABLE');
  });

  it('UC-11.1/AC7 sua danh gia dang hien (chu sach): diem san pham tinh lai ngay', async () => {
    const review = await w.review({ rating: 2, content: 'Hơi rộng' });
    expect(review.status).toBe('APPROVED');
    expect((await product()).ratingAverage).toBe(2);
    const edited = await t.http
      .patch(`/api/reviews/${review.id}`)
      .set(w.buyer.auth)
      .send({ rating: 5, fitFeedback: 'TOO_LARGE' })
      .expect(200);
    expect(edited.body).toMatchObject({ status: 'APPROVED', rating: 5, fitFeedback: 'TOO_LARGE' });
    expect(await product()).toMatchObject({ ratingAverage: 5, ratingCount: 1 });
  });

  it('UC-11.1/AC7 BUG-058 sua dung luc quan tri duyet: diem san pham theo trang thai doc duoi khoa', async () => {
    const photo = await uploadPhoto(t, storage, w.buyer);
    const { orderItemId } = await w.deliveredItem();
    const created = (
      await post(w.buyer, {
        orderItemId,
        rating: 5,
        content: 'Có ảnh',
        media: [{ key: photo }],
      }).expect(201)
    ).body;
    expect(created.status).toBe('PENDING');
    expect(await product()).toMatchObject({ ratingAverage: 0, ratingCount: 0 });

    // Dung dung thu tu cua loi: khach doc ban sua (con PENDING), quan tri duyet xong (diem len 5),
    // roi giao dich sua moi chay. Bai van co anh nen sua xong quay ve PENDING.
    const reviews = t.prisma.review;
    const read = reviews.findFirst.bind(reviews);
    const between = vi.spyOn(reviews, 'findFirst').mockImplementationOnce((async (
      args: Parameters<typeof read>[0],
    ) => {
      const snapshot = await read(args);
      await t.http
        .post(`/api/admin/reviews/${created.id}/approve`)
        .set(w.admin.auth)
        .send({ editCount: 0 })
        .expect(200);
      expect(await product()).toMatchObject({ ratingAverage: 5, ratingCount: 1 });
      return snapshot;
    }) as never);
    try {
      const edited = await t.http
        .patch(`/api/reviews/${created.id}`)
        .set(w.buyer.auth)
        .send({ rating: 1 })
        .expect(200);
      expect(edited.body).toMatchObject({ status: 'PENDING', rating: 1 });
      expect(between).toHaveBeenCalled();
    } finally {
      between.mockRestore();
    }

    // Bai cho duyet khong tinh diem: phai ve 0, khong ket o 5 sao cua ban vua duyet.
    expect(await product()).toMatchObject({ ratingAverage: 0, ratingCount: 0 });
  });

  it('UC-11.1/AC12 khach xoa danh gia dang hien: go khoi trang cong khai va trang cua minh, diem tinh lai; dong don khong viet lai duoc', async () => {
    const kept = await w.review({ rating: 2, content: 'Giữ lại' });
    const gone = await w.review({ rating: 5, content: 'Sẽ xoá' });
    expect(await product()).toMatchObject({ ratingAverage: 3.5, ratingCount: 2 });

    await t.http.delete(`/api/reviews/${gone.id}`).set(w.buyer.auth).expect(204);

    expect(await product()).toMatchObject({ ratingAverage: 2, ratingCount: 1 });
    const ids = (body: { items: { id: string }[] }) => body.items.map((item) => item.id);
    const mine = await t.http.get('/api/reviews/mine').set(w.buyer.auth).expect(200);
    expect(ids(mine.body)).toEqual([kept.id]);
    const list = await t.http.get(`/api/products/${w.productSlug}/reviews`).expect(200);
    expect(ids(list.body)).toEqual([kept.id]);
    // Xoa mem giu cho dong don: khong vao lai danh sach cho, viet lai 409, sua 404.
    expect(await eligible(w.buyer)).toEqual([]);
    const again = await post(w.buyer, { orderItemId: gone.orderItemId, rating: 1 }).expect(409);
    expect(again.body.code).toBe('REVIEW_ALREADY_EXISTS');
    await t.http.patch(`/api/reviews/${gone.id}`).set(w.buyer.auth).send({ rating: 1 }).expect(404);
  });

  it('UC-11.1/AC12 xoa bai co anh dang cho duyet: roi hang cho quan tri, anh vao hang xoa, diem khong doi', async () => {
    const photo = await uploadPhoto(t, storage, w.buyer);
    const { orderItemId } = await w.deliveredItem();
    const created = (
      await post(w.buyer, {
        orderItemId,
        rating: 1,
        content: 'Có ảnh',
        media: [{ key: photo }],
      }).expect(201)
    ).body;
    expect(created.status).toBe('PENDING');
    const queue = async () =>
      (await t.http.get('/api/admin/reviews').set(w.admin.auth).expect(200)).body.items.map(
        (item: { id: string }) => item.id,
      );
    expect(await queue()).toEqual([created.id]);

    await t.http.delete(`/api/reviews/${created.id}`).set(w.buyer.auth).expect(204);

    expect(await queue()).toEqual([]);
    expect(await product()).toMatchObject({ ratingAverage: 0, ratingCount: 0 });
    expect(await t.prisma.reviewMedia.count({ where: { reviewId: created.id } })).toBe(0);
    // Anh vao hang xoa cung giao dich xoa danh gia; worker xoa tren kho o luot sau.
    expect(storage.removed).toEqual([]);
    expect(
      await t.prisma.mediaUpload.findMany({ select: { storageKey: true, status: true } }),
    ).toEqual([{ storageKey: photo, status: 'DISCARDED' }]);
    await t.app.get(MediaCleanupService).sweep();
    expect(storage.removed).toEqual([photo]);
  });

  it('UC-11.1/AC12 xoa dung luc quan tri duyet: diem san pham cuoi cung khong tinh bai da xoa', async () => {
    const photo = await uploadPhoto(t, storage, w.buyer);
    const { orderItemId } = await w.deliveredItem();
    const created = (
      await post(w.buyer, { orderItemId, rating: 5, media: [{ key: photo }] }).expect(201)
    ).body;
    const [removed, approved] = await Promise.all([
      t.http.delete(`/api/reviews/${created.id}`).set(w.buyer.auth),
      t.http
        .post(`/api/admin/reviews/${created.id}/approve`)
        .set(w.admin.auth)
        .send({ editCount: 0 }),
    ]);
    expect(removed.status).toBe(204);
    // Duyet truoc thi lenh xoa doi khoa roi tinh lai diem; xoa truoc thi duyet nhan 404.
    expect([200, 404]).toContain(approved.status);
    expect(await product()).toMatchObject({ ratingAverage: 0, ratingCount: 0 });
  });

  it('UC-11.1/AC12 bai da bi an van xoa duoc; diem khong doi vi bai an khong tinh', async () => {
    const shown = await w.review({ rating: 4, content: 'Đang hiện' });
    const hidden = await w.review({ rating: 1, content: 'Sẽ bị ẩn' });
    await t.http
      .post(`/api/admin/reviews/${hidden.id}/reject`)
      .set(w.admin.auth)
      .send({ note: 'Không liên quan sản phẩm', editCount: 0 })
      .expect(200);
    expect(await product()).toMatchObject({ ratingAverage: 4, ratingCount: 1 });

    await t.http.delete(`/api/reviews/${hidden.id}`).set(w.buyer.auth).expect(204);

    expect(await product()).toMatchObject({ ratingAverage: 4, ratingCount: 1 });
    const mine = await t.http.get('/api/reviews/mine').set(w.buyer.auth).expect(200);
    expect(mine.body.items.map((item: { id: string }) => item.id)).toEqual([shown.id]);
  });

  it('UC-11.1/AC13 xoa bai cua nguoi khac hay bai da xoa: 404, khong lo bai co ton tai; chua dang nhap 401; ma sai 400', async () => {
    const review = await w.review({ rating: 4, content: 'Của tôi' });
    const foreign = await t.http.delete(`/api/reviews/${review.id}`).set(w.other.auth).expect(404);
    expect(foreign.body.code).toBe('REVIEW_NOT_FOUND');
    await t.http.delete(`/api/reviews/${review.id}`).expect(401);
    await t.http.delete('/api/reviews/khong-phai-uuid').set(w.buyer.auth).expect(400);
    expect(await product()).toMatchObject({ ratingAverage: 4, ratingCount: 1 });

    await t.http.delete(`/api/reviews/${review.id}`).set(w.buyer.auth).expect(204);
    const twice = await t.http.delete(`/api/reviews/${review.id}`).set(w.buyer.auth).expect(404);
    expect(twice.body.code).toBe('REVIEW_NOT_FOUND');
  });

  it('UC-11.1/AC8 an danh che ten; trang cong khai khong bao gio co email hay userId', async () => {
    const anonymous = await w.review({ rating: 5, content: 'Ổn', isAnonymous: true });
    const mine = await t.http.get('/api/reviews/mine').set(w.buyer.auth).expect(200);
    expect(mine.headers['cache-control']).toBe('no-store');
    expect(mine.body.items[0]).toMatchObject({
      id: anonymous.id,
      isAnonymous: true,
      reviewerName: 'N*****h',
    });

    const list = await t.http.get(`/api/products/${w.productSlug}/reviews`).expect(200);
    expect(list.body.items[0].reviewerName).toBe('N*****h');
    const raw = JSON.stringify(list.body);
    expect(raw).not.toContain(w.buyer.email);
    expect(raw).not.toContain(w.buyer.id);
  });

  it('UC-11.1/AC9 du lieu vao sai: 400, ke ca truong la', async () => {
    const { orderItemId } = await w.deliveredItem();
    const cases: Record<string, unknown>[] = [
      { orderItemId, rating: 0 },
      { orderItemId, rating: '5' },
      { orderItemId, rating: 6 },
      { orderItemId, rating: 4.5 },
      { orderItemId, rating: 5, content: 'x'.repeat(1501) },
      { orderItemId, rating: 5, heightCm: 99 },
      { orderItemId, rating: 5, fitFeedback: 'PERFECT' },
      { orderItemId, rating: 5, media: [{ key: '../etc/passwd' }] },
      { orderItemId, rating: 5, media: Array.from({ length: 6 }, (_, i) => ({ key: `k${i}` })) },
      { orderItemId, rating: 5, productId: orderItemId },
      { orderItemId, rating: 5, userId: w.other.id },
      { orderItemId, rating: 5, moderationStatus: 'APPROVED' },
      { orderItemId: 'not-a-uuid', rating: 5 },
    ];
    for (const body of cases) {
      const response = await post(w.buyer, body);
      expect([JSON.stringify(body).slice(0, 60), response.status]).toEqual([
        JSON.stringify(body).slice(0, 60),
        400,
      ]);
    }
    await t.http.post('/api/reviews').send({ orderItemId, rating: 5 }).expect(401);
  });

  it('UC-11.1/AC14 san pham da ngung ban: khong moi danh gia, gui thi 422; mo ban lai trong han thi viet duoc', async () => {
    const { orderItemId } = await w.deliveredItem();
    const setDisabled = async (adminDisabled: boolean) => {
      const { statusVersion } = await t.prisma.product.findUniqueOrThrow({
        where: { id: w.productId },
        select: { statusVersion: true },
      });
      await t.http
        .patch(`/api/admin/products/${w.productId}/status`)
        .set(w.admin.auth)
        .send({ adminDisabled, expectedVersion: statusVersion })
        .expect(200);
    };

    await setDisabled(true);
    await t.http.get(`/api/products/${w.productSlug}`).expect(404);
    expect(await eligible(w.buyer)).toEqual([]);
    const hidden = await post(w.buyer, { orderItemId, rating: 5 }).expect(422);
    expect(hidden.body.code).toBe('REVIEW_PRODUCT_UNAVAILABLE');
    expect(await t.prisma.review.count()).toBe(0);

    await setDisabled(false);
    expect((await eligible(w.buyer)).map((item) => item.orderItemId)).toEqual([orderItemId]);
    const created = await post(w.buyer, { orderItemId, rating: 5 }).expect(201);
    expect(created.body.product.available).toBe(true);

    // Bai da viet giu nguyen; trang cua khach va hang cho quan tri bo link toi trang da 404.
    await setDisabled(true);
    const mine = await t.http.get('/api/reviews/mine').set(w.buyer.auth).expect(200);
    const queue = await t.http.get('/api/admin/reviews').set(w.admin.auth).expect(200);
    for (const page of [mine, queue]) {
      expect(
        page.body.items.map((row: { product: { available: boolean } }) => row.product),
      ).toEqual([expect.objectContaining({ slug: w.productSlug, available: false })]);
    }
    await setDisabled(false);
  });
});
