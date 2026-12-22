import { useAuth } from '@/features/account';
import { Loading } from '@/ui';

import { CheckoutPage } from './CheckoutPage.js';
import { GuestCheckoutPage } from './GuestCheckoutPage.js';
import { GuestOrderPage, OrderPage } from './OrderPage.js';

/**
 * ADR-236: trang thanh toan va trang don khong con nam sau RequireAuth. Da dang nhap thi dung luong
 * thanh vien; chua thi dung luong khach vang lai. Dang khoi phuc phien thi cho, khong doan.
 */
function useMode() {
  const { isAuthenticated, isLoading } = useAuth();
  return isLoading ? 'loading' : isAuthenticated ? 'member' : 'guest';
}

function Restoring() {
  return (
    <div className="page-state">
      <Loading label="Đang kiểm tra phiên đăng nhập…" />
    </div>
  );
}

export function CheckoutEntry() {
  const mode = useMode();
  if (mode === 'loading') return <Restoring />;
  return mode === 'member' ? <CheckoutPage /> : <GuestCheckoutPage />;
}

export function OrderEntry() {
  const mode = useMode();
  if (mode === 'loading') return <Restoring />;
  return mode === 'member' ? <OrderPage /> : <GuestOrderPage />;
}
