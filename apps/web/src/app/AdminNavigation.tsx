import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';

import { STORE_NAME } from '@/core';
import { AdminIcon } from '@/ui';

import styles from './AdminLayout.module.css';

export function AdminBrand({ softTheme = false }: { softTheme?: boolean }) {
  const symbolSrc = softTheme
    ? '/images/brand/freya/web/symbol-espresso-256.webp'
    : '/images/brand/freya/web/symbol-ivory-256.webp';
  return (
    <Link className={styles.brand} to="/admin" aria-label={`${STORE_NAME} — Quản trị`}>
      <svg className={styles.symbol} viewBox="212 129 879 995" aria-hidden="true" focusable="false">
        <image href={symbolSrc} width={1254} height={1254} />
      </svg>
      <span className={styles.brandText}>
        <span className={styles.brandName}>{STORE_NAME}</span>
        <span className={styles.brandRole}>Quản trị cửa hàng</span>
      </span>
    </Link>
  );
}

type NavGroupId = 'overview' | 'sales' | 'catalog' | 'marketing' | 'system';

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: Parameters<typeof AdminIcon>[0]['name'];
  readonly adminOnly: boolean;
}

interface NavGroup {
  readonly id: NavGroupId;
  readonly label: string;
  readonly pinned?: boolean;
  readonly items: readonly NavItem[];
}

export const ADMIN_NAV_GROUPS_KEY = 'freya_admin_nav_groups';

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    pinned: true,
    items: [
      { path: '/admin', label: 'Tổng quan', icon: 'overview', adminOnly: false },
      { path: '/admin/reports', label: 'Báo cáo', icon: 'reports', adminOnly: false },
    ],
  },
  {
    id: 'sales',
    label: 'Bán hàng & Hậu mãi',
    items: [
      { path: '/admin/orders', label: 'Đơn hàng', icon: 'orders', adminOnly: false },
      { path: '/admin/returns', label: 'Trả hàng', icon: 'returns', adminOnly: true },
      { path: '/admin/refunds', label: 'Hoàn tiền', icon: 'refunds', adminOnly: true },
      { path: '/admin/cod-reconciliation', label: 'Đối soát COD', icon: 'cod', adminOnly: true },
      { path: '/admin/reviews', label: 'Đánh giá', icon: 'reviews', adminOnly: false },
    ],
  },
  {
    id: 'catalog',
    label: 'Sản phẩm & Kho',
    items: [
      { path: '/admin/products', label: 'Sản phẩm', icon: 'products', adminOnly: false },
      { path: '/admin/categories', label: 'Danh mục', icon: 'categories', adminOnly: false },
      { path: '/admin/inventory', label: 'Tồn kho', icon: 'inventory', adminOnly: false },
      { path: '/admin/size-charts', label: 'Bảng cỡ', icon: 'sizing', adminOnly: false },
      { path: '/admin/looks', label: 'Bộ phối', icon: 'looks', adminOnly: true },
    ],
  },
  {
    id: 'marketing',
    label: 'Tiếp thị',
    items: [
      { path: '/admin/promotions', label: 'Khuyến mãi', icon: 'promotions', adminOnly: false },
      { path: '/admin/vouchers', label: 'Mã giảm giá', icon: 'vouchers', adminOnly: true },
    ],
  },
  {
    id: 'system',
    label: 'Hệ thống',
    items: [
      { path: '/admin/users', label: 'Người dùng', icon: 'users', adminOnly: true },
      { path: '/admin/audit-logs', label: 'Nhật ký', icon: 'audit', adminOnly: true },
      { path: '/admin/security', label: 'Bảo mật 2FA', icon: 'security', adminOnly: true },
      { path: '/admin/settings', label: 'Cài đặt', icon: 'settings', adminOnly: true },
    ],
  },
];

const COLLAPSIBLE_IDS = new Set<NavGroupId>(
  NAV_GROUPS.filter((group) => !group.pinned).map((group) => group.id),
);

function matchesNavItem(pathname: string, itemPath: string): boolean {
  if (itemPath === '/admin') return pathname === '/admin';
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

function visibleGroupsFor(isAdmin: boolean): Array<NavGroup & { items: readonly NavItem[] }> {
  return NAV_GROUPS.map((group) => ({
    ...group,
    items: isAdmin ? group.items : group.items.filter((item) => !item.adminOnly),
  })).filter((group) => group.items.length > 0);
}

function activeGroupIdFor(
  groups: readonly (NavGroup & { items: readonly NavItem[] })[],
  pathname: string,
): NavGroupId | null {
  for (const group of groups) {
    if (group.items.some((item) => matchesNavItem(pathname, item.path))) {
      return group.id;
    }
  }
  return null;
}

function readOpenGroups(activeGroupId: NavGroupId | null): Set<NavGroupId> {
  const activeCollapsible =
    activeGroupId && COLLAPSIBLE_IDS.has(activeGroupId) ? activeGroupId : null;
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(ADMIN_NAV_GROUPS_KEY);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const restored = new Set<NavGroupId>();
          for (const entry of parsed) {
            if (typeof entry === 'string' && COLLAPSIBLE_IDS.has(entry as NavGroupId)) {
              restored.add(entry as NavGroupId);
            }
          }
          if (activeCollapsible) restored.add(activeCollapsible);
          return restored;
        }
      }
    }
  } catch {
    // Bo qua khi trinh duyet chan luu tru cuc bo hoac du lieu luu bi hong.
  }
  return new Set<NavGroupId>([activeCollapsible ?? 'sales']);
}

