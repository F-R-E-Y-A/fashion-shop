import { describe, expect, it } from 'vitest';

import {
  countActiveFilters,
  emptyCatalogParams,
  patchCatalogParams,
  readCatalogParams,
  writeCatalogParams,
} from './catalog-params.js';

const read = (query: string) => readCatalogParams(new URLSearchParams(query));

describe('catalog-params (UC-03.2, UC-03.3)', () => {
  it('khu hoi: doc roi ghi ra dung duong dan ban dau', () => {
    const query =
      'q=polo+n%E1%BB%AF&audience=nu&categories=ao,quan-dai&colors=den,trang&sizes=M,XL&minPrice=100000&maxPrice=300000&sort=price_asc&page=3';
    const params = read(query);
    expect(params).toEqual({
      q: 'polo nữ',
      audience: 'nu',
      categories: ['ao', 'quan-dai'],
      colors: ['den', 'trang'],
      sizes: ['M', 'XL'],
      materials: [],
      fits: [],
      occasions: [],
      styles: [],
      minPrice: 100000,
      maxPrice: 300000,
      sort: 'price_asc',
      page: 3,
    });
    expect(read(writeCatalogParams(params).toString())).toEqual(params);
  });

  it('duong dan rong cho gia tri mac dinh va ghi lai thanh chuoi rong', () => {
    expect(read('')).toEqual(emptyCatalogParams);
    expect(writeCatalogParams(emptyCatalogParams).toString()).toBe('');
  });

  it('gia tri sai bi bo qua chu khong lam hong trang', () => {
    const params = read(
      'audience=abc&sort=ngau-nhien&page=-2&minPrice=1.5&maxPrice=abc&categories=A_B,ok-1&colors=Den!,den&sizes=qua-dai,m',
    );
    expect(params).toMatchObject({
      audience: null,
      sort: null,
      page: 1,
      minPrice: null,
      maxPrice: null,
      categories: ['ok-1'],
      colors: ['den'],
      sizes: ['M'],
    });
  });

  it('chuan hoa: cat khoang trang va gioi han 120 ky tu, bo trung, toi da 10 gia tri', () => {
    const many = Array.from({ length: 14 }, (_, i) => `c${i}`).join(',');
    const long = encodeURIComponent(`  ${'a'.repeat(200)}  `);
    const params = read(`q=${long}&categories=${many}&sizes=m,M,m`);
    expect(params.q).toHaveLength(120);
    expect(params.categories).toHaveLength(10);
    expect(params.sizes).toEqual(['M']);
  });

  it('doi bo loc thi bo page; chi doi trang thi giu bo loc', () => {
    const current = { ...emptyCatalogParams, colors: ['den'], page: 4 };
    expect(patchCatalogParams(current, { sizes: ['M'] }).page).toBe(1);
    expect(patchCatalogParams(current, { page: 5 })).toMatchObject({ colors: ['den'], page: 5 });
  });

  it('dem bo loc tuong minh: khoang gia tinh la mot', () => {
    expect(countActiveFilters(emptyCatalogParams)).toBe(0);
    expect(
      countActiveFilters({
        ...emptyCatalogParams,
        audience: 'nu',
        colors: ['den', 'trang'],
        minPrice: 1,
        maxPrice: 9,
      }),
    ).toBe(4);
  });

  it('chap nhan sort=bestselling va sort=rating (viec 73)', () => {
    expect(read('sort=bestselling').sort).toBe('bestselling');
    expect(read('sort=rating').sort).toBe('rating');
    expect(writeCatalogParams({ ...emptyCatalogParams, sort: 'bestselling' }).toString()).toBe(
      'sort=bestselling',
    );
  });
});

describe('bo loc thuoc tinh (UC-03.2/AC13)', () => {
  it('doc, ghi lai va dem chat lieu, phom, dip mac, kieu dang', () => {
    const params = read('materials=cotton,soi-tre&fits=slim&occasions=cong-so&styles=so-mi');
    expect(params).toMatchObject({
      materials: ['cotton', 'soi-tre'],
      fits: ['slim'],
      occasions: ['cong-so'],
      styles: ['so-mi'],
    });
    expect(writeCatalogParams(params).toString()).toBe(
      'materials=cotton%2Csoi-tre&fits=slim&occasions=cong-so&styles=so-mi',
    );
    expect(countActiveFilters(params)).toBe(5);
  });

  it('khoa sai dinh dang bi bo qua', () => {
    expect(read('materials=Cotton,a b,<x>,ok-1').materials).toEqual(['ok-1']);
  });

  it('khoa dai qua 40 ky tu bi bo qua nhu API (MaxLength 40), dung 40 thi giu', () => {
    const ok = `${'a'.repeat(19)}-${'b'.repeat(20)}`;
    const long = `${ok}c`;
    expect(ok).toHaveLength(40);
    for (const key of ['materials', 'fits', 'occasions', 'styles'] as const) {
      expect(read(`${key}=${long},${ok}`)[key], key).toEqual([ok]);
    }
  });
});
