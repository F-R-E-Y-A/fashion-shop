import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';

import { requestOpenSearch, STORE_NAME, STORE_TAGLINE } from '@/core';
import { hasAdminPortalRole, useAuth } from '@/features/account';
import { CartAddedToast, cartKeys, getCart } from '@/features/cart';
import { NotificationBell } from '@/features/notifications';
import { CookieConsentBanner, openCookiePreferences, POLICY_LINKS } from '@/features/policy';
import { CategoryMenu, SearchTrigger } from '@/features/products';
import { isExternalHttpUrl, isSafeSettingUrl, usePublicShopSettings } from '@/features/settings';
import { BackToTop, OfflineNotice } from '@/ui';

import styles from './StoreLayout.module.css';
import { useHeaderState } from './useHeaderState.js';

/**
 * Nhan dien F.R.E.Y.A. dang raster PNG (work/branding/freya-brand-kit-v1). Canvas co margin lon
 * nen hien qua SVG viewBox dung vung co mau cua tung ban (asset-manifest.json: rasterLogoViewBox),
 * khong keo gian ti le. Chuan V2.1: header va chan trang deu nen Ivory nen chi dung ban espresso.
 * Dung ban web thu nho (tools/perf/brand-assets.mjs, ADR-241): cung ti le canvas nen <image> van
 * khai kich thuoc canvas goc va viewBox khong doi.
 */
const WORDMARK = {
  src: '/images/brand/freya/web/wordmark-espresso-600.webp',
  viewBox: '57 178 2031 349',
};
const SYMBOL = {
  src: '/images/brand/freya/web/symbol-espresso-256.webp',
  viewBox: '212 129 879 995',
};

function BrandSymbol({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={SYMBOL.viewBox} aria-hidden="true" focusable="false">
      <image href={SYMBOL.src} width={1254} height={1254} />
    </svg>
  );
}

function BrandWordmark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={WORDMARK.viewBox} aria-hidden="true" focusable="false">
      <image href={WORDMARK.src} width={2172} height={724} />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M6.2 7.5h11.6l-1.2 11.7a1.7 1.7 0 0 1-1.7 1.5H9.1a1.7 1.7 0 0 1-1.7-1.5L6.2 7.5Z" />
      <path d="M9 9.5V6a3 3 0 0 1 6 0v3.5" />
    </svg>
  );
}

/** So mon trong gio, doc tu cache dung chung voi trang /gio-hang. */
function useCartCount(): number {
  const auth = useAuth();
  const cartScope = `${auth.user?.id ?? 'guest'}:${auth.getSessionEpoch()}`;
  const { data: cart } = useQuery({
    queryKey: cartKeys.current(cartScope),
    queryFn: getCart,
    enabled: !auth.isLoading,
  });
  return cart?.itemCount ?? 0;
}

/** Cua gio hang tren header: mot o cua hang header, nhan "Gio" va so mon. */
function CartLink() {
  const count = useCartCount();
  return (
    <NavLink
      to="/gio-hang"
      className={styles.cart}
      aria-label={count > 0 ? `Giỏ hàng, ${count} món` : 'Giỏ hàng'}
    >
      <BagIcon />
      <span className={styles.cartLabel}>Giỏ</span>
      <span className={styles.cartCount} data-empty={count === 0}>
        {count}
      </span>
    </NavLink>
  );
}

/**
 * Thanh dieu huong day cho man hep (duoi 1024px), noi menu danh muc tren header khong con cho.
 * "Danh muc" mo ngan keo chua CategoryMenu; "Tim" mo hop tim cua SearchTrigger.
 */
