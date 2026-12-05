import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Env } from '../src/infra/config/env.js';
import { grantAdminRole } from '../src/modules/auth/grant-admin-role.js';
import {
  type OAuthExchangeInput,
  type OAuthProfile,
  OAuthProviderGateway,
} from '../src/modules/auth/oauth-provider.gateway.js';
import { generateTotpCode } from '../src/modules/auth/totp.util.js';
import { authFlows, PASSWORD } from './helpers/auth-flow.js';
import { createTestApp, type TestApp } from './helpers/create-test-app.js';
import { resetDatabase } from './helpers/db.js';

class FakeOAuthGateway extends OAuthProviderGateway {
  readonly profiles = new Map<string, OAuthProfile>();

  async exchangeCodeForProfile(input: OAuthExchangeInput): Promise<OAuthProfile> {
    const profile = this.profiles.get(`${input.provider}:${input.code}`);
    if (!profile) {
      throw new Error(`Unexpected OAuth code ${input.provider}:${input.code}`);
    }
    return profile;
  }

  reset() {
    this.profiles.clear();
  }
}

describe('PH-03 #199: 2FA TOTP cho ADMIN & Dang nhap OAuth Google/Zalo', () => {
  const oauthGateway = new FakeOAuthGateway();
  let t: TestApp;
  let flows: ReturnType<typeof authFlows>;

  beforeAll(async () => {
    t = await createTestApp({
      config: {
        GOOGLE_CLIENT_ID: 'google-test-client-id',
        GOOGLE_CLIENT_SECRET: 'google-test-client-secret',
        GOOGLE_REDIRECT_URI: 'http://localhost:5174/auth/oauth/google/callback',
        ZALO_APP_ID: 'zalo-test-app-id',
        ZALO_APP_SECRET: 'zalo-test-app-secret',
        ZALO_REDIRECT_URI: 'http://localhost:5174/auth/oauth/zalo/callback',
      } as Partial<Env>,
      oauthGateway,
    });
    flows = authFlows(t);
  });

  beforeEach(async () => {
    oauthGateway.reset();
    await resetDatabase(t.prisma);
    await t.resetRateLimits();
  });

  afterAll(async () => {
    await t.close();
  });

  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createAdminSession(email = 'admin.2fa@example.test') {
    const session = await flows.activateAndLogin(email);
    await grantAdminRole(t.prisma, email);
    return session;
  }

  describe('AC1 (Viec 118): Admin bat 2FA TOTP -> dang nhap phai nhap ma, dung duoc ma khoi phuc 1 lan va co rate limit', () => {
    it('setup -> enable -> login tra challengeToken -> xac thuc bang TOTP va bang ma khoi phuc 1 lan -> disable', async () => {
      const admin = await createAdminSession();

      // Customer thu goi 2FA setup -> 403
      const customer = await flows.activateAndLogin('customer.no2fa@example.test');
      await t.http.post('/api/auth/2fa/setup').set(bearer(customer.accessToken)).expect(403);

      // 1. Setup 2FA
      const setupRes = await t.http
        .post('/api/auth/2fa/setup')
        .set(bearer(admin.accessToken))
        .expect(200);
      expect(setupRes.body.secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(setupRes.body.otpauthUri).toContain('otpauth://totp/');
      const { secret, setupToken } = setupRes.body as { secret: string; setupToken: string };

      // 2. Enable 2FA voi ma TOTP hop le -> nhan 8 ma khoi phuc
      const enableRes = await t.http
        .post('/api/auth/2fa/enable')
        .set(bearer(admin.accessToken))
        .send({ setupToken, code: generateTotpCode(secret) })
        .expect(200);
      expect(enableRes.body.enabled).toBe(true);
      expect(enableRes.body.recoveryCodes).toHaveLength(8);
      const recoveryCodes = enableRes.body.recoveryCodes as string[];

      const statusRes = await t.http
        .get('/api/auth/2fa/status')
        .set(bearer(admin.accessToken))
        .expect(200);
      expect(statusRes.body).toMatchObject({ enabled: true, remainingRecoveryCodes: 8 });

      // 3. Dang nhap lai -> tra requiresTwoFactor: true, KHONG cap accessToken hay refresh cookie
      const loginChallenge = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.2fa@example.test', password: PASSWORD })
        .expect(200);
      expect(loginChallenge.body.requiresTwoFactor).toBe(true);
      expect(loginChallenge.body.challengeToken).toBeTruthy();
      expect(loginChallenge.body.accessToken).toBeUndefined();
      expect(loginChallenge.headers['set-cookie']).toBeUndefined();

      // 4. Nhap ma sai -> 401
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: loginChallenge.body.challengeToken, code: '000000' })
        .expect(401);

      // 5. Nhap ma TOTP dung -> 200 + accessToken + refresh cookie
      const totpLogin = await t.http
        .post('/api/auth/2fa/verify-login')
        .send({
          challengeToken: loginChallenge.body.challengeToken,
          code: generateTotpCode(secret),
        })
        .expect(200);
      expect(totpLogin.body.accessToken).toBeTruthy();
      expect(totpLogin.body.user.roles).toContain('ADMIN');
      expect(totpLogin.headers['set-cookie']).toBeDefined();

      // 6. Mat may -> dang nhap bang ma khoi phuc (single-use)
      const challenge2 = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.2fa@example.test', password: PASSWORD })
        .expect(200);
      const usedRecovery = recoveryCodes[0]!;
      const recoveryLogin = await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: challenge2.body.challengeToken, code: usedRecovery })
        .expect(200);
      expect(recoveryLogin.body.accessToken).toBeTruthy();

      // Dung lai cung ma khoi phuc do lan 2 -> 401
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: challenge2.body.challengeToken, code: usedRecovery })
        .expect(401);

      // Con lai 7 ma khoi phuc
      const statusAfter = await t.http
        .get('/api/auth/2fa/status')
        .set(bearer(recoveryLogin.body.accessToken))
        .expect(200);
      expect(statusAfter.body.remainingRecoveryCodes).toBe(7);

      // 7. Tat 2FA
      await t.http
        .post('/api/auth/2fa/disable')
        .set(bearer(recoveryLogin.body.accessToken))
        .send({ password: PASSWORD, code: generateTotpCode(secret) })
        .expect(200);

      // Dang nhap binh thuong khong con hoi 2FA
      const normalLogin = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.2fa@example.test', password: PASSWORD })
        .expect(200);
      expect(normalLogin.body.accessToken).toBeTruthy();
      expect(normalLogin.body.requiresTwoFactor).toBeUndefined();
    });

    it('ap dung rate limit cho buoc nhap ma 2FA (5 lan sai -> 429)', async () => {
      const admin = await createAdminSession('admin.ratelimit@example.test');
      const setup = await t.http
        .post('/api/auth/2fa/setup')
        .set(bearer(admin.accessToken))
        .expect(200);
      await t.http
        .post('/api/auth/2fa/enable')
        .set(bearer(admin.accessToken))
        .send({ setupToken: setup.body.setupToken, code: generateTotpCode(setup.body.secret) })
        .expect(200);

      const challenge = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.ratelimit@example.test', password: PASSWORD })
        .expect(200);

      for (let i = 0; i < 5; i++) {
        await t.http
          .post('/api/auth/2fa/verify-login')
          .send({ challengeToken: challenge.body.challengeToken, code: '111111' })
          .expect(401);
      }

      const throttled = await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: challenge.body.challengeToken, code: '111111' })
        .expect(429);
      expect(throttled.headers['retry-after']).toBeDefined();
    });
  });

  describe('AC2 (Viec 69): Dang nhap Google & Zalo tao tai khoan lan dau va gop vao tai khoan cung email', () => {
    it('Google lan dau tao tai khoan moi; tai khoan co san cung email thi gop dung vao cung userId', async () => {
      const providers = await t.http.get('/api/auth/oauth/providers').expect(200);
      expect(providers.body).toEqual({ google: true, zalo: true });

      // 1. Lan dau dang nhap Google -> tao tai khoan moi
      const urlRes = await t.http.get('/api/auth/oauth/google/url?redirect=/gio-hang').expect(200);
      expect(urlRes.body.url).toContain('accounts.google.com');
      oauthGateway.profiles.set('google:code-new-user', {
        provider: 'google',
        providerUserId: 'google-sub-001',
        email: 'khach.google@example.test',
        emailVerified: true,
        fullName: 'Nguyễn Văn Google',
        avatarUrl: 'https://lh3.googleusercontent.com/demo.png',
      });

      const firstLogin = await t.http
        .post('/api/auth/oauth/google/callback')
        .send({ code: 'code-new-user', state: urlRes.body.state })
        .expect(200);
      expect(firstLogin.body).toMatchObject({
        isNewUser: true,
        linkedExistingAccount: false,
        redirect: '/gio-hang',
        user: { email: 'khach.google@example.test', roles: ['CUSTOMER'] },
      });
      expect(firstLogin.body.accessToken).toBeTruthy();

      // 2. Tai khoan da dang ky bang email+password truoc -> dang nhap Google cung email phai gop dung userId
      const existing = await flows.activateAndLogin('khach.gop@example.test');
      const urlRes2 = await t.http.get('/api/auth/oauth/google/url').expect(200);
      oauthGateway.profiles.set('google:code-merge-user', {
        provider: 'google',
        providerUserId: 'google-sub-002',
        email: 'KHACH.GOP@example.test',
        emailVerified: true,
        fullName: 'Khách Gộp',
        avatarUrl: null,
      });

      const mergedLogin = await t.http
        .post('/api/auth/oauth/google/callback')
        .send({ code: 'code-merge-user', state: urlRes2.body.state })
        .expect(200);
      expect(mergedLogin.body).toMatchObject({
        isNewUser: false,
        linkedExistingAccount: true,
        user: { id: existing.id, email: 'khach.gop@example.test' },
      });

      // Kiem tra chi co 1 user duy nhat cho email khach.gop@example.test
      const countUsers = await t.prisma.user.count({
        where: { email: 'khach.gop@example.test' },
      });
      expect(countUsers).toBe(1);

      // 3. Dang nhap Zalo khong co email van tao tai khoan va dang nhap lai dung userId
      const zaloUrl = await t.http.get('/api/auth/oauth/zalo/url').expect(200);
      expect(zaloUrl.body.url).toContain('oauth.zaloapp.com');
      oauthGateway.profiles.set('zalo:code-zalo-1', {
        provider: 'zalo',
        providerUserId: 'zalo-uid-999',
        email: null,
        emailVerified: false,
        fullName: 'Người Dùng Zalo',
        avatarUrl: null,
      });
      const zaloFirst = await t.http
        .post('/api/auth/oauth/zalo/callback')
        .send({ code: 'code-zalo-1', state: zaloUrl.body.state })
        .expect(200);
      expect(zaloFirst.body.isNewUser).toBe(true);

      const zaloUrl2 = await t.http.get('/api/auth/oauth/zalo/url').expect(200);
      oauthGateway.profiles.set('zalo:code-zalo-2', {
        provider: 'zalo',
        providerUserId: 'zalo-uid-999',
        email: null,
        emailVerified: false,
        fullName: 'Người Dùng Zalo',
        avatarUrl: null,
      });
      const zaloSecond = await t.http
        .post('/api/auth/oauth/zalo/callback')
        .send({ code: 'code-zalo-2', state: zaloUrl2.body.state })
        .expect(200);
      expect(zaloSecond.body.isNewUser).toBe(false);
      expect(zaloSecond.body.user.id).toBe(zaloFirst.body.user.id);
    });

    it('tu choi state gia mao (CSRF) voi 400 INVALID_OAUTH_STATE', async () => {
      await t.http
        .post('/api/auth/oauth/google/callback')
        .send({ code: 'any-code', state: 'invalid-tampered-state' })
        .expect(400);
    });
  });
});
