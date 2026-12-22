export const SHOP_SETTINGS_ID = 'default';
export const SHOP_SETTINGS_AUDIT_ENTITY_ID = '00000000-0000-4000-8000-000000000196';
export const SHOP_SETTINGS_LOCK_KEY = 196001;

export const DEFAULT_SHOP_NAME = 'F.R.E.Y.A.';
export const DEFAULT_TAX_CODE = '';
export const DEFAULT_HOTLINE = '';
export const DEFAULT_FREE_SHIP_THRESHOLD = '500000.00';
/** ADR-238: thanh vien duoc freeship tu nguong thap hon (gia dinh theo ti le 50/75 cua Nike). */
export const DEFAULT_MEMBER_FREE_SHIP_THRESHOLD = '350000.00';
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;

export const HOMEPAGE_SECTION_SOURCES = ['newest', 'featured', 'category', 'search'] as const;
export type HomepageSectionSource = (typeof HOMEPAGE_SECTION_SOURCES)[number];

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

/** Cau hinh trang chu v2 (ADR-218): bon cong tac theo cac khoi cua trang chu V2.1. */
export interface HomepageVisibilityConfig {
  showOccasionTiles: boolean;
  showLooks: boolean;
  showCategoryTiles: boolean;
  showAudienceLinks: boolean;
}

/**
 * Khoa cu truoc ADR-218. Khong luu nua; chi them vao phan hoi de web cu (trang quan tri, trang chu
 * cu) doc duoc toi khi doi sang khoa moi. Hai khoi marquee va cau chuyen chat lieu da bo nen luon false.
 */
export interface HomepageLegacyVisibility {
  showCategoryMarquee: boolean;
  showCategoryBento: boolean;
  showAudienceDuo: boolean;
  showMaterialStory: boolean;
}

/** Mot o dip mac tren trang chu. `label` rong = ten dip; `imageUrl` rong = /home tu chon anh. */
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
  visibility: HomepageVisibilityConfig;
  occasionTiles: HomepageOccasionTileConfig[];
}

/** Cau hinh tra ra API: dang v2 kem khoa cu trong `visibility`. */
export type HomepageCmsView = Omit<HomepageCmsConfig, 'visibility'> & {
  visibility: HomepageVisibilityConfig & HomepageLegacyVisibility;
};

/** Anh hero cu cua V1; V2.1 dung bieu tuong khi `hero.imageUrl` rong, nen gia tri nay coi nhu rong. */
export const LEGACY_HERO_IMAGE_URL = '/images/home/hero.webp';
export const MAX_OCCASION_TILES = 8;
/** Ma dip dang CONG_SO (bang occasions cua products). */
export const OCCASION_CODE_PATTERN = /^[A-Z0-9]+(?:_[A-Z0-9]+)*$/;

/**
 * Nguon ma dip dang bat, do products dang ky luc khoi dong (ADR-218). Settings khong import products
 * vi products -> inventory -> settings da la mot chieu; import nguoc lai thanh vong.
 */
export interface HomepageOccasionSource {
  activeOccasionCodes(): Promise<string[]>;
}

export const DEFAULT_HOMEPAGE_CONFIG: HomepageCmsConfig = {
  announcement: {
    enabled: false,
    text: '',
    linkUrl: '',
  },
  hero: {
    title: 'Kiêu hãnh qua sự hiện diện.',
    subtitle:
      'Trang phục may đo gọn phom cho cả hai tủ đồ, từ công sở đến cuối tuần. Hỏi món bạn cần bằng tiếng Việt tự nhiên.',
    imageUrl: '',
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
  },
  // Bon dip seed san cua ADR-216, cung thu tu bang occasions.
  occasionTiles: [
    { id: 'cong-so', occasionCode: 'CONG_SO', label: '', imageUrl: '' },
    { id: 'hang-ngay', occasionCode: 'HANG_NGAY', label: '', imageUrl: '' },
    { id: 'the-thao', occasionCode: 'THE_THAO', label: '', imageUrl: '' },
    { id: 'du-lich', occasionCode: 'DU_LICH', label: '', imageUrl: '' },
  ],
};

