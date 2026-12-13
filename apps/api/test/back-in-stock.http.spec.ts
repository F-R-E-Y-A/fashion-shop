import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  BACK_IN_STOCK_FORCED_PASS_MS,
  BACK_IN_STOCK_LIMIT,
  BackInStockService,
} from '../src/modules/notifications/back-in-stock.service.js';
import { EmailOutboxService } from '../src/modules/notifications/email-outbox.service.js';
import { NotificationsService } from '../src/modules/notifications/index.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { countSql } from './helpers/sql-spy.js';

const LINK = '/san-pham/ao-thun-co-tron-basic?color=den&size=M';

describe('UC-13.4 báo khi có hàng theo biến thể', () => {
  let t: TestApp;
  let service: BackInStockService;
  // Dong ho gia chi tang: moi lan goi la mot luot quet ep buoc (qua BACK_IN_STOCK_FORCED_PASS_MS).
  let clock = 0;
  const later = () =>
    new Date((clock = Math.max(clock, Date.now()) + 2 * BACK_IN_STOCK_FORCED_PASS_MS));

  async function actor(email: string, role: 'ADMIN' | 'CUSTOMER' = 'CUSTOMER') {
    const user = await t.prisma.user.create({
      data: {
        email,
        status: 'ACTIVE',
        passwordHash: 'not-used',
        userRoles: { create: { role: { connect: { code: role } } } },
      },
    });
    const token = await t.app.get(JwtService).signAsync({ sub: user.id, ver: 0 });
    return { id: user.id, email, headers: { Authorization: `Bearer ${token}` } };
  }

  async function variant(slug = 'ao-thun-co-tron-basic', color = 'den', size = 'M') {
    const row = await t.prisma.productVariant.findFirstOrThrow({
      where: { product: { slug }, color: { code: color }, size: { code: size } },
      select: { id: true, productId: true },
    });
    return row;
  }

  const stock = (productVariantId: string, quantityOnHand: number) =>
    t.prisma.inventory.upsert({
      where: { productVariantId },
      create: { productVariantId, quantityOnHand },
      update: { quantityOnHand },
    });

  const subscribe = (variantId: string, headers: Record<string, string>) =>
    t.http.put(`/api/back-in-stock/${variantId}`).set(headers);

  const inbox = async (headers: Record<string, string>) =>
    (await t.http.get('/api/notifications?type=BACK_IN_STOCK').set(headers).expect(200)).body
      .items as { title: string; message: string; link: string }[];

  async function mails() {
    await t.app.get(EmailOutboxService).tick();
    return t.mail.sent;
  }

  beforeAll(async () => {
    t = await createTestApp();
    service = t.app.get(BackInStockService);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    t.mail.sent.length = 0;
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-13.4/AC1 chỉ khách đã đăng nhập, chỉ biến thể đang bán và đã hết hàng', async () => {
    const buyer = await actor('bis-guard@fixture.test');
    const target = await variant();
    await t.http.put(`/api/back-in-stock/${target.id}`).expect(401);
    await t.http.get(`/api/back-in-stock/${target.id}`).expect(401);
    await subscribe('khong-phai-uuid', buyer.headers).expect(400);
    await subscribe('00000000-0000-4000-8000-000000000000', buyer.headers).expect(404);

    // Chua co dong ton kho (null) la van dat mua duoc, giong gio hang.
    const untracked = await subscribe(target.id, buyer.headers).expect(409);
    expect(untracked.body.code).toBe('VARIANT_IN_STOCK');
    await stock(target.id, 3);
    expect((await subscribe(target.id, buyer.headers).expect(409)).body.code).toBe(
      'VARIANT_IN_STOCK',
    );

    const hidden = await variant('ao-thun-co-tron-basic', 'trang', 'S');
    await stock(hidden.id, 0);
    await t.prisma.productVariant.update({ where: { id: hidden.id }, data: { isActive: false } });
    await subscribe(hidden.id, buyer.headers).expect(404);
    expect(await t.prisma.backInStockSubscription.count()).toBe(0);
  });

  it('UC-13.4/AC2 đăng ký lặp lại không tạo dòng mới, khách khác không thấy và không hủy được', async () => {
    const buyer = await actor('bis-owner@fixture.test');
    const other = await actor('bis-other@fixture.test');
    const target = await variant();
    await stock(target.id, 0);

    const first = await subscribe(target.id, buyer.headers).expect(200);
    expect(first.body).toEqual({ subscribed: true });
    await subscribe(target.id, buyer.headers).expect(200);
    expect(await t.prisma.backInStockSubscription.count()).toBe(1);

    const status = await t.http
      .get(`/api/back-in-stock/${target.id}`)
      .set(buyer.headers)
      .expect(200);
    expect(status.headers['cache-control']).toBe('no-store');
    expect(status.body).toEqual({ subscribed: true });
    await t.http
      .get(`/api/back-in-stock/${target.id}`)
      .set(other.headers)
      .expect(200, { subscribed: false });

    await t.http.delete(`/api/back-in-stock/${target.id}`).set(other.headers).expect(204);
    expect(await t.prisma.backInStockSubscription.count()).toBe(1);
    await t.http.delete(`/api/back-in-stock/${target.id}`).set(buyer.headers).expect(204);
    await t.http.delete(`/api/back-in-stock/${target.id}`).set(buyer.headers).expect(204);
    await t.http
      .get(`/api/back-in-stock/${target.id}`)
      .set(buyer.headers)
      .expect(200, { subscribed: false });
  });

  it(`UC-13.4/AC3 mỗi khách chờ tối đa ${BACK_IN_STOCK_LIMIT} biến thể`, async () => {
    const buyer = await actor('bis-limit@fixture.test');
    const target = await variant();
    await stock(target.id, 0);
    const others = await t.prisma.productVariant.findMany({
      where: { id: { not: target.id } },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: BACK_IN_STOCK_LIMIT,
    });
    expect(others).toHaveLength(BACK_IN_STOCK_LIMIT);
    await t.prisma.backInStockSubscription.createMany({
      data: others.map(({ id }) => ({ userId: buyer.id, variantId: id })),
    });
    const full = await subscribe(target.id, buyer.headers).expect(409);
    expect(full.body.code).toBe('BACK_IN_STOCK_LIMIT');
    // Da dang ky san thi van 200, khong tinh la dang ky moi.
    await subscribe(others[0]!.id, buyer.headers).expect(200);
  });

  it('UC-13.4/AC4 có hàng lại thì gửi đúng một thông báo và một email có liên kết tới biến thể', async () => {
    const buyer = await actor('bis-restock@fixture.test');
    const target = await variant();
    await stock(target.id, 0);
    await subscribe(target.id, buyer.headers).expect(200);

    await service.check();
    expect(await inbox(buyer.headers)).toHaveLength(0);

    await stock(target.id, 4);
    await service.check();
    await service.check(later());
    const items = await inbox(buyer.headers);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: 'Sản phẩm bạn chờ đã có hàng',
      message: 'Ao thun co tron basic (M / Đen) đã có hàng trở lại.',
      link: LINK,
    });
    const sent = await mails();
    expect(sent).toHaveLength(1);
    const base = t.app.get(NotificationsService).publicWebBaseUrl();
    expect(sent[0]).toMatchObject({
      to: buyer.email,
      subject: '[F.R.E.Y.A.] Sản phẩm bạn chờ đã có hàng',
    });
    expect(sent[0]!.text).toContain(`${base}${LINK}`);
    expect(sent[0]!.html).toContain(`${base}${LINK}`.replaceAll('&', '&amp;'));
    expect(await t.prisma.backInStockSubscription.count()).toBe(0);

    // Dang ky lai sau khi da bao la mot luot moi.
    await stock(target.id, 0);
    await subscribe(target.id, buyer.headers).expect(200);
    await stock(target.id, 2);
    await service.check();
    expect(await inbox(buyer.headers)).toHaveLength(2);
    expect(await mails()).toHaveLength(2);
  });

  it('UC-13.4/AC4 nhiều khách cùng chờ một biến thể: mỗi khách một email, cả lô xếp hàng đợi bằng một lệnh ghi', async () => {
    const buyers = await Promise.all(
      ['bis-many-1', 'bis-many-2', 'bis-many-3'].map((name) => actor(`${name}@fixture.test`)),
    );
    const target = await variant();
    await stock(target.id, 0);
    for (const buyer of buyers) await subscribe(target.id, buyer.headers).expect(200);
    await stock(target.id, 5);

    // Transaction nhan viec dung han mac dinh 5 giay cua Prisma: so lenh ghi khong duoc tang theo
    // so khach cho (toi da 100 moi luot).
    const inserts = countSql(/insert\s+into\s+"?public"?\."?email_outbox"?/i);
    try {
      await service.check(later());
      expect(inserts.count()).toBe(1);
    } finally {
      inserts.restore();
    }

    for (const buyer of buyers) expect(await inbox(buyer.headers)).toHaveLength(1);
    const sent = await mails();
    expect(sent.map(({ to }) => to).sort()).toEqual(buyers.map(({ email }) => email).sort());
    for (const mail of sent) {
      expect(mail.subject).toBe('[F.R.E.Y.A.] Sản phẩm bạn chờ đã có hàng');
      expect(mail.text).toContain(LINK);
    }
    expect(await t.prisma.emailOutbox.count()).toBe(3);
    expect(await t.prisma.backInStockSubscription.count()).toBe(0);
  });

  it('UC-13.4/AC4 nhập kho từ trang admin cũng kích hoạt qua revision tồn kho', async () => {
    const buyer = await actor('bis-admin-path@fixture.test');
    const admin = await actor('bis-admin@fixture.test', 'ADMIN');
    const target = await variant();
    await stock(target.id, 0);
    await subscribe(target.id, buyer.headers).expect(200);
    await service.check();
    expect(await inbox(buyer.headers)).toHaveLength(0);

    await t.http
      .post(`/api/admin/inventory/${target.id}/adjust`)
      .set(admin.headers)
      .send({ type: 'RECEIPT', quantity: 3, reason: 'Nhập lô mới' })
      .expect(200);
    // Khong ep luot quet: chi revision ton kho doi la du.
    await service.check();
    expect(await inbox(buyer.headers)).toHaveLength(1);
    expect(await mails()).toHaveLength(1);
  });

  it('UC-13.4/AC5 tắt thông báo in-app vẫn nhận email; tài khoản bị khóa thì không nhận gì', async () => {
    const muted = await actor('bis-muted@fixture.test');
    const locked = await actor('bis-locked@fixture.test');
    const target = await variant();
    await stock(target.id, 0);
    await subscribe(target.id, muted.headers).expect(200);
    await subscribe(target.id, locked.headers).expect(200);
    await t.http
      .patch('/api/notifications/preferences/BACK_IN_STOCK')
      .set(muted.headers)
      .send({ enabled: false })
      .expect(200);
    await t.prisma.user.update({ where: { id: locked.id }, data: { status: 'LOCKED' } });

    await stock(target.id, 5);
    await service.check();
    expect(await t.prisma.notification.count({ where: { type: 'BACK_IN_STOCK' } })).toBe(0);
    const sent = await mails();
    expect(sent.map(({ to }) => to)).toEqual([muted.email]);
    expect(await t.prisma.backInStockSubscription.count()).toBe(0);
  });

  it('UC-13.4/AC6 biến thể ngừng bán thì hủy đăng ký trong khoảng một phút, báo in-app, không email', async () => {
    const buyer = await actor('bis-discontinued@fixture.test');
    const target = await variant();
    await stock(target.id, 0);
    await subscribe(target.id, buyer.headers).expect(200);
    await service.check();

    await t.prisma.product.update({ where: { id: target.productId }, data: { isActive: false } });
    // Ngung ban khong doi revision ton kho: luot quet thuong bo qua, luot ep buoc moi huy.
    await service.check();
    expect(await t.prisma.backInStockSubscription.count()).toBe(1);
    await service.check(later());
    expect(await t.prisma.backInStockSubscription.count()).toBe(0);
    const items = await inbox(buyer.headers);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: 'Đã hủy báo có hàng',
      message: 'Ao thun co tron basic (M / Đen) đã ngừng bán nên đăng ký báo có hàng được hủy.',
      link: '/thong-bao',
    });
    expect(await mails()).toHaveLength(0);
  });

  it('UC-13.4/AC7 hai luồng quét song song vẫn chỉ gửi một lần cho mỗi đăng ký', async () => {
    const buyers = await Promise.all(
      Array.from({ length: 3 }, (_, i) => actor(`bis-race-${i}@fixture.test`)),
    );
    const target = await variant();
    await stock(target.id, 0);
    for (const buyer of buyers) await subscribe(target.id, buyer.headers).expect(200);
    await stock(target.id, 1);
    const at = later();
    await Promise.all([service.check(at), service.check(at)]);
    expect(await t.prisma.notification.count({ where: { type: 'BACK_IN_STOCK' } })).toBe(3);
    expect(await mails()).toHaveLength(3);
  });
});
