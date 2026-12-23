import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CART_ADDED_EVENT } from '@/core';

import { LocationProbe } from '../test-support/LocationProbe.js';
import { ProductDetailPage } from './ProductDetailPage.js';

const detail = {
  id: 'p1',
  slug: 'mau-thu',
  name: 'Mẫu thử',
  description: null,
  price: '299000',
  listPrice: null,
  imageUrl: null,
  brandName: 'Mộc',
  categoryName: 'Áo thun',
  categorySlug: 'ao-thun',
  material: 'Cotton',
  careInstructions: null,
  breadcrumb: [
    { name: 'Áo', slug: 'ao' },
    { name: 'Áo thun', slug: 'ao-thun' },
  ],
  colors: [
    { code: 'den', name: 'Đen', hex: '#111111' },
    { code: 'trang', name: 'Trắng', hex: '#ffffff' },
  ],
  images: [{ url: '/common.jpg', alt: null, colorCode: null }],
  variants: [
    { id: 'v1', sku: 'DEN-S', colorCode: 'den', sizeCode: 'S', price: '299000', listPrice: null },
    { id: 'v2', sku: 'DEN-M', colorCode: 'den', sizeCode: 'M', price: '299000', listPrice: null },
    {
      id: 'v3',
      sku: 'TRANG-S',
      colorCode: 'trang',
      sizeCode: 'S',
      price: '299000',
      listPrice: null,
    },
  ],
};
const response = (body: unknown, status = 200) =>
  ({
    ok: status < 400,
    status,
    json: async () => body,
  }) as Response;
