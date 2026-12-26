import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { pageTitle, STORE_NAME, STORE_TAGLINE } from '@/core';
import { useAuth } from '@/features/account';
import { NotificationBell } from '@/features/notifications';
import { AdminIcon } from '@/ui';

import styles from './AdminLayout.module.css';
import { AdminBrand, AdminDrawer, AdminNavigation } from './AdminNavigation.js';

const ADMIN_THEME_KEY = 'freya_admin_theme';

const ADMIN_SECTIONS: readonly { readonly prefix: string; readonly label: string }[] = [
  { prefix: '/admin/reports', label: 'Báo cáo' },
  { prefix: '/admin/inventory', label: 'Tồn kho' },
  { prefix: '/admin/categories', label: 'Danh mục' },
  { prefix: '/admin/users', label: 'Người dùng' },
  { prefix: '/admin/orders', label: 'Đơn hàng' },
  { prefix: '/admin/products', label: 'Sản phẩm' },
  { prefix: '/admin/looks', label: 'Bộ phối' },
  { prefix: '/admin/promotions', label: 'Khuyến mãi' },
  { prefix: '/admin/vouchers', label: 'Mã giảm giá' },
  { prefix: '/admin/reviews', label: 'Đánh giá' },
  { prefix: '/admin/returns', label: 'Trả hàng' },
  { prefix: '/admin/refunds', label: 'Hoàn tiền' },
  { prefix: '/admin/audit-logs', label: 'Nhật ký' },
  { prefix: '/admin/security', label: 'Bảo mật 2FA' },
  { prefix: '/admin/settings', label: 'Cài đặt' },
  { prefix: '/admin/notifications', label: 'Thông báo' },
  { prefix: '/admin/size-charts', label: 'Bảng cỡ' },
  { prefix: '/admin/cod-reconciliation', label: 'Đối soát COD' },
];

function resolveAdminBreadcrumb(pathname: string): {
  section: string;
  sectionPath: string;
  detailLabel?: 'Tạo mới' | 'Chi tiết';
} {
  for (const entry of ADMIN_SECTIONS) {
    if (pathname === entry.prefix || pathname.startsWith(`${entry.prefix}/`)) {
      const rest = pathname.slice(entry.prefix.length).replace(/^\/+/, '');
      if (!rest) return { section: entry.label, sectionPath: entry.prefix };
      return {
        section: entry.label,
        sectionPath: entry.prefix,
        detailLabel: rest === 'new' ? 'Tạo mới' : 'Chi tiết',
      };
    }
  }
  if (pathname === '/admin' || pathname === '/admin/') {
    return { section: 'Tổng quan', sectionPath: '/admin' };
  }
  return { section: 'Không tìm thấy trang', sectionPath: '/admin' };
}

function readSoftTheme(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(ADMIN_THEME_KEY) === 'soft';
  } catch {
    return false;
  }
}

export function AdminNotFoundPage() {
  return (
    <section className={styles.notFound} aria-labelledby="admin-not-found-title">
      <p className={styles.notFoundEyebrow}>Lỗi 404</p>
      <h1 id="admin-not-found-title" className={styles.notFoundTitle}>
        Không tìm thấy trang quản trị
      </h1>
      <p className={styles.notFoundText}>Đường dẫn quản trị này không tồn tại hoặc đã thay đổi.</p>
      <Link className={styles.notFoundAction} to="/admin">
        Về tổng quan
      </Link>
    </section>
  );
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
  const { section, sectionPath, detailLabel } = resolveAdminBreadcrumb(pathname);
  useEffect(() => {
    document.title = pageTitle(detailLabel ? `${detailLabel} · ${section}` : section);
    return () => {
      document.title = pageTitle();
    };
  }, [section, detailLabel]);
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
              {detailLabel ? (
                <>
                  <Link to={sectionPath}>{section}</Link>
                  <span aria-hidden="true">/</span>
                  <span aria-current="page">{detailLabel}</span>
                </>
              ) : (
                <span aria-current="page">{section}</span>
              )}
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
