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
