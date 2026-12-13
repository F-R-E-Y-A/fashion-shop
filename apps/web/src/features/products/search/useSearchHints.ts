import { useQuery } from '@tanstack/react-query';

import { getSearchHints, productKeys } from '../api/index.js';

/**
 * Lay chip goi y tu du lieu danh muc that (/api/search/hints, viec 70).
 * Trong luc dang tai hoac API chua co du lieu thi giu danh sach du phong de khong nhay bo cuc.
 */
export function useSearchHints(
  fallback: readonly string[],
  limit = fallback.length,
): readonly string[] {
  const query = useQuery({
    queryKey: productKeys.hints(),
    queryFn: ({ signal }) => getSearchHints(signal),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const live = query.data?.hints;
  return live && live.length > 0 ? live.slice(0, limit) : fallback.slice(0, limit);
}