function renderDetail(initialEntry = '/san-pham/mau-thu') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => vi.unstubAllGlobals());
describe('ProductDetailPage (UC-03.4)', () => {
  it('ADR-238 ngưỡng freeship thành viên bằng 0: ghi miễn phí mọi đơn, không viết "từ 0 ₫"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/settings/public'))
          return response({ freeShipThreshold: '500000.00', memberFreeShipThreshold: '0.00' });
        return response(url.pathname.endsWith('/related') ? [] : detail);
      }),
    );
    renderDetail();
    expect((await screen.findAllByText(/thành viên được miễn phí mọi đơn/)).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/từ 0/)).not.toBeInTheDocument();
  });

  it('mo tu deep-link ?color= chon san mau do, gallery theo mau do', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/related') ? [] : detail);
      }),
    );
    renderDetail('/san-pham/mau-thu?color=trang');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('button', { name: 'Trắng' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Đen' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('doi mau cap nhat bien the tren URL (replace), doi sai bo param cu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/related') ? [] : detail);
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/san-pham/mau-thu?color=trang']}>
          {/* Doi tuong do: hien search cua vi tri hien tai de assert URL cap nhat theo lua chon. */}
          <LocationProbe />
          <Routes>
            <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByTestId('location-search').textContent).toBe('?color=trang');
    fireEvent.click(screen.getByRole('button', { name: 'Đen' }));
    await screen.findByText('?color=den');
  });

  it('mo tu deep-link ?color= (family) van chon dung mau co code gan dai', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                colors: [
                  { code: 'do-do', name: 'Đỏ đô', hex: '#7a1f2b', family: 'do' },
                  { code: 'trang', name: 'Trắng', hex: '#ffffff', family: 'trang' },
                ],
                images: [
                  { url: '/do.jpg', alt: null, colorCode: 'do-do' },
                  { url: '/common.jpg', alt: null, colorCode: null },
                ],
                variants: [
                  {
                    id: 'v10',
                    sku: 'DO-DO-S',
                    colorCode: 'do-do',
                    sizeCode: 'S',
                    price: '299000',
                    listPrice: null,
                  },
                ],
              },
        );
      }),
    );
    renderDetail('/san-pham/mau-thu?color=do');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('button', { name: 'Đỏ đô' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    expect(screen.getByText('Mã hàng: DO-DO-S')).toBeInTheDocument();
  });

  it('BUG-068 mo tu bo loc ho mau chon dung mau theo family API tra, khong roi ve mau dau', async () => {
    // Ma mau nguon (yody-*) khong mang ten ho: cat code.split('-')[0] ra 'yody', khong bao gio
    // khop 'xanh-duong'. Chi family do API phan theo ten mau moi noi duoc hai ben.
    const yody = {
      ...detail,
      colors: [
        { code: 'yody-vang-chanh', name: 'Vàng chanh', hex: '#e8d44d', family: 'vang' },
        { code: 'yody-xanh-coban', name: 'Xanh coban', hex: '#2a52be', family: 'xanh-duong' },
        { code: 'xanh-navy', name: 'Xanh navy', hex: '#1f2a44', family: 'navy' },
      ],
      images: [
        { url: '/vang.jpg', alt: 'Vàng chanh', colorCode: 'yody-vang-chanh' },
        { url: '/coban.jpg', alt: 'Xanh coban', colorCode: 'yody-xanh-coban' },
        { url: '/navy.jpg', alt: 'Xanh navy', colorCode: 'xanh-navy' },
      ],
      variants: [
        { id: 'y1', sku: 'VANG-M', colorCode: 'yody-vang-chanh', sizeCode: 'M', price: '299000' },
        { id: 'y2', sku: 'COBAN-M', colorCode: 'yody-xanh-coban', sizeCode: 'M', price: '299000' },
        { id: 'y3', sku: 'NAVY-M', colorCode: 'xanh-navy', sizeCode: 'M', price: '299000' },
      ].map((variant) => ({ ...variant, listPrice: null })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(/\/(related|looks)$/.test(url.pathname) ? [] : yody);
      }),
    );
    const first = renderDetail('/san-pham/mau-thu?color=xanh-duong');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('button', { name: 'Xanh coban' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('img', { name: 'Xanh coban' })).toHaveAttribute('src', '/coban.jpg');
    first.unmount();

    renderDetail('/san-pham/mau-thu?color=navy');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('button', { name: 'Xanh navy' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('BUG-069 RT-22 sang san pham khac roi Back/Forward: moi san pham giu dung mau, co, anh cua no', async () => {
    const first = {
      ...detail,
      images: [
        { url: '/den-1.jpg', alt: 'Đen 1', colorCode: 'den' },
        { url: '/trang-1.jpg', alt: 'Trắng 1', colorCode: 'trang' },
        { url: '/trang-2.jpg', alt: 'Trắng 2', colorCode: 'trang' },
      ],
    };
    const second = {
      ...detail,
      id: 'p2',
      slug: 'ao-thu-hai',
      name: 'Áo thứ hai',
      colors: [
        { code: 'xanh-reu', name: 'Xanh rêu', hex: '#66733f', family: 'xanh-la' },
        { code: 'trang', name: 'Trắng', hex: '#ffffff', family: 'trang' },
      ],
      images: [
        { url: '/reu-1.jpg', alt: 'Rêu 1', colorCode: 'xanh-reu' },
        { url: '/reu-2.jpg', alt: 'Rêu 2', colorCode: 'xanh-reu' },
        { url: '/trang-b.jpg', alt: 'Trắng B', colorCode: 'trang' },
      ],
      variants: [
        { id: 'w1', sku: 'REU-M', colorCode: 'xanh-reu', sizeCode: 'M', price: '399000' },
        { id: 'w2', sku: 'REU-L', colorCode: 'xanh-reu', sizeCode: 'L', price: '399000' },
        { id: 'w3', sku: 'TRANG-B-S', colorCode: 'trang', sizeCode: 'S', price: '399000' },
      ].map((variant) => ({ ...variant, listPrice: null })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (/\/(related|looks)$/.test(url.pathname)) return response([]);
        return response(url.pathname.includes('ao-thu-hai') ? second : first);
      }),
    );
    /** Nut gia lap lien ket sang san pham khac va hai nut Back/Forward cua trinh duyet. */
    function History() {
      const navigate = useNavigate();
      return (
        <>
          <button type="button" onClick={() => navigate('/san-pham/ao-thu-hai')}>
            Sang áo thứ hai
          </button>
          <button type="button" onClick={() => navigate(-1)}>
            Lùi
          </button>
          <button type="button" onClick={() => navigate(1)}>
            Tiến
          </button>
        </>
      );
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/san-pham/mau-thu']}>
          <History />
          <LocationProbe />
          <Routes>
            <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const pressed = (name: string) => screen.getByRole('button', { name });
    const quantity = () => screen.getByRole('group', { name: 'Số lượng' });

    // San pham mot: chon Trang, co S, sang anh thu hai, so luong 2.
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    fireEvent.click(pressed('Trắng'));
    fireEvent.click(pressed('S'));
    fireEvent.click(pressed('Ảnh tiếp theo'));
    fireEvent.click(within(quantity()).getByRole('button', { name: 'Tăng số lượng' }));
    await screen.findByText('?color=trang&size=S');
    expect(screen.getByRole('img', { name: 'Trắng 2' })).toBeInTheDocument();
    expect(quantity()).toHaveTextContent('2');

    // Sang san pham hai: khong mang mau, co, anh, so luong cua san pham mot.
    fireEvent.click(pressed('Sang áo thứ hai'));
    await screen.findByRole('heading', { name: 'Áo thứ hai' });
    expect(pressed('Xanh rêu')).toHaveAttribute('aria-pressed', 'true');
    expect(pressed('Trắng')).toHaveAttribute('aria-pressed', 'false');
    expect(pressed('S')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('img', { name: 'Rêu 1' })).toHaveAttribute('src', '/reu-1.jpg');
    expect(quantity()).toHaveTextContent('1');
    fireEvent.click(pressed('L'));
    await screen.findByText('?color=xanh-reu&size=L');

    // Back: san pham mot hien lai dung mau, co va anh cua mau do (doc tu URL cua muc lich su).
    fireEvent.click(pressed('Lùi'));
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByTestId('location-search').textContent).toBe('?color=trang&size=S');
    expect(pressed('Trắng')).toHaveAttribute('aria-pressed', 'true');
    expect(pressed('S')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Trắng 1' })).toHaveAttribute('src', '/trang-1.jpg');
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ })).toHaveLength(2);
    expect(screen.getByText('Mã hàng: TRANG-S')).toBeInTheDocument();

    // Forward: san pham hai hien lai Xanh reu, co L, anh Xanh reu.
    fireEvent.click(pressed('Tiến'));
    await screen.findByRole('heading', { name: 'Áo thứ hai' });
    expect(pressed('Xanh rêu')).toHaveAttribute('aria-pressed', 'true');
    expect(pressed('L')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: 'Rêu 1' })).toHaveAttribute('src', '/reu-1.jpg');
    expect(screen.getByText('Mã hàng: REU-L')).toBeInTheDocument();
  });

  it('màu trắng chỉ có cỡ S; chọn cỡ hiện đúng SKU', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/related') ? [] : detail);
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    fireEvent.click(screen.getByRole('button', { name: 'Trắng' }));
    expect(screen.getByRole('button', { name: 'M' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    expect(screen.getByText('Mã hàng: TRANG-S')).toBeInTheDocument();
  });

  it('đổi sang màu không có cỡ đang chọn thì bỏ chọn cỡ, không tự nhảy sang cỡ khác', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/related') ? [] : detail);
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/san-pham/mau-thu?color=den&size=M']}>
          <LocationProbe />
          <Routes>
            <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('button', { name: 'M' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Trắng' }));
    await screen.findByText('?color=trang');
    expect(screen.getByRole('button', { name: 'S' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'M' })).toBeDisabled();
  });

  it('chọn số lượng trong giới hạn tồn kho và gửi đúng biến thể, số lượng vào giỏ', async () => {
    const stocked = {
      ...detail,
      variants: [
        { ...detail.variants[0], availableQuantity: 3 },
        { ...detail.variants[1], availableQuantity: 1 },
        detail.variants[2],
      ],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === 'POST')
        return response({
          cartId: 'c1',
          items: [
            {
              variantId: 'v1',
              name: 'Mẫu thử',
              variantLabel: 'S / Đen',
              imageUrl: null,
              quantity: 2,
            },
          ],
        });
      return response(url.pathname.endsWith('/related') ? [] : stocked);
    });
    vi.stubGlobal('fetch', fetchMock);
    const announced = vi.fn();
    window.addEventListener(CART_ADDED_EVENT, announced);
    renderDetail('/san-pham/mau-thu?color=den&size=M');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    const quantity = screen.getByRole('group', { name: 'Số lượng' });
    const increase = () => within(quantity).getByRole('button', { name: 'Tăng số lượng' });
    // Cỡ M chỉ còn 1: không tăng được.
    expect(increase()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    fireEvent.click(increase());
    fireEvent.click(increase());
    expect(quantity).toHaveTextContent('3');
    // Tới mức tồn: nút báo tắt nhưng vẫn giữ focus được; bấm thêm không vượt tồn.
    expect(increase()).toHaveAttribute('aria-disabled', 'true');
    expect(increase()).not.toBeDisabled();
    fireEvent.click(increase());
    expect(quantity).toHaveTextContent('3');
    // Quay về cỡ M: số lượng tự hạ theo tồn kho, không gửi quá tồn.
    fireEvent.click(screen.getByRole('button', { name: 'M' }));
    expect(quantity).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    fireEvent.click(within(quantity).getByRole('button', { name: 'Giảm số lượng' }));
    expect(quantity).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await screen.findByText('Đã thêm vào giỏ.')).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(String(post?.[0])).toMatch(/\/cart\/items$/);
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ variantId: 'v1', quantity: 2 });
    // Thong bao noi o khung cua hang nhan dung mon vua them, so luong lan nay.
    expect(announced).toHaveBeenCalledTimes(1);
    expect((announced.mock.calls[0]?.[0] as CustomEvent).detail).toEqual({
      name: 'Mẫu thử',
      variantLabel: 'S / Đen',
      imageUrl: null,
      quantity: 2,
    });
    window.removeEventListener(CART_ADDED_EVENT, announced);
  });

  it('UC-13.4 biến thể hết hàng thay nút mua bằng báo có hàng; chọn cỡ còn hàng thì về nút mua', async () => {
    const stocked = {
      ...detail,
      variants: [
        { ...detail.variants[0], availableQuantity: 0 },
        { ...detail.variants[1], availableQuantity: 2 },
        detail.variants[2],
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(url.pathname.endsWith('/related') ? [] : stocked);
      }),
    );
    renderDetail('/san-pham/mau-thu?color=den&size=S');
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('link', { name: 'Đăng nhập để nhận báo có hàng' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.queryByRole('button', { name: /Thêm vào giỏ|Hết hàng/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'M' }));
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ' })).toBeEnabled();
    expect(screen.queryByRole('link', { name: /báo có hàng/ })).not.toBeInTheDocument();
  });

  it('mô tả mở sẵn; chất liệu nằm trong mục xếp gập "Chất liệu và thông số", bấm mới mở', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related') ? [] : { ...detail, description: 'Áo dáng suông.' },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    const description = screen.getByRole('button', { name: 'Mô tả' });
    expect(description).toHaveAttribute('aria-expanded', 'true');
    expect(description).toHaveAttribute('aria-controls');
    expect(
      within(screen.getByRole('region', { name: 'Mô tả' })).getByText('Áo dáng suông.'),
    ).toBeVisible();
    const specs = screen.getByRole('button', { name: 'Chất liệu và thông số' });
    expect(specs).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Chất liệu và thông số' })).not.toBeInTheDocument();
    fireEvent.click(specs);
    expect(specs).toHaveAttribute('aria-expanded', 'true');
    const panel = screen.getByRole('region', { name: 'Chất liệu và thông số' });
    expect(panel).toHaveAttribute('id', specs.getAttribute('aria-controls'));
    expect(within(panel).getByText('Chất liệu')).toBeInTheDocument();
    expect(within(panel).getByText('Cotton')).toBeInTheDocument();
    // Khong co bang co trong du lieu thi khong co muc bang co; muc giao hang luon co noi dung that.
    expect(screen.queryByRole('button', { name: 'Bảng cỡ và gợi ý cỡ' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Giao hàng và đổi trả' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('có nút qua ảnh và cho chọn toàn bộ thumbnail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                images: Array.from({ length: 5 }, (_, index) => ({
                  url: `/image-${index + 1}.jpg`,
                  alt: `Ảnh ${index + 1}`,
                  colorCode: null,
                })),
              },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });

    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ })).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Ảnh tiếp theo' }));
    expect(screen.getByRole('img', { name: 'Ảnh 2' })).toHaveAttribute('src', '/image-2.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Ảnh trước' }));
    expect(screen.getByRole('img', { name: 'Ảnh 1' })).toHaveAttribute('src', '/image-1.jpg');
  });

  it('Lightbox và thư viện dùng chung một ảnh đang xem; đổi màu thì về ảnh đầu của màu mới', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                images: [
                  ...[1, 2, 3].map((n) => ({
                    url: `/den-${n}.jpg`,
                    alt: `Đen ${n}`,
                    colorCode: 'den',
                  })),
                  ...[1, 2].map((n) => ({
                    url: `/trang-${n}.jpg`,
                    alt: `Trắng ${n}`,
                    colorCode: 'trang',
                  })),
                ],
              },
        );
      }),
    );
    renderDetail('/san-pham/mau-thu?color=den');
    await screen.findByRole('heading', { name: 'Mẫu thử' });

    fireEvent.click(screen.getByRole('button', { name: 'Ảnh tiếp theo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Phóng to ảnh' }));
    const dialog = screen.getByRole('dialog', { name: 'Thư viện ảnh sản phẩm' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ảnh tiếp theo' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng thư viện' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Đen 3' })).toHaveAttribute('src', '/den-3.jpg');
    expect(screen.getByRole('button', { name: 'Xem ảnh 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Trắng' }));
    expect(screen.getByRole('img', { name: 'Trắng 1' })).toHaveAttribute('src', '/trang-1.jpg');
    expect(screen.getAllByRole('button', { name: /^Xem ảnh/ })).toHaveLength(2);
  });

  it('ẩn lựa chọn màu không có ảnh liên quan để tránh ghép nhầm ảnh màu khác', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                images: [{ url: '/den.jpg', alt: 'Đen', colorCode: 'den' }],
              },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });

    expect(screen.queryByRole('button', { name: 'Trắng' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Đen' })).toHaveAttribute('src', '/den.jpg');
  });

  it('ẩn bộ chọn màu khi không ảnh nào khớp với màu của biến thể', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                images: [{ url: '/unmatched.jpg', alt: 'Ảnh sản phẩm', colorCode: 'khac' }],
              },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });

    expect(screen.queryByRole('button', { name: 'Đen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trắng' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Ảnh sản phẩm' })).toHaveAttribute(
      'src',
      '/unmatched.jpg',
    );
  });

  it('UC-03.4/AC5 404 có lối về trang chủ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return url.pathname.endsWith('/related')
          ? response([])
          : response(
              {
                statusCode: 404,
                code: 'NOT_FOUND',
                message: 'Không thấy',
                path: url.pathname,
                timestamp: new Date().toISOString(),
              },
              404,
            );
      }),
    );
    renderDetail();
    expect(await screen.findByRole('link', { name: 'Về trang chủ' })).toHaveAttribute('href', '/');
  });

  it('UC-03.4/AC9 khách vãng lai mở trang chi tiết: không gọi /recently-viewed, không có mục Đã xem', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      return response(url.pathname.endsWith('/related') ? [] : detail);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    // Cho trang goi xong cac API cong khai cua no roi moi ket luan la khong co loi goi nao khac.
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/related'))).toBe(true),
    );

    expect(fetchMock.mock.calls.map(([input]) => String(input)).join('\n')).not.toContain(
      'recently-viewed',
    );
    expect(screen.queryByRole('heading', { name: 'ĐÃ XEM GẦN ĐÂY' })).toBeNull();
  });

  it('UC-03.4 viec 70: chua chon co thi hien nhan "Chon co" va gia "Tu X d" khi co nhieu muc gia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                price: '199000',
                hasPriceRange: true,
                variants: [
                  { ...detail.variants[0], price: '199000' },
                  { ...detail.variants[1], price: '249000' },
                ],
              },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('group', { name: 'Chọn cỡ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chọn cỡ' })).toBeDisabled();
    expect(screen.getByText(/Từ 199\.000/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'M' }));
    expect(screen.getByRole('button', { name: 'Thêm vào giỏ' })).toBeEnabled();
    expect(screen.getByText(/249\.000/)).toBeInTheDocument();
  });

  it('UC-03.4/AC1 so hieu No. gan ten, dong "chat lieu · dang" duoi gia, chip "Hop de mac" dan toi tim theo dip', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : {
                ...detail,
                styleNumber: 59,
                material: 'Polyester, Lyocell',
                fit: 'RELAXED',
                occasions: [
                  { code: 'CONG_SO', name: 'Công sở' },
                  { code: 'HANG_NGAY', name: 'Hằng ngày' },
                ],
              },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByText('No.059')).toBeInTheDocument();
    expect(screen.getByText('Polyester, Lyocell · Dáng rộng vừa')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Công sở' })).toHaveAttribute(
      'href',
      '/tim-kiem?occasions=cong-so',
    );
    expect(screen.getByRole('link', { name: 'Hằng ngày' })).toHaveAttribute(
      'href',
      '/tim-kiem?occasions=hang-ngay',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Chất liệu và thông số' }));
    const panel = screen.getByRole('region', { name: 'Chất liệu và thông số' });
    expect(within(panel).getByText('Rộng vừa')).toBeInTheDocument();
  });

  it('UC-03.4 thieu so hieu, dang va dip thi khong ve phan do (khong bia du lieu)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(
          url.pathname.endsWith('/related')
            ? []
            : { ...detail, material: null, styleNumber: null, fit: null, occasions: [] },
        );
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.queryByText(/^No\./)).not.toBeInTheDocument();
    expect(screen.queryByText(/Dáng/)).not.toBeInTheDocument();
    expect(screen.queryByText('Hợp để mặc')).not.toBeInTheDocument();
  });

  it('ADR-217 khoi "Goi y phoi do" dung truoc "Co the ban se thich", mon dang xem danh dau "Dang xem"', async () => {
    const card = (id: string, name: string, slug: string) => ({
      id,
      name,
      slug,
      description: null,
      price: '199000',
      listPrice: null,
      imageUrl: null,
      brandName: null,
      categoryName: 'Quần',
      categorySlug: 'quan',
      hoverImageUrl: null,
      colorSwatches: [],
      colorCount: 0,
    });
    const looks = [
      {
        id: 'look-1',
        slug: 'cong-so-nu-01',
        title: 'Công sở · Nữ 01',
        note: null,
        audience: 'nu',
        occasion: { code: 'CONG_SO', name: 'Công sở' },
        coverImageUrl: null,
        items: [
          {
            product: card('p1', 'Mẫu thử', 'mau-thu'),
            colorCode: null,
            sortOrder: 0,
            available: true,
          },
          {
            product: card('q1', 'Quần tây nữ', 'quan-tay-nu'),
            colorCode: 'den',
            sortOrder: 1,
            available: true,
          },
        ],
      },
    ];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/looks')) return response(looks);
      if (url.pathname.endsWith('/related')) return response([card('r1', 'Áo gợi ý', 'ao-goi-y')]);
      return response(detail);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderDetail();
    const title = await screen.findByRole('heading', { level: 2, name: 'Gợi ý phối đồ' });
    const related = await screen.findByRole('heading', { name: 'CÓ THỂ BẠN SẼ THÍCH' });
    expect(title.compareDocumentPosition(related) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const section = title.closest('section') as HTMLElement;
    expect(within(section).getByText('Đang xem').closest('[aria-current]')).toHaveTextContent(
      'Mẫu thử',
    );
    expect(within(section).getByRole('link', { name: /Quần tây nữ/ })).toHaveAttribute(
      'href',
      '/san-pham/quan-tay-nu?color=den',
    );
    const looksCall = fetchMock.mock.calls
      .map(([input]) => new URL(String(input)))
      .find((url) => url.pathname.endsWith('/looks'));
    expect(looksCall?.pathname).toBe('/api/products/mau-thu/looks');
    expect(looksCall?.searchParams.get('limit')).toBe('2');
  });

  it('ADR-217 khong co bo phoi nao chua mon nay thi an ca khoi "Goi y phoi do"', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(/\/(related|looks)$/.test(url.pathname) ? [] : detail);
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    await waitFor(() =>
      expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).includes('/looks'))).toBe(
        true,
      ),
    );
    expect(screen.queryByText('Gợi ý phối đồ')).not.toBeInTheDocument();
  });

  it('UC-03.4 hien lien ket nhay toi khu danh gia ngay dau trang ke ca khi chua co danh gia', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        return response(/\/(related|looks)$/.test(url.pathname) ? [] : detail);
      }),
    );
    renderDetail();
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    expect(screen.getByRole('link', { name: 'Xem đánh giá khách hàng' })).toHaveAttribute(
      'href',
      '#danh-gia',
    );
  });

  it('PH-02 (#246) nút Mua ngay gửi buyNow: true, xóa ưu đãi cũ và chuyển thẳng sang /thanh-toan', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({ kind: 'VOUCHER', id: 'v', code: 'OLD10' }),
    );
    const stocked = {
      ...detail,
      variants: [
        { ...detail.variants[0], availableQuantity: 4 },
        { ...detail.variants[1], availableQuantity: 0 },
        detail.variants[2],
      ],
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === 'POST' && url.pathname.endsWith('/cart/items')) {
        return response({
          cartId: 'c1',
          items: [],
          total: '598000.00',
          itemCount: 2,
          selectedItemCount: 2,
          discountAmount: '0.00',
        });
      }
      return response(/\/(related|looks)$/.test(url.pathname) ? [] : stocked);
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/san-pham/mau-thu']}>
          <Routes>
            <Route path="/san-pham/:slug" element={<ProductDetailPage />} />
            <Route path="/thanh-toan" element={<h1>Trang thanh toán</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByRole('heading', { name: 'Mẫu thử' });
    // Chưa chọn cỡ: nút Mua ngay bị khóa.
    expect(screen.getByRole('button', { name: 'Mua ngay' })).toBeDisabled();
    // Chọn cỡ M (hết hàng): ẩn cả Thêm vào giỏ lẫn Mua ngay, nhường chỗ cho BackInStockButton.
    fireEvent.click(screen.getByRole('button', { name: 'M' }));
    expect(screen.queryByRole('button', { name: 'Mua ngay' })).not.toBeInTheDocument();
    // Chọn cỡ S (còn 4), tăng số lượng lên 2, bấm Mua ngay -> chuyển sang /thanh-toan.
    fireEvent.click(screen.getByRole('button', { name: 'S' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tăng số lượng' }));
    const buyNow = screen.getByRole('button', { name: 'Mua ngay' });
    expect(buyNow).toBeEnabled();
    fireEvent.click(buyNow);
    expect(await screen.findByRole('heading', { name: 'Trang thanh toán' })).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      variantId: 'v1',
      quantity: 2,
      buyNow: true,
    });
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });
});
