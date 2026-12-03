import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiRequest } from './http.js';
import { queryClient } from './queryClient.js';
import { isRateLimited, RATE_LIMITED_MESSAGE, rateLimitedMessage } from './request-errors.js';

const body429 = {
  statusCode: 429,
  code: 'RATE_LIMITED',
  message: RATE_LIMITED_MESSAGE,
  path: '/api/products',
  timestamp: '',
};

function reply429(retryAfter?: string) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (retryAfter !== undefined) headers.set('Retry-After', retryAfter);
  return new Response(JSON.stringify(body429), { status: 429, headers });
}

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
  }
  throw new Error('expected ApiError');
}

describe('429 tren web (ADR-128)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('doc Retry-After vao ApiError va bao thoi gian cho', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply429('42')));
    const error = await caught(apiRequest('/products'));

    expect(isRateLimited(error)).toBe(true);
    expect(error.retryAfterSeconds).toBe(42);
    expect(rateLimitedMessage(error)).toBe(
      'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 42 giây.',
    );
  });

  it('cho tinh bang phut thi lam tron len phut', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply429('600')));
    const error = await caught(apiRequest('/auth/login', { method: 'POST', body: {} }));
    expect(rateLimitedMessage(error)).toBe(
      'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau 10 phút.',
    );
  });

  it('khong doc duoc Retry-After (thieu header hoac CORS chan) thi dung cau chung', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply429()));
    const error = await caught(apiRequest('/products'));
    expect(error.retryAfterSeconds).toBeNull();
    expect(rateLimitedMessage(error)).toBe(RATE_LIMITED_MESSAGE);
  });

  it('query khong thu lai 429 nhung van thu lai mot lan voi loi 5xx', () => {
    const retry = queryClient.getDefaultOptions().queries?.retry;
    if (typeof retry !== 'function') throw new Error('retry phai la ham');
    const limited = new ApiError(body429, 5);
    const down = new ApiError({ ...body429, statusCode: 503, code: 'SERVER_BUSY' });

    expect(retry(0, limited)).toBe(false);
    expect(retry(0, down)).toBe(true);
    expect(retry(1, down)).toBe(false);
  });
});
