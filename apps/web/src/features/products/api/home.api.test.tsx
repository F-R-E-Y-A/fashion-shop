import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jsonResponse, product } from '../test-support/catalog-fixtures.js';
import { homeData, look } from '../test-support/home-fixtures.js';
import { toHomeView, useHome } from './home.api.js';

afterEach(() => vi.unstubAllGlobals());

describe('toHomeView (GET /home, ADR-218)', () => {
  it('khoi dau tien la "Moi ve", khoi rong bi bo, cac khoi con lai giu thu tu', () => {
    const block = (id: string, items = [product({ id })]) => ({
      id,
      title: id,
      eyebrow: '',
      linkUrl: '',
      linkLabel: '',
      items,
    });
    const view = toHomeView(
      homeData({ blocks: [block('newest'), block('rong', []), block('ao'), block('quan')] }),
    );
    expect(view.lead?.id).toBe('newest');
    expect(view.blocks.map((b) => b.id)).toEqual(['ao', 'quan']);

    // Khoi dau rong thi khong co "Moi ve", khoi sau khong nhay len cho do.
    const emptyLead = toHomeView(homeData({ blocks: [block('newest', []), block('ao')] }));
    expect(emptyLead.lead).toBeNull();
    expect(emptyLead.blocks.map((b) => b.id)).toEqual(['ao']);
  });

  it('ton trong visibility: tat cong tac nao thi phan do rong', () => {
    const view = toHomeView(
      homeData({
        visibility: {
          showOccasionTiles: false,
          showLooks: false,
          showCategoryTiles: false,
          showAudienceLinks: true,
        },
      }),
    );
    expect(view.occasionTiles).toEqual([]);
    expect(view.looks).toEqual([]);
    expect(view.categoryTiles).toEqual([]);
    // Lien ket Do nu / Do nam nam trong khoi danh muc: khoi an thi lien ket cung an.
    expect(view.audienceLinks).toEqual([]);
    expect(view.lead?.id).toBe('newest');
    expect(view.isEmpty).toBe(false);

    const noAudience = toHomeView(
      homeData({
        visibility: {
          showOccasionTiles: true,
          showLooks: true,
          showCategoryTiles: true,
          showAudienceLinks: false,
        },
      }),
    );
    expect(noAudience.audienceLinks).toEqual([]);
    expect(noAudience.categoryTiles).toHaveLength(2);
  });

  it('bo o dip khong co mon, bo phoi khong co mon; toi da 4 bo phoi', () => {
    const data = homeData();
    const view = toHomeView({
      ...data,
      occasionTiles: [...data.occasionTiles, { ...data.occasionTiles[0]!, id: 'rong', count: 0 }],
      looks: [
        look({ id: 'l1' }),
        look({ id: 'rong', items: [] }),
        look({ id: 'l2' }),
        look({ id: 'l3' }),
        look({ id: 'l4' }),
        look({ id: 'l5' }),
      ],
    });
    expect(view.occasionTiles.map((tile) => tile.id)).toEqual(['cong-so', 'the-thao']);
    expect(view.looks.map((item) => item.id)).toEqual(['l1', 'l2', 'l3', 'l4']);
    expect(view.audienceLinks.map((audience) => audience.value)).toEqual(['nu', 'nam']);
  });

  it('cua hang rong: khong co so lieu, khong co phan nao ngoai hero', () => {
    const view = toHomeView(
      homeData({
        summary: { productCount: 0, audiences: [] },
        occasionTiles: [],
        categoryTiles: [],
        looks: [],
        blocks: [],
      }),
    );
    expect(view.summary).toBeNull();
    expect(view.isEmpty).toBe(true);
  });
});

describe('useHome', () => {
  it('goi mot lan GET /home va tra du lieu da doi', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => jsonResponse(homeData()));
    vi.stubGlobal('fetch', fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useHome(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(new URL(String(fetchMock.mock.calls[0]![0])).pathname).toBe('/api/home');
    expect(result.current.data?.lead?.title).toBe('Hàng mới về');
    expect(result.current.data?.blocks).toEqual([]);
    expect(result.current.data?.looks).toHaveLength(1);
  });
});
