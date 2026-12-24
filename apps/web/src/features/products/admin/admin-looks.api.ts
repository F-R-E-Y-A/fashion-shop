import { ApiError, classifyRequestError, rateLimitedMessage, sessionQueryKeys } from '@/core';

import type { AttributeSource } from './admin-catalog.api.js';

/** Bo phoi quan tri (ADR-217). Hinh dang HTTP that o Swagger nhom `admin-looks`. */
export type LookAudience = 'nam' | 'nu' | 'unisex';

export interface AdminLookItem {
  productId: string;
  productSlug: string;
  productName: string;
  styleNumber: number | null;
  /** Anh dau cua mau goi y neu co, khong thi anh dau cua san pham. */
  imageUrl: string | null;
  colorCode: string | null;
  sortOrder: number;
  /** San pham dang hien tren cua hang; co mon false thi bo khong hien cong khai. */
  productVisible: boolean;
}

export interface AdminLook {
  id: string;
  slug: string;
  title: string;
  note: string | null;
  audience: LookAudience | null;
  occasion: { code: string; name: string } | null;
  coverImageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  /** RULE: script ghep theo luat; ADMIN: quan tri da tao hoac sua. */
  source: AttributeSource;
  publiclyVisible: boolean;
  items: AdminLookItem[];
  createdAt: string;
  /** Token CAS gui lai qua `expectedUpdatedAt`. */
  updatedAt: string;
}

