import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminInventoryPage } from './AdminInventoryPage.js';

const mockAuthenticatedRequest = vi.fn();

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
      authenticatedBlob: vi.fn(),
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

describe('PH-03 (#197 Việc 83) tìm kiếm SKU và danh sách sắp hết đầy đủ', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('tìm theo SKU, lọc danh sách sắp hết & hết hàng, hiển thị nhãn cảnh báo và giữ bộ lọc trong link chi tiết', async () => {
    mockAuthenticatedRequest.mockResolvedValue({
      items: [
        {
          id: 'var-out',
          sku: 'FR-OUT-S',
          productName: 'Váy lụa dáng dài',
          colorName: 'Đen',
          sizeCode: 'S',
          quantityOnHand: 0,
          reservedQuantity: 0,
          availableQuantity: 0,
        },
        {
          id: 'var-low',
          sku: 'FR-LOW-M',
          productName: 'Áo khoác dạ',
          colorName: 'Kem',
          sizeCode: 'M',
          quantityOnHand: 4,
          reservedQuantity: 1,
          availableQuantity: 3,
        },
      ],
      total: 2,
      page: 1,
      pageSize: 12,
      totalPages: 1,
      asOf: '2026-12-04T09:00:00.000Z',
      threshold: 5,
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter
          initialEntries={['/admin/inventory?stockStatus=low_or_out&sort=available_asc']}
        >
          <Routes>
            <Route path="/admin/inventory" element={<AdminInventoryPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith(
        '/admin/inventory?page=1&stockStatus=low_or_out&sort=available_asc',
        expect.any(Object),
      ),
    );

    expect(await screen.findByText('FR-OUT-S')).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Hết hàng')).toBeInTheDocument();
    expect(within(table).getByText('Sắp hết')).toBeInTheDocument();

    const detailLink = screen.getByRole('link', { name: /Váy lụa dáng dài/ });
    expect(detailLink.getAttribute('href')).toContain('stockStatus=low_or_out');
    expect(detailLink.getAttribute('href')).toContain('sort=available_asc');

    // Tim kiem theo SKU
    fireEvent.change(screen.getByLabelText('Tìm SKU hoặc sản phẩm'), {
      target: { value: 'FR-LOW-M' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tìm' }));

    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith(
        '/admin/inventory?page=1&q=FR-LOW-M&stockStatus=low_or_out&sort=available_asc',
        expect.any(Object),
      ),
    );
  });
});
