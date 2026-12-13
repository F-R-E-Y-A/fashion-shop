import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CategoryPage } from './CategoryPage.js';

const category = {
  id: 'c1',
  name: 'Áo',
  slug: 'ao',
  breadcrumb: [{ name: 'Áo', slug: 'ao' }],
  children: [],
};
const emptyPage = { items: [], total: 0, page: 1, pageSize: 20, totalPages: 1 };
const response = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
  }) as Response;
function LocationProbe() {
  const location = useLocation();
  return (
    <>
      <span data-testid="location">{location.search}</span>
      <span data-testid="pathname">{location.pathname}</span>
    </>
  );
}
function renderCategory(url = '/danh-muc/ao?page=2') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/danh-muc/:slug" element={<CategoryPage />} />
          <Route path="/tim-kiem" element={<p>Trang tìm kiếm</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => vi.unstubAllGlobals());
describe('CategoryPage (UC-03.1)', () => {
  it('đổi sort đưa page về 1 trên URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/categories/ao') ? category : emptyPage);
      }),
    );
    renderCategory();
    await screen.findByRole('heading', { name: 'ÁO' });
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'price_asc' } });
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
    expect(screen.getByTestId('location')).toHaveTextContent('sort=price_asc');
  });

  it('UC-03.2/AC1 tim trong danh muc tai cho: gui search kem categorySlug, giu q tren URL danh muc va hien chip Da hieu', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/categories/ao')) return response(category);
      if (!url.searchParams.get('search')) return response(emptyPage);
      return response({
        ...emptyPage,
        items: [
          {
            id: 'p-polo',
            name: 'Áo polo nữ',
            slug: 'ao-polo-nu',
            description: null,
            price: '199000',
            listPrice: null,
            imageUrl: null,
            brandName: null,
            categoryName: 'Áo thun',
            categorySlug: 'ao-thun',
            hoverImageUrl: null,
            colorSwatches: [],
            colorCount: 0,
          },
        ],
        total: 1,
        interpretation: {
          categorySlugs: [],
          audience: null,
          colorFamilies: [],
          sizes: [],
          minPrice: null,
          maxPrice: null,
          sort: null,
          termGroups: [['polo']],
          chips: [
            { kind: 'style', value: 'polo', label: 'Kiểu polo', source: 'polo', tokens: [0] },
          ],
          ignored: [],
        },
        relaxed: [],
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderCategory('/danh-muc/ao?colors=den&sort=price_asc&page=2');
    const input = await screen.findByRole('searchbox', { name: 'Tìm trong Áo' });
    const form = input.closest('form') as HTMLFormElement;
    fireEvent.change(input, { target: { value: '  polo  ' } });
    fireEvent.submit(form);

    // Khong chuyen sang /tim-kiem: cau nam tren URL cua trang danh muc, bo loc va sap xep giu nguyen.
    expect(screen.getByTestId('pathname')).toHaveTextContent('/danh-muc/ao');
    expect(screen.getByTestId('location')).toHaveTextContent(
      `?${new URLSearchParams({ q: 'polo', colors: 'den', sort: 'price_asc' })}`,
    );
    expect(await screen.findByText('Kiểu polo')).toBeInTheDocument();
    expect(screen.getByText('Đã hiểu')).toBeInTheDocument();
    const searched = fetchMock.mock.calls
      .map(([url]) => new URL(String(url)))
      .find((url) => url.pathname.endsWith('/products') && url.searchParams.has('search'));
    expect(Object.fromEntries(searched?.searchParams ?? [])).toMatchObject({
      categorySlug: 'ao',
      search: 'polo',
      colors: 'den',
      sort: 'price_asc',
      log: 'true',
    });
    expect(screen.getByRole('searchbox', { name: 'Tìm trong Áo' })).toHaveValue('polo');

    // Xoa tu khoa: o lai trang danh muc, bo q.
    fireEvent.click(screen.getByRole('button', { name: 'Xoá từ khoá' }));
    expect(screen.getByTestId('pathname')).toHaveTextContent('/danh-muc/ao');
    expect(screen.getByTestId('location')).not.toHaveTextContent('q=');
  });

  it('UC-03.1 chip danh muc con ghi so mon; chip Tat ca lay tong tu cay danh muc', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/categories/ao'))
          return response({
            ...category,
            children: [
              { name: 'Áo thun', slug: 'ao-thun', productCount: 120 },
              { name: 'Áo sơ mi', slug: 'ao-so-mi', productCount: 54 },
            ],
          });
        if (url.pathname.endsWith('/categories'))
          return response([{ id: 'c1', name: 'Áo', slug: 'ao', productCount: 174, children: [] }]);
        return response(emptyPage);
      }),
    );
    renderCategory('/danh-muc/ao');
    const chips = await screen.findByRole('navigation', { name: 'Nhóm danh mục' });
    expect(
      await within(chips).findByRole('link', { name: 'Tất cả, 174 sản phẩm' }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(chips).getByRole('link', { name: 'Áo thun, 120 sản phẩm' })).toHaveAttribute(
      'href',
      '/danh-muc/ao-thun',
    );
    expect(within(chips).getByRole('link', { name: 'Áo sơ mi, 54 sản phẩm' })).toBeInTheDocument();
  });

  it('UC-03.3/AC13 nhom "Dip mac" trong bo loc ap occasions len URL, chip dang loc ghi ten dip', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/categories/ao')) return response(category);
      return response({
        ...emptyPage,
        facets: {
          audience: [],
          categories: [],
          colors: [],
          sizes: [],
          price: [],
          occasions: [
            { value: 'cong-so', label: 'Công sở', count: 5 },
            { value: 'the-thao', label: 'Thể thao', count: 0 },
          ],
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderCategory('/danh-muc/ao');
    fireEvent.click(await screen.findByRole('button', { name: /^Lọc/ }));
    const dialog = screen.getByRole('dialog', { name: 'Bộ lọc' });
    expect(within(dialog).getByRole('heading', { name: 'Dịp mặc' })).toBeInTheDocument();
    // Dip khong con mon nao thi an, nhu cac nhom khac.
    expect(within(dialog).queryByRole('button', { name: /Thể thao/ })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Công sở/ }));
    expect(screen.getByTestId('location')).toHaveTextContent('occasions=cong-so');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('button', { name: 'Bỏ Dịp công sở' })).toBeInTheDocument();
    const filtered = fetchMock.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter((url) => url.pathname.endsWith('/products'))
      .at(-1);
    expect(filtered?.searchParams.get('occasions')).toBe('cong-so');
    expect(filtered?.searchParams.get('categorySlug')).toBe('ao');
  });

  it('nut Loc mo bo loc thanh hop thoai o moi be rong; Esc dong va tra focus ve nut', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/categories/ao') ? category : emptyPage);
      }),
    );
    renderCategory();
    const toggle = await screen.findByRole('button', { name: /^Lọc/ });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.getByRole('dialog', { name: 'Bộ lọc' })).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Đóng bộ lọc' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
  });

  it('404 có lối về trang chủ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return url.pathname.endsWith('/categories/ao')
          ? response(
              {
                statusCode: 404,
                code: 'NOT_FOUND',
                message: 'Không thấy',
                path: url.pathname,
                timestamp: new Date().toISOString(),
              },
              404,
            )
          : response(emptyPage);
      }),
    );
    renderCategory();
    expect(await screen.findByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  });

  it('hien ErrorNote va an san pham cu khi chuyen bo loc ma API san pham loi', async () => {
    let failProducts = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/categories/ao')) return response(category);
        if (failProducts) {
          return response(
            {
              statusCode: 500,
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Loi may chu',
              path: url.pathname,
              timestamp: new Date().toISOString(),
            },
            500,
          );
        }
        return response({
          items: [
            {
              id: 'p-1',
              name: 'Ao so mi trang',
              slug: 'ao-so-mi-trang',
              description: null,
              price: '299000',
              imageUrl: null,
              categoryName: 'Áo',
              categorySlug: 'ao',
              hoverImageUrl: null,
              colorSwatches: [],
              colorCount: 0,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
          totalPages: 1,
        });
      }),
    );

    renderCategory();
    expect(await screen.findByText('Ao so mi trang')).toBeInTheDocument();

    failProducts = true;
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'price_asc' } });

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được danh mục Áo.');
    expect(screen.queryByText('Ao so mi trang')).not.toBeInTheDocument();
  });
});
