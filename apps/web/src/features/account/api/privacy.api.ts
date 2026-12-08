import type { ApiRequestOptions } from '@/core';

export interface UserDataExport {
  schemaVersion: number;
  exportedAt: string;
  profile: {
    id: string;
    email: string;
    fullName: string | null;
    phone: string | null;
    status: string;
    emailVerifiedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  addresses: unknown[];
  orders: unknown[];
  reviews: unknown[];
  returns: unknown[];
  mutedNotificationTypes: string[];
  bodyProfile: unknown | null;
}

export interface DeleteAccountResult {
  deleted: boolean;
  anonymizedOrdersCount: number;
}

type AuthedRequester = <T>(
  path: string,
  options?: Omit<ApiRequestOptions, 'accessToken'>,
) => Promise<T>;

export function exportMyData(
  request: AuthedRequester,
  signal?: AbortSignal,
): Promise<UserDataExport> {
  return request<UserDataExport>('/users/me/data-export', { signal });
}

export function deleteMyAccount(
  request: AuthedRequester,
  password: string,
): Promise<DeleteAccountResult> {
  return request<DeleteAccountResult>('/users/me/delete', {
    method: 'POST',
    body: { password },
  });
}