export function cloneDefaultHomepageConfig(): HomepageCmsConfig {
  return {
    announcement: { ...DEFAULT_HOMEPAGE_CONFIG.announcement },
    hero: { ...DEFAULT_HOMEPAGE_CONFIG.hero },
    productBlocks: DEFAULT_HOMEPAGE_CONFIG.productBlocks.map((b) => ({ ...b })),
    visibility: { ...DEFAULT_HOMEPAGE_CONFIG.visibility },
    occasionTiles: DEFAULT_HOMEPAGE_CONFIG.occasionTiles.map((t) => ({ ...t })),
  };
}

/** `CONG_SO`, `cong-so`, ` cong_so ` thanh `CONG_SO`; khong hop le thi chuoi rong. */
export function toOccasionCode(value: string): string {
  const code = value.trim().toUpperCase().replace(/-/g, '_');
  return OCCASION_CODE_PATTERN.test(code) && code.length <= 40 ? code : '';
}

/** Them khoa cu vao `visibility` cho phan hoi API (xem HomepageLegacyVisibility). */
export function withLegacyVisibility(config: HomepageCmsConfig): HomepageCmsView {
  return {
    ...config,
    visibility: {
      ...config.visibility,
      showCategoryBento: config.visibility.showCategoryTiles,
      showAudienceDuo: config.visibility.showAudienceLinks,
      showCategoryMarquee: false,
      showMaterialStory: false,
    },
  };
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

const HTTP_URL_PREFIX = /^https?:\/\//i;

/**
 * Chi chap nhan chuoi rong, duong dan tuong doi bat dau bang `/` (khong `//`), hoac `http(s)://`.
 * Chan `javascript:`, `data:`, `vbscript:`, `https:no-slashes`, va ky tu dieu khien.
 */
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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function pickString(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

function pickSafeUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 500);
  return isSafeSettingUrl(trimmed) ? trimmed : fallback;
}

function pickBool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === 'boolean' ? raw : fallback;
}

function pickSource(raw: unknown): HomepageSectionSource {
  return typeof raw === 'string' && (HOMEPAGE_SECTION_SOURCES as readonly string[]).includes(raw)
    ? (raw as HomepageSectionSource)
    : 'newest';
}

function pickLimit(raw: unknown, fallback: number): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return fallback;
  return Math.min(20, Math.max(1, raw));
}

function pickOccasionTiles(
  raw: unknown,
  fallback: HomepageOccasionTileConfig[],
): HomepageOccasionTileConfig[] {
  if (!Array.isArray(raw)) return fallback;
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  const tiles: HomepageOccasionTileConfig[] = [];
  for (let i = 0; i < Math.min(MAX_OCCASION_TILES, raw.length); i++) {
    const item = asRecord(raw[i]);
    const code = typeof item?.occasionCode === 'string' ? toOccasionCode(item.occasionCode) : '';
    // Hai o cung mot dip dan toi cung mot trang tim kiem: giu o dau.
    if (!item || !code || seenCodes.has(code)) continue;
    seenCodes.add(code);
    let id = pickString(item.id, '', 48).replace(/[^a-zA-Z0-9_-]/g, '');
    let suffix = i + 1;
    while (!id || seenIds.has(id)) {
      id = `occasion-${suffix}`;
      suffix += 1;
    }
    seenIds.add(id);
    tiles.push({
      id,
      occasionCode: code,
      label: pickString(item.label, '', 60),
      imageUrl: pickSafeUrl(item.imageUrl, ''),
    });
  }
  return tiles;
}

