import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { peekCartMergeNotice, rememberCartMergeIntent, takeCartMergeIntent } from '@/core';

import { AuthProvider, useAuth } from './AuthProvider.js';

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

/** Hien co dang gop va nut dang xuat de bai doc trang thai that cua AuthProvider. */
const renders: string[] = [];
function Probe() {
  const { user, isMergingCart, logout } = useAuth();
  const state = `${user?.id ?? 'guest'}:${isMergingCart ? 'merging' : 'idle'}`;
  renders.push(state);
  return (
    <>
      <p data-testid="merge-state">{state}</p>
      <button type="button" onClick={() => void logout()}>
        Đăng xuất
      </button>
    </>
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function restoreSession(client = new QueryClient()) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) =>
      String(input).endsWith('/auth/refresh')
        ? new Response(JSON.stringify(session))
        : new Response(JSON.stringify({ google: false, zalo: false })),
    ),
  );
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return client;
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

  it('UC-05.5/AC6 co user thi da bao dang gop ngay tu lan render dau; gop xong tat co va tinh lai bao gia thanh toan', async () => {
    localStorage.setItem('guestToken', 'guest-1');
    const pending = deferred<Awaited<ReturnType<typeof cart.mergeCart>>>();
    cart.mergeCart.mockImplementationOnce(() => pending.promise);
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    renders.length = 0;
    restoreSession(client);
    await waitFor(() =>
      expect(screen.getByTestId('merge-state')).toHaveTextContent('user-1:merging'),
    );
    // Khong co lan render nao co user ma chua bao dang gop: trang thanh toan khong bao gia som.
    expect(renders).not.toContain('user-1:idle');
    await act(async () =>
      pending.resolve({
        cartId: 'account',
        items: [],
        total: '0.00',
        itemCount: 1,
        selectedItemCount: 1,
        discountAmount: '0.00',
        merge: { intent: 'checkout', mergedLines: 1, selectedLines: 1, reducedLines: [] },
      }),
    );
    await waitFor(() => expect(screen.getByTestId('merge-state')).toHaveTextContent('user-1:idle'));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['session', 'checkout'] });
  });

  it('UC-05.5/AC4 dang xuat thi xoa thong bao gop cua phien cu; gop loi sau khi da dang xuat khong ghi lai y dinh', async () => {
    localStorage.setItem('guestToken', 'guest-1');
    rememberCartMergeIntent('checkout');
    const pending = deferred<Awaited<ReturnType<typeof cart.mergeCart>>>();
    cart.mergeCart.mockImplementationOnce(() => pending.promise);
    restoreSession();
    await waitFor(() => expect(cart.mergeCart).toHaveBeenCalledWith('guest-1', 'checkout'));
    sessionStorage.setItem(
      'cartMergeNotice',
      JSON.stringify({ intent: 'browse', mergedLines: 1, selectedLines: 0, reducedLines: [] }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }));
    await waitFor(() => expect(screen.getByTestId('merge-state')).toHaveTextContent('guest:idle'));
    expect(peekCartMergeNotice()).toBeNull();
    await act(async () => pending.reject(new Error('mat mang')));
    expect(sessionStorage.getItem('cartMergeIntent')).toBeNull();
  });

  it('khong co gio khach: khong goi gop nhung van bo y dinh cu de lan dang nhap sau khong bi ap', async () => {
    rememberCartMergeIntent('checkout');
    restoreSession();
    await waitFor(() => expect(sessionStorage.getItem('cartMergeIntent')).toBeNull());
    expect(cart.mergeCart).not.toHaveBeenCalled();
  });
});
