import { type ArgumentsHost, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function run(exception: unknown, url = '/api/checkout/orders') {
  const json = vi.fn();
  const setHeader = vi.fn();
  const response = { status: vi.fn((_status: number) => ({ json })), setHeader };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ method: 'POST', url, originalUrl: url }),
    }),
  } as unknown as ArgumentsHost;
  const filter = new AllExceptionsFilter();
  const error = vi.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
  const warn = vi.spyOn(filter['logger'], 'warn').mockImplementation(() => undefined);
  filter.catch(exception, host);
  const logged = JSON.stringify([...error.mock.calls, ...warn.mock.calls]);
  return {
    status: response.status.mock.calls[0]![0],
    body: json.mock.calls[0]![0],
    setHeader,
    logged,
  };
}

describe('AllExceptionsFilter: khong de query string lot vao log hay phan hoi (BUG-006)', () => {
  const secretUrl = '/api/shipping/webhook/ghn?token=s3cret-webhook&vnp_SecureHash=abc123';

  it('BUG-006: loi 4xx bo phan ?query khoi truong path va dong log', () => {
    const { status, body, logged } = run(new UnauthorizedException('Sai token'), secretUrl);
    expect(status).toBe(401);
    expect(body).toMatchObject({ path: '/api/shipping/webhook/ghn' });
    expect(logged).toContain('POST /api/shipping/webhook/ghn -> 401');
    expect(`${JSON.stringify(body)}${logged}`).not.toMatch(/s3cret-webhook|abc123|\?/);
  });

  it('BUG-006: loi 5xx cung bo phan ?query', () => {
    const { status, body, logged } = run(new Error('private detail'), secretUrl);
    expect(status).toBe(500);
    expect(body).toMatchObject({ path: '/api/shipping/webhook/ghn' });
    expect(`${JSON.stringify(body)}${logged}`).not.toMatch(/s3cret-webhook|abc123/);
  });
});

describe('AllExceptionsFilter: het ket noi DB la qua tai tam thoi', () => {
  it('Prisma P2028 va pg-pool het han cho tra 503 SERVER_BUSY kem Retry-After', () => {
    const p2028 = Object.assign(
      new Error('Transaction API error: Unable to start a transaction in the given time.'),
      { code: 'P2028' },
    );
    for (const error of [p2028, new Error('timeout exceeded when trying to connect')]) {
      const { status, body, setHeader } = run(error);
      expect(status).toBe(503);
      expect(body).toMatchObject({ code: 'SERVER_BUSY' });
      expect(setHeader).toHaveBeenCalledWith('Retry-After', '2');
    }
  });

  it('loi khac van la 500 va khong lo thong diep noi bo', () => {
    const { status, body } = run(new Error('private detail'));
    expect(status).toBe(500);
    expect(body).toMatchObject({ message: 'Lỗi không xác định phía máy chủ' });
    expect(JSON.stringify(body)).not.toContain('private detail');
  });

  it('deadlock/serialization service khong tu xu ly tra 409 CONCURRENT_UPDATE, khong lo SQL', () => {
    for (const [code, originalCode] of [
      ['P2034', '40001'],
      ['P2010', '40P01'],
    ]) {
      const error = new Prisma.PrismaClientKnownRequestError('Raw query failed. private sql', {
        code: code!,
        clientVersion: '7.10.0',
        meta: { driverAdapterError: { cause: { originalCode, kind: 'TransactionWriteConflict' } } },
      });
      const { status, body } = run(error);
      expect(status).toBe(409);
      expect(body).toMatchObject({ statusCode: 409, code: 'CONCURRENT_UPDATE' });
      expect(JSON.stringify(body)).not.toContain('private sql');
    }
  });
});
