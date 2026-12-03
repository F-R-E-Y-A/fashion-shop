import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { RATE_LIMITED_MESSAGE } from '../src/common/rate-limit/rate-limited.exception.js';
import { SKIP_GLOBAL_RATE_LIMIT } from '../src/common/rate-limit/skip-global-rate-limit.decorator.js';
import { TokenService } from '../src/modules/auth/token.service.js';
import { AdminNotificationsController } from '../src/modules/notifications/admin-notifications.controller.js';
import { NotificationsController } from '../src/modules/notifications/notifications.controller.js';
import { ProductsController } from '../src/modules/products/products.controller.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

/** Nguong nho de cham gioi han trong vai request; mac dinh that o env.ts (ADR-128). */
const LOW_LIMITS = {
  GLOBAL_RATE_LIMIT_USER_READ: 3,
  GLOBAL_RATE_LIMIT_USER_WRITE: 2,
  GLOBAL_RATE_LIMIT_IP_READ: 4,
  GLOBAL_RATE_LIMIT_IP_WRITE: 2,
  CORS_ORIGINS: 'http://web.test',
};

// Moi bai mot IP rieng (TRUST_PROXY_HOPS=1 trong setup-env) de bo dem khong dinh nhau.
const ip = () => `198.51.100.${Math.floor(Math.random() * 250) + 1}`;

describe('Gioi han tan suat chung (ADR-128)', () => {
  let t: TestApp;
  let tokens: TokenService;

  beforeAll(async () => {
    t = await createTestApp({ config: LOW_LIMITS });
    await resetDatabase(t.prisma);
    tokens = t.app.get(TokenService);
  });

  beforeEach(async () => {
    await t.resetRateLimits();
  });

  afterAll(async () => {
    await t.resetRateLimits();
    await t.close();
  });

  const read = (from: string, token?: string) => {
    const req = t.http.get('/api/products').set('X-Forwarded-For', from);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  // Body rong: ValidationPipe tra 400 SAU guard, nen request van duoc dem ma khong cham Auth.
  const write = (from: string) =>
    t.http.post('/api/auth/login').set('X-Forwarded-For', from).send({});

  it('khach vuot muc doc theo IP thi 429 RATE_LIMITED, thong diep chung va Retry-After', async () => {
    const from = ip();
    for (let i = 0; i < 4; i++) await read(from).expect(200);

    const blocked = await read(from).expect(429);
    expect(blocked.body).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message: RATE_LIMITED_MESSAGE,
    });
    expect(blocked.body).not.toHaveProperty('retryAfterSeconds');
    expect(blocked.headers['retry-after']).toMatch(/^\d+$/u);
    expect(Number(blocked.headers['retry-after'])).toBeLessThanOrEqual(60);

    // IP khac co bo dem rieng.
    await read('203.0.113.9').expect(200);
  });

  it('doc va ghi dem rieng: het luot doc van ghi duoc, het luot ghi thi 429', async () => {
    const from = ip();
    for (let i = 0; i < 4; i++) await read(from).expect(200);
    await read(from).expect(429);

    await write(from).expect(400);
    await write(from).expect(400);
    const blocked = await write(from).expect(429);
    expect(blocked.body).toMatchObject({ code: 'RATE_LIMITED', message: RATE_LIMITED_MESSAGE });
  });

  it('nguoi da dang nhap dem theo tai khoan, khong theo IP', async () => {
    const userA = await tokens.signAccessToken(randomUUID(), 0);
    const userB = await tokens.signAccessToken(randomUUID(), 0);

    // Doi IP moi lan van bi dem chung mot tai khoan: muc doc cua nguoi dung la 3.
    for (let i = 0; i < 3; i++) await read(ip(), userA).expect(200);
    await read(ip(), userA).expect(429);

    // Tai khoan khac, cung IP voi lan bi chan, van qua.
    const shared = ip();
    await read(shared, userB).expect(200);
  });

  it('token sai hoac het han thi dem theo IP nhu khach', async () => {
    const from = ip();
    for (let i = 0; i < 4; i++) await read(from, 'not-a-jwt').expect(200);
    await read(from).expect(429);
  });

  it('IPN, webhook, healthz va lam moi phien khong bao gio bi gioi han chung', async () => {
    const from = ip();
    for (let i = 0; i < 6; i++) {
      const responses = await Promise.all([
        t.http.post('/api/payments/momo/ipn').set('X-Forwarded-For', from).send({}),
        t.http.get('/api/payments/vnpay/ipn').set('X-Forwarded-For', from),
        t.http.post('/api/shipping/webhook').set('X-Forwarded-For', from).send({}),
        t.http.get('/api/healthz').set('X-Forwarded-For', from),
        t.http.post('/api/auth/refresh').set('X-Forwarded-For', from),
      ]);
      for (const response of responses) expect(response.status).not.toBe(429);
    }
  });

  it('cac luong SSE mang dau bo qua (EventSource khong noi lai sau phan hoi khac 200)', () => {
    for (const handler of [
      ProductsController.prototype.stream,
      NotificationsController.prototype.stream,
      AdminNotificationsController.prototype.stream,
    ]) {
      expect(Reflect.getMetadata(SKIP_GLOBAL_RATE_LIMIT, handler)).toBe(true);
    }
  });

  it('CORS cho web khac nguon doc duoc header Retry-After', async () => {
    const response = await read(ip()).set('Origin', 'http://web.test').expect(200);
    expect(response.headers['access-control-expose-headers']).toMatch(/Retry-After/iu);
  });
});

describe('Gioi han tan suat chung khi kho dem loi (ADR-128)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ failingRateLimiter: true, config: LOW_LIMITS });
    await resetDatabase(t.prisma);
  });

  afterAll(async () => {
    await t.close();
  });

  it('Redis loi thi cho moi request di qua', async () => {
    const from = ip();
    for (let i = 0; i < 8; i++) {
      await t.http.get('/api/products').set('X-Forwarded-For', from).expect(200);
    }
  });
});
