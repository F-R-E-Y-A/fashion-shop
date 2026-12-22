import { describe, expect, it } from 'vitest';

import { type CatalogRow, HYBRID, prepareProducts, search } from './catalog-engine.js';

type Row = Partial<CatalogRow> & Pick<CatalogRow, 'id' | 'name'>;

const row = (o: Row): CatalogRow => ({
  price: 49000,
  cat: 'ao-thun',
  catName: 'Áo thun',
  root: 'ao',
  rootName: 'Áo',
  audience: 'nu',
  colors: ['Trắng'],
  sizes: ['M'],
  featured: false,
  description: null,
  ...o,
});

// Thu tu mang la thu tu nap (moi nhat truoc), giong CatalogSearchService.
const CATALOG = prepareProducts([
  row({
    id: 'p1',
    name: 'Áo Polo Nữ Coolmax Thoáng Mát',
    colors: ['Trắng', 'Đen'],
    sizes: ['S', 'M'],
    featured: true,
  }),
  row({ id: 'p2', name: 'Áo Polo Nữ Pique Mắt Chim', colors: ['Hồng'], price: 99000 }),
  row({
    id: 'p3',
    name: 'Áo Polo Nam Airycool Phối Nẹp',
    audience: 'nam',
    colors: ['Xanh navy', 'Tím than'],
    price: 299000,
    sizes: ['L', 'XL'],
  }),
  row({
    id: 'p4',
    name: 'Áo Sơ Mi Nữ Lụa Tay Dài',
    cat: 'ao-so-mi',
    catName: 'Áo sơ mi',
    colors: ['Kem'],
    price: 149000,
  }),
  row({
    id: 'p5',
    name: 'Áo Sơ Mi Nam Tay Ngắn',
    cat: 'ao-so-mi',
    catName: 'Áo sơ mi',
    audience: 'nam',
    colors: ['Trắng'],
    price: 79000,
  }),
  row({
    id: 'p6',
    name: 'Quần Tây Nữ Ống Rộng',
    cat: 'quan-dai',
    catName: 'Quần dài',
    root: 'quan',
    rootName: 'Quần',
    colors: ['Đen'],
    price: 199000,
    sizes: ['M'],
  }),
  row({
    id: 'p7',
    name: 'Quần Jeans Nam Ống Đứng',
    cat: 'quan-dai',
    catName: 'Quần dài',
    root: 'quan',
    rootName: 'Quần',
    audience: 'nam',
    colors: ['Xanh coban'],
    price: 249000,
    sizes: ['30', '31'],
  }),
  row({
    id: 'p8',
    name: 'Thắt Lưng Da Bò',
    cat: 'that-lung',
    catName: 'Thắt lưng',
    root: 'phu-kien',
    rootName: 'Phụ kiện',
    audience: 'nam',
    colors: ['Đen'],
    price: 59000,
    sizes: ['FREE'],
  }),
  row({
    id: 'p9',
    name: 'Áo Khoác Gió Nam Thể Thao',
    cat: 'ao-khoac',
    catName: 'Áo khoác',
    audience: 'nam',
    colors: ['Đen'],
    price: 99000,
  }),
  row({
    id: 'p10',
    name: 'Áo Thun Nữ Cổ Tròn Cotton',
    colors: ['Trắng'],
    price: 39000,
    description: 'Chất liệu cotton thấm hút tốt',
  }),
]);

const ids = (r: { items: Array<{ id: string }> }): string[] => r.items.map((p) => p.id);

