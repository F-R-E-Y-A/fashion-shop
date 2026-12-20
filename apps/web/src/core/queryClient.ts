import { QueryClient } from '@tanstack/react-query';

import { shouldRetryRequest } from './request-errors.js';

/**
 * Thu lai mac dinh cua query (BUG-022): theo shouldRetryRequest, khong thu lai 4xx (ke ca 429,
 * ADR-128) hay yeu cau bi huy; mot lan voi 5xx va mat mang. Rieng het gio cua apiRequest van thu
 * lai mot lan nhu truoc, de hai lan doc 45 giay vuot qua luc staging thuc day (ADR-115).
 */
function retryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'TimeoutError') return failureCount < 1;
  return shouldRetryRequest(failureCount, error);
}

/**
 * Cấu hình mặc định cho các query mang tiền tố ['uncertain'].
 * Marker kết quả chưa xác định (create/edit/status) phải sống suốt phiên
 * (gcTime: Infinity) để không bị cache dọn rác khi người dùng rời trang quá 5 phút.
 */
export function configureUncertainQueryDefaults(client: QueryClient): void {
  client.setQueryDefaults(['uncertain'], {
    gcTime: Infinity,
    staleTime: Infinity,
  });
}

/** Mot QueryClient cho ca trang, khai o day de bai kiem thu dung duoc cung cau hinh. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: retryQuery,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

configureUncertainQueryDefaults(queryClient);
