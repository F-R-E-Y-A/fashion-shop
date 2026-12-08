import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { useAuth } from '../AuthProvider.js';
import { PrivacyPage } from './PrivacyPage.js';

vi.mock('../AuthProvider.js', () => ({
  useAuth: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);

function renderPrivacy(overrides?: Partial<ReturnType<typeof useAuth>>) {
  const authenticatedRequest = vi.fn();
  const logout = vi.fn().mockResolvedValue(undefined);
  mockedUseAuth.mockReturnValue({
    user: { id: 'u-1', email: 'khach@example.test', roles: ['CUSTOMER'] },
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout,
    changePassword: vi.fn(),
    authenticatedRequest,
    authenticatedStream: vi.fn(),
    getSessionEpoch: () => 1,
    ...overrides,
  } as unknown as ReturnType<typeof useAuth>);

  const view = render(
    <MemoryRouter initialEntries={['/tai-khoan/quyen-rieng-tu']}>
      <Routes>
        <Route path="/tai-khoan/quyen-rieng-tu" element={<PrivacyPage />} />
        <Route path="/login" element={<h1>Trang đăng nhập</h1>} />
      </Routes>
    </MemoryRouter>,
  );

  return { ...view, authenticatedRequest, logout };
}

describe('PrivacyPage (HT-06 viec 90)', () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:mock-export');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('HT-06/AC4 xuat du lieu ca nhan JSON thanh cong va bao trang thai', async () => {
    const { authenticatedRequest } = renderPrivacy();
    authenticatedRequest.mockResolvedValueOnce({
      schemaVersion: 1,
      exportedAt: '2026-12-04T03:00:00.000Z',
      profile: { id: 'u-1', email: 'khach@example.test' },
      addresses: [],
      orders: [],
      reviews: [],
      returns: [],
      mutedNotificationTypes: [],
      bodyProfile: null,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tải dữ liệu của tôi (JSON)' }));

    expect(await screen.findByText('Đã tải tệp JSON dữ liệu cá nhân của bạn.')).toBeInTheDocument();
    expect(authenticatedRequest).toHaveBeenCalledWith('/users/me/data-export', {
      signal: undefined,
    });
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('HT-06/AC4 chan tu xoa voi tai khoan ADMIN', () => {
    renderPrivacy({
      user: { id: 'admin-1', email: 'admin@example.test', roles: ['ADMIN'] },
    });

    expect(
      screen.getByText(/Tài khoản quản trị viên không thể tự xóa trực tiếp/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Mật khẩu hiện tại')).not.toBeInTheDocument();
  });

  it('HT-06/AC4 bao loi khi sai mat khau hoac con don dang xu ly', async () => {
    const { authenticatedRequest } = renderPrivacy();
    authenticatedRequest.mockRejectedValueOnce(
      new ApiError({
        statusCode: 409,
        code: 'ACTIVE_ORDERS_EXIST',
        message: 'Active orders exist',
        path: '/api/users/me/delete',
        timestamp: '',
      }),
    );

    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), {
      target: { value: 'MatKhau123' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa tài khoản vĩnh viễn' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/đơn hàng chưa hoàn tất/i);
  });

  it('HT-06/AC4 tu xoa tai khoan thanh cong: goi POST /users/me/delete, dang xuat va chuyen ve /login', async () => {
    const { authenticatedRequest, logout } = renderPrivacy();
    authenticatedRequest.mockResolvedValueOnce({ deleted: true, anonymizedOrdersCount: 1 });

    fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'), {
      target: { value: 'MatKhau123' },
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Xóa tài khoản vĩnh viễn' }));

    await waitFor(() => {
      expect(authenticatedRequest).toHaveBeenCalledWith('/users/me/delete', {
        method: 'POST',
        body: { password: 'MatKhau123' },
      });
    });
    expect(logout).toHaveBeenCalled();
    expect(await screen.findByRole('heading', { name: 'Trang đăng nhập' })).toBeVisible();
  });
});
