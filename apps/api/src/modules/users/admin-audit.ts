/**
 * Ma hanh dong va loai doi tuong ghi vao `audit_logs` cho thao tac quan tri tai khoan. Mot noi duy
 * nhat de truy van nhat ky sau nay (va bao cao) khong phai doan chuoi.
 */
export const AdminAuditAction = {
  LOCK_USER: 'LOCK_USER',
  UNLOCK_USER: 'UNLOCK_USER',
  GRANT_STAFF_ROLE: 'GRANT_STAFF_ROLE',
  REVOKE_STAFF_ROLE: 'REVOKE_STAFF_ROLE',
  SELF_DELETE_ACCOUNT: 'SELF_DELETE_ACCOUNT',
} as const;

export type AdminAuditAction = (typeof AdminAuditAction)[keyof typeof AdminAuditAction];

export const AUDIT_ENTITY_USER = 'USER';
