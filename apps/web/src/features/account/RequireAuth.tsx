import { useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { rememberCartMergeIntent } from '@/core';
import { Loading } from '@/ui';

import { useAuth } from './AuthProvider.js';

export function RequireAuth() {
  const { isAuthenticated, isLoading, loginNotice } = useAuth();
  const location = useLocation();
  // ADR-237: bi chuyen di dang nhap tu trang thanh toan (ke ca sau Mua ngay) thi gop gio theo y dinh
  // thanh toan: chi chon mon cua phien khach. Effect cua cha chay sau Navigate trong cung lan commit.
  const fromCheckout = !isLoading && !isAuthenticated && location.pathname === '/thanh-toan';
  useEffect(() => {
    if (fromCheckout) rememberCartMergeIntent('checkout');
  }, [fromCheckout]);

  if (isLoading)
    return (
      <div className="page-state">
        <Loading label="Đang kiểm tra phiên đăng nhập…" />
      </div>
    );
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: location.pathname + location.search,
          ...(loginNotice ? { notice: loginNotice } : {}),
        }}
      />
    );
  }
  return <Outlet />;
}
