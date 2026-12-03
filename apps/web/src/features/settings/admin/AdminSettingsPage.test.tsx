import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { type AdminShopSettings, DEFAULT_HOMEPAGE_CMS } from '../settings.types.js';
import { AdminSettingsPage } from './AdminSettingsPage.js';

const mockRequest = vi.fn();
vi.mock('@/features/account', () => ({
  useAuth: () => ({
    user: { id: 'admin-1', email: 'admin@example.test', roles: ['ADMIN'] },
    authenticatedRequest: mockRequest,
    getSessionEpoch: () => 1,
  }),
  useAdminForbidden: () => ({
    forbidden: false,
    guardQuery: <T,>(fn: () => Promise<T>) => fn(),
    markForbidden: vi.fn(),
  }),
  AdminForbidden: () => <div>Không có quyền</div>,
  adminAccessGeneration: () => 1,
  SessionChangedError: class SessionChangedError extends Error {},
  shouldRetryAdminQuery: () => false,
}));

function sampleSettings(overrides: Partial<AdminShopSettings> = {}): AdminShopSettings {
  return {
    shopName: 'F.R.E.Y.A.',
    taxCode: '0312345678',
    hotline: '1900 6868',
    freeShipThreshold: '500000.00',
    lowStockThreshold: 5,
    homepage: DEFAULT_HOMEPAGE_CMS,
    updatedAt: '2026-12-03T10:00:00.000Z',
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  mockRequest.mockReset();
  vi.unstubAllGlobals();
});

