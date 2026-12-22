import { afterEach, expect, it, vi } from 'vitest';

import { setAccessTokenGetter, setAuthenticatedRequester } from '@/core';

import { addToCart, getCart, mergeCart } from './cart.api.js';

afterEach(() => {
  setAccessTokenGetter(null);
  setAuthenticatedRequester(null);
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('UC-05.5/AC3 #68 chỉ gửi yêu cầu gộp giỏ khi có guest token', async () => {
  const fetchCart = vi.fn(async () => new Response(JSON.stringify({ cartId: 'cart' })));
  vi.stubGlobal('fetch', fetchCart);
  setAccessTokenGetter(() => 'account-token');

  await getCart();
  expect(localStorage.getItem('guestToken')).toBeNull();
  await expect(mergeCart()).resolves.toBeNull();
  expect(fetchCart).toHaveBeenCalledTimes(1);

  localStorage.setItem('guestToken', 'existing-guest');
  await mergeCart();
  expect(fetchCart).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/cart\/merge$/),
    expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ 'x-guest-token': 'existing-guest' }),
      body: JSON.stringify({ intent: 'browse' }),
    }),
  );
});

it('UC-05.5/AC6 ADR-237 gui intent checkout khi dang nhap tu trang thanh toan', async () => {
  const fetchCart = vi.fn(async () => new Response(JSON.stringify({ cartId: 'cart' })));
  vi.stubGlobal('fetch', fetchCart);
  setAccessTokenGetter(() => 'account-token');
  await mergeCart('guest', 'checkout');
  expect(fetchCart).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/cart\/merge$/),
    expect.objectContaining({ body: JSON.stringify({ intent: 'checkout' }) }),
  );
});

it('BUG-007: thao tac gio hang khi da dang nhap di qua authenticatedRequester de tu refresh khi JWT het han 401', async () => {
  const authed = vi.fn(async (_path: string, _options?: unknown) => ({
    cartId: 'c1',
    items: [],
    total: '0.00',
    itemCount: 0,
    selectedItemCount: 0,
    discountAmount: '0.00',
  }));
  const rawFetch = vi.fn();
  vi.stubGlobal('fetch', rawFetch);
  setAccessTokenGetter(() => 'expired-jwt');
  setAuthenticatedRequester((path, options) => authed(path, options) as Promise<never>);

  await getCart();
  await addToCart('v-1', 2);

  expect(rawFetch).not.toHaveBeenCalled();
  expect(authed).toHaveBeenCalledTimes(2);
  expect(authed).toHaveBeenNthCalledWith(
    1,
    '/cart',
    expect.objectContaining({ headers: expect.any(Object) }),
  );
  expect(authed).toHaveBeenNthCalledWith(
    2,
    '/cart/items',
    expect.objectContaining({ method: 'POST', body: { variantId: 'v-1', quantity: 2 } }),
  );
});
