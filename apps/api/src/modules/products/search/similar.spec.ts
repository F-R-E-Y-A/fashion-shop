import { describe, expect, it } from 'vitest';

import { type CatalogRow, prepareProducts } from './catalog-engine.js';
import { cosine, similarModel, similarProducts } from './similar.js';

type Row = Partial<CatalogRow> & Pick<CatalogRow, 'id' | 'name'>;
const row = (o: Row): CatalogRow => ({
  price: 300000,
  cat: 'ao-polo',
  catName: 'Áo polo',
  root: 'ao',
  rootName: 'Áo',
  audience: 'nu',
  colors: ['Trắng'],
  sizes: ['M'],
  featured: false,
  description: null,
  ...o,
});

const CATALOG = prepareProducts([
  row({ id: 'goc', name: 'Áo polo nữ cotton cổ bẻ', description: 'cotton mềm, thoáng' }),
  row({ id: 'gan-1', name: 'Áo polo nữ cotton cổ bẻ basic', description: 'cotton mềm' }),
  row({ id: 'gan-2', name: 'Áo polo nữ cotton cổ bẻ basic', description: 'cotton mềm' }),
  row({ id: 'khac-kieu', name: 'Áo polo nữ cotton coolmax', description: 'thoáng khí' }),
  // Cung chu voi gan-1, chi khac doi tuong hay gia.
  row({
    id: 'nam',
    name: 'Áo polo nữ cotton cổ bẻ basic',
    description: 'cotton mềm',
    audience: 'nam',
  }),
  row({
    id: 'dat',
    name: 'Áo polo nữ cotton cổ bẻ basic',
    description: 'cotton mềm',
    price: 1500000,
  }),
  row({ id: 'quan', name: 'Quần polo nữ cotton', cat: 'quan-short', catName: 'Quần short' }),
]);

describe('ADR-246 san pham tuong tu: TF-IDF va MMR', () => {
  it('vector da chuan hoa: cosine voi chinh no bang 1, voi san pham khac nho hon', () => {
    const model = similarModel(CATALOG);
    expect(cosine(model.get('goc')!, model.get('goc')!)).toBeCloseTo(1, 6);
    expect(cosine(model.get('goc')!, model.get('khac-kieu')!)).toBeLessThan(
      cosine(model.get('goc')!, model.get('gan-1')!),
    );
  });

  it('UC-03.4 cung danh muc con, khong chua chinh no, toi da limit', () => {
    const picks = similarProducts(CATALOG, 'goc', 4).map((p) => p.id);
    expect(picks).toHaveLength(4);
    expect(picks).not.toContain('goc');
    expect(picks).not.toContain('quan');
  });

  it('UC-03.4 san pham giong nhat dung dau; cung doi tuong va gia gan duoc cong', () => {
    const picks = similarProducts(CATALOG, 'goc', 5).map((p) => p.id);
    expect(['gan-1', 'gan-2']).toContain(picks[0]);
    expect(picks.indexOf('nam')).toBeGreaterThan(picks.indexOf('gan-1'));
    expect(picks.indexOf('dat')).toBeGreaterThan(picks.indexOf('gan-1'));
  });

  it('MMR: hai ban gan nhu trung nhau khong chiem hai o dau khi co lua chon khac', () => {
    const picks = similarProducts(CATALOG, 'goc', 2).map((p) => p.id);
    expect(picks.filter((id) => id === 'gan-1' || id === 'gan-2')).toHaveLength(1);
  });

  it('slug khong co trong catalog thi tra rong', () => {
    expect(similarProducts(CATALOG, 'khong-co', 4)).toEqual([]);
  });
});
