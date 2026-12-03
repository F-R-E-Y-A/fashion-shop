import { describe, expect, it } from 'vitest';

import { buildDictionary } from './dictionary.js';
import { parseQuery } from './parse-query.js';

describe('buildDictionary: danh muc sinh tu bang Category (UC-03.2/AC11)', () => {
  const dict = buildDictionary(
    [],
    [
      { slug: 'ao-du', name: 'Áo dù', searchAliases: ['áo chắn gió'] },
      { slug: 'mu', name: 'Mũ', searchAliases: ['nón'] },
    ],
  );

  it('UC-03.2/AC11 ten danh muc moi, co dau va khong dau, ra dung slug', () => {
    expect(parseQuery('áo dù', dict).categorySlugs).toEqual(['ao-du']);
    expect(parseQuery('ao du', dict).categorySlugs).toEqual(['ao-du']);
  });

  it('UC-03.2/AC11 alias do admin nhap ra dung slug', () => {
    expect(parseQuery('áo chắn gió', dict).categorySlugs).toEqual(['ao-du']);
    expect(parseQuery('ao chan gio', dict).categorySlugs).toEqual(['ao-du']);
  });

  it('UC-03.2/AC11 danh muc khong co trong bang thi khong con trong tu dien', () => {
    expect(parseQuery('sơ mi', dict).categorySlugs).toEqual([]);
  });
});

describe('buildDictionary: alias co gach ngang va alias trung dang khong dau (UC-03.2/AC11)', () => {
  const categoryPhrases = (dict: ReturnType<typeof buildDictionary>): string[] =>
    dict.filter((entry) => entry.dim === 'category').map((entry) => entry.low.join(' '));

  it('UC-03.2/AC11 alias mac dinh "t-shirt" khop khi khach go lien gach, tach roi hay viet lien', () => {
    const dict = buildDictionary();
    expect(parseQuery('t-shirt', dict).categorySlugs).toEqual(['ao-thun']);
    expect(parseQuery('T-Shirt', dict).categorySlugs).toEqual(['ao-thun']);
    expect(parseQuery('t shirt', dict).categorySlugs).toEqual(['ao-thun']);
    expect(parseQuery('tshirt', dict).categorySlugs).toEqual(['ao-thun']);
  });

  it('UC-03.2/AC11 alias admin nhap co gach ngang la mot tu nhu tokenize() cat; slug van tach theo gach', () => {
    const dict = buildDictionary(
      [],
      [{ slug: 'ao-ba-lo', name: 'Áo ba lỗ', searchAliases: ['tank-top', 'áo-sát-nách'] }],
    );
    for (const query of ['tank-top', 'tank top', 'áo-sát-nách', 'ao-sat-nach', 'áo sát nách']) {
      expect(parseQuery(query, dict).categorySlugs, query).toEqual(['ao-ba-lo']);
    }
    for (const query of ['ao ba lo', 'áo ba lỗ']) {
      expect(parseQuery(query, dict).categorySlugs, query).toEqual(['ao-ba-lo']);
    }
    expect(categoryPhrases(dict)).toEqual([
      'áo ba lỗ',
      'áo sát nách',
      'tank top',
      'tank-top',
      'áo-sát-nách',
    ]);
  });

  it('UC-03.2/AC11 alias mac dinh "somi" dung truoc "sơmi": go co dau hay khong dau deu ra Ao so mi', () => {
    const dict = buildDictionary();
    expect(parseQuery('sơmi', dict).categorySlugs).toEqual(['ao-so-mi']);
    expect(parseQuery('somi', dict).categorySlugs).toEqual(['ao-so-mi']);
  });

  it('UC-03.2/AC11 admin nhap ca ban khong dau lan ban co dau: giu ban co dau, khop ca hai cach go', () => {
    const dict = buildDictionary(
      [],
      [{ slug: 'ao-khoac', name: 'Áo khoác', searchAliases: ['ao gio', 'áo gió'] }],
    );
    expect(parseQuery('áo gió', dict).categorySlugs).toEqual(['ao-khoac']);
    expect(parseQuery('ao gio', dict).categorySlugs).toEqual(['ao-khoac']);
    expect(parseQuery('áo gio', dict).categorySlugs).toEqual(['ao-khoac']);
    expect(categoryPhrases(dict)).toEqual(['áo khoác', 'áo gió']);
  });
});
