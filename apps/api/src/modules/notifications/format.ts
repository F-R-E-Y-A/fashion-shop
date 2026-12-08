import type { Prisma } from '../../generated/prisma/client.js';

/** Dinh dang tien VND cho noi dung thong bao; khong co gia tri duong thi tra null de caller bo cau. */
export function formatVnd(amount?: string | number | Prisma.Decimal | null): string | null {
  if (amount === undefined || amount === null || amount === '') return null;
  const num = Number(
    typeof amount === 'object' && 'toString' in amount ? amount.toString() : amount,
  );
  if (!Number.isFinite(num) || num <= 0) return null;
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(num))}đ`;
}
