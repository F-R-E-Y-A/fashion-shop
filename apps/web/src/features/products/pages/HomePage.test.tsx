import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_PUBLIC_SHOP_SETTINGS } from '@/features/settings';

import type { HomeData } from '../api/index.js';
import { errorBody, jsonResponse, product } from '../test-support/catalog-fixtures.js';
import { homeData, look } from '../test-support/home-fixtures.js';
import { HomePage } from './HomePage.js';

function Where() {
  const location = useLocation();
  return <span data-testid="where">{location.pathname + location.search}</span>;
}

function renderHome() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

type Handler = (url: URL) => Response | undefined;

/** fetch gia: `home` la than GET /home; `handler` tra loi rieng tung yeu cau khac. */
function stubFetch(home: HomeData = homeData(), handler: Handler = () => undefined) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const custom = handler(url);
      if (custom) return custom;
      if (url.pathname.endsWith('/home')) return jsonResponse(home);
      if (url.pathname.endsWith('/settings/public')) {
        return jsonResponse(DEFAULT_PUBLIC_SHOP_SETTINGS);
      }
      if (url.pathname.endsWith('/search/hints')) return jsonResponse({ hints: [] });
      return jsonResponse(errorBody(404, url.pathname), 404);
    }),
  );
}

const calls = () => vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).pathname);

afterEach(() => vi.unstubAllGlobals());

