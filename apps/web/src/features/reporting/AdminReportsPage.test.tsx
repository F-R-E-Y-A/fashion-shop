import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '@/app';
import { ApiError } from '@/core';
import { type AuthenticatedUser, AuthProvider } from '@/features/account';

import { type AdminReportSummaryResponse } from './admin-reporting.api';
import { parseReportQueryParams } from './admin-reporting-query';
import { DailyRevenueChart } from './AdminReportCharts';
import { reportError } from './use-admin-reports';

const adminActor: AuthenticatedUser = {
  id: 'a0000000-0000-4000-8000-000000000001',
  email: 'admin@example.test',
  roles: ['ADMIN'],
};

const customerActor: AuthenticatedUser = {
  id: 'c0000000-0000-4000-8000-000000000002',
  email: 'customer@example.test',
  roles: ['CUSTOMER'],
};

const mockSummaryReady: AdminReportSummaryResponse = {
  status: 'READY',
  range: {
    from: '2026-10-15',
    to: '2026-11-13',
    timezone: 'Asia/Ho_Chi_Minh',
    days: 30,
  },
  metadata: {
    snapshotVersion: '1',
    asOf: '2026-11-13T00:00:00.000Z',
    lastCompletedAt: '2026-11-13T00:00:00.000Z',
    metricDefinitionVersion: '1.0',
    dataQuality: 'NORMAL',
  },
  summary: {
    totalCollectedAmount: '1250000.00',
    totalRefundedAmount: '200000.00',
    netRevenueAmount: '1050000.00',
    totalOrdersInCohort: 1,
  },
  dailyMoney: [
    {
      date: '2026-11-10',
      collectedAmount: '1250000.00',
      refundedAmount: '0.00',
      netAmount: '1250000.00',
    },
    {
      date: '2026-11-11',
      collectedAmount: '0.00',
      refundedAmount: '200000.00',
      netAmount: '-200000.00',
    },
  ],
  ordersByStatus: [
    { status: 'DELIVERED', count: 5, percentage: 50 },
    { status: 'CONFIRMED', count: 3, percentage: 30 },
    { status: 'CANCELLED', count: 2, percentage: 20 },
  ],
  topDeliveredProducts: [
    {
      productId: 'p-1',
      productName: 'Áo sơ mi oxford trắng',
      deliveredQuantity: 12,
      deliveredRevenueAmount: '4500000.00',
    },
    {
      productId: 'p-2',
      productName: 'Quần tây nam slim fit',
      deliveredQuantity: 8,
      deliveredRevenueAmount: '3200000.00',
    },
  ],
};

const mockSummaryNotReady: AdminReportSummaryResponse = {
  status: 'NOT_READY',
  range: {
    from: '2026-10-15',
    to: '2026-11-13',
    timezone: 'Asia/Ho_Chi_Minh',
    days: 30,
  },
  metadata: null,
  summary: null,
  dailyMoney: [],
  ordersByStatus: [],
  topDeliveredProducts: [],
};

const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function setup(
  path = '/admin/reports',
  user: AuthenticatedUser | null = adminActor,
  responseProvider: (url: URL) => Response = () => reply(mockSummaryReady),
) {
  const current = user;
  const requests: { url: URL; init?: RequestInit }[] = [];

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      requests.push({ url, init });

      if (url.pathname === '/api/auth/refresh') {
        return current ? reply({ accessToken: current.id, user: current }) : reply({}, 401);
      }
      if (url.pathname === '/api/cart') {
        return reply({ items: [], itemCount: 0 });
      }
      if (url.pathname === '/api/admin/reports/summary') {
        return responseProvider(url);
      }

      throw new Error(`Unexpected fetch request to ${url.pathname}`);
    }),
  );

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );

  return { ...utils, requests, queryClient };
}