export interface AdminLookPage {
  items: AdminLook[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface LookItemPayload {
  productId: string;
  /** null: khong chon mau goi y. */
  colorCode: string | null;
}

export interface CreateLookPayload {
  title: string;
  /** Khong gui thi may chu sinh tu ten (them -2, -3 neu trung); khong doi duoc sau khi tao. */
  slug?: string;
  note: string | null;
  audience: LookAudience | null;
  occasionCode: string | null;
  coverImageUrl: string | null;
  /** Khong gui thi may chu xep cuoi danh sach. */
  sortOrder?: number;
  isActive: boolean;
  items: LookItemPayload[];
}

/** Gui `items` la thay ca danh sach mon theo thu tu moi. Moi lan sua deu chuyen bo sang ADMIN. */
export type UpdateLookPayload = Partial<Omit<CreateLookPayload, 'slug'>> & {
  expectedUpdatedAt?: string;
};

export type LookStatusFilter = 'all' | 'active' | 'inactive';

export const LOOK_MIN_ITEMS = 2;
export const LOOK_MAX_ITEMS = 6;
export const LOOK_TITLE_MAX = 120;
export const LOOK_SLUG_MAX = 80;
export const LOOK_NOTE_MAX = 1000;
export const LOOK_COVER_URL_MAX = 500;
export const LOOK_SORT_MAX = 9999;
/** Trang danh sach lay toi da so dong may chu cho phep: so bo phoi it, loc doi tuong/dip lam o trinh duyet. */
export const LOOK_LIST_PAGE_SIZE = 60;
export const LOOK_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Cung luat voi CreateLookDto.coverImageUrl: URL http(s) hoac duong dan goc bat dau bang "/". */
export const LOOK_COVER_URL_PATTERN = /^(?:https?:\/\/[^\s/]+(?:\/\S*)?|\/(?!\/)\S*)$/u;

export const LOOK_AUDIENCE_OPTIONS: readonly { value: LookAudience; label: string }[] = [
  { value: 'nu', label: 'Nữ' },
  { value: 'nam', label: 'Nam' },
  { value: 'unisex', label: 'Unisex' },
];

export function lookAudienceLabel(audience: LookAudience | null): string {
  return LOOK_AUDIENCE_OPTIONS.find((option) => option.value === audience)?.label ?? 'Chưa gắn';
}

export function lookSourceLabel(source: AttributeSource): string {
  return source === 'RULE' ? 'Tự động' : source === 'ADMIN' ? 'Quản trị' : 'Nguồn crawl';
}

/** Anh bia hien tren cua hang: anh quan tri dat, khong thi anh mon dau. */
export function lookCoverUrl(look: Pick<AdminLook, 'coverImageUrl' | 'items'>): string | null {
  return look.coverImageUrl ?? look.items[0]?.imageUrl ?? null;
}

export const adminLooksKeys = {
  all: (actorId: string) => [...sessionQueryKeys.adminResource('looks'), actorId] as const,
  lists: (actorId: string) => [...adminLooksKeys.all(actorId), 'list'] as const,
  list: (actorId: string, status: LookStatusFilter, page: number) =>
    [...adminLooksKeys.all(actorId), 'list', status, page] as const,
  detail: (actorId: string, id: string) => [...adminLooksKeys.all(actorId), 'detail', id] as const,
  productSearch: (actorId: string, q: string) =>
    [...adminLooksKeys.all(actorId), 'product-search', q] as const,
  productColors: (actorId: string, productId: string) =>
    [...adminLooksKeys.all(actorId), 'product-colors', productId] as const,
};

export function adminLooksListPath(status: LookStatusFilter, page: number): string {
  const params = new URLSearchParams({ pageSize: String(LOOK_LIST_PAGE_SIZE) });
  if (status !== 'all') params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return `/admin/looks?${params}`;
}

/** Cau bao cho loi doc danh sach/chi tiet bo phoi. */
export function lookReadErrorText(error: unknown, target: 'list' | 'detail'): string {
  switch (classifyRequestError(error, target)) {
    case 'unauthenticated':
      return 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.';
    case 'not-found':
      return 'Không tìm thấy bộ phối này.';
    case 'forbidden':
      return 'Tài khoản của bạn không còn quyền quản trị.';
    default:
      return 'Không tải được bộ phối. Kiểm tra kết nối rồi thử lại.';
  }
}

function serverMessage(error: ApiError): string {
  const { message } = error.body;
  if (Array.isArray(message)) {
    return message.filter((item) => typeof item === 'string' && item.trim()).join('. ');
  }
  return typeof message === 'string' ? message.trim() : '';
}

export type LookMutationProblem =
  | { kind: 'conflict'; text: string }
  | { kind: 'slug-taken'; text: string }
  | { kind: 'not-found'; text: string }
  | { kind: 'rejected'; text: string }
  | { kind: 'unknown'; text: string };

/**
 * Nhom loi khi tao/sua/go bo phoi, cung cach cac trang quan tri khac (ADR-039): 409 tach slug trung
 * va ban cu; 422 giu cau may chu vi no noi ro mon/mau/dip nao sai; 5xx hay mat mang la chua ro ket qua.
 */
export function lookMutationProblem(error: unknown): LookMutationProblem {
  if (error instanceof ApiError) {
    const code = error.body.code;
    if (code === 'LOOK_SLUG_TAKEN') {
      return {
        kind: 'slug-taken',
        text: 'Đường dẫn này đã có bộ phối khác dùng. Hãy đặt tên khác.',
      };
    }
    if (code === 'LOOK_CONFLICT' || error.body.statusCode === 409) {
      return {
        kind: 'conflict',
        text: 'Bộ phối vừa được sửa ở nơi khác. Tải lại bản mới nhất rồi sửa tiếp.',
      };
    }
    if (error.body.statusCode === 404) {
      return { kind: 'not-found', text: 'Bộ phối không còn tồn tại.' };
    }
    if (error.body.statusCode === 429) {
      return { kind: 'rejected', text: rateLimitedMessage(error) };
    }
    if (code === 'LOOK_PRODUCT_NOT_FOUND') {
      return {
        kind: 'rejected',
        text: 'Có món không còn trong catalog. Bỏ món đó rồi lưu lại.',
      };
    }
    if (code === 'LOOK_COLOR_NOT_FOUND') {
      return {
        kind: 'rejected',
        text: 'Có màu gợi ý không còn thuộc món đã chọn. Chọn lại màu rồi lưu.',
      };
    }
    if (code === 'OCCASION_NOT_FOUND') {
      return { kind: 'rejected', text: 'Dịp mặc đã chọn không còn bật. Chọn dịp khác.' };
    }
    if (error.body.statusCode >= 400 && error.body.statusCode < 500) {
      return {
        kind: 'rejected',
        text: serverMessage(error) || 'Dữ liệu bộ phối không hợp lệ. Kiểm tra lại các ô.',
      };
    }
  }
  return {
    kind: 'unknown',
    text: 'Chưa rõ máy chủ đã ghi nhận hay chưa. Tải lại danh sách để kiểm tra trước khi thử lại.',
  };
}
