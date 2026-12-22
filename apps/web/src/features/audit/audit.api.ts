import { type Page, sessionQueryKeys } from '@/core';

export interface AuditLogActor {
  id: string;
  email: string;
  fullName: string | null;
}

export interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actor: AuditLogActor | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export type AuditLogPage = Page<AuditLogItem>;

export interface AuditLogQuery {
  action: string;
  entityType: string;
  q: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  VIEW_REFUND_ACCOUNT: 'Xem TK ngân hàng hoàn tiền',
  VARIANT_PRICE_UPDATED: 'Cập nhật giá biến thể',
  ORDER_STATUS_CHANGED: 'Đổi trạng thái đơn hàng',
  ORDER_INTERNAL_NOTE_UPDATED: 'Cập nhật ghi chú nội bộ đơn',
  REFUND_COMPLETED: 'Hoàn tiền thành công',
  REFUND_FAILED: 'Hoàn tiền thất bại',
  PRODUCT_BULK_UPDATED: 'Sửa sản phẩm hàng loạt',
  PRODUCTS_CSV_IMPORTED: 'Nhập sản phẩm từ CSV',
  SHOP_SETTINGS_UPDATED: 'Cập nhật cài đặt cửa hàng',
  ADMIN_2FA_ENABLED: 'Bật xác thực 2 bước (2FA)',
  ADMIN_2FA_DISABLED: 'Tắt xác thực 2 bước (2FA)',
  ADMIN_2FA_RECOVERY_REGENERATED: 'Tạo lại mã khôi phục 2FA',
  ADMIN_2FA_RECOVERY_USED: 'Dùng mã khôi phục 2FA',
  GRANT_STAFF_ROLE: 'Cấp vai Nhân viên',
  REVOKE_STAFF_ROLE: 'Gỡ vai Nhân viên',
  LOCK_USER: 'Khóa tài khoản',
  UNLOCK_USER: 'Mở khóa tài khoản',
  SELF_DELETE_ACCOUNT: 'Khách tự xóa tài khoản',
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  REFUND: 'Hoàn tiền',
  PAYMENT: 'Thanh toán',
  ORDER: 'Đơn hàng',
  PRODUCT: 'Sản phẩm',
  PRODUCT_VARIANT: 'Biến thể sản phẩm',
  REVIEW: 'Đánh giá',
  USER: 'Tài khoản',
  SHOP_SETTINGS: 'Cài đặt cửa hàng',
};

export const auditActionLabel = (action: string): string => AUDIT_ACTION_LABELS[action] ?? action;
export const auditEntityLabel = (entityType: string): string =>
  AUDIT_ENTITY_LABELS[entityType] ?? entityType;

export const auditLogKeys = {
  all: sessionQueryKeys.adminResource('audit-logs'),
  list: (actorId: string, query: AuditLogQuery) =>
    [...auditLogKeys.all, actorId, 'list', query] as const,
};

export function auditLogApiPath(query: AuditLogQuery): string {
  const params = new URLSearchParams();
  params.set('page', String(query.page));
  params.set('pageSize', String(query.pageSize));
  if (query.action) params.set('action', query.action);
  if (query.entityType) params.set('entityType', query.entityType);
  if (query.q.trim()) params.set('q', query.q.trim());
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  return `/admin/audit-logs?${params.toString()}`;
}
