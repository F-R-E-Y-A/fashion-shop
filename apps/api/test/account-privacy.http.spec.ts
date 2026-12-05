import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { UserStatus } from '../src/generated/prisma/client.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import { authFlows, PASSWORD, refreshCookieValue } from './helpers/auth-flow.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

const CUSTOMER_EMAIL = 'quyen.du.lieu@example.test';
const ADMIN_EMAIL = 'admin.privacy@example.test';

describe('HT-06 Quyen du lieu ca nhan: xuat JSON & tu xoa tai khoan an danh don hang', () => {
  let t: TestApp;
  let flows: ReturnType<typeof authFlows>;

  beforeAll(async () => {
    t = await createTestApp();
    flows = authFlows(t);
  });

  beforeEach(async () => {
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
  });

  afterAll(async () => {
    await t.close();
  });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function seedArea() {
    const province = await t.prisma.administrativeArea.create({
      data: {
        code: '79',
        name: 'TP. Hồ Chí Minh',
        level: 'PROVINCE',
        isActive: true,
      },
    });
    const commune = await t.prisma.administrativeArea.create({
      data: {
        code: '26734',
        name: 'Phường Bến Nghé',
        level: 'COMMUNE',
        parentId: province.id,
        isActive: true,
      },
    });
    return { province, commune };
  }

  async function seedOrderForUser(
    userId: string,
    email: string,
    status: 'CONFIRMED' | 'DELIVERED' | 'CANCELLED' | 'REFUNDED',
    areaId: string,
  ) {
    return t.prisma.order.create({
      data: {
        id: randomUUID(),
        userId,
        orderCode: `FR261204${Math.floor(1000 + Math.random() * 9000)}`,
        customerEmail: email,
        status,
        shippingAddressSnapshot: {
          id: randomUUID(),
          recipientName: 'Trần Văn Khách',
          phone: '0909111222',
          administrativeAreaId: areaId,
          commune: 'Phường Bến Nghé',
          province: 'TP. Hồ Chí Minh',
          detailAddress: '123 Lê Lợi, Q.1',
          postalCode: '700000',
        },
        subtotalAmount: '350000.00',
        discountAmount: '0.00',
        shippingFeeAmount: '30000.00',
        totalAmount: '380000.00',
      },
    });
  }

  it('HT-06/AC4 GET /users/me/data-export tra JSON du lieu khach voi no-store va khong lo mat khau', async () => {
    await t.http.get('/api/users/me/data-export').expect(401);

    const session = await flows.activateAndLogin(CUSTOMER_EMAIL);
    const { commune } = await seedArea();
    await t.prisma.user.update({
      where: { id: session.id },
      data: { fullName: 'Trần Văn Khách', phone: '0909111222' },
    });
    await t.prisma.address.create({
      data: {
        userId: session.id,
        recipientName: 'Trần Văn Khách',
        phone: '0909111222',
        administrativeAreaId: commune.id,
        detailAddress: '123 Lê Lợi',
        isDefault: true,
      },
    });
    const order = await seedOrderForUser(session.id, CUSTOMER_EMAIL, 'DELIVERED', commune.id);

    const res = await t.http
      .get('/api/users/me/data-export')
      .set(bearer(session.accessToken))
      .expect(200);

    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body).toMatchObject({
      schemaVersion: 1,
      profile: {
        id: session.id,
        email: CUSTOMER_EMAIL,
        fullName: 'Trần Văn Khách',
        phone: '0909111222',
      },
    });
    expect(res.body.profile.passwordHash).toBeUndefined();
    expect(res.body.addresses).toHaveLength(1);
    expect(res.body.orders).toHaveLength(1);
    expect(res.body.orders[0].orderCode).toBe(order.orderCode);
  });

  it('HT-06/AC4 tu choi sai mat khau (400), tai khoan ADMIN (422) va con don dang xu ly (409)', async () => {
    const customer = await flows.activateAndLogin(CUSTOMER_EMAIL);
    const { commune } = await seedArea();

    const wrongPwd = await t.http
      .post('/api/users/me/delete')
      .set(bearer(customer.accessToken))
      .send({ password: 'WrongPassword99' })
      .expect(400);
    expect(wrongPwd.body).toMatchObject({ code: 'CURRENT_PASSWORD_INVALID' });

    await seedOrderForUser(customer.id, CUSTOMER_EMAIL, 'CONFIRMED', commune.id);
    const activeOrderRes = await t.http
      .post('/api/users/me/delete')
      .set(bearer(customer.accessToken))
      .send({ password: PASSWORD })
      .expect(409);
    expect(activeOrderRes.body).toMatchObject({ code: 'ACTIVE_ORDERS_EXIST' });

    const admin = await flows.activateAndLogin(ADMIN_EMAIL);
    expect((await grantAdminRole(t.prisma, ADMIN_EMAIL)).outcome).toBe('GRANTED');
    const adminRes = await t.http
      .post('/api/users/me/delete')
      .set(bearer(admin.accessToken))
      .send({ password: PASSWORD })
      .expect(422);
    expect(adminRes.body).toMatchObject({ code: 'CANNOT_DELETE_ADMIN' });
  });

  it('review #217 don da huy shop chua hoan tien: 409 REFUND_OUTSTANDING, don van giu chu de hoan tiep', async () => {
    const customer = await flows.activateAndLogin(CUSTOMER_EMAIL);
    const { commune } = await seedArea();
    const cancelled = await seedOrderForUser(customer.id, CUSTOMER_EMAIL, 'CANCELLED', commune.id);
    await t.prisma.payment.create({
      data: {
        orderId: cancelled.id,
        method: 'ONLINE',
        gateway: 'VNPAY',
        status: 'SUCCEEDED',
        amount: '380000.00',
        reference: `REF-${randomUUID()}`,
      },
    });

    const res = await t.http
      .post('/api/users/me/delete')
      .set(bearer(customer.accessToken))
      .send({ password: PASSWORD })
      .expect(409);
    expect(res.body).toMatchObject({ code: 'REFUND_OUTSTANDING' });
    const kept = await t.prisma.order.findUniqueOrThrow({ where: { id: cancelled.id } });
    expect(kept.userId).toBe(customer.id);
    expect(kept.customerEmail).toBe(CUSTOMER_EMAIL);

    // Hoan xong thi checkout chuyen don sang REFUNDED: luc do xoa duoc.
    await t.prisma.order.update({ where: { id: cancelled.id }, data: { status: 'REFUNDED' } });
    await t.http
      .post('/api/users/me/delete')
      .set(bearer(customer.accessToken))
      .send({ password: PASSWORD })
      .expect(200);
  });

  it('HT-06/AC4 tu xoa tai khoan: giu don da giao nhung an danh hoa, vo hieu token va cho phep dang ky lai email', async () => {
    const customer = await flows.activateAndLogin(CUSTOMER_EMAIL);
    const { commune } = await seedArea();
    await t.prisma.user.update({
      where: { id: customer.id },
      data: { fullName: 'Trần Văn Khách', phone: '0909111222' },
    });
    await t.prisma.address.create({
      data: {
        userId: customer.id,
        recipientName: 'Trần Văn Khách',
        phone: '0909111222',
        administrativeAreaId: commune.id,
        detailAddress: '123 Lê Lợi',
        isDefault: true,
      },
    });
    const order = await seedOrderForUser(customer.id, CUSTOMER_EMAIL, 'DELIVERED', commune.id);

    const res = await t.http
      .post('/api/users/me/delete')
      .set(bearer(customer.accessToken))
      .send({ password: PASSWORD })
      .expect(200);

    expect(res.body).toEqual({ deleted: true, anonymizedOrdersCount: 1 });
    expect(refreshCookieValue(res.headers)).toBe('');

    // Don hang KHONG bi xoa, giu nguyen ma don va so tien, nhung userId = null va PII da an danh.
    const savedOrder = await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(savedOrder.userId).toBeNull();
    expect(savedOrder.orderCode).toBe(order.orderCode);
    expect(savedOrder.totalAmount.toFixed(2)).toBe('380000.00');
    expect(savedOrder.customerEmail).toBe('anonymized@deleted.local');
    expect(savedOrder.shippingAddressSnapshot).toMatchObject({
      province: 'TP. Hồ Chí Minh',
      commune: 'Phường Bến Nghé',
      recipientName: 'Khách đã xóa tài khoản',
      phone: '',
      detailAddress: '[Đã ẩn danh]',
      anonymized: true,
    });

    // Tai khoan bi DISABLED, xoa PII va so dia chi.
    const savedUser = await t.prisma.user.findUniqueOrThrow({ where: { id: customer.id } });
    expect(savedUser.status).toBe(UserStatus.DISABLED);
    expect(savedUser.email).toBe(`deleted-${customer.id}@anonymized.local`);
    expect(savedUser.fullName).toBeNull();
    expect(savedUser.phone).toBeNull();
    expect(await t.prisma.address.count({ where: { userId: customer.id } })).toBe(0);
    expect(
      await t.prisma.refreshToken.count({ where: { userId: customer.id, revokedAt: null } }),
    ).toBe(0);

    // Token cu lap tuc vo hieu (401).
    await t.http.get('/api/users/me').set(bearer(customer.accessToken)).expect(401);
    await t.http
      .post('/api/auth/refresh')
      .set('Cookie', `freya_refresh_token=${customer.refreshToken}`)
      .expect(401);

    // Email goc co the dang ky tai khoan moi.
    await t.http
      .post('/api/auth/register')
      .send({ email: CUSTOMER_EMAIL, password: PASSWORD })
      .expect(201);
  });
});