/**
 * Doc cau hinh da luu, ke ca dang cu truoc ADR-218: `showCategoryBento` -> `showCategoryTiles`,
 * `showAudienceDuo` -> `showAudienceLinks`, bo `showCategoryMarquee`/`showMaterialStory`; thieu
 * `occasionTiles` thi lay bon dip mac dinh; anh hero cu `/images/home/hero.webp` coi nhu rong. Ket qua
 * luon la dang v2 nen ghi lai chi luu dang moi.
 */
export function normalizeHomepageConfig(raw: unknown): HomepageCmsConfig {
  const defaults = cloneDefaultHomepageConfig();
  const obj = asRecord(raw);
  if (!obj) return defaults;

  const ann = asRecord(obj.announcement);
  const hero = asRecord(obj.hero);
  const vis = asRecord(obj.visibility);

  let productBlocks = defaults.productBlocks;
  if (Array.isArray(obj.productBlocks)) {
    const seenIds = new Set<string>();
    const parsed: HomepageProductBlockConfig[] = [];
    for (let i = 0; i < Math.min(6, obj.productBlocks.length); i++) {
      const item = asRecord(obj.productBlocks[i]);
      if (!item) continue;
      const rawId = pickString(item.id, '', 48).replace(/[^a-zA-Z0-9_-]/g, '');
      let id = rawId;
      let suffix = i + 1;
      while (!id || seenIds.has(id)) {
        id = `block-${suffix}`;
        suffix += 1;
      }
      seenIds.add(id);
      const title = pickString(item.title, '', 120);
      if (!title) continue;
      parsed.push({
        id,
        eyebrow: pickString(item.eyebrow, '', 60),
        title,
        source: pickSource(item.source),
        query: pickString(item.query, '', 120),
        limit: pickLimit(item.limit, 8),
        linkLabel: pickString(item.linkLabel, 'Xem tất cả', 60),
        linkUrl: pickSafeUrl(item.linkUrl, '/tim-kiem'),
        enabled: pickBool(item.enabled, true),
      });
    }
    productBlocks = parsed;
  }

  return {
    announcement: {
      enabled: pickBool(ann?.enabled, defaults.announcement.enabled),
      text: pickString(ann?.text, defaults.announcement.text, 200),
      linkUrl: pickSafeUrl(ann?.linkUrl, defaults.announcement.linkUrl),
    },
    hero: {
      title: pickString(hero?.title, defaults.hero.title, 160) || defaults.hero.title,
      subtitle: pickString(hero?.subtitle, defaults.hero.subtitle, 400),
      imageUrl: heroImageUrl(hero?.imageUrl),
      imageAlt: pickString(hero?.imageAlt, defaults.hero.imageAlt, 160) || defaults.hero.imageAlt,
      searchPlaceholder:
        pickString(hero?.searchPlaceholder, defaults.hero.searchPlaceholder, 120) ||
        defaults.hero.searchPlaceholder,
      ctaLabel: pickString(hero?.ctaLabel, defaults.hero.ctaLabel, 60),
      ctaUrl: pickSafeUrl(hero?.ctaUrl, defaults.hero.ctaUrl),
    },
    productBlocks,
    visibility: {
      showOccasionTiles: pickBool(vis?.showOccasionTiles, defaults.visibility.showOccasionTiles),
      showLooks: pickBool(vis?.showLooks, defaults.visibility.showLooks),
      showCategoryTiles: pickBool(
        vis?.showCategoryTiles,
        pickBool(vis?.showCategoryBento, defaults.visibility.showCategoryTiles),
      ),
      showAudienceLinks: pickBool(
        vis?.showAudienceLinks,
        pickBool(vis?.showAudienceDuo, defaults.visibility.showAudienceLinks),
      ),
    },
    occasionTiles: pickOccasionTiles(obj.occasionTiles, defaults.occasionTiles),
  };
}

/** Rong (hoac anh cu cua V1) = trang chu dung bieu tuong; URL khong an toan cung thanh rong. */
function heroImageUrl(raw: unknown): string {
  const url = pickSafeUrl(raw, '');
  return url === LEGACY_HERO_IMAGE_URL ? '' : url;
}
