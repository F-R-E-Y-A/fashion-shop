import { Controller, Get, type INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../../app.setup.js';

@Controller('ping')
class PingController {
  @Get()
  ping(): { ok: boolean } {
    return { ok: true };
  }
}

async function buildApp(nodeEnv: string, swagger = false): Promise<INestApplication> {
  @Module({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        load: [
          () => ({ CORS_ORIGINS: '', TRUST_PROXY_HOPS: 0, NODE_ENV: nodeEnv, APP_VERSION: 't' }),
        ],
      }),
    ],
    controllers: [PingController],
  })
  class PingModule {}

  const moduleRef = await Test.createTestingModule({ imports: [PingModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app, { swagger });
  await app.init();
  return app;
}

describe('Header bao mat cua API (#190 viec 17)', () => {
  let staging: INestApplication;
  let local: INestApplication;

  beforeAll(async () => {
    staging = await buildApp('staging', true);
    local = await buildApp('development');
  });

  afterAll(async () => {
    await staging.close();
    await local.close();
  });

  it('tra JSON kem header chong nhung khung, doan kieu, lo nguon', async () => {
    const res = await request(staging.getHttpServer()).get('/api/ping').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(res.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(res.headers['content-security-policy']).toBe(
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
  });

  it('khong lo ten khung may chu', async () => {
    const res = await request(staging.getHttpServer()).get('/api/ping').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('header co ca tren loi 404 do Nest tra', async () => {
    // Duong dan la roi xuong trang 404 mac dinh cua Express (finalhandler), trang nay tu ghi de CSP thanh
    // "default-src 'none'" va gan nosniff; nen kiem cac header chi minh dat.
    const res = await request(staging.getHttpServer()).get('/api/khong-co').expect(404);
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
    expect(res.headers['content-security-policy']).toMatch(/^default-src 'none'/);
  });

  it('HSTS chi bat tren moi truong HTTPS (staging, production)', async () => {
    const onStaging = await request(staging.getHttpServer()).get('/api/ping');
    expect(onStaging.headers['strict-transport-security']).toBe(
      'max-age=31536000; includeSubDomains',
    );
    const onLocal = await request(local.getHttpServer()).get('/api/ping');
    expect(onLocal.headers['strict-transport-security']).toBeUndefined();
    expect(onLocal.headers['x-content-type-options']).toBe('nosniff');
  });

  it('trang Swagger duoc nap script, CSS cua chinh no nhung van cam nhung khung', async () => {
    const res = await request(staging.getHttpServer()).get('/api/docs').expect(200);
    const csp = res.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
  });
});
