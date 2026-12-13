import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Product } from '@/features/products';

import type { Cart, CartItem } from '../api/cart.api.js';
import { CartPage } from '../pages/CartPage.js';

const line = (productId: string, name: string): CartItem => ({
  variantId: `v-${productId}`,
  productId,
  productSlug: productId,
  name,
  variantLabel: 'M / Đen',
  price: '199000',
  imageUrl: null,
  quantity: 1,
  subtotal: '199000.00',
  isActive: true,
  availableQuantity: 10,
  availability: 'AVAILABLE',
  isSelected: true,
  canCheckout: true,
});

const cartOf = (...items: CartItem[]): Cart => ({
  cartId: 'cart',
  items,
  itemCount: items.length,
  selectedItemCount: items.length,
  total: (items.length * 199000).toFixed(2),
  discountAmount: '0.00',
});

const card = (id: string, name: string): Product => ({
  id,
  name,
  slug: id,
  description: null,
  price: '149000',
  listPrice: null,
  imageUrl: null,
  brandName: null,
  categoryName: 'Quần',
  categorySlug: 'quan',
  hoverImageUrl: null,
  colorSwatches: [],
  colorCount: 0,
  stockStatus: 'IN_STOCK',
});

const json = (body: unknown) => new Response(JSON.stringify(body));

/**
 * Gio co trang thai nhu may chu that: DELETE mot dong thi GET sau do tra gio moi. `suggest` tra loi
 * GET /cart/suggestions theo gio hien tai.
 */
function setup(initial: Cart, suggest: (cart: Cart) => Product[]) {
  let cart = initial;
  const request = vi.fn(async (url: string, options: RequestInit = {}) => {
    if (url.includes('/cart/suggestions')) return json(suggest(cart));
    if (url.endsWith('/promotions/vouchers/available')) {
      return json({
        cartId: cart.cartId,
        selectionKey: cart.items
          .map((item) => `${item.variantId}:${item.quantity}:${item.price}`)
          .sort()
          .join('|'),
        subtotal: cart.total,
        offers: [],
        automaticPromotion: null,
        requestedVoucher: null,
      });
    }
    if (options.method === 'DELETE') {
      const variantId = url.split('/').pop();
      cart = cartOf(...cart.items.filter((item) => item.variantId !== variantId));
    }
    return json(cart);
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
  const suggestionCalls = () =>
    request.mock.calls.filter(([url]) => String(url).includes('/cart/suggestions'));
  return { request, suggestionCalls };
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Goi y mua them trong gio (ADR-219)', () => {
  it('khach: goi GET /cart/suggestions?limit=4 kem x-guest-token, hien the san pham co nut them nhanh', async () => {
    localStorage.setItem('guestToken', 'khach-123');
    const { suggestionCalls } = setup(cartOf(line('ao-1', 'Áo trong giỏ')), () => [
      card('quan-1', 'Quần gợi ý'),
      card('ao-1', 'Áo trong giỏ'),
    ]);
    const section = (await screen.findByRole('heading', { name: 'Gợi ý mua thêm' })).closest(
      'section',
    ) as HTMLElement;
    expect(within(section).getByRole('heading', { name: 'Quần gợi ý', level: 3 })).toBeVisible();
    expect(within(section).getByRole('button', { name: 'Thêm nhanh Quần gợi ý' })).toBeVisible();
    // Mon da trong gio khong hien lai trong goi y.
    expect(within(section).queryByText('Áo trong giỏ')).not.toBeInTheDocument();
    const [url, init] = suggestionCalls()[0]!;
    expect(new URL(String(url)).searchParams.get('limit')).toBe('4');
    expect((init?.headers as Record<string, string>)['x-guest-token']).toBe('khach-123');
  });

  it('may chu tra rong thi an ca khoi', async () => {
    const { suggestionCalls } = setup(cartOf(line('ao-1', 'Áo trong giỏ')), () => []);
    await screen.findByRole('checkbox', { name: 'Chọn Áo trong giỏ' });
    await waitFor(() => expect(suggestionCalls()).toHaveLength(1));
    expect(screen.queryByText('Gợi ý mua thêm')).not.toBeInTheDocument();
  });

  it('gio doi mon thi tai lai goi y; gio trong thi khong goi', async () => {
    const { suggestionCalls } = setup(
      cartOf(line('ao-1', 'Áo một'), line('ao-2', 'Áo hai')),
      (cart) =>
        cart.items.length === 2 ? [card('quan-1', 'Quần cho hai áo')] : [card('mu-1', 'Mũ')],
    );
    expect(await screen.findByText('Quần cho hai áo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ Áo hai khỏi giỏ' }));
    expect(await screen.findByText('Mũ')).toBeInTheDocument();
    expect(screen.queryByText('Quần cho hai áo')).not.toBeInTheDocument();

    const before = suggestionCalls().length;
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ Áo một khỏi giỏ' }));
    expect(await screen.findByText('Giỏ của bạn đang trống')).toBeInTheDocument();
    expect(screen.queryByText('Gợi ý mua thêm')).not.toBeInTheDocument();
    expect(suggestionCalls()).toHaveLength(before);
  });
});
