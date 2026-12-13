import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiRequest, type ApiRequestOptions } from '@/core';

import { ProductDetailPage } from './ProductDetailPage.js';

/** Khach da dang nhap, khong dung ca AuthProvider: yeu cau co phien di thang toi fetch gia. */
vi.mock('@/features/account', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/account')>()),
  useOptionalAuth: () => ({
    user: { id: 'u1' },
    isLoading: false,
    authenticatedRequest: signedRequest,
  }),
}));
const signedRequest = <T,>(path: string, options?: ApiRequestOptions) =>
  apiRequest<T>(path, { ...options, accessToken: 'test-token' });

const card = (slug: string, name: string) => ({
  id: `id-${slug}`,
  slug,
  name,
  description: null,
  price: '299000',
  listPrice: null,
  imageUrl: null,
  brandName: 'Mộc',
  categoryName: 'Áo thun',
  categorySlug: 'ao-thun',
  hoverImageUrl: null,
  colorSwatches: [],
  colorCount: 0,
});
const detail = {
  ...card('mau-thu', 'Mẫu thử'),
  material: null,
  careInstructions: null,
  breadcrumb: [{ name: 'Áo thun', slug: 'ao-thun' }],
  colors: [],
  images: [{ url: '/common.jpg', alt: null, colorCode: null }],
  variants: [
    { id: 'v1', sku: 'MAU-S', colorCode: null, sizeCode: 'S', price: '299000', listPrice: null },
  ],
};
const response = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe('ProductDetailPage: Đã xem gần đây (UC-03.4)', () => {
  it('UC-03.4/AC8 khách đã đăng nhập mở trang: ghi lượt xem, mục Đã xem nằm sau mục gợi ý', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(input));
      if (pathname.endsWith('/recently-viewed')) {
        return init?.method === 'POST'
          ? response(undefined, 204)
          : response([card('mau-thu', 'Mẫu thử'), card('da-xem', 'Áo đã xem')]);
      }
      if (pathname.endsWith('/related')) return response([card('goi-y', 'Áo gợi ý')]);
      return response(detail);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter initialEntries={['/san-pham/mau-thu']}>
          <Routes>
            <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const seen = await screen.findByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' });
    const suggested = screen.getByRole('heading', { name: 'CÓ THỂ BẠN SẼ THÍCH' });
    expect(suggested.compareDocumentPosition(seen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // San pham dang mo khong tu xuat hien trong muc Da xem cua chinh no.
    expect(screen.getByRole('heading', { name: 'Áo đã xem' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Mẫu thử' })).toHaveLength(1);

    const recorded = fetchMock.mock.calls.filter(
      ([input, init]) => String(input).endsWith('/recently-viewed') && init?.method === 'POST',
    );
    expect(recorded).toHaveLength(1);
    expect(recorded[0][1]?.body).toBe(JSON.stringify({ slug: 'mau-thu' }));
    expect(recorded[0][1]?.headers).toMatchObject({ Authorization: 'Bearer test-token' });
  });
});
