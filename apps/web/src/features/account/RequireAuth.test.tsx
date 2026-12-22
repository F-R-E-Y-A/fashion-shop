import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { takeCartMergeIntent } from '@/core';

import { RequireAuth } from './RequireAuth.js';

const auth = vi.hoisted(() => ({
  value: { isAuthenticated: false, isLoading: false, loginNotice: null as string | null },
}));
vi.mock('./AuthProvider.js', () => ({ useAuth: () => auth.value }));

afterEach(() => {
  sessionStorage.clear();
  auth.value = { isAuthenticated: false, isLoading: false, loginNotice: null };
});

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/thanh-toan" element={<p>Thanh toán</p>} />
          <Route path="/tai-khoan" element={<p>Tài khoản</p>} />
        </Route>
        <Route path="/login" element={<p>Đăng nhập</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ADR-237 RequireAuth ghi y dinh gop gio', () => {
  it('UC-05.5/AC6 chua dang nhap ma vao /thanh-toan: chuyen sang dang nhap va nho y dinh checkout', async () => {
    renderAt('/thanh-toan');
    expect(await screen.findByText('Đăng nhập')).toBeInTheDocument();
    expect(takeCartMergeIntent()).toBe('checkout');
  });

  it('trang can dang nhap khac khong ghi y dinh', async () => {
    renderAt('/tai-khoan');
    expect(await screen.findByText('Đăng nhập')).toBeInTheDocument();
    expect(takeCartMergeIntent()).toBe('browse');
  });

  it('da dang nhap thi khong ghi gi', () => {
    auth.value = { isAuthenticated: true, isLoading: false, loginNotice: null };
    renderAt('/thanh-toan');
    expect(screen.getByText('Thanh toán')).toBeInTheDocument();
    expect(takeCartMergeIntent()).toBe('browse');
  });
});
