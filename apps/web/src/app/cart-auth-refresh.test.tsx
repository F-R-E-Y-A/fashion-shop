import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, useAuth } from '@/features/account';
import { AddToCartButton } from '@/features/cart';
import { applyVoucher, evaluateCart, getAvailableVouchers } from '@/features/promotions';

import { AppRoutes } from './routes.js';

function json(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function Harness() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <p>Đang kiểm tra</p>;
  return (
    <div>
      <p data-testid="auth-state">{isAuthenticated ? 'signed-in' : 'guest'}</p>
      <AddToCartButton variantId="v-1" availableQuantity={5} />
    </div>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('PH-01 Issue #192: BUG-007 auto-refresh gio hang va bo route mau /san-pham', () => {
  it('BUG-007: them vao gio khi JWT het han 401 tu dong goi /auth/refresh roi thu lai thanh cong', async () => {
    let refreshCount = 0;
    const cartTokens: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const headers = (init?.headers ?? {}) as Record<string, string>;

        if (url.pathname.endsWith('/auth/refresh')) {
          refreshCount += 1;
          return json({
            accessToken: refreshCount === 1 ? 'jwt-expired' : 'jwt-fresh',
            user: { id: 'u1', email: 'duy@freya.test', roles: ['CUSTOMER'] },
          });
        }
        if (url.pathname.endsWith('/cart/items')) {
          const auth = headers.Authorization ?? '';
          cartTokens.push(auth);
          if (auth === 'Bearer jwt-expired') {
            return json(
              {
                statusCode: 401,
                code: 'UNAUTHORIZED',
                message: 'Token hết hạn',
                path: '/api/cart/items',
                timestamp: new Date().toISOString(),
              },
              401,
            );
          }
          return json(
            {
              cartId: 'c1',
              items: [],
              total: '199000.00',
              itemCount: 1,
              selectedItemCount: 1,
              discountAmount: '0.00',
            },
            201,
          );
        }
        return json({ cartId: 'c1', items: [], total: '0.00', itemCount: 0 });
      }),
    );

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('auth-state')).toHaveTextContent('signed-in');
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào giỏ' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Đã thêm vào giỏ.');
    expect(refreshCount).toBe(2);
    expect(cartTokens).toEqual(['Bearer jwt-expired', 'Bearer jwt-fresh']);
  });

  it('BUG-007: API khuyen mai (OptionalAuthGuard) khi JWT het han 401 tu dong refresh va thu lai', async () => {
    let refreshCount = 0;
    const promoTokens: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const headers = (init?.headers ?? {}) as Record<string, string>;

        if (url.pathname.endsWith('/auth/refresh')) {
          refreshCount += 1;
          return json({
            accessToken: refreshCount === 1 ? 'jwt-expired' : 'jwt-fresh',
            user: { id: 'u1', email: 'duy@freya.test', roles: ['CUSTOMER'] },
          });
        }
        if (url.pathname.includes('/promotions/')) {
          const auth = headers.Authorization ?? '';
          promoTokens.push(auth);
          if (auth === 'Bearer jwt-expired') {
            return json(
              {
                statusCode: 401,
                code: 'UNAUTHORIZED',
                message: 'Token hết hạn',
                path: url.pathname,
                timestamp: new Date().toISOString(),
              },
              401,
            );
          }
          if (url.pathname.endsWith('/promotions/vouchers/available')) return json([]);
          if (url.pathname.endsWith('/promotions/vouchers/apply')) {
            return json({
              valid: true,
              code: 'FREYA10',
              voucherId: 'v1',
              discountType: 'FIXED_AMOUNT',
              discountValue: '10000',
              discountAmount: '10000',
              finalAmount: '190000',
              minOrderAmount: null,
              maxDiscountAmount: null,
            });
          }
          return json({ subtotal: '200000', applicablePromotions: [] });
        }
        return json({ cartId: 'c1', items: [], total: '0.00', itemCount: 0 });
      }),
    );

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AuthProvider>
          <Harness />
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId('auth-state')).toHaveTextContent('signed-in');

    const applied = await applyVoucher('FREYA10', '200000');
    expect(applied.valid).toBe(true);
    expect(await getAvailableVouchers()).toEqual([]);
    expect((await evaluateCart('200000')).subtotal).toBe('200000');
    expect(refreshCount).toBe(2);
    expect(promoTokens).toEqual([
      'Bearer jwt-expired',
      'Bearer jwt-fresh',
      'Bearer jwt-fresh',
      'Bearer jwt-fresh',
    ]);
  });

  it('viec 73: bo route mau /san-pham, vao /san-pham tra trang 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith('/auth/refresh')) return json({ statusCode: 401 }, 401);
        if (url.pathname.endsWith('/categories')) return json([]);
        if (url.pathname.endsWith('/search/hints')) return json({ hints: [] });
        return json({ cartId: '', items: [], total: '0.00', itemCount: 0 });
      }),
    );

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AuthProvider>
          <MemoryRouter initialEntries={['/san-pham']}>
            <AppRoutes />
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy trang' }),
    ).toBeInTheDocument();
  });
});
