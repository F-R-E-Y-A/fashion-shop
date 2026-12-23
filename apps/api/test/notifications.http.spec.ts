import { type AddressInfo } from 'node:net';

import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { EmailOutboxService } from '../src/modules/notifications/email-outbox.service.js';
import { NotificationsService } from '../src/modules/notifications/index.js';
import { NotificationReminders } from '../src/modules/notifications/notification-reminders.worker.js';
import { MAX_STREAMS_PER_USER } from '../src/modules/notifications/notification-stream.service.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

function latch() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('UC-15.1 hộp thông báo và email giao dịch', () => {
  let t: TestApp;
  let notifications: NotificationsService;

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
    return { id: user.id, headers: { Authorization: `Bearer ${token}` } };
  }

  async function stream(headers: Record<string, string>) {
    const { port } = t.app.getHttpServer().address() as AddressInfo;
    const controller = new AbortController();
    const response = await fetch(`http://127.0.0.1:${port}/api/notifications/stream`, {
      headers,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
    });
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let pending = '';
    return {
      response,
      async frame(event: string) {
        for (;;) {
          const end = pending.indexOf('\n\n');
          if (end >= 0) {
            const raw = pending.slice(0, end);
            pending = pending.slice(end + 2);
            if (raw.split('\n').includes(`event: ${event}`)) {
              return {
                id: raw.match(/^id: (.+)$/m)?.[1],
                data: JSON.parse(raw.match(/^data: (.+)$/m)![1]!),
              };
            }
          } else {
            const part = await reader.read();
            if (part.done) throw new Error(`Stream ended before ${event}`);
            pending += decoder.decode(part.value, { stream: true });
          }
        }
      },
      close: () => controller.abort(),
    };
  }

  beforeAll(async () => {
    t = await createTestApp();
    notifications = t.app.get(NotificationsService);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    t.mail.sent.length = 0;
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-15.1/AC1 nhận SSE qua Redis khi có Bearer và hạ tầng cache không buffer', async () => {
    await t.http.get('/api/notifications/stream').expect(401);
    const buyer = await actor('buyer-notification@fixture.test');
    await t.http
      .get('/api/notifications/stream')
      .set(buyer.headers)
      .set('Last-Event-ID', 'oops')
      .expect(400);
    const live = await stream(buyer.headers);
    const peer = t.redis.duplicate();
    peer.on('error', () => undefined);
    try {
      expect(live.response.status).toBe(200);
      expect(live.response.headers.get('content-type')).toContain('text/event-stream');
      expect(live.response.headers.get('cache-control')).toContain('no-cache');
      expect(live.response.headers.get('x-accel-buffering')).toBe('no');
      await live.frame('checkpoint');
      await live.frame('availability');
      if (peer.status !== 'ready')
        await new Promise<void>((resolve) => peer.once('ready', resolve));
      const row = await t.prisma.notification.create({
        data: { userId: buyer.id, title: 'Đã giao hàng', message: 'Đơn đã đến nơi.' },
      });
      await peer.publish(`notif:user:${buyer.id}`, '1');
      const event = await live.frame('notification');
      expect(event.id).toMatch(/^\d+$/);
      expect(event.data).toMatchObject({ id: row.id, title: row.title });
    } finally {
      live.close();
      peer.disconnect();
    }
  });

  it('UC-15.1/AC1 Last-Event-ID phát lại theo thứ tự commit và chỉ trong hộp đang mở', async () => {
    const buyer = await actor('replay@fixture.test');
    const other = await actor('other-replay@fixture.test');
    const make = (title: string, userId = buyer.id) => ({ userId, title, message: title });
    const { id } = await t.prisma.notification.create({ data: make('Mốc đã nhận') });
    const { sequence } = await t.prisma.notification.findUniqueOrThrow({ where: { id } });
    const inserted = latch();
    const finish = latch();
    const slower = t.prisma.$transaction(async (tx) => {
      await tx.notification.create({ data: make('Commit sau') });
      inserted.resolve();
      await finish.promise;
    });
    try {
      await Promise.race([inserted.promise, slower]);
      await t.prisma.notification.create({ data: make('Hộp khác', other.id) });
      await t.prisma.notification.create({ data: make('Commit trước') });
    } finally {
      finish.resolve();
      await slower;
    }

    const replay = await stream({ ...buyer.headers, 'Last-Event-ID': String(sequence) });
    try {
      expect((await replay.frame('checkpoint')).id).toBe(String(sequence));
      const first = await replay.frame('notification');
      const second = await replay.frame('notification');
      expect([first.data.title, second.data.title]).toEqual(['Commit trước', 'Commit sau']);
      expect(BigInt(second.id!)).toBeGreaterThan(BigInt(first.id!));
    } finally {
      replay.close();
    }
  });

  it('UC-15.1/AC3 lọc theo loại, phân trang và chỉ đánh dấu đã đọc trong hộp của mình', async () => {
    const buyer = await actor('inbox@fixture.test');
    const other = await actor('other-inbox@fixture.test');
    await notifications.deliver([
      { userId: buyer.id, type: 'SYSTEM', title: 'Cũ', message: '' },
      { userId: buyer.id, type: 'SYSTEM', title: 'Mới', message: '' },
      { userId: buyer.id, type: 'REVIEW_APPROVED', title: 'Đánh giá', message: '' },
      { userId: other.id, type: 'SYSTEM', title: 'Hộp khác', message: '' },
    ]);
    const list = await t.http
      .get('/api/notifications?type=SYSTEM&page=2&pageSize=1')
      .set(buyer.headers)
      .expect(200);
    expect(list.body).toMatchObject({ items: [{ title: 'Cũ' }], total: 2, unreadCount: 3 });
    const id = list.body.items[0].id as string;
    await t.http.patch(`/api/notifications/${id}/read`).set(other.headers).expect(404);
    await t.http.patch(`/api/notifications/${id}/read`).set(buyer.headers).expect(200);
    const mark = await t.http
      .post('/api/notifications/mark-all-read')
      .set(buyer.headers)
      .expect(201);
    expect(mark.body.count).toBe(2);
    const count = await t.http
      .get('/api/notifications/unread-count')
      .set(other.headers)
      .expect(200);
    expect(count.body.unreadCount).toBe(1);
  });

  it('UC-15.1/AC4 phân phát tồn thấp cho từng admin và làm mới sau khi bổ sung kho', async () => {
    const buyer = await actor('nonadmin@fixture.test');
    const first = await actor('first-admin@fixture.test', 'ADMIN');
    const second = await actor('second-admin@fixture.test', 'ADMIN');
    const wh = t.app.get(NotificationReminders);
    const row = await t.prisma.productVariant.findFirstOrThrow({
      where: { isActive: true, product: { isActive: true } },
    });
    const variant = { productVariantId: row.id };
    await t.prisma.inventory.create({ data: { ...variant, quantityOnHand: 10 } });
    const stock = (quantityOnHand: number) =>
      t.prisma.inventory.update({
        where: variant,
        data: { quantityOnHand },
      });
    const list = (headers: Record<string, string>) =>
      t.http.get('/api/admin/notifications?type=LOW_STOCK').set(headers).expect(200);
    await t.http.get('/api/admin/notifications/stream').set(buyer.headers).expect(403);
    await stock(3);
    await wh.checkStock();
    await wh.checkStock();
    const a = await list(first.headers);
    const b = await list(second.headers);
    const link = `/admin/inventory/${row.id}`;
    const firstRows = a.body.items.filter((item: { link: string }) => item.link === link);
    const secondRows = b.body.items.filter((item: { link: string }) => item.link === link);
    expect(firstRows).toHaveLength(1);
    expect(secondRows).toHaveLength(1);
    expect(firstRows[0].id).not.toBe(secondRows[0].id);
    await t.http
      .patch(`/api/admin/notifications/${firstRows[0].id}/read`)
      .set(second.headers)
      .expect(404);
    await t.http
      .patch(`/api/admin/notifications/${firstRows[0].id}/read`)
      .set(first.headers)
      .expect(200);
    expect((await list(second.headers)).body.items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: secondRows[0].id, isRead: false })]),
    );
    await stock(10);
    await wh.checkStock();
    await stock(3);
    await wh.checkStock();
    expect(
      (await list(first.headers)).body.items.filter((item: { link: string }) => item.link === link),
    ).toHaveLength(2);
  });

  it('UC-15.1/AC5 lưu tùy chọn theo loại và nhắc mã sắp hết hạn một lần cho mỗi khách', async () => {
    const buyer = await actor('voucher@fixture.test');
    const muted = await actor('muted-voucher@fixture.test');
    await t.http
      .patch('/api/notifications/preferences/LOW_STOCK')
      .set(muted.headers)
      .send({ enabled: false })
      .expect(400);
    await t.http
      .patch('/api/notifications/preferences/VOUCHER_EXPIRING')
      .set(muted.headers)
      .send({ enabled: false })
      .expect(200);
    const prefs = await t.http.get('/api/notifications/preferences').set(muted.headers).expect(200);
    expect(prefs.body).toContainEqual({ type: 'VOUCHER_EXPIRING', enabled: false });
    await t.prisma.voucher.create({
      data: {
        code: 'EXPIRING',
        status: 'ACTIVE',
        discountType: 'PERCENTAGE',
        discountValue: 5,
        endsAt: new Date(Date.now() + 3_600_000),
      },
    });
    // Ma chao mung chi dung cho don dau tien (ADR-243): khong nhac toi moi khach.
    await t.prisma.voucher.create({
      data: {
        code: 'CHAOMUNG',
        status: 'ACTIVE',
        discountType: 'FIXED_AMOUNT',
        discountValue: 50000,
        isWelcome: true,
        endsAt: new Date(Date.now() + 3_600_000),
      },
    });
    const worker = t.app.get(NotificationReminders);
    await worker.checkVouchers();
    await worker.checkVouchers();
    const q = (userId: string) =>
      t.prisma.notification.findMany({ where: { userId, type: 'VOUCHER_EXPIRING' } });
    expect(await q(buyer.id)).toMatchObject([
      { title: 'Mã EXPIRING sắp hết hạn', link: '/gio-hang' },
    ]);
    expect(await q(muted.id)).toHaveLength(0);
    await t.http
      .patch('/api/notifications/preferences/VOUCHER_EXPIRING')
      .set(muted.headers)
      .send({ enabled: true })
      .expect(200);
    await worker.checkVouchers();
    expect(await q(muted.id)).toHaveLength(1);
  });

  it('UC-15.1/AC6 rollback cùng thông báo, SMTP lỗi thì đợi backoff rồi gửi hoặc đánh dấu hết lượt', async () => {
    const buyer = await actor('outbox@fixture.test');
    const notice = { userId: buyer.id, title: 'Đơn mua', message: 'Đã nhận đơn' };
    const mail = { to: 'outbox@fixture.test', subject: 'Đơn mua', text: 'Đã nhận đơn' };
    await expect(
      t.prisma.$transaction(async (tx) => {
        await notifications.deliver([notice], tx, mail);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await t.prisma.notification.count()).toBe(0);
    expect(await t.prisma.emailOutbox.count()).toBe(0);

    await notifications.deliver([notice], undefined, mail);
    const outbox = t.app.get(EmailOutboxService);
    const find = () => t.prisma.emailOutbox.findFirstOrThrow();
    const send = vi.spyOn(t.mail, 'send').mockRejectedValueOnce(new Error('SMTP down'));
    try {
      await outbox.tick();
      const retry = await find();
      expect(retry).toMatchObject({ attempts: 1, sentAt: null, failedAt: null });
      await outbox.tick(new Date(retry.availableAt.getTime() - 1));
      expect(send).toHaveBeenCalledTimes(1);
      await outbox.tick(retry.availableAt);
      expect(await find()).toMatchObject({ attempts: 2, sentAt: expect.any(Date), text: '' });
      expect(t.mail.sent).toContainEqual(expect.objectContaining(mail));

      await notifications.deliver([notice], undefined, mail);
      const failed = await t.prisma.emailOutbox.findFirstOrThrow({ where: { sentAt: null } });
      send.mockRejectedValue(new Error('SMTP vẫn lỗi'));
      let next = failed.availableAt;
      for (let attempt = 1; attempt <= 5; attempt++) {
        await outbox.tick(next);
        const row = await t.prisma.emailOutbox.findUniqueOrThrow({ where: { id: failed.id } });
        expect(row.attempts).toBe(attempt);
        if (attempt < 5) {
          expect(row.availableAt.getTime() - next.getTime()).toBeGreaterThanOrEqual(
            30_000 * 2 ** (attempt - 1),
          );
          next = row.availableAt;
        } else {
          expect(row).toMatchObject({ failedAt: expect.any(Date), sentAt: null });
        }
      }
    } finally {
      send.mockRestore();
    }
  });

  it('BUG-046 / RT-14: gỡ vai ADMIN trên stream SSE đang mở sẽ đóng kết nối ngay, không lọt sự kiện mới và giới hạn kết nối đồng thời (429)', async () => {
    const admin = await actor('revoked-admin@fixture.test', 'ADMIN');
    const { port } = t.app.getHttpServer().address() as AddressInfo;

    const openPath = async (path: string, headers: Record<string, string>) => {
      const controller = new AbortController();
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        headers,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      return { response, close: () => controller.abort() };
    };

    // 1. Kiểm tra giới hạn số stream đồng thời trên cùng 1 tài khoản (429)
    const opened: { response: Response; close: () => void }[] = [];
    try {
      for (let i = 0; i < MAX_STREAMS_PER_USER; i++) {
        const conn = await openPath('/api/admin/notifications/stream', admin.headers);
        expect(conn.response.status).toBe(200);
        opened.push(conn);
      }
      const blocked = await t.http
        .get('/api/admin/notifications/stream')
        .set(admin.headers)
        .expect(429);
      expect(blocked.status).toBe(429);
    } finally {
      for (const conn of opened) conn.close();
      // Chờ sự kiện socket close giải phóng slot
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    // 2. Mở stream ADMIN, sau đó gỡ vai ADMIN và phát thông báo admin mới -> stream phải tự đóng mà không gửi frame thông báo
    const adminConn = await openPath('/api/admin/notifications/stream', admin.headers);
    const peer = t.redis.duplicate();
    peer.on('error', () => undefined);
    try {
      expect(adminConn.response.status).toBe(200);
      const reader = adminConn.response.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (!buffer.includes('event: availability')) {
        const part = await reader.read();
        expect(part.done).toBe(false);
        buffer += decoder.decode(part.value, { stream: true });
      }

      if (peer.status !== 'ready') {
        await new Promise<void>((resolve) => peer.once('ready', resolve));
      }

      // Gỡ quyền ADMIN trực tiếp trong DB
      await t.prisma.userRole.deleteMany({ where: { userId: admin.id } });

      // Phát một thông báo admin mới và đánh thức Redis
      await t.prisma.notification.create({
        data: {
          userId: admin.id,
          forAdmin: true,
          type: 'LOW_STOCK',
          title: 'Thông báo admin mật sau khi gỡ quyền',
          message: 'Không được gửi qua SSE',
        },
      });
      await peer.publish(`notif:user:${admin.id}`, '1');

      // Đọc tới khi stream đóng; không được xuất hiện sự kiện sau khi gỡ quyền
      let remaining = '';
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        remaining += decoder.decode(part.value, { stream: true });
      }
      expect(remaining).not.toContain('Thông báo admin mật sau khi gỡ quyền');
      expect(remaining).not.toContain('event: notification');
    } finally {
      adminConn.close();
      peer.disconnect();
    }
  });
});
