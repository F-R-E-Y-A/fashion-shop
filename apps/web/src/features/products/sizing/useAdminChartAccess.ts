import { useQuery } from '@tanstack/react-query';

import { sessionQueryKeys } from '@/core';
import { shouldRetryAdminQuery, useAdminForbidden, useAuth } from '@/features/account';

export const path = '/admin/size-charts';
export const resource = sessionQueryKeys.adminResource('size-charts');

export function useChartAccess() {
  const { user, authenticatedRequest, getSessionEpoch } = useAuth();
  const actor = user?.id ?? '';
  const { forbidden, guardQuery, markForbidden } = useAdminForbidden(actor, getSessionEpoch);
  return { actor, getSessionEpoch, authenticatedRequest, forbidden, guardQuery, markForbidden };
}

export function useChartQuery<T>(
  access: ReturnType<typeof useChartAccess>,
  url: string,
  enabled = true,
) {
  return useQuery({
    queryKey: [...resource, access.actor, access.getSessionEpoch(), url],
    queryFn: ({ signal }) =>
      access.guardQuery(() => access.authenticatedRequest<T>(url, { signal })),
    enabled: Boolean(access.actor) && enabled && !access.forbidden,
    retry: shouldRetryAdminQuery,
  });
}
