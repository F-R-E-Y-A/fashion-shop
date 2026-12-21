import { Link, Outlet } from 'react-router-dom';

import { formatPrice, STORE_NAME, STORE_TAGLINE } from '@/core';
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
  const freeShipNumber = Number(settings.freeShipThreshold);
  const freeShipPerk =
    Number.isFinite(freeShipNumber) && freeShipNumber <= 0
      ? 'Miễn phí vận chuyển cho mọi đơn hàng'
      : `Miễn phí vận chuyển cho đơn từ ${formatPrice(settings.freeShipThreshold)}`;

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
        <ul className={styles.perks}>
          <li>{freeShipPerk}</li>
          <li>Trả hàng trong 15 ngày kể từ khi nhận</li>
          <li>Thanh toán linh hoạt qua VNPAY, MoMo và COD</li>
        </ul>
      </aside>
      <main className={styles.formSide}>
        <Outlet />
      </main>
    </div>
  );
}
