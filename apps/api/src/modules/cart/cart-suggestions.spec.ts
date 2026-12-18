import { describe, expect, it } from 'vitest';

import type { LookCompanion, ProductResponse, SuggestionCandidate } from '../products/index.js';
import { audienceMatches, rankCartSuggestions, suggestionFilters } from './cart-suggestions.js';

function card(
  id: string,
  stockStatus: ProductResponse['stockStatus'] = 'IN_STOCK',
): ProductResponse {
  return {
    id,
    name: id,
    slug: id,
    styleNumber: null,
    description: null,
    price: '199000',
    imageUrl: null,
    hoverImageUrl: null,
    categoryName: 'x',
    categorySlug: 'x',
    brandName: null,
    listPrice: null,
    colorSwatches: [],
    colorCount: 0,
    ratingAverage: 0,
    ratingCount: 0,
    stockStatus,
  };
}

const candidate = (
  id: string,
  root: string,
  audience: string | null = 'nu',
  stock: ProductResponse['stockStatus'] = 'IN_STOCK',
): SuggestionCandidate => ({ product: card(id, stock), rootCategorySlug: root, audience });

const companion = (
  id: string,
  stock: ProductResponse['stockStatus'] = 'IN_STOCK',
): LookCompanion => ({
  lookId: 'look-1',
  product: card(id, stock),
  rootCategorySlug: 'quan',
  audience: 'nu',
});

describe('ADR-219 luat goi y mua them trong gio', () => {
  it('suggestionFilters: danh muc goc cua gio va doi tuong cu the (bo unisex, null)', () => {
    expect(
      suggestionFilters([
        { productId: 'a', rootCategorySlug: 'ao', audience: 'nu' },
        { productId: 'b', rootCategorySlug: 'ao', audience: 'unisex' },
        { productId: 'c', rootCategorySlug: 'phu-kien', audience: null },
      ]),
    ).toEqual({ cartRoots: ['ao', 'phu-kien'], audiences: ['nu'] });
  });

  it('uu tien mon cung bo phoi, roi mon danh muc goc khac', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1'],
      filters: { cartRoots: ['ao'], audiences: ['nu'] },
      companions: [companion('quan-look')],
      pool: [candidate('quan-2', 'quan'), candidate('mu-1', 'phu-kien')],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['quan-look', 'quan-2', 'mu-1']);
  });

  it('gio co ao thi goi y xen ke quan va phu kien truoc, ao chi khi con cho', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1'],
      filters: { cartRoots: ['ao'], audiences: ['nam'] },
      companions: [],
      pool: [
        candidate('ao-2', 'ao', 'nam'),
        candidate('quan-1', 'quan', 'nam'),
        candidate('quan-2', 'quan', 'nam'),
        candidate('quan-3', 'quan', 'nam'),
        candidate('mu-1', 'phu-kien', 'nam'),
      ],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['quan-1', 'mu-1', 'quan-2', 'quan-3']);
  });

  it('du phong: gio da co du danh muc goc van goi y mon cung danh muc, xen ke, cung doi tuong', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1', 'short-1'],
      filters: { cartRoots: ['ao', 'quan'], audiences: ['nu'] },
      companions: [],
      pool: [
        candidate('ao-2', 'ao'),
        candidate('ao-3', 'ao'),
        candidate('ao-nam', 'ao', 'nam'),
        candidate('ao-het', 'ao', 'nu', 'OUT_OF_STOCK'),
        candidate('quan-2', 'quan'),
        candidate('short-1', 'quan'),
      ],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['ao-2', 'quan-2', 'ao-3']);
  });

  it('du phong chi lap cho trong sau bo phoi va danh muc khac', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1'],
      filters: { cartRoots: ['ao'], audiences: ['nu'] },
      companions: [companion('quan-look')],
      pool: [candidate('ao-2', 'ao'), candidate('mu-1', 'phu-kien')],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['quan-look', 'mu-1', 'ao-2']);
  });

  it('loai mon da trong gio, mon het hang, mon lap; ton chua biet van goi y', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1', 'quan-in-cart'],
      filters: { cartRoots: ['ao'], audiences: ['nu'] },
      companions: [
        companion('quan-in-cart'),
        companion('quan-het', 'OUT_OF_STOCK'),
        companion('quan-chua-biet', 'UNKNOWN'),
      ],
      pool: [candidate('quan-chua-biet', 'quan'), candidate('quan-2', 'quan')],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['quan-chua-biet', 'quan-2']);
  });

  it('chi goi y cung doi tuong o nhom danh muc khac; mon unisex va chua gan doi tuong van hop', () => {
    const result = rankCartSuggestions({
      cartProductIds: ['ao-1'],
      filters: { cartRoots: ['ao'], audiences: ['nu'] },
      companions: [],
      pool: [
        candidate('quan-nam', 'quan', 'nam'),
        candidate('quan-unisex', 'quan', 'unisex'),
        candidate('quan-null', 'quan', null),
        candidate('quan-nu', 'quan', 'nu'),
      ],
      limit: 4,
    });
    expect(result.map((p) => p.id)).toEqual(['quan-unisex', 'quan-null', 'quan-nu']);
  });

  it('toi da limit mon; gio trong (khong co gi de xet) tra rong', () => {
    const many = rankCartSuggestions({
      cartProductIds: ['ao-1'],
      filters: { cartRoots: ['ao'], audiences: [] },
      companions: [companion('q1'), companion('q2'), companion('q3')],
      pool: [candidate('q4', 'quan')],
      limit: 2,
    });
    expect(many.map((p) => p.id)).toEqual(['q1', 'q2']);
    expect(
      rankCartSuggestions({
        cartProductIds: [],
        filters: { cartRoots: [], audiences: [] },
        companions: [],
        pool: [],
        limit: 4,
      }),
    ).toEqual([]);
  });

  it('audienceMatches: gio khong co doi tuong cu the thi khong loc', () => {
    expect(audienceMatches('nam', [])).toBe(true);
    expect(audienceMatches('nam', ['nu'])).toBe(false);
    expect(audienceMatches('nam', ['nu', 'nam'])).toBe(true);
  });
});
