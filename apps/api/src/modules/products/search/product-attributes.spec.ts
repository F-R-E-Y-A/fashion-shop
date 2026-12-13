import { describe, expect, it } from 'vitest';

import { type CatalogRow, prepareProducts, search } from './catalog-engine.js';
import {
  attrsText,
  attrWords,
  buildAttrFacets,
  emptyAttrFilters,
  splitMaterials,
  toAttrs,
} from './product-attributes.js';

describe('splitMaterials', () => {
  it('UC-03.2/AC13 tach chat lieu, bo phan tram', () => {
    expect(splitMaterials('95% Cotton, 5% Spandex')).toEqual(['Cotton', 'Spandex']);
    expect(splitMaterials('Cotton/Polyester')).toEqual(['Cotton', 'Polyester']);
    expect(splitMaterials(null)).toEqual([]);
    expect(splitMaterials('100%')).toEqual([]);
  });
});

describe('toAttrs', () => {
  const { attrs, labels } = toAttrs(
    {
      materials: ['Cotton', 'Sợi tre'],
      fit: 'SLIM',
      occasions: ['CONG_SO', 'DU_LICH'],
      style: 'so-mi',
      styleDetails: ['DAI_TAY'],
    },
    '95% cotton, 5% Elastane',
  );

  it('UC-03.2/AC13 gop cot admin va attributes, bo trung khong phan biet hoa thuong', () => {
    expect(attrs.materials).toEqual(['cotton', 'elastane', 'soi-tre']);
    expect(attrs.fits).toEqual(['slim']);
    expect(attrs.occasions).toEqual(['cong-so', 'du-lich']);
    expect(attrs.styles).toEqual(['so-mi']);
  });

  it('UC-03.2/AC13 nhan hien thi tieng Viet co dau', () => {
    expect(labels.get('fits:slim')).toBe('Slim (ôm)');
    expect(labels.get('occasions:cong-so')).toBe('Công sở');
    expect(labels.get('styles:so-mi')).toBe('Sơ mi');
    expect(labels.get('materials:soi-tre')).toBe('Sợi tre');
  });

  it('UC-03.2/AC13 du lieu sai kieu hoac thieu thi bo qua, khong nem loi', () => {
    for (const bad of [null, undefined, 'x', 5, [], { fit: 3, materials: 'a', occasions: [1] }]) {
      const out = toAttrs(bad, null).attrs;
      expect(out).toEqual({ materials: [], fits: [], occasions: [], styles: [] });
    }
  });

  it('UC-03.2/AC14 van ban nhung ghi ca bon nhom, bo nhom rong', () => {
    expect(attrsText(attrs, labels)).toEqual([
      'Chất liệu: Cotton, Elastane, Sợi tre',
      'Phom: Slim (ôm)',
      'Dịp mặc: Công sở, Du lịch',
      'Kiểu dáng: Sơ mi',
    ]);
    expect(attrsText(toAttrs({ fit: 'SLIM' }, null).attrs, labels)).toEqual(['Phom: Slim (ôm)']);
    expect(attrWords(attrs, labels)).toContain('Cotton');
  });
});

const row = (id: string, attributes: unknown, material: string | null = null): CatalogRow => {
  const { attrs, labels } = toAttrs(attributes, material);
  return {
    id,
    name: `Áo ${id}`,
    price: 100000,
    cat: 'ao-thun',
    catName: 'Áo thun',
    root: 'ao',
    rootName: 'Áo',
    audience: 'nu',
    colors: ['Trắng'],
    sizes: ['M'],
    featured: false,
    description: null,
    attrs,
    attrText: attrsText(attrs, labels),
    attrWords: attrWords(attrs, labels),
  };
};

