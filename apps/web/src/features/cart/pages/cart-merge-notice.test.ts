import { describe, expect, it } from 'vitest';

import type { CartMergeSummary } from '@/core';

import { cartMergeNoticeText } from './cart-merge-notice.js';

const summary = (patch: Partial<CartMergeSummary> = {}): CartMergeSummary => ({
  intent: 'browse',
  mergedLines: 3,
  selectedLines: 0,
  reducedLines: [],
  ...patch,
});

describe('UC-05.5 ADR-237 cau bao da gop gio', () => {
  it('cau bao: so mon da gop, che do thanh toan va mon bi giam vi ton', () => {
    expect(cartMergeNoticeText(summary())).toBe('Đã gộp 3 món từ giỏ trước khi đăng nhập.');
    expect(
      cartMergeNoticeText(
        summary({
          intent: 'checkout',
          mergedLines: 1,
          selectedLines: 1,
          reducedLines: [{ variantId: 'v', requested: 6, quantity: 4 }],
        }),
      ),
    ).toBe(
      'Đã gộp 1 món từ giỏ trước khi đăng nhập. Chỉ 1 món bạn đang mua được chọn; các món khác vẫn trong giỏ, chưa chọn. 1 món giảm số lượng vì cửa hàng chỉ còn đủ chừng đó.',
    );
  });
});
