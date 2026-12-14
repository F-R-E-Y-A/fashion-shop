import { ApiError, classifyRequestError, sessionQueryKeys } from '@/core';

/** Hinh dang GET /api/admin/cod-reconciliations (Swagger `admin-shipping`, viec 146). */
export type CodStatus = 'PENDING' | 'AWAITING_TRANSFER' | 'MATCHED' | 'MISMATCH' | 'RESOLVED';
export type CodIssue = 'AMOUNT_DIFF' | 'COLLECTED_NOT_RECORDED' | 'RECORDED_NOT_COLLECTED';

export interface CodReconciliationRow {
  orderId: string;
  orderCode: string;
  trackingNumber: string;
  expectedAmount: string;
  carrierCodAmount: string;
  carrierFailedAmount: string;
  carrierCollected: boolean;
  carrierCollectedAt: string | null;
  carrierTransferred: boolean;
  carrierTransferredAt: string | null;
  status: CodStatus;
  issue: CodIssue | null;
  checkedAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface CodReconciliationPage {
  items: CodReconciliationRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: Record<CodStatus, number>;
}

export const COD_TABS: readonly { key: CodStatus | 'ALL'; label: string }[] = [
  { key: 'MISMATCH', label: 'Đang lệch' },
  { key: 'AWAITING_TRANSFER', label: 'Chờ GHN chuyển tiền' },
  { key: 'PENDING', label: 'Chờ thu' },
  { key: 'RESOLVED', label: 'Đã xử lý' },
  { key: 'MATCHED', label: 'Đã khớp' },
  { key: 'ALL', label: 'Tất cả' },
];

export const COD_STATUS_LABEL: Record<CodStatus, string> = {
  PENDING: 'Chờ thu',
  AWAITING_TRANSFER: 'Chờ GHN chuyển tiền',
  MATCHED: 'Đã khớp',
  MISMATCH: 'Đang lệch',
  RESOLVED: 'Đã xử lý',
};

export const COD_ISSUE_LABEL: Record<CodIssue, string> = {
  AMOUNT_DIFF: 'Số tiền thu hộ trên GHN khác số shop cần thu',
  COLLECTED_NOT_RECORDED: 'GHN đã thu nhưng shop chưa ghi nhận',
  RECORDED_NOT_COLLECTED: 'Shop ghi đã thu quá thời gian chờ, GHN vẫn chưa thu',
};

export const codKeys = {
  all: (actorId: string) => [...sessionQueryKeys.adminResource('cod'), actorId] as const,
  list: (actorId: string, tab: string, page: number) =>
    [...codKeys.all(actorId), 'list', tab, page] as const,
};

export function codListPath(tab: CodStatus | 'ALL', page: number) {
  const params = new URLSearchParams();
  if (tab !== 'ALL') params.set('status', tab);
  params.set('page', String(page));
  params.set('pageSize', '20');
  return `/admin/cod-reconciliations?${params.toString()}`;
}

export function codErrorText(error: unknown): string {
  const kind = classifyRequestError(error, 'mutation');
  if (kind === 'forbidden') return 'Tài khoản của bạn không còn quyền quản trị.';
  if (kind === 'unauthenticated') return 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.';
  if (error instanceof ApiError && error.message) return error.message;
  return 'Không thực hiện được. Kiểm tra kết nối rồi thử lại.';
}
