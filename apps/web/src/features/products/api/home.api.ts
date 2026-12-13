import { useQuery } from '@tanstack/react-query';

import { apiGet } from '@/core';

import type { Look } from './looks.api.js';
import type { Audience, Product, ProductOccasion } from './products.api.js';

export interface HomeHero {
  title: string;
  subtitle: string;
  /** Rong = dung bieu tuong F.R.E.Y.A. thay anh (ADR-218). */
  imageUrl: string;
  imageAlt: string;
  searchPlaceholder: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface HomeAudience {
  value: Audience;
  label: string;
  /** So mon dang ban cua doi tuong. */
  count: number;
}

export interface HomeSummary {
  productCount: number;
  /** Chi doi tuong co it nhat mot mon. */
  audiences: HomeAudience[];
}

export interface HomeOccasionTile {
  id: string;
  occasion: ProductOccasion;
  /** Nhan cau hinh; cau hinh de trong thi la ten dip. */
  label: string;
  count: number;
  imageUrl: string | null;
  /** Vd `/tim-kiem?occasions=cong-so`. */
  href: string;
}

export interface HomeCategoryChild {
  slug: string;
  name: string;
  productCount: number;
}

export interface HomeCategoryTile {
  slug: string;
  name: string;
  productCount: number;
  imageUrl: string | null;
  /** Chi co khi dung anh rieng cua danh muc; anh lay tu mon la anh trang tri. */
  imageAlt: string | null;
  children: HomeCategoryChild[];
}

export interface HomeProductBlock {
  id: string;
  title: string;
  eyebrow: string;
  linkUrl: string;
  linkLabel: string;
  /** Rong van tra khoi; giao dien tu an. */
  items: Product[];
}

export interface HomeVisibility {
  showOccasionTiles: boolean;
  showLooks: boolean;
  showCategoryTiles: boolean;
  showAudienceLinks: boolean;
}

/** GET /home (ADR-218): ca trang chu trong mot loi goi, may chu cache 60 giay. */
export interface HomeData {
  hero: HomeHero;
  summary: HomeSummary;
  occasionTiles: HomeOccasionTile[];
  categoryTiles: HomeCategoryTile[];
  looks: Look[];
  blocks: HomeProductBlock[];
  visibility: HomeVisibility;
}

/** Nhung gi trang chu se ve, theo thu tu V2.1; da ap cong tac hien/an va bo khoi rong. */
export interface HomeView {
  hero: HomeHero;
  /** null khi cua hang chua co mon nao: giao dien khong hien so 0. */
  summary: HomeSummary | null;
  occasionTiles: HomeOccasionTile[];
  /** Khoi san pham dau tien (mac dinh "Hang moi ve"), dung ngay duoi o dip. */
  lead: HomeProductBlock | null;
  looks: Look[];
  categoryTiles: HomeCategoryTile[];
  /** Lien ket Do nu / Do nam cuoi khoi danh muc. */
  audienceLinks: HomeAudience[];
  /** Cac khoi san pham con lai, sau khoi danh muc. */
  blocks: HomeProductBlock[];
  /** Khong co gi de ve ngoai hero. */
  isEmpty: boolean;
}

export const HOME_LOOKS_SHOWN = 4;
export const HOME_CATEGORY_TILES_SHOWN = 3;
/** Cung nhip voi cache bo nho cua may chu. */
export const HOME_STALE_MS = 60_000;

export const homeKeys = {
  all: ['home'] as const,
};

export const getHome = (): Promise<HomeData> => apiGet<HomeData>('/home');

const hasItems = (block: HomeProductBlock) => block.items.length > 0;

/**
 * Doi phan hoi GET /home thanh nhung gi se ve. Cong tac `visibility` tat thi phan do rong; o dip
 * khong co mon, khoi san pham rong va bo phoi khong co mon deu bi bo de khong co tit tro.
 */
export function toHomeView(data: HomeData): HomeView {
  const { visibility } = data;
  const [first, ...others] = data.blocks;
  const lead = first && hasItems(first) ? first : null;
  const blocks = others.filter(hasItems);
  const occasionTiles = visibility.showOccasionTiles
    ? data.occasionTiles.filter((tile) => tile.count > 0)
    : [];
  const looks = visibility.showLooks
    ? data.looks.filter((look) => look.items.length > 0).slice(0, HOME_LOOKS_SHOWN)
    : [];
  const categoryTiles = visibility.showCategoryTiles
    ? data.categoryTiles.filter((tile) => tile.productCount > 0).slice(0, HOME_CATEGORY_TILES_SHOWN)
    : [];
  const summary = data.summary.productCount > 0 ? data.summary : null;
  const audienceLinks =
    visibility.showAudienceLinks && categoryTiles.length > 0
      ? (summary?.audiences ?? []).filter((audience) => audience.count > 0)
      : [];
  return {
    hero: data.hero,
    summary,
    occasionTiles,
    lead,
    looks,
    categoryTiles,
    audienceLinks,
    blocks,
    isEmpty:
      !lead &&
      blocks.length === 0 &&
      occasionTiles.length === 0 &&
      looks.length === 0 &&
      categoryTiles.length === 0,
  };
}

/** Trang chu V2.1: mot loi goi GET /home thay cho cac loi goi roi (tong quan, dip, danh muc, khoi). */
export function useHome() {
  return useQuery({
    queryKey: homeKeys.all,
    queryFn: getHome,
    staleTime: HOME_STALE_MS,
    select: toHomeView,
  });
}