describe('HomePage (UC-03.1, PH-01 dot 3: GET /home)', () => {
  it('hero V2.1: tit mac dinh, bieu tuong thuong hieu, o tim kiem cau noi va bon chip goi y', () => {
    stubFetch();
    renderHome();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Hôm nay bạn đi đâu?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /^Biểu tượng F\.R\.E\.Y\.A\./ })).toBeInTheDocument();
    expect(screen.getByText('Kiêu hãnh qua sự hiện diện.')).toBeInTheDocument();
    // Anh hero mac dinh cu da bo: khong con anh nao trong hero khi quan tri chua dat anh rieng.
    expect(screen.queryByAltText('Bộ sưu tập thời trang F.R.E.Y.A.')).not.toBeInTheDocument();
    const hero = screen.getByRole('search');
    expect(within(hero).getByLabelText('Tìm sản phẩm bằng câu nói tự nhiên')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Áo khoác nam' })).toHaveAttribute(
      'href',
      `/tim-kiem?q=${encodeURIComponent('Áo khoác nam')}`,
    );
  });

  it('gui o tim kiem cua hero toi /tim-kiem; o trong thi tim theo cau goi y dang hien', () => {
    stubFetch();
    renderHome();
    const input = screen.getByLabelText('Tìm sản phẩm bằng câu nói tự nhiên');
    fireEvent.change(input, { target: { value: '  quần tây nữ  ' } });
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    expect(screen.getByTestId('where')).toHaveTextContent(
      `/tim-kiem?q=${encodeURIComponent('quần tây nữ')}`,
    );
  });

  it('o trong thi dung placeholder lam cau tim', () => {
    stubFetch();
    renderHome();
    fireEvent.submit(screen.getByRole('search'));
    expect(screen.getByTestId('where')).toHaveTextContent(
      `/tim-kiem?q=${encodeURIComponent('polo nữ trắng dưới 100k')}`,
    );
  });

  it('mot loi goi GET /home cho ca trang: khong con goi /products, /categories rieng le', async () => {
    stubFetch();
    renderHome();
    expect(await screen.findByText('42 món · Nam và Nữ')).toBeInTheDocument();
    expect(calls().filter((path) => path.endsWith('/home'))).toHaveLength(1);
    expect(calls().some((path) => path.endsWith('/products'))).toBe(false);
    expect(calls().some((path) => path.endsWith('/categories'))).toBe(false);
  });

  it('dang tai: khung xuong duoi hero; xong thi thu tu khoi theo ban mau V2.1', async () => {
    stubFetch(
      homeData({
        blocks: [
          ...homeData().blocks,
          {
            id: 'ao',
            title: 'Áo chọn lọc',
            eyebrow: '',
            linkUrl: '',
            linkLabel: '',
            items: [product({ id: 'ao-x', name: 'Áo chọn', slug: 'ao-chon' })],
          },
        ],
      }),
    );
    renderHome();
    expect(screen.getByRole('status', { name: 'Đang tải trang chủ' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Mặc cùng nhau' });
    expect(screen.queryByRole('status', { name: 'Đang tải trang chủ' })).not.toBeInTheDocument();
    const order = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(order).toEqual([
      'Khám phá theo dịp mặc',
      'Hàng mới về',
      'Mặc cùng nhau',
      'Danh mục',
      'Áo chọn lọc',
    ]);
  });

  it('hang moi ve la luoi san pham; khoi Noi bat rong thi an ca khoi', async () => {
    stubFetch();
    renderHome();
    const list = await screen.findByRole('list', { name: 'Hàng mới về' });
    expect(within(list).getByRole('heading', { name: 'Mẫu mới', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hàng mới về', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem tất cả' })).toHaveAttribute('href', '/tim-kiem');
    expect(screen.queryByRole('heading', { name: 'Nổi bật' })).not.toBeInTheDocument();
  });

  it('o dip: dan toi href cua may chu, hien so mon va anh; dip chua co dong mo ta van hien ten', async () => {
    stubFetch();
    renderHome();
    const office = await screen.findByRole('link', { name: /Công sở/ });
    expect(office).toHaveAttribute('href', '/tim-kiem?occasions=cong-so');
    expect(within(office).getByText('12 món')).toBeInTheDocument();
    expect(within(office).getByText('Đi làm, họp, gặp khách')).toBeInTheDocument();
    expect(office.querySelector('img')).toHaveAttribute('src', '/dip-cong-so.jpg');
    const sport = screen.getByRole('link', { name: /Thể thao/ });
    expect(sport.querySelectorAll('img')).toHaveLength(0);
  });

  it('khoi Phoi do: the bo phoi tu GET /home, toi da bon bo', async () => {
    stubFetch(
      homeData({
        looks: ['1', '2', '3', '4', '5'].map((n) => look({ id: `l${n}`, title: `Bộ ${n}` })),
      }),
    );
    renderHome();
    const section = (await screen.findByRole('heading', { name: 'Mặc cùng nhau' })).closest(
      'section',
    ) as HTMLElement;
    expect(within(section).getByText('Áo này mặc với quần nào?')).toBeInTheDocument();
    expect(
      within(section)
        .getAllByRole('article')
        .map((card) => card.textContent),
    ).toHaveLength(4);
    expect(within(section).queryByText('Bộ 5')).not.toBeInTheDocument();
  });

  it('khong co bo phoi thi an ca khoi Phoi do, khong de tit tro', async () => {
    stubFetch(homeData({ looks: [] }));
    renderHome();
    expect(await screen.findByRole('heading', { name: 'Danh mục' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mặc cùng nhau' })).not.toBeInTheDocument();
  });

  it('o danh muc: anh, so mon va nhom con theo API; anh rieng cua danh muc dung alt quan tri', async () => {
    stubFetch();
    renderHome();
    const tiles = (await screen.findByRole('heading', { name: 'Danh mục' })).closest(
      'section',
    ) as HTMLElement;
    const shirts = within(tiles).getByRole('link', { name: 'Xem tất cả áo' });
    expect(shirts).toHaveAttribute('href', '/danh-muc/ao');
    expect(within(shirts).getByText('10')).toBeInTheDocument();
    expect(shirts.querySelector('img')).toHaveAttribute('src', '/bia-ao.jpg');
    expect(shirts.querySelector('img')).toHaveAttribute('alt', '');
    expect(within(tiles).getByAltText('Quần âu ống rộng')).toHaveAttribute('src', '/bia-quan.jpg');
    expect(within(tiles).getByRole('link', { name: 'Áo polo · 6' })).toHaveAttribute(
      'href',
      '/danh-muc/ao-polo',
    );
  });

  it('cuoi khoi danh muc: lien ket tat ca kem so mon that va Do nu / Do nam theo doi tuong co san pham', async () => {
    stubFetch();
    renderHome();
    expect(await screen.findByRole('link', { name: 'Tất cả 42 món' })).toHaveAttribute(
      'href',
      '/tim-kiem',
    );
    expect(screen.getByRole('link', { name: 'Đồ nữ' })).toHaveAttribute(
      'href',
      '/tim-kiem?audience=nu',
    );
    expect(screen.getByRole('link', { name: 'Đồ nam' })).toHaveAttribute(
      'href',
      '/tim-kiem?audience=nam',
    );
  });

  it('loi tai trang chu: hero van dung, bao loi kem nut thu lai', async () => {
    let attempts = 0;
    stubFetch(homeData(), (url) => {
      if (!url.pathname.endsWith('/home')) return undefined;
      attempts += 1;
      return attempts === 1 ? jsonResponse(errorBody(500, '/api/home'), 500) : undefined;
    });
    renderHome();
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được trang chủ.');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    // Khong co so that thi dong meta chi con khau hieu.
    expect(screen.queryByText(/món ·/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByRole('heading', { name: 'Mẫu mới', level: 3 })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('cua hang rong: bao rong, khong ve khoi nao', async () => {
    stubFetch(
      homeData({
        summary: { productCount: 0, audiences: [] },
        occasionTiles: [],
        categoryTiles: [],
        looks: [],
        blocks: [],
      }),
    );
    renderHome();
    expect(await screen.findByText('Chưa có sản phẩm để khám phá.')).toBeInTheDocument();
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0);
  });

  it('dat tieu de trang la ten cua hang', () => {
    stubFetch();
    renderHome();
    expect(document.title).toBe('F.R.E.Y.A.');
  });

  it('PH-03/AC2: trang chu doi hero, khoi san pham, lien ket va an/hien muc theo cau hinh quan tri', async () => {
    const base = homeData();
    stubFetch(
      homeData({
        hero: {
          ...base.hero,
          title: 'Bộ sưu tập Thu Đông 2026',
          ctaLabel: 'Khám phá áo',
          ctaUrl: 'HTTPS://freya.example/bst',
        },
        blocks: [
          {
            id: 'ao-mua-he',
            eyebrow: 'Gợi ý admin',
            title: 'Áo Polo chọn lọc',
            linkLabel: 'Xem tất cả áo',
            linkUrl: '/danh-muc/ao',
            items: [product()],
          },
          {
            id: 'featured',
            eyebrow: 'Được chọn',
            title: 'Nổi bật tuần này',
            linkLabel: 'Khám phá nổi bật',
            linkUrl: '/tim-kiem?featured=true',
            items: [product({ id: 'feat-1', name: 'Sản phẩm nổi bật' })],
          },
        ],
        visibility: {
          showOccasionTiles: false,
          showLooks: false,
          showCategoryTiles: false,
          showAudienceLinks: false,
        },
      }),
      (url) =>
        url.pathname.endsWith('/settings/public')
          ? jsonResponse({ ...DEFAULT_PUBLIC_SHOP_SETTINGS, shopName: 'FREYA Boutique' })
          : undefined,
    );
    renderHome();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bộ sưu tập Thu Đông 2026' }),
    ).toBeInTheDocument();
    const cta = screen.getByRole('link', { name: 'Khám phá áo' });
    expect(cta).toHaveAttribute('href', 'HTTPS://freya.example/bst');
    expect(cta).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('heading', { name: 'Áo Polo chọn lọc' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Khám phá nổi bật' })).toHaveAttribute(
      'href',
      '/tim-kiem?featured=true',
    );
    expect(screen.queryByRole('heading', { name: 'Danh mục' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Mặc cùng nhau' })).not.toBeInTheDocument();
    expect(screen.queryByText('Khám phá theo dịp mặc')).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('FREYA Boutique'));
  });

  it('PH-03/AC2: anh hero va mo ta do quan tri dat thi hien, bieu tuong lui lam nen; tat lien ket doi tuong thi an Do nu / Do nam', async () => {
    const base = homeData();
    stubFetch(
      homeData({
        hero: {
          ...base.hero,
          subtitle: 'Bộ sưu tập mới đã lên kệ.',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/freya/hero-moi.jpg',
          imageAlt: 'Người mẫu mặc áo khoác dạ',
        },
        visibility: { ...base.visibility, showAudienceLinks: false },
      }),
    );
    renderHome();
    expect(await screen.findByRole('img', { name: 'Người mẫu mặc áo khoác dạ' })).toHaveAttribute(
      'src',
      'https://res.cloudinary.com/demo/image/upload/v1/freya/hero-moi.jpg',
    );
    expect(screen.queryByRole('img', { name: /^Biểu tượng/ })).not.toBeInTheDocument();
    expect(screen.getByText('Bộ sưu tập mới đã lên kệ.')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Tất cả 42 món' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đồ nữ' })).not.toBeInTheDocument();
  });

  it('anh hero mac dinh cu (hero.webp) coi nhu chua dat anh: dung bieu tuong', async () => {
    const base = homeData();
    stubFetch(homeData({ hero: { ...base.hero, imageUrl: '/images/home/hero.webp' } }));
    renderHome();
    await screen.findByRole('heading', { name: 'Mặc cùng nhau' });
    expect(screen.getByRole('img', { name: /^Biểu tượng F\.R\.E\.Y\.A\./ })).toBeInTheDocument();
    expect(document.querySelector('img[src="/images/home/hero.webp"]')).toBeNull();
  });

  it('UC-03.1 viec 70 & 74: the san pham hien "Tu X d", srcSet 2 co cho anh Cloudinary va chip goi y tu du lieu that', async () => {
    const base = homeData();
    stubFetch(
      homeData({
        blocks: [
          {
            ...base.blocks[0]!,
            items: [
              product({
                id: 'range-1',
                name: 'Áo Polo Nhiều Mức Giá',
                slug: 'ao-polo-nhieu-muc-gia',
                price: '199000',
                hasPriceRange: true,
                imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/freya/polo.jpg',
              }),
            ],
          },
        ],
      }),
      (url) =>
        url.pathname.endsWith('/search/hints')
          ? jsonResponse({ hints: ['Áo len Merino', 'Quần kaki nam'] })
          : undefined,
    );
    renderHome();
    expect(await screen.findByRole('link', { name: 'Áo len Merino' })).toHaveAttribute(
      'href',
      `/tim-kiem?q=${encodeURIComponent('Áo len Merino')}`,
    );
    const cardHeading = await screen.findByRole('heading', {
      name: 'Áo Polo Nhiều Mức Giá',
      level: 3,
    });
    const card = cardHeading.closest('li') as HTMLElement;
    expect(card).toHaveTextContent(/Từ 199\.000/);
    const img = within(card).getByRole('img', { name: 'Áo Polo Nhiều Mức Giá' });
    expect(img).toHaveAttribute('srcset', expect.stringContaining('400w'));
    expect(img).toHaveAttribute('srcset', expect.stringContaining('800w'));
  });
});
