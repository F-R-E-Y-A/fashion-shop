/**
 * MOT cho duy nhat goi ra may chu. Khong feature nao duoc tu goi fetch.
 *
 * Ban 0.2 viet tay cho gon. Khi dac ta API on dinh se thay bang thu vien goi sinh tu
 * /api/docs-json, luc do kieu du lieu khop may chu tu dong (docs/TECH_DEBT.md muc ND-02).
 */
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api';

/** Stream nay chi chua revision cong khai, khong gui access token tren URL. */
export function openEventStream(path: string): EventSource {
  return new EventSource(`${BASE_URL}${path}`);
}

/** Hinh dang loi thong nhat, khop AllExceptionsFilter ben may chu. */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string | string[];
  /** Chi tiet ky thuat may chu chu dong dua ra (vd. nguyen van loi GHN cho admin, ADR-239). */
  detail?: string;
  path: string;
  timestamp: string;
}

export class ApiError extends Error {
  constructor(
    readonly body: ApiErrorBody,
    /** Giay cho tu header Retry-After cua 429 (ADR-128); null khi khong co hoac khong doc duoc. */
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(Array.isArray(body.message) ? body.message.join(', ') : body.message);
    this.name = 'ApiError';
  }
}

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  accessToken?: string;
  credentials?: RequestCredentials;
  /** Huy yeu cau dang bay, vd goi y tim kiem khi khach go tiep. */
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** Thay han cho mac dinh (READ_TIMEOUT_MS / WRITE_TIMEOUT_MS) cho rieng yeu cau nay. */
  timeoutMs?: number;
}

/**
 * Han cho mac dinh cua moi yeu cau, tinh tu luc gui toi luc doc xong than (LOG#adr-115).
 * - Doc (GET) 45 giay: queryClient thu lai mot lan, nen khach cho toi da khoang 91 giay truoc khi
 *   thay loi, du de may chu staging dang ngu thuc day (khoang mot phut).
 * - Ghi 75 giay: dai hon viec lau nhat phia may chu (giao dich kiem ke 60 giay, cho MoMo 35 giay),
 *   de trinh duyet khong bao "chua ro ket qua" khi may chu con dang lam.
 * Man nao dat han ngan hon cho thao tac cua minh (15 giay o quan tri) thi han do no truoc.
 */
export const READ_TIMEOUT_MS = 45_000;
export const WRITE_TIMEOUT_MS = 75_000;

type AuthenticatedRequester = <T>(
  path: string,
  options?: Omit<ApiRequestOptions, 'accessToken'>,
) => Promise<T>;

let accessTokenGetter: (() => string | null) | null = null;
let authenticatedRequester: AuthenticatedRequester | null = null;

export function setAccessTokenGetter(getter: (() => string | null) | null): void {
  accessTokenGetter = getter;
}

export function setAuthenticatedRequester(requester: AuthenticatedRequester | null): void {
  authenticatedRequester = requester;
}

export function hasAccessToken(): boolean {
  return Boolean(accessTokenGetter?.());
}

/**
 * Goi API cho endpoint chap nhan ca khach vang lai lan tai khoan (OptionalAuthGuard, vd gio hang):
 * khi da dang nhap se di qua AuthProvider.authenticatedRequest de 401 het han JWT sau 15 phut
 * tu dong refresh single-flight va thu lai (BUG-007); khi chua dang nhap thi gui apiRequest thuong.
 */
export function apiOptionalAuthRequest<T>(
  path: string,
  options: Omit<ApiRequestOptions, 'accessToken'> = {},
): Promise<T> {
  if (hasAccessToken() && authenticatedRequester) {
    return authenticatedRequester<T>(path, options);
  }
  return apiRequest<T>(path, options);
}

/**
 * Gop tin hieu huy cua noi goi voi dong ho het gio. Noi goi huy thi giu nguyen ly do cua noi goi;
 * het gio thi huy bang DOMException ten TimeoutError (request-errors.ts nhan ra ten nay).
 */
function withDeadline(outer: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  const forward = () => controller.abort(outer?.reason);
  if (outer?.aborted) forward();
  else outer?.addEventListener('abort', forward, { once: true });
  const timer = setTimeout(
    () => controller.abort(new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError')),
    timeoutMs,
  );
  return {
    signal: controller.signal,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', forward);
    },
  };
}

async function requestResponse(path: string, options: ApiRequestOptions): Promise<Response> {
  const token = options.accessToken ?? accessTokenGetter?.();
  const method = options.method ?? 'GET';
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    credentials: options.credentials,
    signal: options.signal,
    headers: {
      Accept: 'application/json',
      ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => {
      options.signal?.throwIfAborted();
      return null;
    });
    throw new ApiError(apiErrorBodyFrom(body, response.status, path), retryAfterFrom(response));
  }

  return response;
}

