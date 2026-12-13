import { describe, expect, it } from 'vitest';

import { type LookSeedProduct, planLooks } from './look-seed.js';

const OCCASIONS = [
  { code: 'CONG_SO', name: 'Công sở' },
  { code: 'HANG_NGAY', name: 'Hằng ngày' },
];

let seq = 0;
function product(
  root: string,
  audience: string | null,
  occasionCodes: string[],
  extra: Partial<LookSeedProduct> = {},
): LookSeedProduct {
  seq += 1;
  return {
    id: `p-${String(seq).padStart(3, '0')}`,
    styleNumber: seq,
    audience,
    rootCategorySlug: root,
    occasionCodes,
    inStock: true,
    ...extra,
  };
}

describe('ADR-217 luat ghep bo phoi (scripts/seed-looks.ts)', () => {
  it('moi bo mot ao + mot quan cung doi tuong va cung dip, ten la dip · doi tuong + so', () => {
    const aoNu = product('ao', 'nu', ['CONG_SO']);
    const quanNu = product('quan', 'nu', ['CONG_SO']);
    const quanNam = product('quan', 'nam', ['CONG_SO']);
    const looks = planLooks([aoNu, quanNu, quanNam], OCCASIONS);
    expect(looks).toEqual([
      {
        slug: 'cong-so-nu-01',
        title: 'Công sở · Nữ 01',
        audience: 'nu',
        occasionCode: 'CONG_SO',
        sortOrder: 0,
        productIds: [aoNu.id, quanNu.id],
      },
    ]);
  });

  it('them mot phu kien cung doi tuong va dip neu co', () => {
    const ao = product('ao', 'nam', ['HANG_NGAY']);
    const quan = product('quan', 'nam', ['HANG_NGAY']);
    const mu = product('phu-kien', 'nam', ['HANG_NGAY']);
    const muKhacDip = product('phu-kien', 'nam', ['THE_THAO']);
    const [look] = planLooks([ao, quan, mu, muKhacDip], OCCASIONS);
    expect(look?.productIds).toEqual([ao.id, quan.id, mu.id]);
    expect(look?.title).toBe('Hằng ngày · Nam 01');
  });

  it('uu tien mon con hang roi so hieu nho; moi mon chi vao mot bo', () => {
    const aoHet = product('ao', 'nu', ['CONG_SO'], { inStock: false, styleNumber: 1 });
    const aoCon = product('ao', 'nu', ['CONG_SO'], { styleNumber: 50 });
    const quan1 = product('quan', 'nu', ['CONG_SO'], { styleNumber: 3 });
    const quan2 = product('quan', 'nu', ['CONG_SO'], { styleNumber: 2 });
    const looks = planLooks([aoHet, aoCon, quan1, quan2], OCCASIONS);
    expect(looks.map((l) => l.productIds)).toEqual([
      [aoCon.id, quan2.id],
      [aoHet.id, quan1.id],
    ]);
    expect(looks.map((l) => l.slug)).toEqual(['cong-so-nu-01', 'cong-so-nu-02']);
    const all = looks.flatMap((l) => l.productIds);
    expect(new Set(all).size).toBe(all.length);
  });

  it('xen ke cac cap dip x doi tuong theo vong va dung o toi da max bo', () => {
    const items = ['nu', 'nam'].flatMap((audience) =>
      ['CONG_SO', 'HANG_NGAY'].flatMap((code) =>
        Array.from({ length: 3 }, () => [
          product('ao', audience, [code]),
          product('quan', audience, [code]),
        ]).flat(),
      ),
    );
    const looks = planLooks(items, OCCASIONS, 5);
    expect(looks.map((l) => l.slug)).toEqual([
      'cong-so-nu-01',
      'cong-so-nam-01',
      'hang-ngay-nu-01',
      'hang-ngay-nam-01',
      'cong-so-nu-02',
    ]);
    expect(looks.map((l) => l.sortOrder)).toEqual([0, 1, 2, 3, 4]);
  });

  it('khong ghep mon unisex hay chua gan doi tuong, khong ghep mon khong cung dip', () => {
    const looks = planLooks(
      [
        product('ao', 'unisex', ['CONG_SO']),
        product('quan', 'unisex', ['CONG_SO']),
        product('ao', null, ['CONG_SO']),
        product('quan', 'nu', ['HANG_NGAY']),
        product('ao', 'nu', ['CONG_SO']),
      ],
      OCCASIONS,
    );
    expect(looks).toEqual([]);
  });

  it('chay lai tren cung du lieu ra cung ke hoach (script idempotent)', () => {
    const data = [
      product('ao', 'nu', ['CONG_SO', 'HANG_NGAY']),
      product('quan', 'nu', ['CONG_SO']),
      product('quan', 'nu', ['HANG_NGAY']),
      product('ao', 'nu', ['HANG_NGAY']),
    ];
    expect(planLooks([...data].reverse(), OCCASIONS)).toEqual(planLooks(data, OCCASIONS));
  });
});
