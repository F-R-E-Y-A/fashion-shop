import type { HomeData, Look, LookItem } from '../api/index.js';
import { product } from './catalog-fixtures.js';

/** Du lieu mau cho trang chu (GET /home) va the bo phoi. */

export const lookItem = (overrides: Partial<LookItem> = {}): LookItem => ({
  product: product(),
  colorCode: null,
  sortOrder: 0,
  available: true,
  ...overrides,
});

export const look = (overrides: Partial<Look> = {}): Look => ({
  id: 'look-1',
  slug: 'cong-so-nu-01',
  title: 'Công sở · Nữ 01',
  note: null,
  audience: 'nu',
  occasion: { code: 'CONG_SO', name: 'Công sở' },
  coverImageUrl: '/bia-bo.jpg',
  items: [
    lookItem({
      product: product({
        id: 'ao-1',
        name: 'Sơ mi nữ nơ hoa',
        slug: 'so-mi-nu-no-hoa',
        price: '229000',
        styleNumber: 37,
        imageUrl: '/so-mi.jpg',
      }),
    }),
    lookItem({
      sortOrder: 1,
      product: product({
        id: 'quan-1',
        name: 'Jeans nữ ống suông',
        slug: 'jeans-nu-ong-suong',
        price: '269000',
        styleNumber: 229,
        imageUrl: '/jeans.jpg',
      }),
    }),
  ],
  ...overrides,
});

export const homeData = (overrides: Partial<HomeData> = {}): HomeData => ({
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
  summary: {
    productCount: 42,
    audiences: [
      { value: 'nu', label: 'Nữ', count: 30 },
      { value: 'nam', label: 'Nam', count: 12 },
    ],
  },
  occasionTiles: [
    {
      id: 'cong-so',
      occasion: { code: 'CONG_SO', name: 'Công sở' },
      label: 'Công sở',
      count: 12,
      imageUrl: '/dip-cong-so.jpg',
      href: '/tim-kiem?occasions=cong-so',
    },
    {
      id: 'the-thao',
      occasion: { code: 'THE_THAO', name: 'Thể thao' },
      label: 'Thể thao',
      count: 5,
      imageUrl: null,
      href: '/tim-kiem?occasions=the-thao',
    },
  ],
  categoryTiles: [
    {
      slug: 'ao',
      name: 'Áo',
      productCount: 10,
      imageUrl: '/bia-ao.jpg',
      imageAlt: null,
      children: [{ slug: 'ao-polo', name: 'Áo polo', productCount: 6 }],
    },
    {
      slug: 'quan',
      name: 'Quần',
      productCount: 3,
      imageUrl: '/bia-quan.jpg',
      imageAlt: 'Quần âu ống rộng',
      children: [],
    },
  ],
  looks: [look()],
  blocks: [
    {
      id: 'newest',
      title: 'Hàng mới về',
      eyebrow: 'Vừa lên kệ',
      linkUrl: '/tim-kiem',
      linkLabel: 'Xem tất cả',
      items: [product({ id: 'moi', name: 'Mẫu mới', slug: 'mau-moi' })],
    },
    {
      id: 'featured',
      title: 'Nổi bật',
      eyebrow: 'Được chọn',
      linkUrl: '/tim-kiem',
      linkLabel: 'Xem tất cả',
      items: [],
    },
  ],
  visibility: {
    showOccasionTiles: true,
    showLooks: true,
    showCategoryTiles: true,
    showAudienceLinks: true,
  },
  ...overrides,
});
