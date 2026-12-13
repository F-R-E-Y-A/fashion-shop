import { describe, expect, it } from 'vitest';

import {
  DEFAULT_HOMEPAGE_CONFIG,
  LEGACY_HERO_IMAGE_URL,
  normalizeHomepageConfig,
  toOccasionCode,
  withLegacyVisibility,
} from './settings.defaults.js';

/** Cau hinh dung nhu DB cuc bo luu truoc ADR-218 (5 cong tac cu, khong co occasionTiles). */
const LEGACY_CONFIG = {
  hero: {
    title: 'Kiêu hãnh qua sự hiện diện.',
    subtitle: 'Mô tả cũ',
    imageUrl: LEGACY_HERO_IMAGE_URL,
    imageAlt: 'Bộ sưu tập',
    searchPlaceholder: 'polo nữ trắng dưới 100k',
    ctaLabel: '',
    ctaUrl: '',
  },
  visibility: {
    showAudienceDuo: false,
    showCategoryBento: false,
    showMaterialStory: true,
    showOccasionTiles: true,
    showCategoryMarquee: true,
  },
  announcement: { text: '', enabled: false, linkUrl: '' },
  productBlocks: DEFAULT_HOMEPAGE_CONFIG.productBlocks,
};

describe('ADR-218 cau hinh trang chu v2: doc nguoc cau hinh cu', () => {
  it('doi showCategoryBento/showAudienceDuo sang khoa moi, bo marquee va cau chuyen chat lieu', () => {
    const config = normalizeHomepageConfig(LEGACY_CONFIG);
    expect(config.visibility).toEqual({
      showOccasionTiles: true,
      showLooks: true,
      showCategoryTiles: false,
      showAudienceLinks: false,
    });
    expect(config.visibility).not.toHaveProperty('showCategoryMarquee');
    expect(config.visibility).not.toHaveProperty('showMaterialStory');
  });

  it('khoa moi thang khoa cu khi ca hai cung co', () => {
    const config = normalizeHomepageConfig({
      visibility: { showCategoryBento: false, showCategoryTiles: true, showAudienceDuo: true },
    });
    expect(config.visibility.showCategoryTiles).toBe(true);
    expect(config.visibility.showAudienceLinks).toBe(true);
  });

  it('anh hero cu /images/home/hero.webp coi nhu rong (dung bieu tuong); anh khac giu nguyen', () => {
    expect(normalizeHomepageConfig(LEGACY_CONFIG).hero.imageUrl).toBe('');
    expect(normalizeHomepageConfig({ hero: { imageUrl: '' } }).hero.imageUrl).toBe('');
    const custom = 'https://res.cloudinary.com/demo/image/upload/v1/freya/homepage/a.webp';
    expect(normalizeHomepageConfig({ hero: { imageUrl: custom } }).hero.imageUrl).toBe(custom);
    expect(
      normalizeHomepageConfig({ hero: { imageUrl: 'javascript:alert(1)' } }).hero.imageUrl,
    ).toBe('');
  });

  it('thieu occasionTiles thi lay bon dip mac dinh theo thu tu bang occasions', () => {
    const tiles = normalizeHomepageConfig(LEGACY_CONFIG).occasionTiles;
    expect(tiles.map((tile) => tile.occasionCode)).toEqual([
      'CONG_SO',
      'HANG_NGAY',
      'THE_THAO',
      'DU_LICH',
    ]);
    expect(tiles.every((tile) => tile.label === '' && tile.imageUrl === '')).toBe(true);
  });

  it('occasionTiles da luu: chuan hoa ma, bo o trung dip, bo URL anh khong an toan, toi da 8', () => {
    const tiles = normalizeHomepageConfig({
      occasionTiles: [
        { id: 'a', occasionCode: 'cong-so', label: ' Đi làm ', imageUrl: '/a.webp' },
        { id: 'b', occasionCode: 'CONG_SO', label: 'Trùng dịp' },
        { id: 'c', occasionCode: '???' },
        { id: 'a', occasionCode: 'THE_THAO', imageUrl: 'data:text/html,x' },
        ...Array.from({ length: 10 }, (_, i) => ({ id: `x${i}`, occasionCode: `MOI_${i}` })),
      ],
    }).occasionTiles;
    expect(tiles[0]).toEqual({
      id: 'a',
      occasionCode: 'CONG_SO',
      label: 'Đi làm',
      imageUrl: '/a.webp',
    });
    expect(tiles[1]).toMatchObject({ occasionCode: 'THE_THAO', imageUrl: '' });
    expect(tiles[1]!.id).not.toBe('a');
    expect(tiles.filter((tile) => tile.occasionCode === 'CONG_SO')).toHaveLength(1);
    expect(tiles.length).toBeLessThanOrEqual(8);
  });

  it('mang occasionTiles rong la quan tri bo het o, khong roi ve mac dinh', () => {
    expect(normalizeHomepageConfig({ occasionTiles: [] }).occasionTiles).toEqual([]);
  });

  it('phan hoi API kem khoa cu suy tu khoa moi de web cu doc duoc', () => {
    const view = withLegacyVisibility(normalizeHomepageConfig(LEGACY_CONFIG));
    expect(view.visibility).toMatchObject({
      showCategoryTiles: false,
      showCategoryBento: false,
      showAudienceLinks: false,
      showAudienceDuo: false,
      showCategoryMarquee: false,
      showMaterialStory: false,
    });
  });

  it('toOccasionCode nhan ca CONG_SO lan cong-so, tu choi ky tu la', () => {
    expect(toOccasionCode(' cong-so ')).toBe('CONG_SO');
    expect(toOccasionCode('HANG_NGAY')).toBe('HANG_NGAY');
    expect(toOccasionCode('công sở')).toBe('');
  });
});
