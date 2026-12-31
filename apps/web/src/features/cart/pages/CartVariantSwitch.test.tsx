import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Cart } from '../api/cart.api.js';
import { CartPage } from './CartPage.js';

const line = (variantId: string, variantLabel: string): Cart['items'][number] => ({
  variantId,
  productId: 'p1',
  productSlug: 'ao-thu',
  name: 'Áo thử',
  variantLabel,
  imageUrl: null,
  price: '449000',
  quantity: 2,
  subtotal: '898000.00',
  isActive: true,
  availableQuantity: 10,
  availability: 'AVAILABLE',
  isSelected: true,
  canCheckout: true,
});
const cartWith = (item: Cart['items'][number]): Cart => ({
  cartId: 'cart',
  itemCount: 2,
  selectedItemCount: 2,
  total: '898000.00',
  discountAmount: '0.00',
  items: [item],
});
const product = {
  slug: 'ao-thu',
  colors: [
    { code: 'den', name: 'Đen', hex: '#000' },
    { code: 'do', name: 'Đỏ', hex: '#c00' },
  ],
  images: [
    { url: 'https://cdn.test/den.webp', alt: null, colorCode: 'den' },
    { url: 'https://cdn.test/do.webp', alt: null, colorCode: 'do' },
  ],
  variants: [
    {
      id: 'v-m',
      sku: 'M',
      colorCode: 'den',
      sizeCode: 'M',
      price: '449000',
      listPrice: null,
      availableQuantity: 10,
    },
    {
      id: 'v-l',
      sku: 'L',
      colorCode: 'den',
      sizeCode: 'L',
      price: '449000',
      listPrice: null,
      availableQuantity: 4,
    },
    {
      id: 'v-xl',
      sku: 'XL',
      colorCode: 'den',
      sizeCode: 'XL',
      price: '449000',
      listPrice: null,
      availableQuantity: 0,
    },
    {
      id: 'v-do-m',
      sku: 'DO-M',
      colorCode: 'do',
      sizeCode: 'M',
      price: '449000',
      listPrice: null,
      availableQuantity: 3,
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** Fetch gia co trang thai: PATCH thanh cong thi GET sau do tra gio moi (nhu may chu that). */
function setup(patch: { status: number; body: unknown }) {
  let cart = cartWith(line('v-m', 'Đen / M'));
  const request = vi.fn(async (url: string, options: RequestInit = {}) => {
    if (String(url).includes('/cart/suggestions')) return new Response('[]');
    if (String(url).includes('/products/ao-thu')) {
      return { ok: true, status: 200, json: async () => product } as Response;
    }
    if (String(url).endsWith('/promotions/vouchers/available')) {
      return new Response(
        JSON.stringify({
          cartId: cart.cartId,
          selectionKey: cart.items
            .map((item) => `${item.variantId}:${item.quantity}:${item.price}`)
            .join('|'),
          subtotal: cart.total,
          offers: [],
          automaticPromotion: null,
          requestedVoucher: null,
        }),
      );
    }
    if (options.method === 'POST' && String(url).endsWith('/cart/items')) {
      cart = { ...cart, items: [...cart.items, line('v-do-m', 'Đỏ / M')] };
      return { ok: true, status: 201, json: async () => cart } as Response;
    }
    if (options.method === 'PATCH') {
      if (patch.status === 200) cart = patch.body as Cart;
      return {
        ok: patch.status === 200,
        status: patch.status,
        json: async () => patch.body,
      } as Response;
    }
    return { ok: true, status: 200, json: async () => cart } as Response;
  });
  vi.stubGlobal('fetch', request);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return request;
}

describe('PH-02 doi phan loai trong gio', () => {
  it('UC-05.3/AC4 xem tồn từng cỡ, đổi cỡ còn hàng và cập nhật dòng giỏ', async () => {
    const request = setup({ status: 200, body: cartWith(line('v-l', 'Đen / L')) });
    const toggle = await screen.findByRole('button', { name: /Phân loại Đen \/ M/ });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    expect(await screen.findByRole('button', { name: 'XL, hết hàng' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'L' })).toHaveAccessibleDescription('Còn 4');
    expect(screen.getByRole('button', { name: 'M' })).toHaveAccessibleDescription('Còn 10');
    fireEvent.click(screen.getByRole('button', { name: 'L' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đổi món này' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Phân loại Đen \/ L/ })).toBeInTheDocument(),
    );
    const patch = request.mock.calls.find(([, options]) => options?.method === 'PATCH');
    expect(JSON.parse(patch?.[1]?.body as string)).toEqual({ toVariantId: 'v-l' });
    expect(screen.queryByRole('group', { name: 'Đổi phân loại' })).not.toBeInTheDocument();
  });

  it('may chu tu choi (vuot ton) thi bao loi, bang chon van mo', async () => {
    setup({
      status: 409,
      body: {
        statusCode: 409,
        message: 'Phân loại này chỉ còn 4 sản phẩm. Vui lòng giảm số lượng trước khi đổi.',
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Phân loại Đen \/ M/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'L' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đổi món này' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('chỉ còn 4 sản phẩm');
    expect(screen.getByRole('group', { name: 'Đổi phân loại' })).toBeInTheDocument();
  });

  it('Huy dong bang chon va tra focus ve nut phan loai', async () => {
    setup({ status: 200, body: {} });
    const toggle = await screen.findByRole('button', { name: /Phân loại Đen \/ M/ });
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByRole('button', { name: 'Huỷ' }));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
  });

  it('bam mau khac thi anh mon hang doi theo ngay; huy thi ve anh cu', async () => {
    setup({ status: 200, body: {} });
    fireEvent.click(await screen.findByRole('button', { name: /Phân loại Đen \/ M/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đỏ' }));
    expect(screen.getByRole('img', { name: 'Áo thử' })).toHaveAttribute(
      'src',
      'https://cdn.test/do.webp',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByRole('img', { name: 'Áo thử' })).not.toBeInTheDocument();
  });

  it('them phan loai khac thanh mon rieng, mon dang co van giu nguyen', async () => {
    const request = setup({ status: 200, body: {} });
    fireEvent.click(await screen.findByRole('button', { name: /Phân loại Đen \/ M/ }));
    const add = await screen.findByRole('button', { name: 'Thêm món mới' });
    expect(add).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Đỏ' }));
    fireEvent.click(add);

    expect(await screen.findByRole('button', { name: /Phân loại Đỏ \/ M/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Phân loại Đen \/ M/ })).toBeInTheDocument();
    expect(screen.getByText('Đã thêm một phân loại khác của Áo thử vào giỏ.')).toBeInTheDocument();
    const post = request.mock.calls.find(
      ([, options]) => options?.method === 'POST' && String(options.body).includes('v-do-m'),
    );
    expect(JSON.parse(post?.[1]?.body as string)).toMatchObject({
      variantId: 'v-do-m',
      quantity: 1,
    });
  });
});
