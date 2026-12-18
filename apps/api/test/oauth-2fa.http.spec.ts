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
  readonly receivedInputs: OAuthExchangeInput[] = [];

  async exchangeCodeForProfile(input: OAuthExchangeInput): Promise<OAuthProfile> {
    this.receivedInputs.push(input);
    const profile = this.profiles.get(`${input.provider}:${input.code}`);
    if (!profile) {
      throw new Error(`Unexpected OAuth code ${input.provider}:${input.code}`);
    }
    return profile;
  }

  reset() {
    this.profiles.clear();
    this.receivedInputs.length = 0;
  }
}

function extractCookiePair(setCookie: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const raw = list.find((c) => c.startsWith(`${name}=`));
  if (!raw) throw new Error(`Missing Set-Cookie header for ${name}`);
  return raw.split(';')[0]!;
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
    // Don dep khoa Redis tam cua test OAuth / 2FA replay
    let cursor = '0';
    do {
      const [next, keys] = await t.redis.scan(cursor, 'MATCH', 'auth:test:*', 'COUNT', 200);
      cursor = next;
      if (keys.length > 0) await t.redis.unlink(...keys);
    } while (cursor !== '0');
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
    it('setup -> enable -> chan ghi de & JWT confusion -> xac thuc TOTP & ma khoi phuc 1 lan -> regenerate -> disable', async () => {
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

      // P0 #1: setupToken KHONG duoc dung lam Bearer access token
      await t.http.get('/api/auth/me').set(bearer(setupToken)).expect(401);
      await t.http.get('/api/auth/2fa/status').set(bearer(setupToken)).expect(401);

      const enableCode = generateTotpCode(secret, Date.now());

      // 2. Enable 2FA voi ma TOTP hop le (buoc T) -> nhan 8 ma khoi phuc
      const enableRes = await t.http
        .post('/api/auth/2fa/enable')
        .set(bearer(admin.accessToken))
        .send({ setupToken, code: enableCode })
        .expect(200);
      expect(enableRes.body.enabled).toBe(true);
      expect(enableRes.body.recoveryCodes).toHaveLength(8);
      const recoveryCodes = enableRes.body.recoveryCodes as string[];

      // P0 #2: Khong duoc setup/enable de len 2FA dang bat (409)
      await t.http.post('/api/auth/2fa/setup').set(bearer(admin.accessToken)).expect(409);
      await t.http
        .post('/api/auth/2fa/enable')
        .set(bearer(admin.accessToken))
        .send({ setupToken, code: generateTotpCode(secret, Date.now() + 30_000) })
        .expect(409);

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

      // P0 #1: challengeToken KHONG duoc dung lam Bearer access token
      await t.http.get('/api/auth/me').set(bearer(loginChallenge.body.challengeToken)).expect(401);
      await t.http
        .get('/api/auth/2fa/status')
        .set(bearer(loginChallenge.body.challengeToken))
        .expect(401);

      // 4. Nhap ma sai hoac ma TOTP da dung (enableCode) -> 401
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: loginChallenge.body.challengeToken, code: '000000' })
        .expect(401);
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: loginChallenge.body.challengeToken, code: enableCode })
        .expect(401);

      // 5. Nhap ma TOTP hop le (buoc T+1, luon nam trong cua so ±1 va khac T) -> 200
      const totpLogin = await t.http
        .post('/api/auth/2fa/verify-login')
        .send({
          challengeToken: loginChallenge.body.challengeToken,
          code: generateTotpCode(secret, Date.now() + 30_000),
        })
        .expect(200);
      expect(totpLogin.body.accessToken).toBeTruthy();
      expect(totpLogin.body.user.roles).toContain('ADMIN');
      expect(totpLogin.headers['set-cookie']).toBeDefined();

      // P1 #5: Dung lai cung challengeToken da su dung -> 401
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: loginChallenge.body.challengeToken, code: recoveryCodes[1]! })
        .expect(401);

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

      // Dung lai cung ma khoi phuc do voi challenge moi -> 401
      const challenge3 = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.2fa@example.test', password: PASSWORD })
        .expect(200);
      await t.http
        .post('/api/auth/2fa/verify-login')
        .send({ challengeToken: challenge3.body.challengeToken, code: usedRecovery })
        .expect(401);

      // Con lai 7 ma khoi phuc
      const statusAfter = await t.http
        .get('/api/auth/2fa/status')
        .set(bearer(recoveryLogin.body.accessToken))
        .expect(200);
      expect(statusAfter.body.remainingRecoveryCodes).toBe(7);

      // 7. Tat 2FA (dung ma khoi phuc con lai)
      await t.http
        .post('/api/auth/2fa/disable')
        .set(bearer(recoveryLogin.body.accessToken))
        .send({ password: PASSWORD, code: recoveryCodes[1]! })
        .expect(200);

      // Dang nhap binh thuong khong con hoi 2FA
      const normalLogin = await t.http
        .post('/api/auth/login')
        .send({ email: 'admin.2fa@example.test', password: PASSWORD })
        .expect(200);
      expect(normalLogin.body.accessToken).toBeTruthy();
      expect(normalLogin.body.requiresTwoFactor).toBeUndefined();
    });

    it('tao lai bo ma khoi phuc doi hoi mat khau hien tai va ma TOTP chua dung', async () => {
      const admin = await createAdminSession('admin.regen@example.test');
      const setup = await t.http
        .post('/api/auth/2fa/setup')
        .set(bearer(admin.accessToken))
        .expect(200);
      const enableCode = generateTotpCode(setup.body.secret, Date.now());
      await t.http
        .post('/api/auth/2fa/enable')
        .set(bearer(admin.accessToken))
        .send({ setupToken: setup.body.setupToken, code: enableCode })
        .expect(200);

      const nextStepCode = generateTotpCode(setup.body.secret, Date.now() + 30_000);
      await t.http
        .post('/api/auth/2fa/recovery-codes/regenerate')
        .set(bearer(admin.accessToken))
        .send({ password: 'WrongPassword123', code: nextStepCode })
        .expect(400);

      const regenRes = await t.http
        .post('/api/auth/2fa/recovery-codes/regenerate')
        .set(bearer(admin.accessToken))
        .send({ password: PASSWORD, code: nextStepCode })
        .expect(200);
      expect(regenRes.body.recoveryCodes).toHaveLength(8);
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
    it('Google lan dau tao tai khoan moi kem PKCE+cookie; gop cung email cho CUSTOMER; Zalo khong email', async () => {
      const providers = await t.http.get('/api/auth/oauth/providers').expect(200);
      expect(providers.body).toEqual({ google: true, zalo: true });

      // 1. Lan dau dang nhap Google -> tao tai khoan moi + kem PKCE S256 & cookie rang buoc
      const urlRes = await t.http.get('/api/auth/oauth/google/url?redirect=/gio-hang').expect(200);
      expect(urlRes.body.url).toContain('accounts.google.com');
      expect(urlRes.body.url).toContain('code_challenge=');
      expect(urlRes.body.url).toContain('code_challenge_method=S256');
      const googleCookie = extractCookiePair(urlRes.headers['set-cookie'], 'oauth_state_binding');

      oauthGateway.profiles.set('google:code-new-user', {
        provider: 'google',
        providerUserId: 'google-sub-001',
        email: 'khach.google@example.test',
        emailVerified: true,
        fullName: 'Nguyễn Văn Google',
        avatarUrl: 'https://lh3.googleusercontent.com/demo.png',
      });

      // P0 #3: Thieu cookie rang buoc -> 400 (chong Login CSRF)
      await t.http
        .post('/api/auth/oauth/google/callback')
        .send({ code: 'code-new-user', state: urlRes.body.state })
        .expect(400);

      // Co dung cookie -> 200
      const firstLogin = await t.http
        .post('/api/auth/oauth/google/callback')
        .set('Cookie', googleCookie)
        .send({ code: 'code-new-user', state: urlRes.body.state })
        .expect(200);
      expect(firstLogin.body).toMatchObject({
        isNewUser: true,
        linkedExistingAccount: false,
        redirect: '/gio-hang',
        user: { email: 'khach.google@example.test', roles: ['CUSTOMER'] },
      });
      expect(firstLogin.body.accessToken).toBeTruthy();
      expect(oauthGateway.receivedInputs.at(-1)?.codeVerifier).toMatch(/^[A-Za-z0-9]{43}$/);

      // P0 #3: Phat lai cung state + cookie lan 2 -> 400 (one-time state)
      await t.http
        .post('/api/auth/oauth/google/callback')
        .set('Cookie', googleCookie)
        .send({ code: 'code-new-user', state: urlRes.body.state })
        .expect(400);

      // 2. Tai khoan CUSTOMER da dang ky truoc -> dang nhap Google cung email gop dung userId
      const existing = await flows.activateAndLogin('khach.gop@example.test');
      const urlRes2 = await t.http.get('/api/auth/oauth/google/url').expect(200);
      const googleCookie2 = extractCookiePair(urlRes2.headers['set-cookie'], 'oauth_state_binding');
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
        .set('Cookie', googleCookie2)
        .send({ code: 'code-merge-user', state: urlRes2.body.state })
        .expect(200);
      expect(mergedLogin.body).toMatchObject({
        isNewUser: false,
        linkedExistingAccount: true,
        user: { id: existing.id, email: 'khach.gop@example.test' },
      });

      const countUsers = await t.prisma.user.count({
        where: { email: 'khach.gop@example.test' },
      });
      expect(countUsers).toBe(1);

      // 3. Dang nhap Zalo khong co email van tao tai khoan, co PKCE, va dang nhap lai dung userId
      const zaloUrl = await t.http.get('/api/auth/oauth/zalo/url').expect(200);
      expect(zaloUrl.body.url).toContain('oauth.zaloapp.com');
      expect(zaloUrl.body.url).toContain('code_challenge=');
      expect(zaloUrl.body.url).toContain('code_challenge_method=S256');
      const zaloCookie1 = extractCookiePair(zaloUrl.headers['set-cookie'], 'oauth_state_binding');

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
        .set('Cookie', zaloCookie1)
        .send({ code: 'code-zalo-1', state: zaloUrl.body.state })
        .expect(200);
      expect(zaloFirst.body.isNewUser).toBe(true);

      const zaloUrl2 = await t.http.get('/api/auth/oauth/zalo/url').expect(200);
      const zaloCookie2 = extractCookiePair(zaloUrl2.headers['set-cookie'], 'oauth_state_binding');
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
        .set('Cookie', zaloCookie2)
        .send({ code: 'code-zalo-2', state: zaloUrl2.body.state })
        .expect(200);
      expect(zaloSecond.body.isNewUser).toBe(false);
      expect(zaloSecond.body.user.id).toBe(zaloFirst.body.user.id);
    });

    it('chong Pre-Account Takeover (PENDING_VERIFICATION), chan auto-merge vao ADMIN va loc open redirect', async () => {
      // P1 #4: Ke tan cong dang ky truoc voi email nan nhan -> PENDING_VERIFICATION
      const victimEmail = 'victim.pending@example.test';
      await t.http
        .post('/api/auth/register')
        .send({ email: victimEmail, password: PASSWORD })
        .expect(201);

      // Nan nhan dang nhap bang Google -> kich hoat tai khoan & phai vo hieu mat khau ke tan cong da dat
      const urlRes = await t.http
        .get('/api/auth/oauth/google/url?redirect=/\\evil.com')
        .expect(200);
      const cookie = extractCookiePair(urlRes.headers['set-cookie'], 'oauth_state_binding');
      oauthGateway.profiles.set('google:code-victim', {
        provider: 'google',
        providerUserId: 'google-sub-victim',
        email: victimEmail,
        emailVerified: true,
        fullName: 'Victim Real',
        avatarUrl: null,
      });
      const loginRes = await t.http
        .post('/api/auth/oauth/google/callback')
        .set('Cookie', cookie)
        .send({ code: 'code-victim', state: urlRes.body.state })
        .expect(200);
      // P1 #9: Open redirect `/\evil.com` bi loai bo -> null
      expect(loginRes.body.redirect).toBeNull();

      // Mat khau cu cua ke tan cong KHONG con dang nhap duoc
      await t.http
        .post('/api/auth/login')
        .send({ email: victimEmail, password: PASSWORD })
        .expect(401);

      // P1 #8: Khong tu dong gop OAuth vao tai khoan ADMIN cung email -> 403
      const adminEmail = 'admin.nomerge@example.test';
      await createAdminSession(adminEmail);
      const adminUrl = await t.http.get('/api/auth/oauth/google/url').expect(200);
      const adminCookie = extractCookiePair(adminUrl.headers['set-cookie'], 'oauth_state_binding');
      oauthGateway.profiles.set('google:code-admin-merge', {
        provider: 'google',
        providerUserId: 'google-sub-admin',
        email: adminEmail,
        emailVerified: true,
        fullName: 'Admin OAuth',
        avatarUrl: null,
      });
      await t.http
        .post('/api/auth/oauth/google/callback')
        .set('Cookie', adminCookie)
        .send({ code: 'code-admin-merge', state: adminUrl.body.state })
        .expect(403);
    });

    it('tu choi state gia mao (CSRF) voi 400 INVALID_OAUTH_STATE', async () => {
      await t.http
        .post('/api/auth/oauth/google/callback')
        .send({ code: 'any-code', state: 'invalid-tampered-state' })
        .expect(400);
    });

    it('gop OAuth song song vao cung CUSTOMER khong gay 25P02 va chan redirect /.//evil.com', async () => {
      const existing = await flows.activateAndLogin('khach.race@example.test');
      const [u1, u2] = await Promise.all([
        t.http.get('/api/auth/oauth/google/url?redirect=/.//evil.com').expect(200),
        t.http.get('/api/auth/oauth/google/url?redirect=/.//evil.com').expect(200),
      ]);
      const c1 = extractCookiePair(u1.headers['set-cookie'], 'oauth_state_binding');
      const c2 = extractCookiePair(u2.headers['set-cookie'], 'oauth_state_binding');
      oauthGateway.profiles.set('google:code-race-1', {
        provider: 'google',
        providerUserId: 'google-sub-race',
        email: 'khach.race@example.test',
        emailVerified: true,
        fullName: 'Khách Race',
        avatarUrl: null,
      });
      oauthGateway.profiles.set('google:code-race-2', {
        provider: 'google',
        providerUserId: 'google-sub-race',
        email: 'khach.race@example.test',
        emailVerified: true,
        fullName: 'Khách Race',
        avatarUrl: null,
      });
      const [r1, r2] = await Promise.all([
        t.http
          .post('/api/auth/oauth/google/callback')
          .set('Cookie', c1)
          .send({ code: 'code-race-1', state: u1.body.state }),
        t.http
          .post('/api/auth/oauth/google/callback')
          .set('Cookie', c2)
          .send({ code: 'code-race-2', state: u2.body.state }),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.body.user.id).toBe(existing.id);
      expect(r2.body.user.id).toBe(existing.id);
      expect(r1.body.redirect).toBeNull();
      expect(r2.body.redirect).toBeNull();
    });
  });
});
