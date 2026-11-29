import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

interface OrderPage {
  items: { id: string; orderCode: string; createdAt: string }[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

describe('PH-11 lịch sử đơn của khách: GET /api/orders phân trang (PostgreSQL)', () => {
  let t: Awaited<ReturnType<typeof createTestApp>>;
  let token: string;
  let userId: string;
  let otherId: string;
  const auth = () => ({ Authorization: `Bearer ${token}` });
  const list = (query: Record<string, number> = {}) =>
    t.http.get('/api/orders').query(query).set(auth());
  const codes = (body: OrderPage) => body.items.map((order) => order.orderCode);

  /** Don toi thieu nhu fixture order-view.spec.ts; createdAt dat tay de kiem thu tu sap xep. */
  async function seedOrder(owner: string, orderCode: string, createdAt: Date) {
    return t.prisma.order.create({
      data: {
        userId: owner,
        orderCode,
        customerEmail: `${orderCode.toLowerCase()}@fixture.test`,
        status: 'PENDING_CONFIRMATION',
        shippingAddressSnapshot: {},
        subtotalAmount: '200000',
        discountAmount: '0',
        shippingFeeAmount: '30000',
        totalAmount: '230000',
        createdAt,
      },
    });
  }

  beforeAll(async () => {
    t = await createTestApp();
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    const user = await t.prisma.user.create({
      data: { email: 'history@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    const other = await t.prisma.user.create({
      data: { email: 'history-other@fixture.test', passwordHash: 'not-used', status: 'ACTIVE' },
    });
    userId = user.id;
    otherId = other.id;
    token = await t.app.get(JwtService).signAsync({ sub: userId, ver: 0 });
  });
  afterAll(async () => {
    await t?.close();
  });

  it('UC-07.3/AC10 không tham số: trang 1, 12 đơn mới nhất trước; đơn và tổng không tính khách khác', async () => {
    const base = Date.parse('2026-11-01T00:00:00.000Z');
    for (let index = 0; index < 13; index++) {
      const code = `FRH${String(index).padStart(2, '0')}`;
      await seedOrder(userId, code, new Date(base + index * 60_000));
    }
    await seedOrder(otherId, 'FROTHER', new Date(base + 99 * 60_000));

    const first = (await list().expect(200).expect('Cache-Control', 'no-store')).body as OrderPage;
    expect(first).toMatchObject({ total: 13, page: 1, pageSize: 12, totalPages: 2 });
    expect(codes(first)).toHaveLength(12);
    expect(codes(first)[0]).toBe('FRH12');
    expect(codes(first)).not.toContain('FROTHER');

    expect(codes((await list({ page: 2 }).expect(200)).body as OrderPage)).toEqual(['FRH00']);
    const beyond = (await list({ page: 3 }).expect(200)).body as OrderPage;
    expect(beyond).toMatchObject({ items: [], total: 13, page: 3, totalPages: 2 });
  });

  it('UC-07.3/AC10 (biên) đơn trùng thời điểm tạo vắt qua ranh trang: gộp các trang đủ mọi đơn, không lặp', async () => {
    const same = new Date('2026-11-02T00:00:00.000Z');
    const ids: string[] = [];
    for (let index = 0; index < 5; index++) {
      ids.push((await seedOrder(userId, `FRSAME${index}`, same)).id);
    }

    const seen: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const body = (await list({ page, pageSize: 2 }).expect(200)).body as OrderPage;
      expect(body).toMatchObject({ total: 5, page, pageSize: 2, totalPages: 3 });
      seen.push(...body.items.map((order) => order.id));
    }
    // Trung createdAt thi sap theo id tang dan: thu tu co dinh giua cac lan goi, khong phu thuoc
    // thu tu ghi vat ly cua PostgreSQL.
    expect(seen).toEqual([...ids].sort());
  });

  it('UC-07.3/AC10 (âm) page=0 hay pageSize=61 trả 400; thiếu đăng nhập trả 401', async () => {
    await list({ page: 0 }).expect(400);
    await list({ pageSize: 61 }).expect(400);
    await t.http.get('/api/orders').expect(401);
  });
});