describe('AdminReportsPage (Issue #108 Web UI)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('hien thi dung 3 the KPI, 3 bang du lieu va thong tin snapshot READY', async () => {
    setup();

    expect(await screen.findByRole('heading', { name: 'Báo cáo bán hàng' })).toBeInTheDocument();

    // 1. Snapshot metadata
    expect(await screen.findByText(/● Sẵn sàng \(Snapshot v1\)/)).toBeInTheDocument();

    // 2. 3 KPI cards
    const kpiCollected = await screen.findByTestId('kpi-collected');
    const kpiRefunded = await screen.findByTestId('kpi-refunded');
    const kpiNet = await screen.findByTestId('kpi-net');

    expect(kpiCollected).toHaveTextContent('1.250.000 đ');
    expect(kpiRefunded).toHaveTextContent('200.000 đ');
    expect(kpiNet).toHaveTextContent('1.050.000 đ');

    // 3. Bang Doanh thu theo ngay
    expect(screen.getByText('2026-11-10')).toBeInTheDocument();
    expect(screen.getByText('2026-11-11')).toBeInTheDocument();
    expect(screen.getByText('-200.000 đ')).toBeInTheDocument(); // Thu rong am

    // 4. Bang Don hang theo trang thai
    expect(screen.getByText('Đã giao hàng')).toBeInTheDocument();
    expect(screen.getByText('Đã xác nhận')).toBeInTheDocument();
    expect(screen.getByText('Đã hủy')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();

    // 5. Bang Top san pham ban chay
    expect(
      screen.getByRole('heading', { level: 2, name: 'Top 10 sản phẩm bán chạy' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Tính theo số lượng trong các đơn đã giao thành công (DELIVERED) trong kỳ (chưa trừ hàng trả/hoàn)',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Áo sơ mi oxford trắng')).toBeInTheDocument();
    expect(screen.getByText('Quần tây nam slim fit')).toBeInTheDocument();
    expect(screen.getByText('4.500.000 đ')).toBeInTheDocument();
  });

  it('hien thi canh bao NOT_READY khi chua co snapshot va cac bang trong', async () => {
    setup('/admin/reports', adminActor, () => reply(mockSummaryNotReady));

    expect(await screen.findByRole('heading', { name: 'Báo cáo bán hàng' })).toBeInTheDocument();
    expect(await screen.findByText(/▲ Chưa tổng hợp snapshot/)).toBeInTheDocument();

    expect(
      screen.getByText('Không có phát sinh doanh thu trong khoảng ngày này.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Chưa có đơn hàng nào được tạo trong khoảng ngày này.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Chưa có sản phẩm nào được giao thành công trong khoảng ngày này.'),
    ).toBeInTheDocument();
  });

  it('kiem tra hop le form bo loc va ngan submit khi from > to', async () => {
    setup();

    await screen.findByRole('heading', { name: 'Báo cáo bán hàng' });

    const fromInput = screen.getByLabelText('Từ ngày');
    const toInput = screen.getByLabelText('Đến ngày');
    const applyButton = screen.getByRole('button', { name: 'Áp dụng' });

    // Nhap from > to
    fireEvent.change(fromInput, { target: { value: '2026-11-20' } });
    fireEvent.change(toInput, { target: { value: '2026-11-10' } });
    fireEvent.click(applyButton);

    expect(
      await screen.findByText('Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.'),
    ).toBeInTheDocument();
  });

  it('tu choi khach hang thuong bang man hinh AdminForbidden', async () => {
    setup('/admin/reports', customerActor);

    expect(
      await screen.findByRole('heading', { name: /Không đủ quyền truy cập/i }),
    ).toBeInTheDocument();
  });

  it('hien thi bieu do doanh thu, bieu do trang thai, link top san pham va nut moc nhanh', async () => {
    setup();

    expect(await screen.findByTestId('daily-revenue-chart')).toBeInTheDocument();
    expect(screen.getByTestId('orders-status-chart')).toBeInTheDocument();

    // Hover/focus cot ngay thu hai cap nhat thanh tom tat
    const dayTwoBtn = screen.getByRole('button', { name: /2026-11-11/ });
    fireEvent.focus(dayTwoBtn);
    expect(screen.getByText('2026-11-11:')).toBeInTheDocument();

    // Link Top san pham tro ve chi tiet san pham admin
    const productLink = screen.getByRole('link', { name: 'Áo sơ mi oxford trắng' });
    expect(productLink).toHaveAttribute('href', '/admin/products/p-1');

    // Bam moc nhanh 7 ngay qua cap nhat o Tu ngay / Den ngay
    const preset7d = screen.getByRole('button', { name: '7 ngày qua' });
    fireEvent.click(preset7d);
    expect(preset7d).toHaveAttribute('aria-pressed', 'true');
  });

  it('gan mau va nhan dung cho cac OrderStatus tu backend (SHIPPED, PAYMENT_REVIEW, PARTIALLY_REFUNDED, REFUNDED)', async () => {
    setup('/admin/reports', adminActor, () =>
      reply({
        ...mockSummaryReady,
        ordersByStatus: [
          { status: 'SHIPPED', count: 4, percentage: 40 },
          { status: 'PAYMENT_REVIEW', count: 2, percentage: 20 },
          { status: 'PARTIALLY_REFUNDED', count: 2, percentage: 20 },
          { status: 'REFUNDED', count: 2, percentage: 20 },
        ],
      }),
    );

    const statusChart = await screen.findByTestId('orders-status-chart');
    expect(statusChart.querySelector('[title="Đang giao hàng: 40%"]')).not.toHaveStyle({
      background: 'var(--muted)',
    });
    expect(statusChart.querySelector('[title="Chờ đối soát thanh toán: 20%"]')).not.toHaveStyle({
      background: 'var(--muted)',
    });
    expect(statusChart.querySelector('[title="Hoàn tiền một phần: 20%"]')).not.toHaveStyle({
      background: 'var(--muted)',
    });
    expect(statusChart.querySelector('[title="Đã hoàn tiền: 20%"]')).not.toHaveStyle({
      background: 'var(--muted)',
    });

    expect(screen.getByText('Đang giao hàng')).toBeInTheDocument();
    expect(screen.getByText('Chờ đối soát thanh toán')).toBeInTheDocument();
    expect(screen.getByText('Hoàn tiền một phần')).toBeInTheDocument();
    expect(screen.getByText('Đã hoàn tiền')).toBeInTheDocument();
  });

  it('DailyRevenueChart quay ve nhan Ngay cao diem khi so ngay thu hep duoi chi so da chon', () => {
    const items30d = Array.from({ length: 10 }, (_, idx) => ({
      date: `2026-11-${String(idx + 1).padStart(2, '0')}`,
      collectedAmount: idx === 0 ? '900000.00' : '100000.00',
      refundedAmount: '0.00',
      netAmount: idx === 0 ? '900000.00' : '100000.00',
    }));

    const { rerender } = render(<DailyRevenueChart items={items30d} />);
    const lastDayBtn = screen.getByRole('button', { name: /2026-11-10/ });
    fireEvent.click(lastDayBtn);
    expect(screen.getByText('2026-11-10:')).toBeInTheDocument();

    rerender(<DailyRevenueChart items={items30d.slice(0, 7)} />);
    expect(screen.getByText('Ngày cao điểm (01/11):')).toBeInTheDocument();
  });

  it('DailyRevenueChart giu ghim ngay sau khi click va khong chong cot voi 90 diem du lieu', () => {
    const items90d = Array.from({ length: 90 }, (_, idx) => {
      const date = new Date(Date.UTC(2026, 7, 1 + idx)).toISOString().slice(0, 10);
      return {
        date,
        collectedAmount: idx === 0 ? '900000.00' : '150000.00',
        refundedAmount: '50000.00',
        netAmount: idx === 0 ? '850000.00' : '100000.00',
      };
    });

    const { container } = render(<DailyRevenueChart items={items90d} />);
    const svg = container.querySelector('svg')!;
    const [, , widthStr] = (svg.getAttribute('viewBox') ?? '').split(' ');
    expect(Number(widthStr)).toBeGreaterThanOrEqual(72 + 90 * 20);

    const day5Btn = screen.getByRole('button', { name: new RegExp(items90d[4]!.date) });
    fireEvent.mouseEnter(day5Btn);
    fireEvent.click(day5Btn);
    fireEvent.mouseLeave(day5Btn);
    expect(screen.getByText(`${items90d[4]!.date}:`)).toBeInTheDocument();
  });

  it('DailyRevenueChart khong lap ba moc 0 d khi tat ca ngay deu bang 0', () => {
    const emptyDays = [
      { date: '2026-11-10', collectedAmount: '0.00', refundedAmount: '0.00', netAmount: '0.00' },
      { date: '2026-11-11', collectedAmount: '0.00', refundedAmount: '0.00', netAmount: '0.00' },
    ];

    const { container } = render(<DailyRevenueChart items={emptyDays} />);
    expect(screen.getByText('Chưa có phát sinh:')).toBeInTheDocument();
    const zeroTicks = Array.from(container.querySelectorAll('svg text')).filter(
      (el) => el.textContent === '0 đ',
    );
    expect(zeroTicks).toHaveLength(1);
  });

  it('BUG-060 chan khoang 367 ngay (diff=366) o ca form lan parser URL nhung cho phep 366 ngay', async () => {
    // 2025-11-01 -> 2026-11-02 co 367 ngay bao gom 2 dau (diff=366): phai bi parser reset ve mac dinh
    const overRange = parseReportQueryParams(new URLSearchParams('from=2025-11-01&to=2026-11-02'));
    expect(overRange.from).not.toBe('2025-11-01');

    // 2025-11-01 -> 2026-11-01 co dung 366 ngay bao gom 2 dau (diff=365): hop le
    const exactRange = parseReportQueryParams(new URLSearchParams('from=2025-11-01&to=2026-11-01'));
    expect(exactRange.from).toBe('2025-11-01');
    expect(exactRange.to).toBe('2026-11-01');

    setup();
    await screen.findByRole('heading', { name: 'Báo cáo bán hàng' });

    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2025-11-01' } });
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));

    expect(
      await screen.findByText('Khoảng thời gian tối đa được tra cứu là 366 ngày.'),
    ).toBeInTheDocument();
  });

  it('BUG-061 hien canh bao snapshot cu khi giu mo trang qua 10 phut ma khong bam Lam moi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const startTime = new Date('2026-11-13T00:05:00.000Z');
      vi.setSystemTime(startTime);

      setup('/admin/reports', adminActor, () =>
        reply({
          ...mockSummaryReady,
          metadata: {
            ...mockSummaryReady.metadata!,
            lastCompletedAt: '2026-11-13T00:00:00.000Z',
          },
        }),
      );

      await screen.findByText(/● Sẵn sàng \(Snapshot v1\)/);
      expect(screen.queryByText(/Dữ liệu có thể đã cũ/)).not.toBeInTheDocument();

      // Troi qua 6 phut (tong 11 phut tu lastCompletedAt) ma khong bam Lam moi
      await vi.advanceTimersByTimeAsync(6 * 60 * 1000);

      expect(screen.getByText(/Dữ liệu có thể đã cũ/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('BUG-062 reportError tra thong bao tham so khong hop le cho HTTP 400 thay vi loi mang', () => {
    const error = new ApiError({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Khoang thoi gian toi da 366 ngay',
      path: '/api/admin/reports/summary',
      timestamp: '2026-11-13T00:00:00.000Z',
    });

    expect(reportError(error)).toBe('Khoảng ngày hoặc tham số báo cáo không hợp lệ.');
  });

  it('BUG-067 hien trang thai rong cho bang Don hang theo trang thai khi totalOrdersInCohort = 0 du BE tra du dong count = 0', async () => {
    setup('/admin/reports', adminActor, () =>
      reply({
        ...mockSummaryReady,
        summary: {
          ...mockSummaryReady.summary!,
          totalOrdersInCohort: 0,
        },
        ordersByStatus: [
          { status: 'DELIVERED', count: 0, percentage: 0 },
          { status: 'CONFIRMED', count: 0, percentage: 0 },
          { status: 'CANCELLED', count: 0, percentage: 0 },
        ],
      }),
    );

    expect(
      await screen.findByText('Chưa có đơn hàng nào được tạo trong khoảng ngày này.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('orders-status-chart')).not.toBeInTheDocument();
  });
});
