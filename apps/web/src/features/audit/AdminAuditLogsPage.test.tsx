import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AdminAuditLogsPage } from './AdminAuditLogsPage.js';

const mockAuth = {
  isAuthenticated: true,
  isLoading: false,
  user: { id: 'admin-1', email: 'admin@freya.test', roles: ['ADMIN'] as string[] },
  getSessionEpoch: () => 1,
  authenticatedRequest: vi.fn(),
};

vi.mock('@/features/account', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/account')>();
  return {
    ...original,
    useAuth: () => mockAuth,
  };
});

afterEach(() => {
  cleanup();
  mockAuth.authenticatedRequest.mockReset();
  mockAuth.user = { id: 'admin-1', email: 'admin@freya.test', roles: ['ADMIN'] };
});

function renderAuditPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/audit-logs']}>
        <Routes>
          <Route path="/admin/audit-logs" element={<AdminAuditLogsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PH-03 #198: AdminAuditLogsPage', () => {
  it('hiển thị danh sách nhật ký hệ thống và lọc theo hành động VIEW_REFUND_ACCOUNT', async () => {
    mockAuth.authenticatedRequest.mockResolvedValue({
      items: [
        {
          id: 'log-1',
          action: 'VIEW_REFUND_ACCOUNT',
          entityType: 'REFUND',
          entityId: '00000000-0000-4000-8000-000000000010',
          actor: { id: 'admin-1', email: 'admin@freya.test', fullName: 'Quản trị viên' },
          metadata: { orderCode: 'FS-1001', accountLast4: '6789' },
          createdAt: '2026-12-04T09:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });

    renderAuditPage();

    expect(await screen.findByText('Nhật ký hệ thống')).toBeInTheDocument();
    expect(await screen.findByText('admin@freya.test')).toBeInTheDocument();
    expect(screen.getAllByText('Xem TK ngân hàng hoàn tiền').length).toBeGreaterThanOrEqual(1);

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Hành động'), 'VIEW_REFUND_ACCOUNT');

    await waitFor(() => {
      expect(mockAuth.authenticatedRequest).toHaveBeenCalledWith(
        expect.stringContaining('action=VIEW_REFUND_ACCOUNT'),
        expect.any(Object),
      );
    });
  });

  it('hiển thị trạng thái rỗng khi không có bản ghi khớp bộ lọc', async () => {
    mockAuth.authenticatedRequest.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
    });

    renderAuditPage();
    expect(await screen.findByText('Chưa có bản ghi nhật ký nào.')).toBeInTheDocument();
  });

  it('ánh xạ nhãn tiếng Việt cho thao tác cập nhật cài đặt và bật 2FA', async () => {
    mockAuth.authenticatedRequest.mockResolvedValue({
      items: [
        {
          id: 'log-2',
          action: 'SHOP_SETTINGS_UPDATED',
          entityType: 'SHOP_SETTINGS',
          entityId: 'default',
          actor: { id: 'admin-1', email: 'admin@freya.test', fullName: 'Quản trị viên' },
          metadata: null,
          createdAt: '2026-12-04T09:10:00.000Z',
        },
        {
          id: 'log-3',
          action: 'ADMIN_2FA_ENABLED',
          entityType: 'USER',
          entityId: 'admin-1',
          actor: { id: 'admin-1', email: 'admin@freya.test', fullName: 'Quản trị viên' },
          metadata: null,
          createdAt: '2026-12-04T09:15:00.000Z',
        },
      ],
      total: 2,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });

    renderAuditPage();
    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('Cập nhật cài đặt cửa hàng');
    expect(table).toHaveTextContent('Bật xác thực 2 bước (2FA)');
  });

  it('chặn gọi API và hiện thông báo tại chỗ khi chọn khoảng ngày from > to hoặc vượt quá 366 ngày', async () => {
    mockAuth.authenticatedRequest.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
    });

    renderAuditPage();
    expect(await screen.findByText('Chưa có bản ghi nhật ký nào.')).toBeInTheDocument();
    mockAuth.authenticatedRequest.mockClear();

    const fromInput = screen.getByLabelText('Từ ngày');
    const toInput = screen.getByLabelText('Đến ngày');

    fireEvent.change(fromInput, { target: { value: '2026-12-20' } });
    fireEvent.change(toInput, { target: { value: '2026-12-10' } });

    expect(
      await screen.findByText('Ngày bắt đầu không được lớn hơn ngày kết thúc.'),
    ).toBeInTheDocument();
    expect(mockAuth.authenticatedRequest).not.toHaveBeenCalledWith(
      expect.stringContaining('from=2026-12-20&to=2026-12-10'),
      expect.any(Object),
    );

    fireEvent.change(fromInput, { target: { value: '2025-01-01' } });
    fireEvent.change(toInput, { target: { value: '2026-12-31' } });

    expect(
      await screen.findByText('Khoảng ngày tra cứu nhật ký không được vượt quá 366 ngày.'),
    ).toBeInTheDocument();
    expect(mockAuth.authenticatedRequest).not.toHaveBeenCalledWith(
      expect.stringContaining('from=2025-01-01&to=2026-12-31'),
      expect.any(Object),
    );
  });
});
