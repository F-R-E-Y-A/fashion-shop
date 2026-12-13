import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { errorBody, jsonResponse } from '../test-support/catalog-fixtures.js';
import { look } from '../test-support/home-fixtures.js';
import { ProductLooks } from './ProductLooks.js';

function renderBlock(body: unknown, status = 200) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) => jsonResponse(body, status));
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProductLooks slug="so-mi-nu-no-hoa" productId="ao-1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('ProductLooks: khoi "Goi y phoi do" cua trang chi tiet (ADR-217)', () => {
  it('goi GET /products/:slug/looks?limit=2, hien the bo va danh dau mon dang xem', async () => {
    const fetchMock = renderBlock([look(), look({ id: 'look-2', title: 'Hằng ngày · Nữ 01' })]);
    expect(await screen.findByRole('heading', { level: 2, name: 'Gợi ý phối đồ' })).toBeVisible();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getAllByText('Đang xem')).toHaveLength(2);
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.pathname).toBe('/api/products/so-mi-nu-no-hoa/looks');
    expect(url.searchParams.get('limit')).toBe('2');
  });

  it('khong co bo nao thi an ca khoi, khong de tit tro', async () => {
    const fetchMock = renderBlock([]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('heading')).not.toBeInTheDocument());
    expect(document.body.textContent).toBe('');
  });

  it('loi thi an khoi (khoi phu khong lam hong trang)', async () => {
    const fetchMock = renderBlock(errorBody(500, '/api/products/so-mi-nu-no-hoa/looks'), 500);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText('Gợi ý phối đồ')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
