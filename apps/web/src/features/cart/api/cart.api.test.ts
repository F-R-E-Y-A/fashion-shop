import { afterEach, expect, it, vi } from 'vitest';

import { setAccessTokenGetter } from '@/core';

import { getCart, mergeCart } from './cart.api.js';

afterEach(() => {
  setAccessTokenGetter(null);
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
    }),
  );
});
