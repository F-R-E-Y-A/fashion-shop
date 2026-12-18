import { Controller, HttpCode, type INestApplication, Module, Post } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { configureApp } from '../../app.setup.js';

@Controller('echo')
class EchoController {
  @Post()
  @HttpCode(204)
  echo(): void {}
}

@Module({
  imports: [
    ConfigModule.forRoot({
      ignoreEnvFile: true,
      load: [() => ({ CORS_ORIGINS: '', TRUST_PROXY_HOPS: 0 })],
    }),
  ],
  controllers: [EchoController],
})
class EchoModule {}

describe('Loi doc body cua Express di qua AllExceptionsFilter dung ma (BUG-017)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [EchoModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = () => request(app.getHttpServer()).post('/api/echo');

  it('body hop le van qua', async () => {
    await post().send({ ok: true }).expect(204);
  });

  it('BUG-017: body JSON vuot 100kb tra 413, khong phai 500', async () => {
    const res = await post().send({ x: 'a'.repeat(150_000) });
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ statusCode: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('BUG-017: bang ma khong ho tro tra 415', async () => {
    const res = await post().set('Content-Type', 'application/json; charset=latin1').send('{}');
    expect(res.status).toBe(415);
    expect(res.body).toMatchObject({ statusCode: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('BUG-017: kieu nen khong ho tro tra 415', async () => {
    const res = await post()
      .set('Content-Type', 'application/json')
      .set('Content-Encoding', 'compress')
      .send('{}');
    expect(res.status).toBe(415);
    expect(res.body).toMatchObject({ statusCode: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('JSON hong van la 400 nhu truoc', async () => {
    const res = await post().set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });
  });
});