describe('search voi bo loc thuoc tinh', () => {
  const catalog = prepareProducts([
    row('a', { materials: ['Cotton'], fit: 'SLIM', occasions: ['CONG_SO'], style: 'polo' }),
    row('b', { materials: ['Denim'], fit: 'OVERSIZE', occasions: ['HANG_NGAY'], style: 'jeans' }),
    row('c', { materials: ['Cotton', 'Nylon'], fit: 'SLIM', occasions: ['HANG_NGAY'] }),
    row('d', {}, null),
  ]);
  const filter = (attrs: Partial<ReturnType<typeof emptyAttrFilters>>) =>
    search(catalog, { filters: { attrs: { ...emptyAttrFilters(), ...attrs } } });
  const ids = (r: ReturnType<typeof search>) => r.items.map((i) => i.id).sort();

  it('UC-03.2/AC13 mot nhom la HOAC, cac nhom la VA', () => {
    expect(ids(filter({ materials: ['cotton'] }))).toEqual(['a', 'c']);
    expect(ids(filter({ materials: ['cotton', 'denim'] }))).toEqual(['a', 'b', 'c']);
    expect(ids(filter({ materials: ['cotton'], occasions: ['hang-ngay'] }))).toEqual(['c']);
    expect(ids(filter({ fits: ['slim'], styles: ['polo'] }))).toEqual(['a']);
  });

  it('UC-03.2/AC13 san pham thieu du lieu bi loai khi co bo loc, giu khi khong loc', () => {
    expect(ids(filter({ fits: ['slim', 'oversize'] }))).toEqual(['a', 'b', 'c']);
    expect(ids(filter({}))).toEqual(['a', 'b', 'c', 'd']);
  });

  it('UC-03.2/AC13 facet dem bo qua chinh nhom dang chon, nhom khac van loc', () => {
    const r = filter({ materials: ['cotton'], occasions: ['hang-ngay'] });
    const facets = buildAttrFacets(
      r.facets.attrs,
      emptyAttrFilters(),
      new Map([['materials:denim', 'Denim']]),
    );
    // chat lieu: dem theo dip hang-ngay (b, c), khong theo cotton
    expect(Object.fromEntries(facets.materials.map((o) => [o.value, o.count]))).toEqual({
      cotton: 1,
      denim: 1,
      nylon: 1,
    });
    // dip mac: dem theo cotton (a, c)
    expect(Object.fromEntries(facets.occasions.map((o) => [o.value, o.count]))).toEqual({
      'cong-so': 1,
      'hang-ngay': 1,
    });
  });

  it('UC-03.2/AC13 bo loc dang chon nhung dem 0 van hien de bo chon', () => {
    const f = buildAttrFacets(
      { materials: new Map(), fits: new Map(), occasions: new Map(), styles: new Map() },
      { ...emptyAttrFilters(), fits: ['slim'] },
      new Map(),
    );
    expect(f.fits).toEqual([{ value: 'slim', label: 'Slim', count: 0 }]);
    expect(f.materials).toEqual([]);
  });

  it('UC-03.2/AC14 chat lieu trong van ban cho luat khop tu khoa', () => {
    const r = search(catalog, { q: 'ao nylon' });
    expect(r.items[0]?.id).toBe('c');
  });
});

describe('toAttrs voi cot da chuan hoa (ADR-216)', () => {
  it('cot fit va product_occasions thay attributes; nhan dip lay tu bang occasions', () => {
    const { attrs, labels } = toAttrs(
      { fit: 'SLIM', occasions: ['DU_LICH'], style: 'polo' },
      null,
      { fit: 'RELAXED', occasions: [{ code: 'CONG_SO', name: 'Đi làm' }] },
    );
    expect(attrs.fits).toEqual(['relaxed']);
    expect(attrs.occasions).toEqual(['cong-so']);
    expect(attrs.styles).toEqual(['polo']);
    expect(labels.get('fits:relaxed')).toBe('Relaxed (rộng rãi)');
    expect(labels.get('occasions:cong-so')).toBe('Đi làm');
  });

  it('cot rong thi khong roi ve attributes', () => {
    const { attrs } = toAttrs({ fit: 'SLIM', occasions: ['DU_LICH'] }, null, {
      fit: null,
      occasions: [],
    });
    expect(attrs.fits).toEqual([]);
    expect(attrs.occasions).toEqual([]);
  });
});

describe('cau tim co dip mac khop dip da gan (ADR-216)', () => {
  const tagged = (id: string, occasions: Array<{ code: string; name: string }>): CatalogRow => {
    const { attrs, labels } = toAttrs({}, null, { fit: null, occasions });
    return { ...row(id, {}), name: `Áo trơn ${id}`, attrs, attrText: attrsText(attrs, labels) };
  };
  const catalog = prepareProducts([
    tagged('x', [{ code: 'CONG_SO', name: 'Công sở' }]),
    tagged('y', [{ code: 'THE_THAO', name: 'Thể thao' }]),
  ]);

  it('"đồ công sở" ra mon gan CONG_SO du ten khong co tu nao cua nhom', () => {
    const r = search(catalog, { q: 'đồ công sở' });
    expect(r.items.map((i) => i.id)).toEqual(['x']);
  });
});