describe('AdminSettingsPage (PH-03)', () => {
  it('hiển thị đầy đủ thông tin shop, ngưỡng freeship, ngưỡng tồn thấp và CMS trang chủ từ API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    renderPage();

    expect(await screen.findByLabelText(/Tên cửa hàng/i)).toHaveValue('F.R.E.Y.A.');
    expect(
      screen.getByRole('heading', { level: 1, name: /Cài đặt cửa hàng/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Mã số thuế/i)).toHaveValue('0312345678');
    expect(screen.getByLabelText(/Hotline/i)).toHaveValue('1900 6868');
    expect(screen.getByLabelText(/Ngưỡng miễn phí vận chuyển/i)).toHaveValue(500000);
    expect(screen.getByLabelText(/Ngưỡng cảnh báo tồn thấp/i)).toHaveValue(5);
    expect(screen.getByLabelText(/Tiêu đề banner chính/i)).toHaveValue(
      'Kiêu hãnh qua sự hiện diện.',
    );
    expect(screen.getByDisplayValue('Hàng mới về')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Nổi bật')).toBeInTheDocument();
  });

  it('PH-03/AC1 & AC2: gửi PATCH /admin/settings khi admin sửa ngưỡng freeship, tồn thấp và CMS trang chủ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    const initial = sampleSettings();
    const updated = sampleSettings({
      shopName: 'FREYA Flagship',
      freeShipThreshold: '300000.00',
      lowStockThreshold: 12,
      updatedAt: '2026-12-03T10:05:00.000Z',
    });
    mockRequest.mockResolvedValueOnce(initial).mockResolvedValueOnce(updated);

    const user = userEvent.setup();
    renderPage();

    const shopInput = await screen.findByLabelText(/Tên cửa hàng/i);
    await user.clear(shopInput);
    await user.type(shopInput, 'FREYA Flagship');

    const freeShipInput = screen.getByLabelText(/Ngưỡng miễn phí vận chuyển/i);
    await user.clear(freeShipInput);
    await user.type(freeShipInput, '300000');

    const lowStockInput = screen.getByLabelText(/Ngưỡng cảnh báo tồn thấp/i);
    await user.clear(lowStockInput);
    await user.type(lowStockInput, '12');

    const heroTitle = screen.getByLabelText(/Tiêu đề banner chính/i);
    await user.clear(heroTitle);
    await user.type(heroTitle, 'Bộ sưu tập Thu Đông');

    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => {
      expect(mockRequest).toHaveBeenCalledWith(
        '/admin/settings',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    const patchCall = mockRequest.mock.calls.find(
      ([path, opts]) => path === '/admin/settings' && opts?.method === 'PATCH',
    );
    const sentBody = patchCall?.[1]?.body;
    expect(sentBody).toMatchObject({
      shopName: 'FREYA Flagship',
      freeShipThreshold: 300000,
      lowStockThreshold: 12,
      expectedUpdatedAt: '2026-12-03T10:00:00.000Z',
      homepage: expect.objectContaining({
        hero: expect.objectContaining({ title: 'Bộ sưu tập Thu Đông' }),
      }),
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Đã lưu cài đặt/i);
  });

  it('chặn lưu trên client khi URL banner không an toàn (javascript:)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    const user = userEvent.setup();
    renderPage();

    const imgInput = await screen.findByLabelText(/Đường dẫn ảnh banner/i);
    fireEvent.change(imgInput, { target: { value: 'javascript:alert(1)' } });
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/URL/i);
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('báo xung đột 409 rõ ràng khi phiên khác đã cập nhật cài đặt trước', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings()).mockRejectedValueOnce(
      new ApiError({
        statusCode: 409,
        code: 'SETTINGS_CONFLICT',
        message: 'Cài đặt vừa được cập nhật ở nơi khác.',
        path: '/api/admin/settings',
        timestamp: '2026-12-03T10:00:00.000Z',
      }),
    );

    const user = userEvent.setup();
    renderPage();

    const hotlineInput = await screen.findByLabelText(/Hotline/i);
    await user.type(hotlineInput, '9');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/cập nhật ở nơi khác/i);
  });

  it('chặn lưu khi ô ngưỡng freeship để trống (không tự biến thành 0)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(sampleSettings());

    const user = userEvent.setup();
    renderPage();

    const freeShipInput = await screen.findByLabelText(/Ngưỡng miễn phí vận chuyển/i);
    await user.clear(freeShipInput);
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Ngưỡng miễn phí vận chuyển không được để trống/i,
    );
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('chặn lưu khi khối sản phẩm nguồn search có từ khóa ngắn hơn 2 ký tự', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockResolvedValueOnce(
      sampleSettings({
        homepage: {
          ...DEFAULT_HOMEPAGE_CMS,
          productBlocks: [
            {
              id: 'search-block',
              eyebrow: 'Tìm',
              title: 'Khối tìm kiếm',
              source: 'search',
              query: 'polo',
              limit: 8,
              linkLabel: 'Xem',
              linkUrl: '/tim-kiem',
              enabled: true,
            },
          ],
        },
      }),
    );

    const user = userEvent.setup();
    renderPage();

    const queryInput = await screen.findByLabelText(/Từ khóa tìm kiếm/i);
    await user.clear(queryInput);
    await user.type(queryInput, 'M');
    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/ít nhất 2 ký tự/i);
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('giữ nguyên expectedUpdatedAt từ thời điểm tạo bản nháp dù query nền cập nhật mốc mới', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    const v1 = sampleSettings({ updatedAt: '2026-12-03T10:00:00.000Z' });
    const v2 = sampleSettings({ updatedAt: '2026-12-03T10:09:00.000Z' });
    mockRequest.mockResolvedValueOnce(v1).mockResolvedValueOnce(v2);

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminSettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const hotlineInput = await screen.findByLabelText(/Hotline/i);
    await user.type(hotlineInput, '9');

    // Mo phong query nen tai lai ban moi v2 trong luc admin dang giu ban nhap tu v1
    client.setQueryData(['session', 'admin', 'settings', 'admin-1'], v2);

    await user.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() => {
      const patchCall = mockRequest.mock.calls.find(
        ([path, opts]) => path === '/admin/settings' && opts?.method === 'PATCH',
      );
      expect(patchCall?.[1]?.body?.expectedUpdatedAt).toBe('2026-12-03T10:00:00.000Z');
    });
  });

  it('hiện trạng thái lỗi và nút Thử lại khi tải cài đặt thất bại', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ enabled: false, maxBytes: 5242880, formats: ['jpg'] }), {
            status: 200,
          }),
      ),
    );
    mockRequest.mockRejectedValueOnce(
      new ApiError({
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Lỗi máy chủ',
        path: '/api/admin/settings',
        timestamp: '2026-12-03T10:00:00.000Z',
      }),
    );

    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent(/Không tải được cài đặt/i);
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
  });
});
