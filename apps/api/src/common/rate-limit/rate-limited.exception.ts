import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Mot thong diep cho moi 429, du cham gioi han nao (ADR-128). Khong hua "vai giay": gioi han cua
 * Auth va upload tinh theo 15 phut hoac 1 gio; thoi gian cho that nam o header Retry-After.
 */
export const RATE_LIMITED_MESSAGE = 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.';

/**
 * 429 chung cua moi bo gioi han toc do. AllExceptionsFilter doi `error` thanh `code` va dat header
 * Retry-After tu `retryAfterSeconds`; than phan hoi khong chua so giay.
 */
export class RateLimitedException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      { error: 'RATE_LIMITED', message: RATE_LIMITED_MESSAGE, retryAfterSeconds },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
