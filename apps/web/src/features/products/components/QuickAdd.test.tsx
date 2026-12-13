import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProductDetail } from '../api/index.js';
import { jsonResponse, product } from '../test-support/catalog-fixtures.js';
import { ProductCard } from './ProductCard.js';

const card = product({
  id: 'p-so-mi',
  name: 'Sơ mi nữ vải tơ',
  slug: 'so-mi-nu-vai-to',
  price: '99000',
  styleNumber: 59,
  stockStatus: 'IN_STOCK',
});
const image = (colorCode: string) => ({
  url: `https://cdn.test/${colorCode}.webp`,
  alt: null,
  colorCode,
  kind: null,
});
const variant = (colorCode: string, sizeCode: string, availableQuantity: number) => ({
  id: `v-${colorCode}-${sizeCode}`,
  sku: `FRY-${colorCode}-${sizeCode}`,
  colorCode,
  sizeCode,
  price: '99000',
  listPrice: null,
  availableQuantity,
});
const detail: ProductDetail = {
  ...card,
  material: 'Polyester',
  careInstructions: null,
  fit: 'REGULAR',
  occasions: [],
  breadcrumb: [],
  colors: [
    { code: 'den', name: 'Đen', hex: '#111111' },
    { code: 'hog', name: 'Hồng', hex: '#f0728f' },
  ],
  images: [image('den'), image('hog')],
  // Den het co M; Hong con ca hai co.
  variants: [
    variant('den', 'S', 3),
    variant('den', 'M', 0),
    variant('hog', 'S', 5),
    variant('hog', 'M', 2),
  ],
};
const cart = {
  cartId: 'c1',
  items: [],
  total: '99000',
  itemCount: 1,
  selectedItemCount: 1,
  discountAmount: '0',
};

function stubApi(body: ProductDetail) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith(`/products/${body.slug}`)) return jsonResponse(body);
    if (url.pathname.endsWith('/cart/items') && init?.method === 'POST') return jsonResponse(cart);
    if (url.pathname.endsWith('/cart')) return jsonResponse(cart);
    throw new Error(`Unexpected fetch ${url.pathname}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const cartPosts = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls
    .filter(([url, init]) => String(url).endsWith('/cart/items') && init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as { variantId: string; quantity: number });

function renderCard(item = card, variantQuery?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ul>
            <ProductCard product={item} variantQuery={variantQuery} />
          </ul>
        </MemoryRouter>
      </QueryClientProvider>
    </StrictMode>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('The san pham: so hieu va them nhanh (UC-03.1, UC-05.2)', () => {
  it('UC-03.1 the ghi so hieu No. dem ba chu so; chua danh so thi khong ghi', () => {
    const { unmount } = renderCard();
    expect(screen.getByText('No.059')).toBeInTheDocument();
    unmount();
    renderCard(product({ styleNumber: null }));
    expect(screen.queryByText(/^No\./)).not.toBeInTheDocument();
  });

  it('UC-05.2/AC1 them nhanh: mo lop noi, chon mau va co, them dung bien the qua luong gio hang', async () => {
    const fetchMock = stubApi(detail);
    renderCard();
    const plus = screen.getByRole('button', { name: 'Thêm nhanh Sơ mi nữ vải tơ' });
    expect(plus).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(plus);
    const dialog = screen.getByRole('dialog', { name: 'Sơ mi nữ vải tơ' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('button', { name: 'Đóng thêm nhanh' })).toHaveFocus();
    // Chi tiet tai khi mo, khong tai truoc.
    expect(await within(dialog).findByRole('button', { name: 'Đen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'M, hết hàng' })).toBeDisabled();

    // Chua chon co: nut them nhac chon co, khong goi gio.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Chọn cỡ để thêm' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Chọn một cỡ trước đã.');
    expect(cartPosts(fetchMock)).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Hồng' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'M' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thêm vào giỏ' }));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Đã thêm vào giỏ.');
    expect(cartPosts(fetchMock)).toEqual([{ variantId: 'v-hog-M', quantity: 1 }]);
    expect(within(dialog).getByRole('button', { name: 'Tiếp tục mua' })).toHaveFocus();
    expect(within(dialog).getByRole('link', { name: 'Xem giỏ hàng' })).toHaveAttribute(
      'href',
      '/gio-hang',
    );
  });

  it('UC-05.2 them nhanh bay Tab trong lop noi; Esc dong va tra focus ve nut (+)', async () => {
    stubApi(detail);
    renderCard();
    const plus = screen.getByRole('button', { name: 'Thêm nhanh Sơ mi nữ vải tơ' });
    fireEvent.click(plus);
    const dialog = screen.getByRole('dialog', { name: 'Sơ mi nữ vải tơ' });
    const more = await within(dialog).findByRole('link', { name: 'Xem chi tiết sản phẩm' });
    expect(more).toHaveAttribute('href', '/san-pham/so-mi-nu-vai-to?color=den');
    const close = within(dialog).getByRole('button', { name: 'Đóng thêm nhanh' });
    more.focus();
    fireEvent.keyDown(more, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(more).toHaveFocus();

    fireEvent.keyDown(more, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(plus).toHaveFocus();
    expect(plus).toHaveAttribute('aria-expanded', 'false');
  });

  it('UC-05.2 mo tu ket qua loc mot mau: lop noi chon san mau do (ho mau)', async () => {
    stubApi(detail);
    renderCard(card, '?color=hog&size=S');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nhanh Sơ mi nữ vải tơ' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByRole('button', { name: 'Hồng' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'S' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(dialog).getByRole('button', { name: 'Thêm vào giỏ' })).toBeInTheDocument();
  });

  it('UC-05.2/AC1 mon chi mot bien the: them thang mot lan khi mo, khong bat chon', async () => {
    const single: ProductDetail = {
      ...detail,
      colors: [{ code: 'den', name: 'Đen', hex: '#111111' }],
      images: [image('den')],
      variants: [variant('den', 'FREE', 4)],
    };
    const fetchMock = stubApi(single);
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm nhanh Sơ mi nữ vải tơ' }));
    const dialog = screen.getByRole('dialog');
    expect(await within(dialog).findByText('Đã thêm vào giỏ.')).toHaveAttribute('role', 'status');
    expect(within(dialog).queryByRole('group')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(cartPosts(fetchMock)).toEqual([{ variantId: 'v-den-FREE', quantity: 1 }]),
    );
  });

  it('UC-03.1 san pham het hang khong co nut them nhanh', () => {
    renderCard(product({ stockStatus: 'OUT_OF_STOCK' }));
    expect(screen.queryByRole('button', { name: /^Thêm nhanh/ })).not.toBeInTheDocument();
  });
});
