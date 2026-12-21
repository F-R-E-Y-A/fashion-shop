import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { peekCartMergeNotice, rememberCartMergeIntent, takeCartMergeIntent } from '@/core';

import { AuthProvider } from './AuthProvider.js';

const cart = vi.hoisted(() => ({
  mergeCart: vi.fn(async (_token?: string, _intent?: string) => ({
    cartId: 'account',
    items: [],
    total: '0.00',
    itemCount: 1,
    selectedItemCount: 1,
    discountAmount: '0.00',
    merge: { intent: 'checkout', mergedLines: 1, selectedLines: 1, reducedLines: [] },
  })),
}));
vi.mock('@/features/cart', () => ({
  cartKeys: { all: ['cart'], current: () => ['cart', 'current'] },
  mergeCart: cart.mergeCart,
}));

const session = {
  accessToken: 'access-token',
  user: { id: 'user-1', email: 'customer@example.com', roles: ['CUSTOMER'] },
};

function restoreSession() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/auth/refresh')
        ? new Response(JSON.stringify(session))
        : new Response(JSON.stringify({ google: false, zalo: false })),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <p>app</p>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  cart.mergeCart.mockClear();
  localStorage.clear();
  sessionStorage.clear();
});

describe('ADR-237 AuthProvider gop gio theo y dinh', () => {
  it('UC-05.5/AC6 co gio khach va y dinh checkout: gui dung y dinh, luu thong bao, xoa token khach', async () => {
    localStorage.setItem('guestToken', 'guest-1');
    rememberCartMergeIntent('checkout');
    restoreSession();
    await waitFor(() => expect(cart.mergeCart).toHaveBeenCalledWith('guest-1', 'checkout'));
    await waitFor(() => expect(localStorage.getItem('guestToken')).toBeNull());
    expect(peekCartMergeNotice()).toMatchObject({ intent: 'checkout', mergedLines: 1 });
    expect(takeCartMergeIntent()).toBe('browse');
  });

  it('khong co gio khach: khong goi gop nhung van bo y dinh cu de lan dang nhap sau khong bi ap', async () => {
    rememberCartMergeIntent('checkout');
    restoreSession();
    await waitFor(() => expect(sessionStorage.getItem('cartMergeIntent')).toBeNull());
    expect(cart.mergeCart).not.toHaveBeenCalled();
  });
});
