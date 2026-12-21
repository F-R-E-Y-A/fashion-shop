import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { isTransactionConflict } from '../../infra/prisma/db-errors.js';

/**
 * Hinh dang loi thong nhat cho toan bo API.
 * Giao dien web chi phai xu ly dung mot hinh dang nay, khong phai doan moi noi mot kieu.
 */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string | string[];
  /**
   * Chi tiet ky thuat ma service chu dong dua ra (vd. nguyen van loi GHN cho admin, ADR-239). Khong bao
   * gio lay tu loi noi bo khong phai HttpException.
   */
  detail?: string;
  path: string;
  timestamp: string;
}

const BUSY_RETRY_AFTER_SECONDS = 2;

/**
 * Het ket noi DB trong han cho: Prisma P2028 (khong mo duoc transaction trong maxWait) hoac pg-pool
 * het connectionTimeoutMillis cho query le. Do tai 1000 khach thay ca hai thanh 500 neu khong tach.
 */
function isPoolExhausted(exception: unknown): boolean {
  if (!(exception instanceof Error)) return false;
  return (
    ((exception as { code?: unknown }).code === 'P2028' &&
      exception.message.includes('Unable to start a transaction')) ||
    exception.message === 'timeout exceeded when trying to connect'
  );
}

/**
 * BUG-017: loi cua body-parser (Express) khong phai HttpException, nen truoc day roi xuong 500.
 * Chi anh xa cac `type` da biet, voi cau tieng Viet co dinh; loai khac van la 500 nhu cu.
 * JSON hong (SyntaxError) da duoc ExpressAdapter cua Nest doi thanh 400 tu truoc.
 */
const BODY_PARSER_ERRORS: Readonly<Record<string, { status: HttpStatus; message: string }>> = {
  'entity.too.large': {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: 'Dữ liệu gửi lên quá lớn.',
  },
  'parameters.too.many': {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    message: 'Dữ liệu gửi lên có quá nhiều trường.',
  },
  'charset.unsupported': {
    status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    message: 'Bảng mã của dữ liệu gửi lên không được hỗ trợ.',
  },
  'encoding.unsupported': {
    status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    message: 'Kiểu nén của dữ liệu gửi lên không được hỗ trợ.',
  },
  'request.aborted': {
    status: HttpStatus.BAD_REQUEST,
    message: 'Yêu cầu bị ngắt trước khi gửi xong dữ liệu.',
  },
  'request.size.invalid': {
    status: HttpStatus.BAD_REQUEST,
    message: 'Kích thước dữ liệu gửi lên không khớp với khai báo.',
  },
};

function bodyParserError(exception: unknown): { status: HttpStatus; message: string } | undefined {
  if (!(exception instanceof Error)) return undefined;
  const type = (exception as { type?: unknown }).type;
  return typeof type === 'string' && Object.hasOwn(BODY_PARSER_ERRORS, type)
    ? BODY_PARSER_ERRORS[type]
    : undefined;
}

/**
 * BUG-006: query string co the mang secret (webhook GHN `?token=`, chu ky VNPAY), nen log va truong
 * `path` chi giu phan duong dan truoc dau `?`.
 */
function pathWithoutQuery(request: Request): string {
  const url = request.originalUrl || request.url || '';
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] = 'Lỗi không xác định phía máy chủ';
    let code = HttpStatus[status] ?? 'INTERNAL_SERVER_ERROR';
    let retryAfterSeconds: number | undefined;
    let detail: string | undefined;
    const parserError = bodyParserError(exception);

    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        message = payload;
      } else if (payload && typeof payload === 'object') {
        const body = payload as Record<string, unknown>;
        message = (body.message as string | string[]) ?? exception.message;
        if (typeof body.error === 'string') {
          code = body.error.toUpperCase().replace(/\s+/g, '_');
        }
        // Chi dua len HEADER Retry-After (429/503); khong bao gio vao than phan hoi.
        if (typeof body.retryAfterSeconds === 'number') retryAfterSeconds = body.retryAfterSeconds;
        if (typeof body.detail === 'string' && body.detail) detail = body.detail;
      }
    } else if (parserError) {
      status = parserError.status;
      code = HttpStatus[status];
      message = parserError.message;
    } else if (isPoolExhausted(exception)) {
      // Het ket noi trong han cho: qua tai tam thoi, khach thu lai duoc, khong phai loi ma.
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'SERVER_BUSY';
      message = 'Hệ thống đang đông, vui lòng thử lại sau ít giây.';
      retryAfterSeconds = BUSY_RETRY_AFTER_SECONDS;
    } else if (isTransactionConflict(exception)) {
      // Deadlock/serialization ma service khong tu retry: hai thao tac ghi cung luc, khong phai loi
      // ma. Bao 409 de khach thu lai thay vi 500 (ADR-124).
      status = HttpStatus.CONFLICT;
      code = 'CONCURRENT_UPDATE';
      message = 'Dữ liệu vừa được cập nhật cùng lúc, vui lòng thử lại.';
      this.logger.warn(`Xung dot transaction: ${(exception as Error).message}`);
    } else if (exception instanceof Error) {
      // Khong tra chi tiet loi noi bo ra ngoai, chi ghi vao nhat ky may chu.
      this.logger.error(exception.message, exception.stack);
    }

    const path = pathWithoutQuery(request);
    const body: ApiErrorBody = {
      statusCode: status,
      code,
      message,
      ...(detail ? { detail } : {}),
      path,
      timestamp: new Date().toISOString(),
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(`${request.method} ${path} -> ${status}`);
    } else {
      this.logger.warn(`${request.method} ${path} -> ${status}`);
    }

    if (retryAfterSeconds !== undefined)
      response.setHeader('Retry-After', String(retryAfterSeconds));
    response.status(status).json(body);
  }
}
