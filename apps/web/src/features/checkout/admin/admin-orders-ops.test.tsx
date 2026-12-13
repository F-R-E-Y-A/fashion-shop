import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminOrderDetailPage } from './AdminOrderDetailPage.js';
import { AdminOrdersPage } from './AdminOrdersPage.js';
import { base as baseOrderFixture } from './test-support/order-fixture.js';

const mockAuthenticatedRequest = vi.fn();
const mockAuthenticatedBlob = vi.fn();
const mockDownloadBlob = vi.fn();

vi.mock('@/core', async () => {
  const actual = await vi.importActual<typeof import('@/core')>('@/core');
  return {
    ...actual,
    downloadBlob: (...args: unknown[]) => mockDownloadBlob(...args),
  };
});

vi.mock('@/features/account', async () => {
  const actual = await vi.importActual<typeof import('@/features/account')>('@/features/account');
  return {
    ...actual,
    useAuth: () => ({
      user: { id: 'admin-1', email: 'admin@freya.test', roles: ['ADMIN'] },
      accessToken: 'token-1',
      isAuthenticated: true,
      isLoading: false,
      getSessionEpoch: () => 1,
      authenticatedRequest: (...args: unknown[]) => mockAuthenticatedRequest(...args),
      authenticatedBlob: (...args: unknown[]) => mockAuthenticatedBlob(...args),
      authenticatedStream: vi.fn(),
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      changePassword: vi.fn(),
      loginNotice: null,
      clearLoginNotice: vi.fn(),
    }),
  };
});

vi.mock('@/features/returns', () => ({
  RefundOptions: () => null,
  useUploadReturnPhoto: () => vi.fn(),
}));

function renderWithRouter(initialEntry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/admin/orders" element={<AdminOrdersPage />} />
          <Route path="/admin/orders/:id" element={<AdminOrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PH-03 (#197 Việc 84) vận hành đơn hàng admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lọc đơn theo khoảng ngày, chặn from > to, và xuất CSV kèm tên tệp từ máy chủ', async () => {
    mockAuthenticatedRequest.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
    });
    const csvBlob = new Blob(['\uFEFFMã đơn\r\n'], { type: 'text/csv;charset=utf-8' });
    mockAuthenticatedBlob.mockResolvedValue({
      blob: csvBlob,
      filename: 'don-hang-2026-12-01_2026-12-04.csv',
    });

    renderWithRouter('/admin/orders?tab=delivered');
    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith(
        '/admin/orders?status=DELIVERED&page=1&pageSize=20',
        expect.any(Object),
      ),
    );

    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-12-04' } });

    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith(
        '/admin/orders?status=DELIVERED&from=2026-12-01&to=2026-12-04&page=1&pageSize=20',
        expect.any(Object),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    await waitFor(() =>
      expect(mockAuthenticatedBlob).toHaveBeenCalledWith(
        '/admin/orders/export?status=DELIVERED&from=2026-12-01&to=2026-12-04',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    expect(mockDownloadBlob).toHaveBeenCalledWith(csvBlob, 'don-hang-2026-12-01_2026-12-04.csv');

    // Khi from > to thi hien canh bao va khoa nut Xuat CSV
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-12-10' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Từ ngày không được lớn hơn đến ngày.',
    );
    expect(screen.getByRole('button', { name: 'Xuất CSV' })).toBeDisabled();
  });

  it('lưu ghi chú nội bộ qua PATCH /admin/orders/:id/internal-note và bấm In phiếu giao hàng gọi window.print', async () => {
    const baseOrder = {
      ...baseOrderFixture,
      id: 'ord-1',
      status: 'PROCESSING',
      internalNote: 'Ghi chú ban đầu',
      items: [
        {
          variantId: 'var-1',
          sku: 'FR-SHIRT-M',
          quantity: 2,
          price: '250000.00',
          snapshot: {
            name: 'Áo sơ mi lụa',
            variantLabel: 'Trắng / M',
            imageUrl: null,
            productSlug: 'ao-so-mi-lua',
          },
        },
      ],
    };

    mockAuthenticatedRequest.mockImplementation(
      async (path: string, options?: { method?: string; body?: unknown }) => {
        if (path === '/admin/orders/shipping/config') {
          return { ghnConfigured: false, mode: 'MOCK_ONLY', mockAllowed: true };
        }
        if (path === '/admin/orders/ord-1' && !options?.method) {
          return baseOrder;
        }
        if (path === '/admin/orders/ord-1/internal-note' && options?.method === 'PATCH') {
          const payload = options.body as { internalNote: string | null };
          return { ...baseOrder, internalNote: payload.internalNote };
        }
        throw new Error(`Unexpected request ${path}`);
      },
    );

    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderWithRouter('/admin/orders/ord-1');

    expect(await screen.findByText(/SKU: FR-SHIRT-M/)).toBeInTheDocument();
    const textarea = screen.getByLabelText(/Chỉ hiển thị với quản trị viên/);
    expect(textarea).toHaveValue('Ghi chú ban đầu');

    fireEvent.change(textarea, { target: { value: 'Khách hẹn giao sau 18h' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu ghi chú' }));

    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith('/admin/orders/ord-1/internal-note', {
        method: 'PATCH',
        body: { internalNote: 'Khách hẹn giao sau 18h' },
      }),
    );
    expect(await screen.findByText('Đã lưu ghi chú nội bộ.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'In phiếu giao hàng' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();
  });
});
