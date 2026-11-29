import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiRequest, READ_TIMEOUT_MS, WRITE_TIMEOUT_MS } from './http.js';

/** fetch gia treo mai, chi tu choi khi tin hieu bi huy: dung cach trinh duyet that xu ly `signal`. */
function hangingFetch() {
  return vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init.signal!;
        if (signal.aborted) {
          reject(signal.reason as Error);
          return;
        }
        signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
      }),
  );
}

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status < 400, status, json: async () => body } as Response;
}

/** Theo doi ket qua ma khong de promise bi tu choi troi noi giua cac lan tua dong ho. */
function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; error?: unknown; value?: T } = { settled: false };
  void promise.then(
    (value) => Object.assign(state, { settled: true, value }),
    (error: unknown) => Object.assign(state, { settled: true, error }),
  );
  return state;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('apiRequest: hạn chờ mặc định (ADR-115)', () => {
  it('yêu cầu đọc treo thì bị cắt bằng TimeoutError đúng lúc hết hạn đọc, không sớm hơn', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const result = track(apiRequest('/products'));

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);
    expect(result.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(result.error).toBeInstanceOf(DOMException);
    expect((result.error as DOMException).name).toBe('TimeoutError');
  });

  it('yêu cầu ghi được chờ lâu hơn yêu cầu đọc', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const result = track(apiRequest('/cart/items', { method: 'POST', body: { quantity: 1 } }));

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS);
    expect(result.settled).toBe(false);

    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT_MS - READ_TIMEOUT_MS);
    expect((result.error as DOMException).name).toBe('TimeoutError');
  });

  it('timeoutMs của nơi gọi thay cho hạn mặc định', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const result = track(apiRequest('/products', { timeoutMs: 2_000 }));

    await vi.advanceTimersByTimeAsync(1_999);
    expect(result.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((result.error as DOMException).name).toBe('TimeoutError');
  });

  it('nơi gọi huỷ thì lỗi mang đúng lý do của nơi gọi, không bị đổi thành hết giờ', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const controller = new AbortController();
    const reason = new DOMException('Khach go tiep', 'AbortError');
    const result = track(apiRequest('/search', { signal: controller.signal }));

    controller.abort(reason);
    await vi.advanceTimersByTimeAsync(0);
    expect(result.error).toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('tín hiệu đã huỷ từ trước thì yêu cầu dừng ngay với lý do đó', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const controller = new AbortController();
    const reason = new DOMException('Da roi trang', 'AbortError');
    controller.abort(reason);
    const result = track(apiRequest('/products', { signal: controller.signal }));

    await vi.advanceTimersByTimeAsync(0);
    expect(result.error).toBe(reason);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('thân phản hồi treo cũng bị cắt khi hết hạn', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const signal = init.signal!;
        return {
          ok: true,
          status: 200,
          json: () =>
            new Promise((_resolve, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason as Error), {
                once: true,
              });
            }),
        } as Response;
      }),
    );
    const result = track(apiRequest('/products'));

    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS - 1);
    expect(result.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect((result.error as DOMException).name).toBe('TimeoutError');
  });

  it('trả lời kịp thì gỡ đồng hồ, kể cả khi máy chủ trả lỗi', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(
        jsonResponse(409, {
          statusCode: 409,
          code: 'PENDING_ORDER_EXISTS',
          message: 'Đang có đơn chờ thanh toán',
          path: '/checkout/orders',
          timestamp: '2026-11-21T00:00:00.000Z',
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/products')).resolves.toEqual({ ok: true });
    expect(vi.getTimerCount()).toBe(0);

    const failure = await apiRequest('/checkout/orders', { method: 'POST', body: {} }).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).message).toBe('Đang có đơn chờ thanh toán');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('huỷ từ nơi gọi sau khi yêu cầu đã xong không còn tác dụng lên yêu cầu khác', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await apiRequest('/products', { signal: controller.signal });
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal!;
    controller.abort();

    expect(signal.aborted).toBe(false);
  });
});
