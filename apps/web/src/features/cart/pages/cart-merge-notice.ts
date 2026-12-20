import type { CartMergeSummary } from '@/core';

/** Cau ngan cho trang gio. Mon bi giam vi ton duoc noi rieng de khach khong tuong mat hang. */
export function cartMergeNoticeText(summary: CartMergeSummary): string {
  const parts = [`Đã gộp ${summary.mergedLines} món từ giỏ trước khi đăng nhập.`];
  if (summary.intent === 'checkout') {
    parts.push(
      `Chỉ ${summary.selectedLines} món bạn đang mua được chọn; các món khác vẫn trong giỏ, chưa chọn.`,
    );
  }
  if (summary.reducedLines.length > 0) {
    parts.push(`${summary.reducedLines.length} món giảm số lượng vì cửa hàng chỉ còn đủ chừng đó.`);
  }
  return parts.join(' ');
}
