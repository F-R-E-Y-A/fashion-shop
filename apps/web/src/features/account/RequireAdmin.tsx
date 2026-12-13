import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { Loading } from '@/ui';

import { AdminForbidden } from './admin/AdminForbidden.js';
import styles from './admin/AdminGate.module.css';
import { ADMIN_ROLE, STAFF_ROLE } from './admin/user-labels.js';
import { useAuth } from './AuthProvider.js';

const DEFAULT_PORTAL_ROLES: readonly string[] = [ADMIN_ROLE, STAFF_ROLE];

/**
 * Cong cua moi trang /admin, dat NGOAI AdminLayout (mac dinh cho phep ADMIN va STAFF) va dat
 * trong AdminLayout voi `allowedRoles={['ADMIN']} inline` cho cac man hinh chi danh cho ADMIN
 * (hoan tien, tra hang, cai dat, nguoi dung, nhat ky). Day chi la UX; quyen that do RequireRoles
 * o may chu ep.
 */
export function RequireAdmin({
  allowedRoles = DEFAULT_PORTAL_ROLES,
  inline = false,
}: {
  allowedRoles?: readonly string[];
  inline?: boolean;
} = {}) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className={styles.gate}>
        <Loading label="Đang kiểm tra quyền truy cập…" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search + location.hash }}
      />
    );
  }
  const hasAllowedRole = user?.roles.some((role) => allowedRoles.includes(role)) ?? false;
  if (!hasAllowedRole) {
    if (inline) {
      return (
        <AdminForbidden
          message="Chức năng này chỉ dành cho Quản trị viên (ADMIN). Tài khoản Nhân viên không có quyền truy cập."
          backTo="/admin"
          backLabel="Về tổng quan quản trị"
        />
      );
    }
    return <AdminForbidden standalone />;
  }
  return <Outlet />;
}
