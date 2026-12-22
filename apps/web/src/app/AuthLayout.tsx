import { Link, Outlet, useLocation } from 'react-router-dom';

import { STORE_NAME, STORE_TAGLINE } from '@/core';
import { MemberBenefits, useMemberBenefitLines } from '@/features/account';
import { usePublicShopSettings } from '@/features/settings';

import styles from './AuthLayout.module.css';

/** Dung chung asset voi header/footer (ban ivory tren nen espresso): xem StoreLayout ve viewBox cat theo manifest. */
const WORDMARK_IVORY = {
  src: '/images/brand/freya/web/wordmark-ivory-600.webp',
  viewBox: '58 177 2031 351',
};
const SYMBOL_IVORY = {
  src: '/images/brand/freya/web/symbol-ivory-1254.webp',
  viewBox: '212 129 878 994',
};

function SymbolIvory({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={SYMBOL_IVORY.viewBox} aria-hidden="true" focusable="false">
      <image href={SYMBOL_IVORY.src} width={1254} height={1254} />
    </svg>
  );
}

/**
 * Khung rieng cho cac trang xac thuc cong khai (login, dang ky, OTP, quen/dat lai mat khau).
 * Khac StoreLayout: khong co menu danh muc hay footer cua hang — nguoi den day chi lam mot viec.
 * Chuan V2.1: nua thuong hieu nen Espresso voi bieu tuong ban nga kho lon, khau hieu in hoa va
 * cac dong cam ket dang nhan mono; nua bieu mau nen Ivory. Duoi 1024px nua thuong hieu thu thanh
 * mot dai ngan phia tren bieu mau.
 */
export function AuthLayout() {
  const settings = usePublicShopSettings();
  const shopName = settings.shopName || STORE_NAME;
  // ADR-238 quyen loi 3: cac dong cam ket la quyen loi thanh vien, so lay tu cai dat va ma chao mung.
  const benefits = useMemberBenefitLines('first');
  const { pathname } = useLocation();
  const signUpOrIn = pathname === '/login' || pathname === '/register';

  return (
    <div className={styles.shell}>
      <aside className={styles.brandSide}>
        <Link className={styles.brandLink} to="/" aria-label={`${shopName} — Trang chủ`}>
          <SymbolIvory className={styles.brandSymbol} />
          <svg
            className={styles.wordmark}
            viewBox={WORDMARK_IVORY.viewBox}
            aria-hidden="true"
            focusable="false"
          >
            <image href={WORDMARK_IVORY.src} width={2172} height={724} />
          </svg>
        </Link>
        <div className={styles.symbolSlot}>
          <SymbolIvory className={styles.bigSymbol} />
        </div>
        <div className={styles.message}>
          <p className={styles.slogan}>{STORE_TAGLINE}</p>
          <p className={styles.sub}>
            Đăng nhập để đồng bộ giỏ hàng, lưu địa chỉ và theo dõi đơn của bạn.
          </p>
        </div>
        <ul className={styles.perks} aria-label="Quyền lợi thành viên">
          {benefits.map((line) => (
            <li key={line.key}>{line.text}</li>
          ))}
        </ul>
      </aside>
      <main className={styles.formSide}>
        {/* Duoi 1024px nua thuong hieu an cac dong cam ket: hien khoi quyen loi o dau bieu mau,
            chi o dang nhap va dang ky (trang OTP, quen mat khau khong can loi moi). */}
        <div className={styles.formStack}>
          {signUpOrIn && <MemberBenefits context="first" className={styles.mobileBenefits} />}
          <Outlet />
        </div>
      </main>
    </div>
  );
}
