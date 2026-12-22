import { useQuery } from '@tanstack/react-query';

import { getWelcomeOffer, promotionKeys, type WelcomeOffer } from '../api/promotions.api.js';

/**
 * Uu dai chao mung cho khoi quyen loi (ADR-238). Loi mang hay chua co ma thi tra null: khoi quyen loi
 * bo dong ma, khong hua mot so tien may chu khong xac nhan.
 */
export function useWelcomeOffer(): WelcomeOffer | null {
  const query = useQuery({
    queryKey: promotionKeys.welcomeOffer(),
    queryFn: getWelcomeOffer,
    staleTime: 5 * 60_000,
    retry: false,
  });
  return query.data ?? null;
}
