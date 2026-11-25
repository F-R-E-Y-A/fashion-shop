import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { AdminSizeChartsPage } from './AdminSizeChartsPage.js';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/features/account', async (original) => ({
  ...(await original<typeof import('@/features/account')>()),
  useAuth: () => ({
    user: { id: 'admin' },
    authenticatedRequest: request,
    getSessionEpoch: () => 1,
  }),
}));

const chart = {
  id: 'chart',
  name: 'Bảng áo thun',
  fit: 'REGULAR',
  isActive: true,
  categoryId: null,
  version: 1,
  note: null,
  sizes: [],
  measurements: [],
  entries: [],
};
const copy = { ...chart, id: 'copy', name: 'Bảng áo thun (bản sao)', isActive: false };
const product = { id: 'product', name: 'Áo cotton' };
const page = <T,>(items: T[]) => ({ items, page: 1, totalPages: 1, total: items.length });

describe('Admin size charts', () => {
  it('UC-04.2/AC11, AC13, AC14 mở danh sách, gán sản phẩm và mở bản sao sau khi nhân bản', async () => {
    let assigned = false;
    let duplicated = false;
    request.mockImplementation(async (url: string, options?: { method?: string }) => {
      if (url === '/admin/size-charts?page=1') return page(duplicated ? [chart, copy] : [chart]);
      if (url === '/admin/size-charts/options')
        return { sizes: [], measurements: [], categories: [] };
      if (url === '/admin/size-charts/chart') return chart;
      if (url === '/admin/size-charts/copy') return copy;
      if (url === '/admin/size-charts/chart/products?page=1') {
        return page(assigned ? [{ ...product, sizeChartId: 'chart', inherited: false }] : []);
      }
      if (url === '/admin/size-charts/copy/products?page=1') return page([]);
      if (url.startsWith('/admin/products?q=')) return page([product]);
      if (url === '/admin/products/product/size-chart' && options?.method === 'PUT') {
        assigned = true;
        return undefined;
      }
      if (url === '/admin/size-charts/chart/duplicate' && options?.method === 'POST') {
        duplicated = true;
        return copy;
      }
      throw new Error(`Unexpected request ${url}`);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AdminSizeChartsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: chart.name }));
    fireEvent.change(await screen.findByLabelText('Tìm sản phẩm để gán'), {
      target: { value: 'cotton' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tìm', exact: true }));
    fireEvent.click(await screen.findByRole('button', { name: 'Gán bảng', exact: true }));
    const linked = within(screen.getByRole('region', { name: 'Sản phẩm dùng bảng' }));
    expect(await linked.findByRole('link', { name: product.name })).toHaveAttribute(
      'href',
      '/admin/products/product',
    );
    expect(request).toHaveBeenCalledWith(
      '/admin/products/product/size-chart',
      expect.objectContaining({ method: 'PUT', body: { sizeChartId: chart.id } }),
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Nhân bản bảng' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Nhân bản bảng' }));
    await waitFor(() => expect(screen.getByLabelText('Tên bảng')).toHaveValue(copy.name));
    expect(screen.getByLabelText('Đang hoạt động')).not.toBeChecked();
  });
});