function writeOpenGroups(groups: ReadonlySet<NavGroupId>): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(ADMIN_NAV_GROUPS_KEY, JSON.stringify([...groups].sort()));
    }
  } catch {
    // Bo qua khi trinh duyet chan luu tru cuc bo.
  }
}

export function AdminNavigation({
  onNavigate,
  isAdmin = true,
}: {
  onNavigate?: () => void;
  isAdmin?: boolean;
}) {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const idPrefix = useId();
  const visibleGroups = visibleGroupsFor(isAdmin);
  const activeGroupId = activeGroupIdFor(visibleGroups, pathname);

  const [openGroups, setOpenGroups] = useState<Set<NavGroupId>>(() =>
    readOpenGroups(activeGroupId),
  );
  const [prevRouteKey, setPrevRouteKey] = useState(`${pathname}:${isAdmin}`);
  const routeKey = `${pathname}:${isAdmin}`;
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    if (activeGroupId && COLLAPSIBLE_IDS.has(activeGroupId) && !openGroups.has(activeGroupId)) {
      const next = new Set(openGroups);
      next.add(activeGroupId);
      setOpenGroups(next);
    }
  }

  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (typeof active?.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }, [pathname, isAdmin]);

  function toggleGroup(groupId: NavGroupId) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      writeOpenGroups(next);
      return next;
    });
  }

  return (
    <nav ref={navRef} className={styles.nav} aria-label="Điều hướng quản trị">
      {visibleGroups.map((group, index) => {
        const isActiveGroup = activeGroupId === group.id;
        const isOpen = Boolean(group.pinned) || openGroups.has(group.id);
        const panelId = `${idPrefix}-${group.id}`;

        return (
          <div
            key={group.id}
            className={`${styles.navGroup}${index > 0 ? ` ${styles.navGroupSeparated}` : ''}`}
          >
            {!group.pinned && (
              <button
                type="button"
                className={`${styles.navGroupButton}${isActiveGroup ? ` ${styles.navGroupButtonActive}` : ''}`}
                aria-expanded={isOpen}
                aria-controls={panelId}
                data-has-active={isActiveGroup ? 'true' : undefined}
                onClick={() => toggleGroup(group.id)}
              >
                <span className={styles.navGroupTitle}>{group.label}</span>
                <svg
                  className={`${styles.navGroupChevron}${isOpen ? ` ${styles.navGroupChevronOpen}` : ''}`}
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M6 8l4 4 4-4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
            {isOpen && (
              <div id={panelId} className={styles.navGroupList}>
                {group.items.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/admin'}
                    className={({ isActive }) =>
                      `${styles.navLink}${isActive ? ` ${styles.active}` : ''}`
                    }
                    onClick={onNavigate}
                  >
                    <AdminIcon name={item.icon} />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

const FOCUSABLE = 'button:not(:disabled), a[href]';

/** Drawer có vòng đời độc lập để cleanup chạy ngay khi guard tháo layout hoặc đổi breakpoint. */
export function AdminDrawer({
  onClose,
  returnFocusRef,
  mainRef,
  isAdmin = true,
  softTheme = false,
  onLogout,
}: {
  onClose: () => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  mainRef: RefObject<HTMLElement | null>;
  isAdmin?: boolean;
  softTheme?: boolean;
  onLogout?: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const symbolSrc = softTheme
    ? '/images/brand/freya/web/symbol-espresso-256.webp'
    : '/images/brand/freya/web/symbol-ivory-256.webp';
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.documentElement.style.overflow;
    const opener = returnFocusRef.current;
    const main = mainRef.current;
    document.documentElement.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus();
    // Sự kiện close trễ từ cleanup StrictMode không được đóng lần mở kế tiếp.
    const onNativeClose = () => {
      if (!dialog.open) onClose();
    };
    dialog.addEventListener('close', onNativeClose);
    return () => {
      dialog.removeEventListener('close', onNativeClose);
      if (dialog.open) dialog.close();
      document.documentElement.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
      if (document.activeElement !== opener && main?.isConnected) main.focus();
    };
  }, [onClose, returnFocusRef, mainRef]);
  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = items[0],
      last = items.at(-1);
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <dialog
      ref={dialogRef}
      className={styles.drawer}
      aria-label="Menu quản trị"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
    >
      <div className={styles.drawerHeading}>
        <div className={styles.drawerBrand}>
          <svg
            className={styles.symbol}
            viewBox="212 129 879 995"
            aria-hidden="true"
            focusable="false"
          >
            <image href={symbolSrc} width={1254} height={1254} />
          </svg>
          <span className={styles.brandName}>{STORE_NAME}</span>
        </div>
        <button
          ref={closeRef}
          type="button"
          className={styles.iconButton}
          onClick={onClose}
          aria-label="Đóng điều hướng"
        >
          <AdminIcon name="close" />
        </button>
      </div>
      <AdminNavigation onNavigate={onClose} isAdmin={isAdmin} />
      <div className={styles.drawerFooter}>
        {onLogout && (
          <button
            type="button"
            className={styles.drawerLogout}
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            <AdminIcon name="logout" />
            Đăng xuất
          </button>
        )}
        <Link className={styles.store} to="/" onClick={onClose}>
          Về cửa hàng ↗
        </Link>
      </div>
    </dialog>
  );
}
