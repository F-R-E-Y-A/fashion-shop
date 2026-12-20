import { afterEach, describe, expect, it } from 'vitest';

import {
  CART_MERGE_INTENT_TTL_MS,
  type CartMergeSummary,
  clearCartMergeNotice,
  peekCartMergeNotice,
  rememberCartMergeIntent,
  saveCartMergeNotice,
  takeCartMergeIntent,
} from './cart-merge.js';

afterEach(() => sessionStorage.clear());

const summary = (patch: Partial<CartMergeSummary> = {}): CartMergeSummary => ({
  intent: 'browse',
  mergedLines: 3,
  selectedLines: 0,
  reducedLines: [],
  ...patch,
});

describe('ADR-237 y dinh gop gio', () => {
  it('UC-05.5/AC6 nho checkout, doc mot lan roi xoa; lan sau la browse', () => {
    rememberCartMergeIntent('checkout', 1_000);
    expect(takeCartMergeIntent(2_000)).toBe('checkout');
    expect(takeCartMergeIntent(3_000)).toBe('browse');
  });

  it('qua 15 phut thi khong con la checkout: khach bo dang nhap o thanh toan roi dang nhap sau', () => {
    rememberCartMergeIntent('checkout', 0);
    expect(takeCartMergeIntent(CART_MERGE_INTENT_TTL_MS + 1)).toBe('browse');
    rememberCartMergeIntent('checkout', 0);
    expect(takeCartMergeIntent(CART_MERGE_INTENT_TTL_MS)).toBe('checkout');
  });

  it('khong co hay du lieu hong thi la browse', () => {
    expect(takeCartMergeIntent()).toBe('browse');
    sessionStorage.setItem('cartMergeIntent', '{hong');
    expect(takeCartMergeIntent()).toBe('browse');
    sessionStorage.setItem(
      'cartMergeIntent',
      JSON.stringify({ intent: 'buy-now', at: Date.now() }),
    );
    expect(takeCartMergeIntent()).toBe('browse');
  });
});

describe('ADR-237 thong bao da gop', () => {
  it('chi luu khi co mon duoc gop; peek khong xoa, clear moi xoa', () => {
    saveCartMergeNotice(summary({ mergedLines: 0 }));
    expect(peekCartMergeNotice()).toBeNull();
    saveCartMergeNotice(summary());
    expect(peekCartMergeNotice()).toMatchObject({ mergedLines: 3 });
    expect(peekCartMergeNotice()).toMatchObject({ mergedLines: 3 });
    clearCartMergeNotice();
    expect(peekCartMergeNotice()).toBeNull();
  });
});
