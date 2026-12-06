import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddToCartButton } from './AddToCartButton.js';

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function renderButton(request: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(request));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AddToCartButton variantId="v1" availableQuantity={5} />
    </QueryClientProvider>,
  );
}

describe('AddToCartButton: báo lỗi khi thêm vào giỏ (ADR-115)', () => {
  it('thêm vào giỏ mà hết giờ chờ: báo chưa rõ kết quả thay vì câu của trình duyệt', async () => {
    renderButton(async () => {
      throw new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Máy chủ phản hồi quá lâu. Chưa rõ thao tác đã được ghi nhận hay chưa, hãy kiểm tra lại trước khi thử lại.',
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('máy chủ từ chối (409 hết hàng): giữ nguyên câu của máy chủ', async () => {
    renderButton(
      async () =>
        ({
          ok: false,
          status: 409,
          json: async () => ({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'Sản phẩm đã hết hàng.',
            path: '/api/cart/items',
            timestamp: '2026-11-21T00:00:00Z',
          }),
        }) as Response,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sản phẩm đã hết hàng.');
  });

  it('BUG-079: đổi sang biến thể khác không còn hiển thị lỗi cũ của biến thể trước', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          ({
            ok: false,
            status: 409,
            json: async () => ({
              statusCode: 409,
              code: 'CONFLICT',
              message: 'Biến thể v1 đã hết hàng.',
              path: '/api/cart/items',
              timestamp: '2026-12-03T00:00:00Z',
            }),
          }) as Response,
      ),
    );
    const client = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <AddToCartButton variantId="v1" availableQuantity={5} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Biến thể v1 đã hết hàng.');

    rerender(
      <QueryClientProvider client={client}>
        <AddToCartButton variantId="v2" availableQuantity={5} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('viec 70: khi chua co variantId thi nut hien nhan "Chon co" va bi khoa', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AddToCartButton />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('button', { name: 'Chọn cỡ' })).toBeDisabled();
    expect(screen.getByText('Chọn cỡ để thêm vào giỏ.')).toBeInTheDocument();
  });
});