function BottomNav() {
  const count = useCartCount();
  const sheetRef = useRef<HTMLDialogElement>(null);
  const openSheet = () => {
    const sheet = sheetRef.current;
    if (sheet && !sheet.open) sheet.showModal?.();
  };
  const closeSheet = () => sheetRef.current?.close?.();

  return (
    <>
      <nav className={styles.bottomNav} aria-label="Điều hướng nhanh">
        <NavLink to="/" end className={styles.bottomItem}>
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4v-9.5Z" />
          </svg>
          <span>Trang chủ</span>
        </NavLink>
        <button
          type="button"
          className={styles.bottomItem}
          aria-haspopup="dialog"
          onClick={openSheet}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
          </svg>
          <span>Danh mục</span>
        </button>
        <button
          type="button"
          className={styles.bottomItem}
          aria-haspopup="dialog"
          onClick={requestOpenSearch}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 5 5" />
          </svg>
          <span>Tìm</span>
        </button>
        <NavLink
          to="/gio-hang"
          className={styles.bottomItem}
          aria-label={count > 0 ? `Giỏ hàng, ${count} món` : 'Giỏ hàng'}
        >
          <BagIcon />
          <span>Giỏ{count > 0 ? ` (${count})` : ''}</span>
        </NavLink>
      </nav>
      <dialog
        ref={sheetRef}
        className={styles.sheet}
        aria-label="Danh mục"
        onClick={(event) => {
          // Bam vao nen mo (chinh the dialog) hoac vao mot lien ket trong ngan thi dong ngan.
          const target = event.target as HTMLElement;
          if (target === event.currentTarget || target.closest('a')) closeSheet();
        }}
      >
        <div className={styles.sheetBody}>
          <div className={styles.sheetHead}>
            <h2>Danh mục</h2>
            <button type="button" className={styles.sheetClose} onClick={closeSheet}>
              Đóng
            </button>
          </div>
          <CategoryMenu />
          <Link className={styles.sheetAll} to="/tim-kiem">
            Tất cả sản phẩm
          </Link>
        </div>
      </dialog>
    </>
  );
}

/** Hai chu cai dau email lam anh dai dien mac dinh; sau nay thay bang anh avatar that cung khung nay. */
function initialsOf(email: string): string {
  const local = email.split('@')[0] ?? '';
  const letters = local
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 2)
    .toUpperCase();
  return letters || '?';
}

/**
 * Menu tai khoan dang avatar (chu van): click mo bang chon, click ngoai hoac ESC dong,
 * chuyen trang tu dong dong. So dia chi khong nam day — no la tab con cua /tai-khoan.
 */
function AccountMenu({
  email,
  isAdmin,
  onLogout,
}: {
  email: string;
  isAdmin: boolean;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Chuyen trang tu dong dong menu khong can effect rieng: moi duong dan khac deu nam ngoai
  // cum avatar nen pointerdown-outside o tren da dong; rieng link trong menu tu dong dong qua onClick.

  const close = () => setOpen(false);
  const initials = initialsOf(email);

  return (
    <div className={styles.accountMenu} ref={rootRef}>
      <button
        type="button"
        className={styles.accountButton}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Tài khoản: ${email || 'của bạn'}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.avatar} aria-hidden="true">
          {initials}
          <i className={styles.presenceDot} />
        </span>
        <span className={styles.chevron} aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <div className={styles.accountDropdown} aria-label="Menu tài khoản">
          <div className={styles.menuHeader}>
            <span className={styles.menuAvatar} aria-hidden="true">
              {initials}
            </span>
            <span className={styles.menuEmail} title={email}>
              {email}
            </span>
          </div>
          <NavLink className={styles.menuLink} to="/tai-khoan/ho-so" onClick={close}>
            Hồ sơ cá nhân
          </NavLink>
          <NavLink className={styles.menuLink} to="/tai-khoan/don-hang" onClick={close}>
            Đơn hàng của tôi
          </NavLink>
          <NavLink className={styles.menuLink} to="/tai-khoan/doi-mat-khau" onClick={close}>
            Đổi mật khẩu
          </NavLink>
          {/* Chi la loi tat cho ADMIN; quyen that nam o RequireAdmin va RolesGuard may chu. */}
          {isAdmin && (
            <NavLink className={styles.menuLink} to="/admin" onClick={close}>
              Quản trị
            </NavLink>
          )}
          <div className={styles.menuSeparator} />
          <button
            type="button"
            className={`${styles.menuLink} ${styles.menuLogout}`}
            onClick={onLogout}
          >
            Đăng xuất
          </button>
        </div>
      )}
    </div>
  );
}

