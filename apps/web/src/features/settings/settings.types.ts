import { STORE_NAME } from '@/core';

export type HomepageSectionSource = 'newest' | 'featured' | 'category' | 'search';

export interface HomepageAnnouncementConfig {
  enabled: boolean;
  text: string;
  linkUrl: string;
}

export interface HomepageHeroConfig {
  title: string;
  subtitle: string;
  imageUrl: string;
  imageAlt: string;
  searchPlaceholder: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface HomepageProductBlockConfig {
  id: string;
  eyebrow: string;
  title: string;
  source: HomepageSectionSource;
  query: string;
  limit: number;
  linkLabel: string;
  linkUrl: string;
  enabled: boolean;
}

/** Bon cong tac khoi cua cau hinh trang chu v2 (ADR-218); chi cac khoa nay duoc gui khi luu. */
export interface HomepageVisibilityConfig {
  showOccasionTiles: boolean;
  showLooks: boolean;
  showCategoryTiles: boolean;
  showAudienceLinks: boolean;
}

/**
 * Khoa cu may chu van tra kem trong `visibility` (ADR-218) de giao dien cu doc duoc toi khi doi
 * sang khoa moi; khong gui len khi luu. `showCategoryBento` = `showCategoryTiles`,
 * `showAudienceDuo` = `showAudienceLinks`, hai khoi da bo luon false.
 */
export interface HomepageLegacyVisibility {
  showCategoryBento: boolean;
  showAudienceDuo: boolean;
  showCategoryMarquee: boolean;
  showMaterialStory: boolean;
}

/** Mot o dip mac tren trang chu: `label` rong = ten dip; `imageUrl` rong = trang chu tu chon anh mon. */
export interface HomepageOccasionTileConfig {
  id: string;
  occasionCode: string;
  label: string;
  imageUrl: string;
}

export interface HomepageCmsConfig {
  announcement: HomepageAnnouncementConfig;
  hero: HomepageHeroConfig;
  productBlocks: HomepageProductBlockConfig[];
  visibility: HomepageVisibilityConfig & HomepageLegacyVisibility;
  occasionTiles: HomepageOccasionTileConfig[];
}

export interface PublicShopSettings {
  shopName: string;
  taxCode: string;
  hotline: string;
  freeShipThreshold: string;
  /** ADR-238 quyen loi 1: nguong freeship cho don dat bang tai khoan; may chu da kep <= nguong chung. */
  memberFreeShipThreshold: string;
  homepage: HomepageCmsConfig;
  updatedAt: string | null;
}

export interface AdminShopSettings extends PublicShopSettings {
  lowStockThreshold: number;
}

export interface UpdateShopSettingsPayload {
  shopName?: string;
  taxCode?: string;
  hotline?: string;
  freeShipThreshold?: number;
  memberFreeShipThreshold?: number;
  lowStockThreshold?: number;
  expectedUpdatedAt?: string;
  homepage?: {
    announcement?: HomepageAnnouncementConfig;
    hero?: HomepageHeroConfig & { imageUploadKey?: string };
    productBlocks?: HomepageProductBlockConfig[];
    visibility?: HomepageVisibilityConfig;
    /** Thay ca danh sach o dip mac; moi dip mot o, dip phai dang bat. */
    occasionTiles?: HomepageOccasionTileConfig[];
  };
}

export const DEFAULT_HOMEPAGE_CMS: HomepageCmsConfig = {
  announcement: {
    enabled: false,
    text: '',
    linkUrl: '',
  },
  hero: {
    title: 'Kiêu hãnh qua sự hiện diện.',
    subtitle:
      'Trang phục may đo gọn phom cho cả hai tủ đồ, từ công sở đến cuối tuần. Hỏi món bạn cần bằng tiếng Việt tự nhiên.',
    imageUrl: '/images/home/hero.webp',
    imageAlt: 'Bộ sưu tập thời trang F.R.E.Y.A.',
    searchPlaceholder: 'polo nữ trắng dưới 100k',
    ctaLabel: '',
    ctaUrl: '',
  },
  productBlocks: [
    {
      id: 'newest',
      eyebrow: 'Vừa lên kệ',
      title: 'Hàng mới về',
      source: 'newest',
      query: '',
      limit: 10,
      linkLabel: 'Xem tất cả',
      linkUrl: '/tim-kiem',
      enabled: true,
    },
    {
      id: 'featured',
      eyebrow: 'Được chọn',
      title: 'Nổi bật',
      source: 'featured',
      query: '',
      limit: 8,
      linkLabel: 'Xem tất cả',
      linkUrl: '/tim-kiem',
      enabled: true,
    },
  ],
  visibility: {
    showOccasionTiles: true,
    showLooks: true,
    showCategoryTiles: true,
    showAudienceLinks: true,
    showCategoryBento: true,
    showAudienceDuo: true,
    showCategoryMarquee: false,
    showMaterialStory: false,
  },
  // Bon dip seed san (ADR-216), cung mac dinh cua settings.defaults.ts phia may chu.
  occasionTiles: [
    { id: 'cong-so', occasionCode: 'CONG_SO', label: '', imageUrl: '' },
    { id: 'hang-ngay', occasionCode: 'HANG_NGAY', label: '', imageUrl: '' },
    { id: 'the-thao', occasionCode: 'THE_THAO', label: '', imageUrl: '' },
    { id: 'du-lich', occasionCode: 'DU_LICH', label: '', imageUrl: '' },
  ],
};

export const DEFAULT_PUBLIC_SHOP_SETTINGS: PublicShopSettings = {
  shopName: STORE_NAME,
  taxCode: '',
  hotline: '',
  freeShipThreshold: '500000.00',
  memberFreeShipThreshold: '350000.00',
  homepage: DEFAULT_HOMEPAGE_CMS,
  updatedAt: null,
};

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

const HTTP_URL_PREFIX = /^https?:\/\//i;

/** Chi chap nhan chuoi rong, duong dan noi bo `/` (khong `//`) hoac `http(s)://`. */
export function isSafeSettingUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (hasControlChar(trimmed)) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !trimmed.startsWith('/\\');
  }
  if (!HTTP_URL_PREFIX.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.host);
  } catch {
    return false;
  }
}

export function isExternalHttpUrl(value: string): boolean {
  return HTTP_URL_PREFIX.test(value.trim());
}
