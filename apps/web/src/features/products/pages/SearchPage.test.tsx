import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  categoryTree,
  errorBody,
  facets,
  interpretation,
  jsonResponse,
  product,
  productPage,
} from '../test-support/catalog-fixtures.js';
import { SearchPage } from './SearchPage.js';

function Where() {
  const location = useLocation();
  return <span data-testid="where">{location.search}</span>;
}

function renderPage(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/tim-kiem" element={<SearchPage />} />
        </Routes>
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** fetch gia: `products` la ham tra ve Response cho /products; danh muc luon co. */
function stubFetch(products: (url: URL) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/categories')) return jsonResponse(categoryTree);
      if (url.pathname.endsWith('/products')) return products(url);
      throw new Error(`Unexpected fetch ${url.pathname}`);
    }),
  );
}

const productCalls = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) => new URL(String(url)))
    .filter((url) => url.pathname.endsWith('/products'));

const results = (extra = {}) =>
  productPage([product(), product({ id: 'p2', name: 'Áo Polo Nam', slug: 'ao-polo-nam' })], {
    interpretation,
    relaxed: [],
    facets,
    ...extra,
  });

afterEach(() => vi.unstubAllGlobals());

describe('SearchPage (UC-03.2, UC-03.3)', () => {
  it('goi API voi cau tim, bo loc tu duong dan va facets=true', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage(
      '/tim-kiem?q=polo+n%E1%BB%AF&colors=den&sizes=m&minPrice=1000&sort=price_asc&page=2',
    );
    await screen.findByRole('heading', { name: 'Kết quả cho “polo nữ”' });
    const query = productCalls()[0]?.searchParams;
    expect(Object.fromEntries(query ?? [])).toMatchObject({
      search: 'polo nữ',
      colors: 'den',
      sizes: 'M',
      minPrice: '1000',
      sort: 'price_asc',
      page: '2',
      pageSize: '20',
      facets: 'true',
    });
  });

  it('ba trang thai: dang tai, ket qua kem so dem, va danh sach san pham', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage('/tim-kiem?q=polo');
    expect(screen.getByRole('status', { name: 'Đang tải' })).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 }),
    ).toBeInTheDocument();
    expect(screen.getByText('2 sản phẩm', { selector: 'p' })).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });

  it('loi may chu: bao loi kem nut thu lai', async () => {
    let calls = 0;
    stubFetch(() => {
      calls += 1;
      return calls === 1
        ? jsonResponse(errorBody(500, '/api/products'), 500)
        : jsonResponse(results());
    });
    renderPage('/tim-kiem?q=polo');
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được kết quả.');
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(
      await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 }),
    ).toBeInTheDocument();
  });

  it('UC-03.2/E1 khong co ket qua: goi y danh muc goc (an danh muc 0) va cau mau', async () => {
    stubFetch(() => jsonResponse(productPage([], { interpretation, relaxed: [], facets })));
    renderPage('/tim-kiem?q=xyzqwv');
    expect(
      await screen.findByRole('heading', { name: 'Không có sản phẩm nào khớp.' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Áo' })).toHaveAttribute('href', '/danh-muc/ao');
    expect(screen.getByRole('link', { name: 'Quần' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đồ rỗng' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'polo nữ trắng dưới 100k' })).toHaveAttribute(
      'href',
      `/tim-kiem?q=${encodeURIComponent('polo nữ trắng dưới 100k')}`,
    );
  });

  it('UC-03.2/AC15 hang cua hang chua ban: noi ro chua ban va van goi y danh muc', async () => {
    stubFetch(() =>
      jsonResponse(
        productPage([], { interpretation, relaxed: [], unavailable: ['túi xách'], facets }),
      ),
    );
    renderPage(`/tim-kiem?${new URLSearchParams({ q: 'túi xách nữ' })}`);
    expect(
      await screen.findByRole('heading', { name: 'Cửa hàng chưa bán túi xách.' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Thử bỏ bớt một ý/)).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Áo' })).toHaveAttribute('href', '/danh-muc/ao');
  });

  it('UC-03.2/AC18 tu go sai da sua: noi ro dang tim theo tu nao', async () => {
    stubFetch(() =>
      jsonResponse(
        productPage([product({ name: 'Khoác nỉ nữ' })], {
          interpretation: {
            ...interpretation,
            corrections: [{ from: 'khaoc', to: 'khoác', token: 1 }],
          },
          relaxed: [],
          facets,
        }),
      ),
    );
    renderPage(`/tim-kiem?${new URLSearchParams({ q: 'ao khaoc nu' })}`);
    expect(await screen.findByText('Đang tìm “khoác” thay cho “khaoc”.')).toBeInTheDocument();
  });

  it('UC-03.2/AC19 cum khong khop: bao khong tim thay, goi y tach rieng, co loi xem ca phan con lai', async () => {
    stubFetch(() =>
      jsonResponse(
        productPage([], {
          interpretation,
          relaxed: [],
          unmatched: ['hoodie'],
          related: { items: [product({ name: 'Áo nỉ có mũ' })], total: 186, query: 'áo' },
          facets,
        }),
      ),
    );
    renderPage(`/tim-kiem?${new URLSearchParams({ q: 'áo hoodie' })}`);
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy “hoodie”.' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/không phải kết quả tìm kiếm/)).toBeInTheDocument();
    expect(screen.getByText('0 sản phẩm')).toBeInTheDocument();
    const related = screen.getByRole('region', { name: 'Gợi ý gần nhất' });
    expect(
      within(related).getByRole('heading', { name: 'Áo nỉ có mũ', level: 3 }),
    ).toBeInTheDocument();
    expect(
      within(related).getByRole('link', { name: 'Xem tất cả 186 sản phẩm cho “áo”' }),
    ).toHaveAttribute('href', `/tim-kiem?q=${encodeURIComponent('áo')}`);
    // Da co goi y rieng thi khong lap lai danh muc goc va cau mau.
    expect(screen.queryByRole('link', { name: 'Quần' })).not.toBeInTheDocument();
  });

  it('UC-03.2/AC19 cum khong khop ma khong co goi y: van goi y danh muc goc', async () => {
    stubFetch(() =>
      jsonResponse(productPage([], { interpretation, relaxed: [], unmatched: ['hoodie'], facets })),
    );
    renderPage('/tim-kiem?q=hoodie');
    expect(
      await screen.findByRole('heading', { name: 'Không tìm thấy “hoodie”.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Gợi ý gần nhất' })).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Áo' })).toHaveAttribute('href', '/danh-muc/ao');
  });

  it('UC-03.2/E1 noi truy van vi mot cum khong khop: noi ro cum do', async () => {
    stubFetch(() =>
      jsonResponse(
        productPage([product()], {
          interpretation,
          relaxed: ['bỏ từ khoá tự do'],
          unmatched: ['tây'],
          facets,
        }),
      ),
    );
    renderPage(`/tim-kiem?${new URLSearchParams({ q: 'sơ mi nữ dài tây' })}`);
    expect(
      await screen.findByText(
        'Không tìm thấy “tây”. Cửa hàng đã bỏ từ khoá tự do và hiện các sản phẩm gần nhất.',
      ),
    ).toBeInTheDocument();
  });

  it('chip "Da hieu" lay tu interpretation; bam x bo dung nhung chu da sinh ra chip', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage(`/tim-kiem?${new URLSearchParams({ q: 'polo nữ trắng dưới 100k' })}`);
    const row = (await screen.findByText('Đã hiểu')).parentElement as HTMLElement;
    for (const label of ['Áo polo', 'Nữ', 'Màu trắng', 'Dưới 100.000 ₫']) {
      expect(within(row).getByText(label)).toBeInTheDocument();
    }
    fireEvent.click(within(row).getByRole('button', { name: 'Bỏ Nữ' }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      `?${new URLSearchParams({ q: 'polo trắng dưới 100k' })}`,
    );
    fireEvent.click(within(row).getByRole('button', { name: 'Bỏ Dưới 100.000 ₫' }));
    expect(screen.getByTestId('where')).toHaveTextContent(
      `?${new URLSearchParams({ q: 'polo trắng' })}`,
    );
  });

  it('bo loc tuong minh hien o dong "Bo loc" va bo duoc rieng', async () => {
    stubFetch(() => jsonResponse(results({ interpretation: { ...interpretation, chips: [] } })));
    renderPage('/tim-kiem?colors=den&sizes=M');
    // Nhan mau cho toi khi facets ve; luc do moi la "Màu đen".
    const chip = await screen.findByText('Màu đen');
    const row = chip.parentElement as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Bỏ Cỡ M' }));
    expect(screen.getByTestId('where')).toHaveTextContent('?colors=den');
    expect(screen.getByTestId('where')).not.toHaveTextContent('sizes');
  });

  it('"Xoa tat ca" xoa ca cau lan bo loc', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage('/tim-kiem?q=polo&colors=den');
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá tất cả' }));
    expect(screen.getByTestId('where')).toHaveTextContent('');
    expect(screen.getByTestId('where').textContent).toBe('');
  });

  it('UC-03.2 nới truy vấn: hộp chữ nêu rõ đã bỏ ý nào', async () => {
    stubFetch(() => jsonResponse(results({ relaxed: ['bỏ lọc giá', 'bỏ lọc màu'] })));
    renderPage('/tim-kiem?q=polo+trang+duoi+1k');
    expect(
      await screen.findByText(
        /Không có sản phẩm nào khớp đủ mọi ý của câu\. Cửa hàng đã bỏ lọc giá, bỏ lọc màu và hiện các sản phẩm gần nhất\./,
      ),
    ).toBeInTheDocument();
  });

  it('"Liên quan nhất" chỉ có khi có câu tìm', async () => {
    stubFetch(() => jsonResponse(results()));
    const first = renderPage('/tim-kiem?q=polo');
    await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 });
    expect(
      within(screen.getByLabelText('Sắp xếp')).getByRole('option', { name: 'Liên quan nhất' }),
    ).toBeInTheDocument();
    first.unmount();

    stubFetch(() => jsonResponse(results({ interpretation: undefined })));
    renderPage('/tim-kiem');
    await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 });
    expect(screen.queryByRole('option', { name: 'Liên quan nhất' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tất cả sản phẩm' })).toBeInTheDocument();
  });

  it('doi sap xep ve trang 1 tren duong dan; dau sao "1 ky tu" khong goi API', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage('/tim-kiem?q=polo&page=3');
    await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 });
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'price_desc' } });
    expect(screen.getByTestId('where')).toHaveTextContent('sort=price_desc');
    expect(screen.getByTestId('where')).not.toHaveTextContent('page=');
  });

  it('cau 1 ky tu khong goi API theo cau, nhac nhap it nhat 2 ky tu', async () => {
    stubFetch(() => jsonResponse(results({ interpretation: undefined })));
    renderPage('/tim-kiem?q=a');
    await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 });
    expect(productCalls()[0]?.searchParams.has('search')).toBe(false);
    expect(screen.getByText('Nhập ít nhất 2 ký tự để tìm theo câu.')).toBeInTheDocument();
  });

  it('gui lai o nhap lon dat q moi va ve trang 1', async () => {
    stubFetch(() => jsonResponse(results()));
    renderPage('/tim-kiem?q=polo&page=2');
    await screen.findByRole('heading', { name: 'Áo Polo Nam', level: 3 });
    const input = screen.getByRole('searchbox', { name: 'Tìm sản phẩm' });
    fireEvent.change(input, { target: { value: '  quần tây  ' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(screen.getByTestId('where')).toHaveTextContent(
      `?${new URLSearchParams({ q: 'quần tây' })}`,
    );
  });

  it('UC-03.3/AC13 mo tu o dip (?occasions=cong-so): goi API theo dip, chip dang loc ghi ten dip', async () => {
    stubFetch(() =>
      jsonResponse(
        results({
          interpretation: undefined,
          facets: { ...facets, occasions: [{ value: 'cong-so', label: 'Công sở', count: 2 }] },
        }),
      ),
    );
    renderPage('/tim-kiem?occasions=cong-so');
    await screen.findByRole('heading', { name: 'Sản phẩm đã lọc' });
    expect(productCalls()[0]?.searchParams.get('occasions')).toBe('cong-so');
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ Dịp công sở' }));
    expect(screen.getByTestId('where')).not.toHaveTextContent('occasions=');
  });
});
