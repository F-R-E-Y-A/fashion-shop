import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';

import type { Page } from '@/core';
import { useAuth } from '@/features/account';

import { orderKeys, type OrderView } from './types.js';

/** So don moi trang o tab "Don hang cua toi" (UC-07.3/AC10). */
export const ORDER_PAGE_SIZE = 10;

export const MY_ORDER_TABS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'pending', label: 'Chờ xử lý' },
  { key: 'shipping', label: 'Đang giao' },
  { key: 'delivered', label: 'Đã giao' },
  { key: 'cancelled', label: 'Đã hủy / Hoàn tiền' },
] as const;

export type MyOrderTab = (typeof MY_ORDER_TABS)[number]['key'];

/** Nhom trang thai doc tu `?tab=`: gia tri la thi ve `all` (tranh 400 tu API). */
export function orderTabFrom(raw: string | null): MyOrderTab {
  return MY_ORDER_TABS.some((item) => item.key === raw) ? (raw as MyOrderTab) : 'all';
}

/** Trang doc tu `?trang=`: chi nhan so nguyen duong, con lai ve trang 1 (API tra 400 voi page le). */
export function orderPageFrom(raw: string | null): number {
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 && page <= 1_000_000 ? page : 1;
}

/** Tham so URL khi chuyen trang/tab: kep ve trang cuoi co du lieu, trang 1 va tab all thi bo param. */
export function orderPageParams(
  next: number,
  totalPages: number,
  tab: MyOrderTab = 'all',
): Record<string, string> {
  const page = Math.max(1, Math.min(next, totalPages));
  return {
    ...(tab !== 'all' ? { tab } : {}),
    ...(page > 1 ? { trang: String(page) } : {}),
  };
}

/**
 * Mot trang lich su don cua khach. Giu gcTime 0 nhu truoc: khong noi nao invalidate danh sach sau
 * khi huy hay thanh toan, nen moi lan mo tab phai doc lai tu may chu.
 */
export function useOrderHistory(page: number, tab: MyOrderTab = 'all') {
  const { user, authenticatedRequest } = useAuth();
  const client = useQueryClient();
  // ADR-236 diem 4: don mua khong can tai khoan cung email (da xac minh) vao lich su truoc khi doc.
  // Moi phien mot lan; loi (email chua xac minh, mat mang) khong chan danh sach.
  const claim = useQuery({
    queryKey: [...orderKeys.all, user!.id, 'claim'],
    queryFn: async () => {
      const result = await authenticatedRequest<{ claimed: number }>('/orders/claim', {
        method: 'POST',
      }).catch(() => ({ claimed: 0 }));
      if (result.claimed > 0) void client.invalidateQueries({ queryKey: orderKeys.list(user!.id) });
      return result;
    },
    staleTime: Infinity,
    retry: false,
  });
  const tabQuery = tab !== 'all' ? `&tab=${tab}` : '';
  return useQuery({
    queryKey: [...orderKeys.list(user!.id), tab, page],
    queryFn: ({ signal }) =>
      authenticatedRequest<Page<OrderView>>(
        `/orders?page=${page}&pageSize=${ORDER_PAGE_SIZE}${tabQuery}`,
        {
          signal,
        },
      ),
    gcTime: 0,
    placeholderData: keepPreviousData,
    enabled: !claim.isPending,
  });
}
