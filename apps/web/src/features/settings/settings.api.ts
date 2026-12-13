import { useQuery } from '@tanstack/react-query';

import { apiGet, sessionQueryKeys } from '@/core';

import {
  DEFAULT_PUBLIC_SHOP_SETTINGS,
  type HomepageCmsConfig,
  type PublicShopSettings,
} from './settings.types.js';

export const settingsKeys = {
  all: ['settings'] as const,
  public: () => ['settings', 'public'] as const,
  admin: (actorId: string) => [...sessionQueryKeys.adminResource('settings'), actorId] as const,
  uploadConfig: () => ['uploads', 'config'] as const,
  /** Dip dang bat cho o dip mac, doc tu create-options cua catalog quan tri. */
  occasions: (actorId: string) => [...settingsKeys.admin(actorId), 'occasions'] as const,
};

/** Mot dip dang bat (bang occasions cua products, ADR-216). */
export interface ActiveOccasion {
  code: string;
  name: string;
}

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

type PartialPublicShopSettings = Partial<Omit<PublicShopSettings, 'homepage'>> & {
  homepage?: Partial<HomepageCmsConfig>;
};

/**
 * Tron phan hoi voi gia tri mac dinh: may chu cu hoac phan hoi thieu khoi CMS khong lam
 * StoreLayout/HomePage doc `homepage.announcement` cua undefined.
 */
export function withPublicShopDefaults(
  data: PartialPublicShopSettings | null | undefined,
): PublicShopSettings {
  const defaults = DEFAULT_PUBLIC_SHOP_SETTINGS;
  const source = data && typeof data === 'object' ? data : {};
  const homepage = source.homepage && typeof source.homepage === 'object' ? source.homepage : {};
  return {
    ...defaults,
    ...source,
    homepage: {
      announcement: { ...defaults.homepage.announcement, ...homepage.announcement },
      hero: { ...defaults.homepage.hero, ...homepage.hero },
      productBlocks: Array.isArray(homepage.productBlocks)
        ? homepage.productBlocks
        : defaults.homepage.productBlocks,
      visibility: { ...defaults.homepage.visibility, ...homepage.visibility },
      occasionTiles: Array.isArray(homepage.occasionTiles)
        ? homepage.occasionTiles
        : defaults.homepage.occasionTiles,
    },
  };
}

export async function getPublicShopSettings(): Promise<PublicShopSettings> {
  return withPublicShopDefaults(await apiGet<PartialPublicShopSettings>('/settings/public'));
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
