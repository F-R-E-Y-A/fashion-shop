import { keepPreviousData, useQuery } from '@tanstack/react-query';

import type { Page } from '@/core';
import { useAuth } from '@/features/account';

import { orderKeys, type OrderView } from './types.js';

/** So don moi trang o tab "Don hang cua toi" (UC-07.3/AC10). */
export const ORDER_PAGE_SIZE = 10;

/** Trang doc tu `?trang=`: chi nhan so nguyen duong, con lai ve trang 1 (API tra 400 voi page le). */
export function orderPageFrom(raw: string | null): number {
  const page = Number(raw);
  return Number.isInteger(page) && page > 0 && page <= 1_000_000 ? page : 1;
}

/** Tham so URL khi chuyen trang: kep ve trang cuoi co du lieu, trang 1 thi bo `?trang=`. */
export function orderPageParams(next: number, totalPages: number): Record<string, string> {
  const page = Math.max(1, Math.min(next, totalPages));
  return page > 1 ? { trang: String(page) } : {};
}

/**
 * Mot trang lich su don cua khach. Giu gcTime 0 nhu truoc: khong noi nao invalidate danh sach sau
 * khi huy hay thanh toan, nen moi lan mo tab phai doc lai tu may chu.
 */
export function useOrderHistory(page: number) {
  const { user, authenticatedRequest } = useAuth();
  return useQuery({
    queryKey: [...orderKeys.list(user!.id), page],
    queryFn: ({ signal }) =>
      authenticatedRequest<Page<OrderView>>(`/orders?page=${page}&pageSize=${ORDER_PAGE_SIZE}`, {
        signal,
      }),
    gcTime: 0,
    placeholderData: keepPreviousData,
  });
}
