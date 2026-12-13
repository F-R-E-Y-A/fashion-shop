import { ApiError } from './http.js';

/**
 * Nhom loi cua mot yeu cau toi API, de man hinh chon cau bao co dinh thay vi in message tho
 * (LOG#adr-039). Moi nhom mot cach xu ly:
 * - forbidden: may chu noi khong con quyen (vd mat vai ADMIN giua chung);
 * - unknown: POST da gui nhung khong biet may chu co thuc hien chua (het gio, mat mang, 5xx);
 * - unavailable: GET khong doc duoc (5xx, mat mang), thu lai duoc.
 * Loi rieng cua feature (vd doi phien) thi feature kiem truoc roi moi goi ham nay.
 */
export type RequestErrorKind =
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'invalid'
  | 'conflict'
  | 'rejected'
  | 'unknown'
  | 'unavailable';

export type RequestTarget = 'list' | 'detail' | 'mutation';

function isAbortLike(error: unknown): boolean {
  return (
    error instanceof DOMException && (error.name === 'AbortError' || error.name === 'TimeoutError')
  );
}

export function classifyRequestError(error: unknown, target: RequestTarget): RequestErrorKind {
  if (error instanceof ApiError) {
    const status = error.body.statusCode;
    if (status === 401) return 'unauthenticated';
    if (status === 403) return 'forbidden';
    if (status === 404) return 'not-found';
    // Id sai dang UUID tra 400: voi chi tiet, nguoi dung chi can biet "khong tim thay"; list/mutation la du lieu khong hop le (BUG-087).
    if (status === 400) return target === 'detail' ? 'not-found' : 'invalid';
    if (status === 409) return 'conflict';
    if (status >= 400 && status < 500) return 'rejected';
    // 5xx sau mot POST (502/504 qua proxy) khong chung minh may chu chua ghi.
    return target === 'mutation' ? 'unknown' : 'unavailable';
  }
  return target === 'mutation' ? 'unknown' : 'unavailable';
}

/** Query chi thu lai mot lan voi loi tam thoi (5xx, mang); khong bao gio voi 4xx hay bi huy. */
export function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  if (isAbortLike(error)) return false;
  if (error instanceof ApiError && error.body.statusCode < 500) return false;
  return failureCount < 1;
}

/** Cung cau voi RateLimitedException cua may chu (ADR-128). */
export const RATE_LIMITED_MESSAGE = 'Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.';

export function isRateLimited(error: unknown): error is ApiError {
  return error instanceof ApiError && error.body.statusCode === 429;
}

/** Cau bao 429, kem thoi gian cho khi doc duoc Retry-After. */
export function rateLimitedMessage(error: unknown): string {
  const seconds = error instanceof ApiError ? error.retryAfterSeconds : null;
  if (seconds === null || seconds <= 0) return RATE_LIMITED_MESSAGE;
  const wait = seconds < 60 ? `${seconds} giây` : `${Math.ceil(seconds / 60)} phút`;
  return `Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau ${wait}.`;
}

export function requestErrorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.body.code : undefined;
}

type TransportCause = 'offline' | 'timeout' | 'unreachable';

/**
 * Loi khong mang cau tra loi cua may chu: fetch tu choi (TypeError "Failed to fetch"), yeu cau bi
 * cat (het gio, huy), hoac proxy tra 5xx khong co than JSON. Loi khac (ApiError co than, Error cua
 * feature) tra null de giu nguyen message goc.
 */
function transportCause(error: unknown): TransportCause | null {
  const bodyless =
    error instanceof ApiError && error.body.statusCode >= 500 && error.body.code === 'UNKNOWN';
  if (!(error instanceof TypeError) && !isAbortLike(error) && !bodyless) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  return error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'unreachable';
}

const CAUSE_TEXT: Record<TransportCause, string> = {
  offline: 'Thiết bị đang mất kết nối mạng.',
  timeout: 'Máy chủ phản hồi quá lâu.',
  unreachable: 'Không kết nối được tới máy chủ.',
};

/**
 * Cau bao cho khach (LOG#adr-115). May chu da tra loi thi giu nguyen message cua may chu; loi
 * duong truyen thi doi sang cau co dinh, vi trinh duyet chi dua "Failed to fetch". Nhom loi lay tu
 * classifyRequestError: mutation la "chua ro ket qua", KHONG moi khach bam lai ngay.
 */
export function requestErrorText(error: unknown, target: RequestTarget): string {
  const cause = transportCause(error);
  if (!cause) return error instanceof Error ? error.message : 'Đã có lỗi xảy ra.';
  const hint =
    classifyRequestError(error, target) === 'unknown'
      ? 'Chưa rõ thao tác đã được ghi nhận hay chưa, hãy kiểm tra lại trước khi thử lại.'
      : 'Kiểm tra kết nối rồi thử lại.';
  return `${CAUSE_TEXT[cause]} ${hint}`;
}
