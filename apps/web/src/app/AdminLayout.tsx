import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { STORE_NAME, STORE_TAGLINE } from '@/core';
import { useAuth } from '@/features/account';
import { NotificationBell } from '@/features/notifications';
import { AdminIcon } from '@/ui';

import styles from './AdminLayout.module.css';
import { AdminBrand, AdminDrawer, AdminNavigation } from './AdminNavigation.js';

const ADMIN_THEME_KEY = 'freya_admin_theme';

function readSoftTheme(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(ADMIN_THEME_KEY) === 'soft';
  } catch {
    return false;
  }
}

/** RequireAdmin bọc ngoài layout; giữ toàn bộ kiểm quyền và request trong feature hiện có. */
export function AdminLayout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [softTheme, setSoftTheme] = useState(readSoftTheme);
  const [loggingOut, setLoggingOut] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const handleLogout = useCallback(() => {
    if (loggingOut || typeof logout !== 'function') return;
    setLoggingOut(true);
    void Promise.resolve(logout())
      .catch(() => {
        // Loi mang khi dang xuat da duoc AuthProvider xu ly bang co pending-logout.
      })
      .finally(() => {
        setLoggingOut(false);
      });
  }, [loggingOut, logout]);
  const toggleTheme = () => {
    setSoftTheme((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(ADMIN_THEME_KEY, next ? 'soft' : 'default');
      } catch {
        // Bo qua khi trinh duyet chan luu tru cuc bo.
      }
      return next;
    });
  };
  const isAdmin = user?.roles.includes('ADMIN') ?? false;
  const section = pathname.startsWith('/admin/reports')
    ? 'Báo cáo'
    : pathname.startsWith('/admin/inventory')
      ? 'Tồn kho'
      : pathname.startsWith('/admin/categories')
        ? 'Danh mục'
        : pathname.startsWith('/admin/users')
          ? 'Người dùng'
          : pathname.startsWith('/admin/orders')
            ? 'Đơn hàng'
            : pathname.startsWith('/admin/products')
              ? 'Sản phẩm'
              : pathname.startsWith('/admin/looks')
                ? 'Bộ phối'
                : pathname.startsWith('/admin/promotions')
                  ? 'Khuyến mãi'
                  : pathname.startsWith('/admin/vouchers')
                    ? 'Mã giảm giá'
                    : pathname.startsWith('/admin/reviews')
                      ? 'Đánh giá'
                      : pathname.startsWith('/admin/returns')
                        ? 'Trả hàng'
                        : pathname.startsWith('/admin/refunds')
                          ? 'Hoàn tiền'
                          : pathname.startsWith('/admin/audit-logs')
                            ? 'Nhật ký'
                            : pathname.startsWith('/admin/security')
                              ? 'Bảo mật 2FA'
                              : pathname.startsWith('/admin/settings')
                                ? 'Cài đặt'
                                : pathname.startsWith('/admin/notifications')
                                  ? 'Thông báo'
                                  : pathname === '/admin/size-charts'
                                    ? 'Bảng cỡ'
                                    : pathname.startsWith('/admin/cod-reconciliation')
                                      ? 'Đối soát COD'
                                      : 'Tổng quan';
  useEffect(() => {
    window.addEventListener('popstate', closeMenu);
    return () => window.removeEventListener('popstate', closeMenu);
  }, [closeMenu]);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(max-width: 720px)');
    const onChange = () => {
      if (!media.matches) closeMenu();
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [closeMenu]);
  return (
    <div className={styles.shell} data-theme={softTheme ? 'soft' : 'default'}>
      <a className={styles.skipLink} href="#admin-content">
        Bỏ qua điều hướng
      </a>
      <aside className={styles.side}>
        <AdminBrand softTheme={softTheme} />
        <AdminNavigation isAdmin={isAdmin} />
        <div className={styles.account}>
          <div className={styles.accountInfo}>
            <span>{isAdmin ? 'Quản trị viên' : 'Nhân viên'}</span>
            {user && <span className={styles.accountEmail}>{user.email}</span>}
          </div>
          {typeof logout === 'function' && (
            <button
              type="button"
              className={styles.logoutButton}
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              <AdminIcon name="logout" />
            </button>
          )}
        </div>
      </aside>
      <div className={styles.workspace}>
        <header className={styles.topbar}>
          <div className={styles.topbarStart}>
            <button
              ref={openerRef}
              type="button"
              className={`${styles.iconButton} ${styles.menuButton}`}
              aria-label="Mở điều hướng quản trị"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <AdminIcon name="menu" />
            </button>
            <nav className={styles.breadcrumb} aria-label="Vị trí hiện tại">
              <Link to="/admin">Quản trị</Link>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{section}</span>
            </nav>
          </div>
          <div className={styles.topbarEnd}>
            <button
              type="button"
              className={styles.themeToggle}
              aria-pressed={softTheme}
              aria-label={
                softTheme
                  ? 'Chuyển sang giao diện quản trị mặc định'
                  : 'Chuyển sang giao diện quản trị dịu mắt'
              }
              onClick={toggleTheme}
            >
              {softTheme ? 'Nền tối' : 'Nền dịu'}
            </button>
            <NotificationBell isAdmin autoFetch />
            <Link className={styles.storeLink} to="/">
              Cửa hàng <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </header>
        <main ref={mainRef} id="admin-content" className={styles.main} tabIndex={-1}>
          <Outlet />
        </main>
        <footer className={styles.footer}>
          <span>{STORE_NAME}</span>
          <span>{STORE_TAGLINE}</span>
        </footer>
      </div>
      {menuOpen && (
        <AdminDrawer
          onClose={closeMenu}
          returnFocusRef={openerRef}
          mainRef={mainRef}
          isAdmin={isAdmin}
          softTheme={softTheme}
          onLogout={typeof logout === 'function' ? handleLogout : undefined}
        />
      )}
    </div>
  );
}