export function StoreLayout() {
  const { isAuthenticated, isLoading, logout, user } = useAuth();
  const { headerRef, isHome } = useHeaderState();
  const isAdmin = hasAdminPortalRole(user);
  const settings = usePublicShopSettings();
  const shopName = settings.shopName || STORE_NAME;
  const announcement = settings.homepage.announcement;
  const showAnnouncement = Boolean(isHome && announcement.enabled && announcement.text.trim());
  const announcementHasLink = Boolean(
    announcement.linkUrl.trim() && isSafeSettingUrl(announcement.linkUrl),
  );

  return (
    <div className={styles.shell}>
      {showAnnouncement && (
        <div className={styles.announcement} role="region" aria-label="Thông báo cửa hàng">
          {announcementHasLink ? (
            isExternalHttpUrl(announcement.linkUrl) ? (
              <a
                className={styles.announcementLink}
                href={announcement.linkUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                {announcement.text}
              </a>
            ) : (
              <Link className={styles.announcementLink} to={announcement.linkUrl}>
                {announcement.text}
              </Link>
            )
          ) : (
            <span>{announcement.text}</span>
          )}
        </div>
      )}
      <header ref={headerRef} className={styles.header}>
        <Link className={styles.brand} to="/" aria-label={`${STORE_NAME} — Trang chủ`}>
          <BrandSymbol className={styles.brandSymbol} />
          <BrandWordmark className={styles.wordmark} />
        </Link>
        <div className={styles.menu}>
          <CategoryMenu />
        </div>
        <div className={styles.actions}>
          <SearchTrigger />
          {isAuthenticated && <NotificationBell autoFetch />}
          <CartLink />
          <div className={styles.account} aria-live="polite">
            {isLoading && <span className={styles.accountStatus}>Đang khôi phục phiên…</span>}
            {!isLoading && !isAuthenticated && (
              <>
                <NavLink to="/login" className={styles.loginLink}>
                  Đăng nhập
                </NavLink>
                <NavLink to="/register" className={styles.registerBtn}>
                  Đăng ký
                </NavLink>
              </>
            )}
            {!isLoading && isAuthenticated && (
              <AccountMenu
                email={user?.email ?? ''}
                isAdmin={isAdmin}
                onLogout={() => void logout()}
              />
            )}
          </div>
        </div>
      </header>
      <OfflineNotice />
      <main className={styles.main}>
        <Outlet />
      </main>
      <footer className={styles.footer}>
        <div className={styles.footerIn}>
          <div className={styles.footerBrand}>
            <span className={styles.footerLogo} role="img" aria-label={shopName}>
              <BrandSymbol className={styles.footerSymbol} />
              <BrandWordmark className={styles.footerWordmark} />
            </span>
            <p className={styles.slogan}>{STORE_TAGLINE}</p>
            {(settings.hotline || settings.taxCode) && (
              <div className={styles.footerMeta}>
                {settings.hotline && <span>Hotline: {settings.hotline}</span>}
                {settings.taxCode && <span>MST: {settings.taxCode}</span>}
              </div>
            )}
          </div>
          <div className={styles.footerCol}>
            <p className={styles.footerHead}>Mua sắm</p>
            <CategoryMenu />
          </div>
          <div className={styles.footerCol}>
            <p className={styles.footerHead}>Chính sách &amp; hỗ trợ</p>
            <ul className={styles.footerLinks}>
              {POLICY_LINKS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to}>{item.label}</Link>
                </li>
              ))}
              <li>
                <Link to="/tra-cuu-don">Tra cứu đơn hàng</Link>
              </li>
              <li>
                <button
                  type="button"
                  className={styles.footerCookieBtn}
                  onClick={openCookiePreferences}
                >
                  Tùy chọn cookie
                </button>
              </li>
            </ul>
          </div>
        </div>
        <small className={styles.footerBase}>
          <span>
            © {new Date().getFullYear()} {shopName}
            {isAdmin && (
              <>
                {' · '}
                <Link to="/admin">Quản trị</Link>
              </>
            )}
          </span>
          <span>{STORE_TAGLINE}</span>
        </small>
      </footer>
      <BottomNav />
      <BackToTop />
      <CartAddedToast />
      <CookieConsentBanner />
    </div>
  );
}
