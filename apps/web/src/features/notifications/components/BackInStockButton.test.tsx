import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { BackInStockButton } from './BackInStockButton.js';

const { request, session } = vi.hoisted(() => ({
  request: vi.fn(),
  session: {
    auth: null as {
      user: { id: string } | null;
      isLoading: boolean;
      authenticatedRequest: unknown;
    } | null,
  },
}));
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useOptionalAuth: () => session.auth,
}));

const PDP = '/san-pham/ao-thun?color=den&size=M';
const conflict = (code: string, message: string) =>
  new ApiError({
    statusCode: 409,
    code,
    message,
    path: '/api/back-in-stock/v1',
    timestamp: new Date().toISOString(),
  });
const calls = () =>
  request.mock.calls.map(
    ([path, options]) => `${(options as { method?: string })?.method ?? 'GET'} ${path}`,
  );

/** Nut tat trong luc doc trang thai; bam luc do khong lam gi, nen cho nut bat roi moi bam. */
async function ready(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

function LoginProbe() {
  const location = useLocation();
  return <p>từ {(location.state as { from?: string } | null)?.from}</p>;
}

function renderButton(onStale = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (variantId: string) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[PDP]}>
        <Routes>
          <Route
            path="/san-pham/:slug"
            element={<BackInStockButton variantId={variantId} onStale={onStale} />}
          />
          <Route path="/login" element={<LoginProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree('v1'));
  return { onStale, rerender: (variantId: string) => view.rerender(tree(variantId)) };
}

beforeEach(() => {
  request.mockReset();
  session.auth = null;
});

describe('BackInStockButton (UC-13.4)', () => {
  it('UC-13.4/AC1 khách vãng lai được đưa tới đăng nhập rồi quay về đúng biến thể, không gọi API', () => {
    renderButton();
    fireEvent.click(screen.getByRole('link', { name: 'Đăng nhập để nhận báo có hàng' }));
    expect(screen.getByText(`từ ${PDP}`)).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
  });

  it('đang khôi phục phiên thì chỉ hiện nút tắt, chưa mời đăng nhập', () => {
    session.auth = { user: null, isLoading: true, authenticatedRequest: request };
    renderButton();
    expect(screen.getByRole('button', { name: 'Báo khi có hàng' })).toBeDisabled();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('UC-13.4/AC2 đăng ký rồi hủy, nhãn đi theo trạng thái máy chủ trả về', async () => {
    session.auth = { user: { id: 'u1' }, isLoading: false, authenticatedRequest: request };
    request.mockImplementation(async (_path: string, options?: { method?: string }) => {
      if (options?.method === 'PUT') return { subscribed: true };
      if (options?.method === 'DELETE') return undefined;
      return { subscribed: false };
    });
    renderButton();
    fireEvent.click(await ready('Báo khi có hàng'));
    expect(await screen.findByRole('button', { name: 'Hủy báo có hàng' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('Đã đăng ký.');
    fireEvent.click(screen.getByRole('button', { name: 'Hủy báo có hàng' }));
    expect(await screen.findByRole('button', { name: 'Báo khi có hàng' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(calls()).toEqual([
      'GET /back-in-stock/v1',
      'PUT /back-in-stock/v1',
      'DELETE /back-in-stock/v1',
    ]);
  });

  it('UC-13.4/AC1 biến thể đã có hàng lại thì báo trang tải lại; hết lượt chờ thì chỉ hiện lỗi', async () => {
    session.auth = { user: { id: 'u1' }, isLoading: false, authenticatedRequest: request };
    const limit = conflict('BACK_IN_STOCK_LIMIT', 'Bạn đang chờ 20 biến thể.');
    const inStock = conflict('VARIANT_IN_STOCK', 'Biến thể này vẫn còn hàng.');
    request
      .mockResolvedValueOnce({ subscribed: false })
      .mockRejectedValueOnce(limit)
      .mockRejectedValueOnce(inStock);
    const { onStale } = renderButton();
    fireEvent.click(await ready('Báo khi có hàng'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn đang chờ 20 biến thể.');
    expect(onStale).not.toHaveBeenCalled();
    fireEvent.click(await ready('Báo khi có hàng'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('vẫn còn hàng'));
    expect(onStale).toHaveBeenCalledTimes(1);
  });

  it('đổi biến thể thì đọc lại trạng thái, lỗi của biến thể trước không ở lại', async () => {
    session.auth = { user: { id: 'u1' }, isLoading: false, authenticatedRequest: request };
    request
      .mockResolvedValueOnce({ subscribed: false })
      .mockRejectedValueOnce(conflict('BACK_IN_STOCK_LIMIT', 'Bạn đang chờ 20 biến thể.'))
      .mockResolvedValueOnce({ subscribed: true });
    const { rerender } = renderButton();
    fireEvent.click(await ready('Báo khi có hàng'));
    await screen.findByRole('alert');
    rerender('v2');
    expect(await screen.findByRole('button', { name: 'Hủy báo có hàng' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(calls()).toEqual([
      'GET /back-in-stock/v1',
      'PUT /back-in-stock/v1',
      'GET /back-in-stock/v2',
    ]);
  });
});