describe('search: hieu cau va loc', () => {
  it('UC-03.2 polo nu trang duoi 100k -> chi polo nu mau trang co gia toi 100k', () => {
    const r = search(CATALOG, { q: 'polo nữ trắng dưới 100k' });
    expect(ids(r)).toEqual(['p1']);
    expect(r.relaxed).toEqual([]);
    expect(r.sort).toBe('relevance');
  });

  it('UC-03.2 khong dau va co dau cho cung ket qua', () => {
    expect(ids(search(CATALOG, { q: 'ao so mi' }))).toEqual(
      ids(search(CATALOG, { q: 'áo sơ mi' })),
    );
  });

  it('UC-03.2 bay bo dau: "áo mát" khong lay san pham chi co "mắt chim"', () => {
    const r = search(CATALOG, { q: 'áo mát' });
    expect(ids(r)).toContain('p1');
    expect(ids(r)).not.toContain('p2');
  });

  it('UC-03.2 go sai mot hai chu van tim ra (poloo -> polo)', () => {
    const r = search(CATALOG, { q: 'poloo' });
    expect(ids(r).sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('UC-03.2/AC3 cau khong khop gi tra rong, khong noi', () => {
    const r = search(CATALOG, { q: 'xyzqwv' });
    expect(r.total).toBe(0);
    expect(r.items).toEqual([]);
    expect(r.relaxed).toEqual([]);
  });

  it('UC-03.2 khong khop du cac y thi noi dan, noi ro da bo gi', () => {
    const r = search(CATALOG, { q: 'polo nữ trắng dưới 1k' });
    expect(r.relaxed).toEqual(['bỏ dịp mặc và kiểu dáng', 'bỏ màu', 'bỏ khoảng giá']);
    expect(r.total).toBeGreaterThan(0);
    expect(r.items.every((p) => p.audience === 'nu')).toBe(true);
  });

  // Noi chi bo phan hieu tu cau hoi; mau, co, gia khach tu bam (state.filters) giu nguyen.
  it('UC-03.2/E1 noi cau hoi giu mau khach tu bam', () => {
    const r = search(CATALOG, { q: 'polo dưới 1k', filters: { colors: ['den'] } });
    expect(r.relaxed).toEqual(['bỏ dịp mặc và kiểu dáng', 'bỏ khoảng giá']);
    expect(r.applied.colors).toEqual(['den']);
    expect(ids(r).sort()).toEqual(['p1', 'p6', 'p8', 'p9']);
  });

  it('UC-03.2/E1 noi cau hoi giu co khach tu bam', () => {
    const r = search(CATALOG, { q: 'polo dưới 1k', filters: { sizes: ['XL'] } });
    expect(r.relaxed).toEqual(['bỏ dịp mặc và kiểu dáng', 'bỏ khoảng giá']);
    expect(r.applied.sizes).toEqual(['XL']);
    expect(ids(r)).toEqual(['p3']);
  });

  it('UC-03.2/E1 noi cau hoi giu khoang gia khach tu nhap', () => {
    const r = search(CATALOG, { q: 'polo nam', filters: { maxPrice: 1000 } });
    expect(r.relaxed).not.toContain('bỏ khoảng giá');
    expect(r.applied.maxPrice).toBe(1000);
    expect(r.total).toBe(0);
  });

  it('UC-03.2/E1 noi chi bo mau hieu tu cau hoi, giu mau khach bam cung luc', () => {
    const r = search(CATALOG, { q: 'polo trắng dưới 1k', filters: { colors: ['den'] } });
    expect(r.relaxed).toContain('bỏ màu');
    expect(r.applied.colors).toEqual(['den']);
    expect(r.items.every((p) => p.families.includes('den'))).toBe(true);
  });

  it('UC-03.3/BR3 nhieu gia tri cung loai la HOAC, khac loai la VA', () => {
    const either = search(CATALOG, { filters: { colors: ['den', 'hong'] } });
    expect(ids(either).sort()).toEqual(['p1', 'p2', 'p6', 'p8', 'p9']);
    const both = search(CATALOG, { filters: { colors: ['den', 'hong'], sizes: ['M'] } });
    expect(ids(both).sort()).toEqual(['p1', 'p2', 'p6', 'p9']);
  });

  it('UC-03.3 danh muc cha keo theo danh muc con', () => {
    const r = search(CATALOG, { filters: { categories: ['ao'] } });
    expect(ids(r).sort()).toEqual(['p1', 'p10', 'p2', 'p3', 'p4', 'p5', 'p9']);
    const child = search(CATALOG, { filters: { categories: ['ao-so-mi', 'quan-dai'] } });
    expect(ids(child).sort()).toEqual(['p4', 'p5', 'p6', 'p7']);
  });

  it('UC-03.3/AC1 gia tuong minh thang gia hieu tu cau', () => {
    const r = search(CATALOG, {
      q: 'polo dưới 50k',
      filters: { minPrice: 90000, maxPrice: 300000 },
    });
    expect(r.asked.minPrice).toBe(90000);
    expect(r.asked.maxPrice).toBe(300000);
    expect(ids(r).sort()).toEqual(['p2', 'p3']);
  });

  it('UC-03.3 loc doi tuong tuong minh thang doi tuong hieu tu cau', () => {
    const r = search(CATALOG, { q: 'polo nữ', filters: { audience: 'nam' } });
    expect(r.asked.audience).toBe('nam');
    expect(ids(r)).toEqual(['p3']);
  });

  it('UC-03.3 featured chi lay san pham noi bat', () => {
    expect(ids(search(CATALOG, { filters: { featured: true } }))).toEqual(['p1']);
  });

  it('UC-03.3/AC4 sap xep theo gia dung chieu, hoa theo thu tu nap', () => {
    const asc = search(CATALOG, { sort: 'price_asc' });
    expect(asc.items.map((p) => p.price)).toEqual(
      [...asc.items.map((p) => p.price)].sort((a, b) => a - b),
    );
    expect(ids(asc).slice(0, 2)).toEqual(['p10', 'p1']);
    const desc = search(CATALOG, { sort: 'price_desc' });
    expect(ids(desc)[0]).toBe('p3');
  });

  it('UC-03.2 "rẻ nhất" trong cau la y sap xep, khong phai tu khoa', () => {
    const r = search(CATALOG, { q: 'áo rẻ nhất' });
    expect(r.sort).toBe('price_asc');
    expect(r.intent.groups).toEqual([]);
  });

  it('khong co cau hoi va khong co bo loc thi tra ca danh sach, mac dinh "de xuat"', () => {
    const r = search(CATALOG, { seed: 's' });
    expect([...ids(r)].sort()).toEqual(CATALOG.map((p) => p.id).sort());
    expect(r.sort).toBe('featured');
    expect(ids(search(CATALOG, { sort: 'newest' }))).toEqual(CATALOG.map((p) => p.id));
  });
});

describe('search: facet', () => {
  it('UC-03.3 tong facet doi tuong bang tong so ket qua khi khong loc doi tuong', () => {
    const r = search(CATALOG, { q: 'áo' });
    const sum = [...r.facets.audience.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBe(r.total);
  });

  it('UC-03.3 dem facet mau bo qua chinh bo loc mau, con lai van ap dung', () => {
    const r = search(CATALOG, { filters: { audience: 'nu', colors: ['den'] } });
    // Chon them "hong" se ra san pham hong cua nu: facet mau van dem hong = 1 du dang loc den.
    expect(r.facets.color.get('hong')).toBe(1);
    expect(r.facets.color.get('navy')).toBeUndefined();
  });

  it('UC-03.3 dem danh muc gom ca con lan cha', () => {
    const r = search(CATALOG);
    expect(r.facets.category.get('ao')).toBe(7);
    expect(r.facets.category.get('ao-thun')).toBe(4);
    expect(r.facets.category.get('quan')).toBe(2);
  });

  it('UC-03.3 dem moc gia theo PRICE_BUCKETS', () => {
    const r = search(CATALOG);
    expect(r.facets.price.get('duoi-50k')).toBe(2);
    expect(r.facets.price.get('tu-500k')).toBeUndefined();
  });

  it('UC-03.3 nhieu ten mau nguon ve mot ho mau chi dem mot lan tren san pham', () => {
    const r = search(CATALOG, { filters: { audience: 'nam' } });
    expect(r.facets.color.get('navy')).toBe(1);
  });
});

describe('search: xep hang BM25F (ADR-245)', () => {
  const items = (products: ReturnType<typeof prepareProducts>, q: string) =>
    search(products, { q }).items.map((p) => p.id);

  it('UC-03.2 tu trong ten dung truoc tu chi co trong mo ta', () => {
    const products = prepareProducts([
      row({ id: 'mo-ta', name: 'Áo thun trơn', description: 'chất liệu cotton thoáng' }),
      row({ id: 'ten', name: 'Áo thun cotton' }),
    ]);
    expect(items(products, 'cotton')).toEqual(['ten', 'mo-ta']);
  });

  it('UC-03.2 tu hiem nang diem hon tu pho bien khi cau co hai tu tu do', () => {
    const products = prepareProducts([
      row({ id: 'pho-bien', name: 'Áo thun basic cotton', description: 'mềm' }),
      row({ id: 'hiem', name: 'Áo thun basic lyocell', description: 'mềm' }),
      row({ id: 'p3', name: 'Áo thun basic cotton cổ tròn', description: 'mềm' }),
    ]);
    // "cotton" o 2/3 san pham, "lyocell" o 1/3: san pham co tu hiem dung dau.
    const ranked = search(products, { q: 'basic lyocell' }).items.map((p) => p.id);
    expect(ranked).toEqual(['hiem']);
    expect(items(products, 'basic')[0]).not.toBe('p3');
  });

  it('UC-03.2 go sai mot chu van ra nhung xep sau san pham khop dung', () => {
    const products = prepareProducts([
      row({ id: 'dung', name: 'Áo Polo Nữ' }),
      row({ id: 'sai', name: 'Áo Pollo Nữ' }),
    ]);
    expect(items(products, 'polo')).toEqual(['dung', 'sai']);
  });
});

describe('search: gop hang luat va ngu nghia (ADR-048)', () => {
  /** Cosine gia lap: san pham co trong bang lay diem do, con lai 0,5. */
  const simOf = (top: Record<string, number>): Map<string, number> =>
    new Map(CATALOG.map((p) => [p.id, top[p.id] ?? 0.5]));

  it('UC-03.2/AC5 cau theo y dinh: san pham gan nghia nhat len dau, semantic.applied', () => {
    // Luat phai khop duoc y cua cau; cum khong khop gi thi thanh goi y chu khong con la ket qua (AC19).
    const rules = search(CATALOG, { q: 'áo đi làm' });
    expect(rules.relaxed).toEqual([]);
    expect(rules.total).toBeGreaterThan(1);
    // San pham luat xep cuoi lai gan nghia nhat: gop hang dua no len dau.
    const last = ids(rules).at(-1)!;
    const hybrid = search(CATALOG, { q: 'áo đi làm' }, undefined, simOf({ [last]: 0.9 }));
    expect(ids(rules)[0]).not.toBe(last);
    expect(ids(hybrid)[0]).toBe(last);
    expect(hybrid.semantic.applied).toBe(true);
    expect(rules.semantic).toEqual({ applied: false, added: 0 });
  });

  it('UC-03.2/AC6 them san pham khong khop tu nhung gan nghia; khong vuot san pham khop tu gan nghia hon', () => {
    // "cotton" chi khop p10; p4 (so mi nu, cung goc ao) gan nghia nen duoc them sau p10.
    const rules = search(CATALOG, { q: 'áo cotton nữ' });
    const hybrid = search(CATALOG, { q: 'áo cotton nữ' }, undefined, simOf({ p10: 0.9, p4: 0.89 }));
    expect(ids(rules)).toEqual(['p10']);
    expect(ids(hybrid)).toEqual(['p10', 'p4']);
    expect(hybrid.semantic).toEqual({ applied: true, added: 1 });
  });

  it('UC-03.2/AC6 ung vien gan nghia hon han vuot san pham chi khop tu yeu', () => {
    const small = prepareProducts([
      row({ id: 'weak', name: 'Áo Thun Basic', description: 'vải cotton' }),
      row({ id: 'near', name: 'Áo Polo Airycool Thấm Hút' }),
    ]);
    const sim = new Map([
      ['weak', 0.5],
      ['near', 0.9],
    ]);
    const rules = search(small, { q: 'áo cotton' });
    expect(ids(rules)).toEqual(['weak']);
    expect(ids(search(small, { q: 'áo cotton' }, undefined, sim))).toEqual(['near', 'weak']);
  });

  it('UC-03.2/AC6 ung vien them phai qua bo loc cau truc; facet dem ca ung vien them', () => {
    // p9 (nam) gan nghia nhat nhung cau co "nữ" nen bi loai; p4 duoc them va duoc dem trong facet.
    const hybrid = search(
      CATALOG,
      { q: 'áo cotton nữ' },
      undefined,
      simOf({ p9: 0.95, p10: 0.93, p4: 0.93 }),
    );
    expect(ids(hybrid)).not.toContain('p9');
    expect(ids(hybrid)).toContain('p4');
    expect(hybrid.facets.category.get('ao-so-mi')).toBe(1);
    expect(hybrid.facets.audience.get('nu')).toBe(hybrid.total);
  });

  it('UC-03.2/AC8 luat tra rong thi van rong du co diem ngu nghia', () => {
    const sim = simOf({ p6: 0.99, p4: 0.98 });
    const r = search(CATALOG, { q: 'váy dự tiệc' }, undefined, sim);
    expect(search(CATALOG, { q: 'váy dự tiệc' }).total).toBe(0);
    expect(r.total).toBe(0);
    expect(r.semantic.applied).toBe(false);
  });

  it('UC-03.2/AC9 sap theo gia hoac cau chi co rang buoc thi khong gop hang', () => {
    const sim = simOf({ p9: 0.99 });
    const byPrice = search(CATALOG, { q: 'áo', sort: 'price_asc' }, undefined, sim);
    expect(byPrice.semantic.applied).toBe(false);
    const prices = byPrice.items.map((p) => p.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const onlyPrice = search(CATALOG, { q: 'dưới 100k' }, undefined, sim);
    expect(onlyPrice.sort).toBe('featured');
    expect(onlyPrice.semantic.applied).toBe(false);
  });

  it('UC-03.2/AC9 moi lan them toi da HYBRID.extraMax san pham chi do ngu nghia', () => {
    const many = prepareProducts([
      row({ id: 'hit', name: 'Áo Polo Đặc Biệt' }),
      ...Array.from({ length: 20 }, (_, k) => row({ id: `x${k}`, name: `Áo Thun Mẫu ${k}` })),
    ]);
    const sim = new Map(many.map((p) => [p.id, 0.9]));
    const r = search(many, { q: 'polo đặc biệt' }, undefined, sim);
    expect(r.semantic.added).toBe(HYBRID.extraMax);
    expect(r.total).toBe(1 + HYBRID.extraMax);
    expect(ids(r)[0]).toBe('hit');
  });
});

describe('PH-01 Issue #192: BUG-030 (ND-14 loc co ton kho + mau x co) va viec 73 (sort ban chay/danh gia)', () => {
  it('UC-03.3/AC3 BUG-030: loc co loai bien the het hang va khong khop cheo mau x co', () => {
    const stockCatalog = prepareProducts([
      row({
        id: 'cross',
        name: 'Áo Chéo Biến Thể',
        colors: ['Đỏ', 'Xanh dương'],
        sizes: ['S', 'M'],
        variants: [
          { id: 'v1', colorFamily: 'do', size: 'S', inStock: true },
          { id: 'v2', colorFamily: 'xanh-duong', size: 'M', inStock: true },
        ],
      }),
      row({
        id: 'oos-m',
        name: 'Áo Hết Cỡ M',
        colors: ['Đỏ'],
        sizes: ['S', 'M'],
        variants: [
          { id: 'v3', colorFamily: 'do', size: 'S', inStock: true },
          { id: 'v4', colorFamily: 'do', size: 'M', inStock: false },
        ],
      }),
      row({
        id: 'exact',
        name: 'Áo Đỏ Cỡ M Còn Hàng',
        colors: ['Đỏ'],
        sizes: ['M'],
        variants: [{ id: 'v5', colorFamily: 'do', size: 'M', inStock: true }],
      }),
    ]);

    const onlyM = search(stockCatalog, { filters: { sizes: ['M'] } });
    expect(ids(onlyM)).toEqual(['cross', 'exact']);
    expect(onlyM.facets.size.get('M')).toBe(2);
    expect(onlyM.facets.color.get('do')).toBe(1);
    expect(onlyM.facets.color.get('xanh-duong')).toBe(1);

    const redM = search(stockCatalog, { filters: { colors: ['do'], sizes: ['M'] } });
    expect(ids(redM)).toEqual(['exact']);
    expect(redM.facets.size.get('M')).toBe(1);
    expect(redM.facets.size.get('S')).toBe(2);
  });

  it('UC-03.1 viec 73: sap xep theo ban chay (bestselling) va danh gia co trong so (rating)', () => {
    const ranked = prepareProducts([
      row({ id: 'a', name: 'Áo A', soldCount: 2, ratingAverage: 4.9, ratingCount: 12 }),
      row({ id: 'b', name: 'Áo B', soldCount: 25, ratingAverage: 4.1, ratingCount: 5 }),
      row({ id: 'c', name: 'Áo C', soldCount: 10, ratingAverage: 4.9, ratingCount: 30 }),
      row({ id: 'one5', name: 'Áo 1 lượt 5 sao', soldCount: 1, ratingAverage: 5, ratingCount: 1 }),
      row({
        id: 'many48',
        name: 'Áo 120 lượt 4.8 sao',
        soldCount: 8,
        ratingAverage: 4.8,
        ratingCount: 120,
      }),
      row({ id: 'unrated', name: 'Áo chưa có đánh giá', soldCount: 0 }),
    ]);

    expect(ids(search(ranked, { sort: 'bestselling' }))).toEqual([
      'b',
      'c',
      'many48',
      'a',
      'one5',
      'unrated',
    ]);
    // 120 luot 4.8 sao (4.748) > 30 luot 4.9 sao (4.700) > 12 luot 4.9 sao (4.488)
    // > 5 luot 4.1 sao (3.800) > 1 luot 5.0 sao (3.750) > chua co danh gia (0).
    expect(ids(search(ranked, { sort: 'rating' }))).toEqual([
      'many48',
      'c',
      'a',
      'b',
      'one5',
      'unrated',
    ]);
  });
});

describe('ADR-228 thu tu "de xuat": xen ke danh muc con, xao on dinh theo ngay', () => {
  // Nap theo lo danh muc: 4 quan roi 4 ao, dung nhu du lieu staging.
  const LOTS = prepareProducts([
    ...[1, 2, 3, 4].map((k) => row({ id: `q${k}`, name: `Quần ${k}`, cat: 'quan-jeans' })),
    ...[1, 2, 3, 4].map((k) => row({ id: `a${k}`, name: `Áo ${k}`, cat: 'ao-thun' })),
  ]);
  const catOf = (id: string) => (id.startsWith('q') ? 'q' : 'a');

  it('khong con hai mon cung danh muc dung canh nhau khi hai danh muc bang so mon', () => {
    const order = ids(search(LOTS, { seed: '2026-12-18' }));
    expect(order).toHaveLength(8);
    for (let i = 1; i < order.length; i += 1) {
      if (i % 2 === 1) expect(catOf(order[i]!)).not.toBe(catOf(order[i - 1]!));
    }
  });

  it('cung seed thi cung thu tu (phan trang on dinh); seed khac co the doi thu tu trong vong', () => {
    const a = ids(search(LOTS, { seed: 'x' }));
    expect(ids(search(LOTS, { seed: 'x' }))).toEqual(a);
    const seeds = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'].map(
      (seed) => ids(search(LOTS, { seed }))[0],
    );
    expect(new Set(seeds).size).toBeGreaterThan(1);
  });

  it('trong mot danh muc: noi bat roi ban chay dung truoc mon moi hon', () => {
    const products = prepareProducts([
      row({ id: 'new', name: 'Áo mới', cat: 'ao-thun' }),
      row({ id: 'sold', name: 'Áo bán chạy', cat: 'ao-thun', soldCount: 9 }),
      row({ id: 'star', name: 'Áo nổi bật', cat: 'ao-thun', featured: true }),
    ]);
    expect(ids(search(products, { seed: 's' }))).toEqual(['star', 'sold', 'new']);
  });
});

describe('search: hang chua ban, y dinh mua lanh, ten kieu, ten mau (ADR-223)', () => {
  const SHOP = prepareProducts([
    row({ id: 'tee', name: 'Baby tee cotton nữ hình in', colors: ['Trắng'] }),
    row({ id: 'navy2', name: 'Áo thun nữ cổ tròn', colors: ['Xanh navy'] }),
    row({ id: 'navy', name: 'Áo thun nữ tím than basic', colors: ['Tím than'] }),
    row({
      id: 'ni',
      name: 'Khoác nỉ nữ cổ đứng',
      cat: 'ao-khoac',
      catName: 'Áo khoác',
      colors: ['Xám'],
    }),
    row({ id: 'somi', name: 'Áo sơ mi nữ tay dài', cat: 'ao-so-mi', catName: 'Áo sơ mi' }),
    row({
      id: 'jog',
      name: 'Jogger kaki nam với túi ốp',
      cat: 'quan-dai',
      catName: 'Quần dài',
      root: 'quan',
      rootName: 'Quần',
      audience: 'nam',
    }),
    row({
      id: 'bo',
      name: 'Quần thể thao nam ống bo gấu',
      cat: 'quan-dai',
      catName: 'Quần dài',
      root: 'quan',
      rootName: 'Quần',
      audience: 'nam',
    }),
  ]);

  it('UC-03.2/AC15 hang cua hang chua ban tra rong, khong noi ra ca doi tuong', () => {
    const r = search(SHOP, { q: 'túi xách nữ' });
    expect(r.total).toBe(0);
    expect(r.unavailable).toEqual(['túi xách']);
    expect(r.relaxed).toEqual([]);
    expect(search(SHOP, { q: 'áo dài truyền thống' }).total).toBe(0);
  });

  it('UC-03.2/AC15 facet cung rong khi loai hang chua ban chi duoc nhac trong mo ta', () => {
    const shop = prepareProducts([
      row({
        id: 'mota',
        name: 'Quần thể thao nam',
        cat: 'quan-dai',
        catName: 'Quần dài',
        root: 'quan',
        rootName: 'Quần',
        audience: 'nam',
        description: 'Dễ phối cùng giày',
      }),
    ]);
    const r = search(shop, { q: 'giày nam' });
    expect(r.unavailable).toEqual(['giày']);
    expect(r.total).toBe(0);
    const { attrs, ...groups } = r.facets;
    for (const counts of [...Object.values(groups), ...Object.values(attrs)]) {
      expect([...counts]).toEqual([]);
    }
  });

  it('UC-03.2/AC15 "ao so mi khong nhan" la "nhăn", khong phai "nhẫn"', () => {
    // Khong ao nao trong SHOP ghi "nhăn": "nhan" la cum khong khop, so mi thanh goi y (AC19).
    const r = search(SHOP, { q: 'ao so mi khong nhan' });
    expect(r.unavailable).toEqual([]);
    expect(r.related.map((p) => p.id)).toContain('somi');
  });

  it('UC-03.2/AC15 loai hang co ban thi khong chan, ke ca khi go "túi"', () => {
    const r = search(SHOP, { q: 'quần túi ốp' });
    expect(r.unavailable).toEqual([]);
    expect(ids(r)[0]).toBe('jog');
  });

  it('UC-03.2/AC16 "áo giữ ấm mùa đông" ra do am, khong ra so mi tay dai', () => {
    const r = search(SHOP, { q: 'áo giữ ấm mùa đông' });
    expect(ids(r)).toEqual(['ni']);
    expect(r.relaxed).toEqual([]);
  });

  it('UC-03.2/AC16 go sai ten kieu: "bay tee" ra baby tee; "jogger" gom ca quan ong bo', () => {
    expect(ids(search(SHOP, { q: 'bay tee' }))).toEqual(['tee']);
    expect(ids(search(SHOP, { q: 'quần jogger' })).sort()).toEqual(['bo', 'jog']);
    // "bo gấu" trong mo ta ao khong keo ao vao: "quần" van la danh muc.
    const withTop = prepareProducts([
      ...SHOP,
      row({ id: 'top', name: 'Áo thun tập nam', audience: 'nam', description: 'bo gấu co giãn' }),
    ]);
    expect(ids(search(withTop, { q: 'quần jogger' }))).not.toContain('top');
  });

  it('UC-03.2/AC17 mau trong cau: san pham co ten mau trong ten len truoc', () => {
    const r = search(SHOP, { q: 'áo tím than' });
    expect(ids(r)).toEqual(['navy', 'navy2']);
    // Khach tu chon cach sap thi giu dung thu tu do.
    const newest = search(SHOP, { q: 'áo tím than', sort: 'newest' });
    expect(ids(newest)).toEqual(['navy2', 'navy']);
  });

  it('UC-03.2/AC17 mau de nham khi bo dau: "cổ tim" khong phai "tím", "bộ đồ" khong phai "đỏ"', () => {
    const shop = prepareProducts([
      row({ id: 'cotim', name: 'Áo thun nữ cổ tim', colors: ['Tím'] }),
      row({ id: 'tim', name: 'Áo thun nữ tím', colors: ['Tím'] }),
      row({ id: 'bodo', name: 'Áo thun nữ bộ đồ', colors: ['Đỏ'] }),
      row({ id: 'do', name: 'Áo thun nữ đỏ', colors: ['Đỏ'] }),
    ]);
    expect(ids(search(shop, { q: 'áo tím' }))).toEqual(['tim', 'cotim']);
    expect(ids(search(shop, { q: 'áo đỏ' }))).toEqual(['do', 'bodo']);
  });
});

describe('search: sua go sai va cum khong khop (ADR-230)', () => {
  const fixes = (q: string): string[] =>
    search(CATALOG, { q }).intent.corrections.map((c) => `${c.from}>${c.to}`);
  const related = (r: { related: Array<{ id: string }> }): string[] => r.related.map((p) => p.id);

  it('UC-03.2/AC18 dao hai chu ke nhau la mot loi: "ao khaoc nam" ra ao khoac nam', () => {
    const r = search(CATALOG, { q: 'ao khaoc nam' });
    expect(r.intent.corrections).toEqual([{ from: 'khaoc', to: 'khoác', idx: 1 }]);
    expect(ids(r)).toEqual(['p9']);
    expect(r.relaxed).toEqual([]);
  });

  it('UC-03.2/AC18 tu ba chu go thieu mot chu: "quan jen nam" ra jeans nam', () => {
    const r = search(CATALOG, { q: 'quan jen nam' });
    expect(fixes('quan jen nam')).toEqual(['jen>jean']);
    expect(ids(r)).toEqual(['p7']);
  });

  it('UC-03.2/AC18 dau thieu, dau dat sai cho, lan hoi nga deu ra tu dung', () => {
    expect(fixes('thăt lung da')).toEqual(['thăt>thắt']);
    expect(ids(search(CATALOG, { q: 'thăt lung da' }))).toEqual(['p8']);
    expect(fixes('aó polo')).toEqual(['aó>áo']);
    expect(fixes('áo polo nử')).toEqual(['nử>nữ']);
    expect(ids(search(CATALOG, { q: 'áo polo nử' })).sort()).toEqual(['p1', 'p2']);
  });

  it('UC-03.2/AC18 khong sua chu dang go do, tu that cua hang khong co, tu qua ngan', () => {
    for (const q of ['kho', 'sơ m', 'áo tiệc', 'áo cưới', 'quần sọt', 'ao so mj', 'váy']) {
      expect(fixes(q), q).toEqual([]);
    }
    // "kho" van la phan dau cua "khoác": go do thi ra ao khoac, khong bi sua thanh tu khac.
    expect(ids(search(CATALOG, { q: 'kho' }))).toEqual(['p9']);
  });

  it('UC-03.2/AC19 cum khong khop ma cau chi con danh muc: khong bay ca danh muc, chi goi y', () => {
    const r = search(CATALOG, { q: 'áo hoodie' });
    expect(r.total).toBe(0);
    expect(r.items).toEqual([]);
    expect(r.relaxed).toEqual([]);
    expect(r.unmatched).toEqual(['hoodie']);
    expect(r.related.length).toBeGreaterThan(0);
    expect(r.related.every((p) => p.root === 'ao')).toBe(true);
    expect(r.relatedTotal).toBe(CATALOG.filter((p) => p.root === 'ao').length);
    expect(r.relatedQuery).toBe('áo');
    expect([...r.facets.category]).toEqual([]);
  });

  it('UC-03.2/AC19 cau chi con doi tuong, hay con danh muc sau khi bo ca mau, cung chi goi y', () => {
    const women = search(CATALOG, { q: 'đồ đi học cho nữ' });
    expect(women.total).toBe(0);
    expect(women.unmatched).toEqual(['học']);
    expect(women.related.every((p) => p.audience === 'nu')).toBe(true);
    expect(women.relatedQuery).toBe('cho nữ');
    const red = search(CATALOG, { q: 'quần lót đỏ' });
    expect(red.total).toBe(0);
    expect(red.unmatched).toEqual(['lót']);
    expect(related(red).sort()).toEqual(['p6', 'p7']);
  });

  it('UC-03.2/AC19 goi y xep theo do gan nghia khi co diem ngu nghia, van khong thanh ket qua', () => {
    const sim = new Map(CATALOG.map((p) => [p.id, p.id === 'p9' ? 0.9 : 0.5]));
    const r = search(CATALOG, { q: 'áo mặc khi trời mưa' }, undefined, sim);
    expect(r.total).toBe(0);
    expect(r.semantic.applied).toBe(false);
    expect(r.unmatched).toEqual(['trời mưa']);
    expect(related(r)[0]).toBe('p9');
    expect(related(search(CATALOG, { q: 'áo mặc khi trời mưa' }))[0]).not.toBe('p9');
  });

  it('UC-03.2/AC19 goi y toi da 8 san pham', () => {
    const many = prepareProducts(
      Array.from({ length: 12 }, (_, i) => row({ id: `a${i}`, name: `Áo thun nữ số ${i}` })),
    );
    const r = search(many, { q: 'áo hoodie' });
    expect(r.related).toHaveLength(8);
    expect(r.relatedTotal).toBe(12);
  });

  it('UC-03.2/AC19 khong con rang buoc nao thi tra rong, khong goi y (E1, AC3)', () => {
    const r = search(CATALOG, { q: 'hoodie' });
    expect(r.total).toBe(0);
    expect(r.unmatched).toEqual(['hoodie']);
    expect(r.related).toEqual([]);
  });

  it('UC-03.2/AC20 chi bo tu khong khop, giu tu con khop: "áo sơ mi nữ tây dài" van ra so mi tay dai', () => {
    const r = search(CATALOG, { q: 'áo sơ mi nữ tây dài' });
    expect(ids(r)).toEqual(['p4']);
    expect(r.relaxed).toEqual(['bỏ từ khoá tự do']);
    expect(r.unmatched).toEqual(['tây']);
    expect(r.related).toEqual([]);
  });

  it('UC-03.2/AC20 noi vi gia hay mau chu khong vi thieu hang thi van hien ket qua, khong co cum khong khop', () => {
    const r = search(CATALOG, { q: 'polo nữ trắng dưới 1k' });
    expect(r.total).toBeGreaterThan(0);
    expect(r.unmatched).toEqual([]);
    expect(r.related).toEqual([]);
  });
});
