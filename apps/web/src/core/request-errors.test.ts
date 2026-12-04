import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './http.js';
import { classifyRequestError, requestErrorText } from './request-errors.js';

function apiError(statusCode: number, code: string, message: string) {
  return new ApiError({ statusCode, code, message, path: '/x', timestamp: '2026-11-21T00:00:00Z' });
}

const READ_HINT = 'Kiểm tra kết nối rồi thử lại.';
const UNKNOWN_HINT =
  'Chưa rõ thao tác đã được ghi nhận hay chưa, hãy kiểm tra lại trước khi thử lại.';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('requestErrorText: câu báo cho lỗi đường truyền (ADR-115)', () => {
  it('fetch từ chối khi đọc: báo không kết nối được và mời thử lại, không in "Failed to fetch"', () => {
    const text = requestErrorText(new TypeError('Failed to fetch'), 'list');
    expect(text).toBe(`Không kết nối được tới máy chủ. ${READ_HINT}`);
  });

  it('hết giờ khi đọc: báo máy chủ phản hồi quá lâu', () => {
    const timeout = new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError');
    expect(requestErrorText(timeout, 'detail')).toBe(`Máy chủ phản hồi quá lâu. ${READ_HINT}`);
  });

  it('lỗi đường truyền sau một thao tác ghi: nói rõ chưa biết kết quả, không mời bấm lại ngay', () => {
    const timeout = new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError');
    expect(requestErrorText(timeout, 'mutation')).toBe(`Máy chủ phản hồi quá lâu. ${UNKNOWN_HINT}`);
    expect(requestErrorText(new TypeError('Failed to fetch'), 'mutation')).toBe(
      `Không kết nối được tới máy chủ. ${UNKNOWN_HINT}`,
    );
  });

  it('trình duyệt báo đang mất mạng: câu báo nói mất kết nối mạng', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(requestErrorText(new TypeError('Failed to fetch'), 'list')).toBe(
      `Thiết bị đang mất kết nối mạng. ${READ_HINT}`,
    );
  });

  it('proxy trả 5xx không có thân JSON: coi như không kết nối được', () => {
    const gateway = apiError(502, 'UNKNOWN', 'May chu tra ve ma 502');
    expect(requestErrorText(gateway, 'list')).toBe(`Không kết nối được tới máy chủ. ${READ_HINT}`);
    expect(requestErrorText(gateway, 'mutation')).toBe(
      `Không kết nối được tới máy chủ. ${UNKNOWN_HINT}`,
    );
  });

  it('máy chủ đã trả lời thì giữ nguyên câu của máy chủ', () => {
    const conflict = apiError(409, 'PENDING_ORDER_EXISTS', 'Đang có đơn chờ thanh toán');
    expect(requestErrorText(conflict, 'mutation')).toBe('Đang có đơn chờ thanh toán');
    const failure = apiError(503, 'GATEWAY_UNAVAILABLE', 'Cổng thanh toán tạm ngưng');
    expect(requestErrorText(failure, 'mutation')).toBe('Cổng thanh toán tạm ngưng');
  });

  it('lỗi do chính ứng dụng ném ra thì giữ nguyên câu, giá trị lạ thì dùng câu chung', () => {
    expect(requestErrorText(new Error('Yêu cầu này cần đăng nhập'), 'detail')).toBe(
      'Yêu cầu này cần đăng nhập',
    );
    expect(requestErrorText('lạ', 'detail')).toBe('Đã có lỗi xảy ra.');
  });

  it('BUG-087 classifyRequestError map HTTP 400 thanh invalid cho mutation va list, giu not-found cho detail', () => {
    const bad = apiError(400, 'VALIDATION_ERROR', 'Du lieu khong hop le');
    expect(classifyRequestError(bad, 'mutation')).toBe('invalid');
    expect(classifyRequestError(bad, 'list')).toBe('invalid');
    expect(classifyRequestError(bad, 'detail')).toBe('not-found');
  });
});