/**
 * Than loi tu JSON (BUG-022): kiem tung truong `{ statusCode, code, message }` thay vi ep kieu.
 * Khong co `message` chuoi (hay mang chuoi) thi dung loi theo ma HTTP voi `code: UNKNOWN`, nhu
 * than khong phai JSON. Co `message` thi giu; `statusCode` khong phai so nguyen thi lay ma HTTP,
 * `code` khong phai chuoi thi `UNKNOWN`; thieu path/timestamp thi bu. Trang 502 JSON cua nginx
 * `{ statusCode: 502, code: 'BAD_GATEWAY', ... }` giu nguyen.
 */
function apiErrorBodyFrom(value: unknown, status: number, path: string): ApiErrorBody {
  const body =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const { statusCode, code, message } = body;
  const validMessage =
    typeof message === 'string' ||
    (Array.isArray(message) && message.every((item) => typeof item === 'string'));
  const timestamp = new Date().toISOString();
  if (!validMessage) {
    return {
      statusCode: status,
      code: 'UNKNOWN',
      message: `May chu tra ve ma ${status}`,
      path,
      timestamp,
    };
  }
  return {
    ...body,
    statusCode:
      typeof statusCode === 'number' && Number.isInteger(statusCode) ? statusCode : status,
    code: typeof code === 'string' ? code : 'UNKNOWN',
    message,
    path: typeof body.path === 'string' ? body.path : path,
    timestamp: typeof body.timestamp === 'string' ? body.timestamp : timestamp,
  };
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const deadline = withDeadline(
    options.signal,
    options.timeoutMs ??
      (options.method === undefined || options.method === 'GET'
        ? READ_TIMEOUT_MS
        : WRITE_TIMEOUT_MS),
  );
  // Dong ho chi duoc go sau khi doc xong than: than treo cung phai bi cat.
  try {
    const response = await requestResponse(path, { ...options, signal: deadline.signal });
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    deadline.signal.throwIfAborted();
    throw error;
  } finally {
    deadline.dispose();
  }
}

export interface ApiBlobResult {
  blob: Blob;
  filename: string | null;
}

function filenameFromDisposition(response: Response): string | null {
  const headers = response.headers as Headers | undefined;
  const header = headers?.get('Content-Disposition');
  if (!header) return null;
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const asciiMatch = header.match(/filename="?([^";]+)"?/i);
  return asciiMatch?.[1]?.trim() || null;
}

export async function apiBlob(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiBlobResult> {
  const deadline = withDeadline(options.signal, options.timeoutMs ?? WRITE_TIMEOUT_MS);
  try {
    const response = await requestResponse(path, {
      ...options,
      signal: deadline.signal,
      headers: {
        Accept: 'text/csv, application/octet-stream, */*',
        ...options.headers,
      },
    });
    const blob = await response.blob();
    return { blob, filename: filenameFromDisposition(response) };
  } catch (error) {
    deadline.signal.throwIfAborted();
    throw error;
  } finally {
    deadline.dispose();
  }
}

export async function apiStream(
  path: string,
  options: ApiRequestOptions,
  consume: (body: ReadableStream<Uint8Array>) => Promise<void>,
): Promise<void> {
  const response = await requestResponse(path, {
    ...options,
    credentials: 'omit',
    headers: { ...options.headers, Accept: 'text/event-stream' },
  });
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) {
    await response.body?.cancel();
    throw new Error('Máy chủ không trả về luồng SSE.');
  }
  await consume(response.body);
}

function retryAfterFrom(response: Response): number | null {
  // Response gia trong mot so bai test khong co headers: coi nhu khong doc duoc.
  const headers = response.headers as Headers | undefined;
  const value = headers?.get('Retry-After')?.trim();
  return value && /^\d+$/u.test(value) ? Number(value) : null;
}

/** Tuy chon rieng cua GET: huy yeu cau dang bay va header phu (vd x-guest-token cua gio hang). */
export interface ApiGetOptions {
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export async function apiGet<T>(
  path: string,
  params?: QueryParams,
  options: ApiGetOptions = {},
): Promise<T> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const search = query.toString();
  return apiRequest<T>(search ? `${path}?${search}` : path, options);
}

export const apiPost = <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
  apiRequest<T>(path, { method: 'POST', body, headers });

export const apiPatch = <T>(path: string, body?: unknown, headers?: Record<string, string>) =>
  apiRequest<T>(path, { method: 'PATCH', body, headers });

export const apiDel = <T>(path: string, headers?: Record<string, string>) =>
  apiRequest<T>(path, { method: 'DELETE', headers });

/**
 * Gui form multipart toi kho anh ngoai (Cloudinary) bang phieu may chu da ky. KHONG gan access
 * token: token cua cua hang khong bao gio roi khoi may chu cua hang. Loi tra Error thuong, vi than
 * loi cua kho ngoai khong theo hinh dang ApiErrorBody.
 */
export async function postExternalForm<T>(
  url: string,
  form: FormData,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(url, { method: 'POST', body: form, signal });
  if (!response.ok) throw new Error(`Kho ảnh từ chối tệp (mã ${response.status}).`);
  return (await response.json()) as T;
}

/** Hinh dang tra ve cua moi duong dan liet ke, khop Page<T> ben may chu. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
