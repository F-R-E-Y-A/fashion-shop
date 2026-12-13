import { describe, expect, it } from 'vitest';

import {
  applyPlan,
  type CatalogSnapshot,
  planNormalization,
  type SnapshotProduct,
  summarize,
} from './catalog-normalize.js';

const product = (id: string, over: Partial<SnapshotProduct> = {}): SnapshotProduct => ({
  id,
  name: 'Áo thun',
  attributes: {},
  createdAt: new Date(`2026-10-0${id.slice(-1)}T00:00:00Z`),
  styleNumber: null,
  fit: null,
  fitSource: null,
  adminContentFields: [],
  rootCategorySlug: 'ao',
  occasions: [],
  ...over,
});

/** p1: mau yody-den gop vao den; p2: da co den cung co M nen gop se trung; yody-be doi ten thang. */
function snapshot(): CatalogSnapshot {
  return {
    products: [
      product('p1', {
        name: 'Quần âu nam',
        styleNumber: 4,
        attributes: {
          fit: 'SLIM',
          occasions: ['HANG_NGAY'],
          style: 'quan-tay',
          colors: [{ code: 'yody-den' }, { code: 'yody-be' }],
          demoPriceSkus: ['YODY-P1-DEN-M'],
          originalValues: { color: 'yody-den' },
        },
      }),
      product('p2', {
        name: 'Áo thun oversize',
        attributes: { colors: [{ code: 'yody-den' }] },
      }),
      product('p3', {
        name: 'Áo thun oversize',
        fit: 'REGULAR',
        fitSource: 'ADMIN',
        adminContentFields: ['fit', 'occasions'],
        occasions: [{ code: 'DU_LICH', source: 'ADMIN' }],
        attributes: { occasions: ['THE_THAO'] },
      }),
    ],
    colors: [
      { id: 'c-den', code: 'den' },
      { id: 'c-yden', code: 'yody-den' },
      { id: 'c-ybe', code: 'yody-be' },
    ],
    variants: [
      { id: 'v1', productId: 'p1', colorId: 'c-yden', sizeId: 's-m', sku: 'YODY-P1-DEN-M' },
      { id: 'v2', productId: 'p1', colorId: 'c-ybe', sizeId: 's-m', sku: 'YODY-P1-BE-M' },
      { id: 'v3', productId: 'p2', colorId: 'c-yden', sizeId: 's-m', sku: 'YODY-P2-DEN-M' },
      { id: 'v4', productId: 'p2', colorId: 'c-den', sizeId: 's-m', sku: 'SEED-P2-DEN-M' },
      { id: 'v5', productId: 'p3', colorId: 'c-den', sizeId: 's-m', sku: 'YODY-P3' },
      { id: 'v6', productId: 'p3', colorId: 'c-den', sizeId: 's-l', sku: 'FRY-P3' },
    ],
    images: [
      { id: 'i1', productId: 'p1', colorId: 'c-yden' },
      { id: 'i2', productId: 'p2', colorId: 'c-yden' },
    ],
    lookItems: [{ id: 'l1', productId: 'p1', colorId: 'c-yden' }],
  };
}

describe('ke hoach chuan hoa catalog (ADR-216)', () => {
  const plan = planNormalization(snapshot());

  it('doi SKU; SKU dich da co thi giu ma cu va bao cao', () => {
    expect(plan.skuRenames.map((r) => r.to)).toEqual([
      'FRY-P1-DEN-M',
      'FRY-P1-BE-M',
      'FRY-P2-DEN-M',
    ]);
    expect(plan.skuConflicts).toEqual([{ variantId: 'v5', sku: 'YODY-P3', target: 'FRY-P3' }]);
  });

  it('ma dich chua co thi doi ten; da co thi gop theo ca san pham, trung (sp, mau, co) thi giu ma cu', () => {
    expect(plan.colorRenames).toEqual([{ colorId: 'c-ybe', from: 'yody-be', to: 'be' }]);
    expect(plan.colorMerges).toEqual([
      {
        fromId: 'c-yden',
        fromCode: 'yody-den',
        toId: 'c-den',
        toCode: 'den',
        productIds: ['p1'],
        deleteSource: false,
      },
    ]);
    expect(plan.colorConflicts).toEqual([
      { productId: 'p2', colorCode: 'yody-den', targetCode: 'den' },
    ]);
  });

  it('attributes doi ma theo ket qua gop; originalValues giu; ma xung dot giu', () => {
    const byId = new Map(plan.attributes.map((a) => [a.productId, a.attributes]));
    expect(byId.get('p1')).toMatchObject({
      colors: [{ code: 'den' }, { code: 'be' }],
      demoPriceSkus: ['FRY-P1-DEN-M'],
      originalValues: { color: 'yody-den' },
    });
    expect(byId.has('p2')).toBe(false);
  });

  it('so hieu cho mon thieu theo created_at tu max + 1', () => {
    expect(plan.styleNumbers).toEqual([
      { productId: 'p2', styleNumber: 5 },
      { productId: 'p3', styleNumber: 6 },
    ]);
  });

  it('dang va dip theo luat; truong quan tri da sua thi khong dung', () => {
    expect(plan.fits).toEqual([
      { productId: 'p1', fit: 'SLIM', fitSource: 'CRAWL' },
      { productId: 'p2', fit: 'OVERSIZE', fitSource: 'RULE' },
    ]);
    expect(plan.occasions).toEqual([
      {
        productId: 'p1',
        desired: [
          { code: 'CONG_SO', source: 'RULE' },
          { code: 'HANG_NGAY', source: 'CRAWL' },
        ],
      },
    ]);
  });

  it('chay lai sau khi ap ke hoach thi khong con gi de doi (idempotent)', () => {
    const after = applyPlan(snapshot(), plan);
    const again = planNormalization(after);
    expect(again.skuRenames).toEqual([]);
    expect(again.colorRenames).toEqual([]);
    expect(again.colorMerges.flatMap((m) => m.productIds)).toEqual([]);
    expect(again.attributes).toEqual([]);
    expect(again.styleNumbers).toEqual([]);
    expect(again.fits).toEqual([]);
    expect(again.occasions).toEqual([]);
    expect(summarize(after)).toMatchObject({
      sourceSkus: 1,
      sourceColors: 1,
      styleNumberMissing: 0,
      fitBySource: { CRAWL: 1, RULE: 1, ADMIN: 1, NONE: 0 },
      occasionRowsBySource: { CRAWL: 1, RULE: 1, ADMIN: 1 },
    });
    expect(after.lookItems[0]!.colorId).toBe('c-den');
    expect(after.images.find((i) => i.id === 'i2')!.colorId).toBe('c-yden');
  });

  it('gop het tham chieu thi xoa mau nguon', () => {
    const base = snapshot();
    const noConflict = {
      ...base,
      variants: base.variants.filter((v) => v.id !== 'v4'),
    };
    const merge = planNormalization(noConflict).colorMerges[0]!;
    expect(merge).toMatchObject({ productIds: ['p1', 'p2'], deleteSource: true });
  });
});
