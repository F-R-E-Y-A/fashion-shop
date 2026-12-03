import { useQuery } from '@tanstack/react-query';

import { apiGet, sessionQueryKeys } from '@/core';

import { DEFAULT_PUBLIC_SHOP_SETTINGS, type PublicShopSettings } from './settings.types.js';

export const settingsKeys = {
  all: ['settings'] as const,
  public: () => ['settings', 'public'] as const,
  admin: (actorId: string) => [...sessionQueryKeys.adminResource('settings'), actorId] as const,
  uploadConfig: () => ['uploads', 'config'] as const,
};

export interface UploadConfig {
  enabled: boolean;
  maxBytes: number;
  formats: string[];
}

export interface UploadTicket {
  uploadUrl: string;
  fields: Record<string, string>;
  key: string;
  expiresAt: string;
  maxBytes: number;
  formats: string[];
}

export function getPublicShopSettings(): Promise<PublicShopSettings> {
  return apiGet<PublicShopSettings>('/settings/public');
}

export function getUploadConfig(): Promise<UploadConfig> {
  return apiGet<UploadConfig>('/uploads/config');
}

/**
 * Doc cai dat shop cong khai + CMS trang chu; luon roi an toan ve gia tri mac dinh
 * neu may chu chua san sang de storefront khong bao gio vo giao dien.
 */
export function usePublicShopSettings(): PublicShopSettings {
  const query = useQuery({
    queryKey: settingsKeys.public(),
    queryFn: getPublicShopSettings,
    staleTime: 60_000,
    retry: false,
  });
  return query.data ?? DEFAULT_PUBLIC_SHOP_SETTINGS;
}
