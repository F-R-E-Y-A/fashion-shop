import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminReportsPage } from './AdminReportsPage.js';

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

describe('PH-03 (#197 Việc 85) báo cáo doanh thu, tổng hợp lại và xuất CSV', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hiển thị KPI đơn đã thanh toán, gọi POST /admin/reports/refresh khi bấm Tổng hợp lại và tải CSV khi bấm Xuất CSV', async () => {
    mockAuthenticatedRequest.mockImplementation(
      async (path: string, options?: { method?: string }) => {
        if (path.startsWith('/admin/reports/summary')) {
          return {
            status: 'READY',
            range: {
              from: '2026-12-01',
              to: '2026-12-04',
              timezone: 'Asia/Ho_Chi_Minh',
              days: 4,
            },
            metadata: {
              snapshotVersion: '3',
              asOf: '2026-12-04T09:00:00.000Z',
              lastCompletedAt: '2026-12-04T09:00:00.000Z',
              metricDefinitionVersion: '1.0',
              dataQuality: 'NORMAL',
            },
            summary: {
              totalCollectedAmount: '650000.00',
              totalRefundedAmount: '0.00',
              netRevenueAmount: '650000.00',
              totalOrdersInCohort: 3,
              paidOrderCount: 2,
              averageOrderValue: '325000.00',
            },
            dailyMoney: [
              {
                date: '2026-12-03',
                collectedAmount: '650000.00',
                refundedAmount: '0.00',
                netAmount: '650000.00',
                orderCount: 2,
              },
            ],
            ordersByStatus: [],
            topDeliveredProducts: [],
          };
        }
        if (path === '/admin/reports/refresh' && options?.method === 'POST') {
          return { status: 'READY', snapshotVersion: '4', asOf: '2026-12-04T09:05:00.000Z' };
        }
        throw new Error(`Unexpected path: ${path}`);
      },
    );

    const csvBlob = new Blob(['\uFEFFNgày,Doanh thu ròng\r\n'], { type: 'text/csv;charset=utf-8' });
    mockAuthenticatedBlob.mockResolvedValue({
      blob: csvBlob,
      filename: 'doanh-thu-2026-12-01_2026-12-04.csv',
    });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/admin/reports?from=2026-12-01&to=2026-12-04&top=10']}>
          <Routes>
            <Route path="/admin/reports" element={<AdminReportsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('kpi-paid-orders')).toHaveTextContent('2');
    expect(screen.getByText(/325\.000 đ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tổng hợp lại' }));
    await waitFor(() =>
      expect(mockAuthenticatedRequest).toHaveBeenCalledWith(
        '/admin/reports/refresh',
        expect.objectContaining({
          method: 'POST',
          signal: expect.any(AbortSignal),
        }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV' }));
    await waitFor(() =>
      expect(mockAuthenticatedBlob).toHaveBeenCalledWith(
        '/admin/reports/export?from=2026-12-01&to=2026-12-04',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    expect(mockDownloadBlob).toHaveBeenCalledWith(csvBlob, 'doanh-thu-2026-12-01_2026-12-04.csv');
  });
});
