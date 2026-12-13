/**
 * Ten, slug va alias tim kiem mac dinh cua cay danh muc seed. Nguon su that la bang categories
 * (cot search_aliases, admin sua duoc); tep nay chi de seed, backfill migration va tu dien du phong
 * khi DB loi.
 */
export interface CategorySearchEntry {
  slug: string;
  name: string;
  searchAliases: readonly string[];
}

export const DEFAULT_CATEGORY_SEARCH: readonly CategorySearchEntry[] = [
  { slug: 'ao-so-mi', name: 'Áo sơ mi', searchAliases: ['sơ mi', 'somi', 'sơmi', 'shirt'] },
  {
    slug: 'ao-thun',
    name: 'Áo thun',
    searchAliases: ['áo phông', 'thun', 'phông', 't-shirt', 'tshirt', 'áo tee'],
  },
  { slug: 'ao-khoac', name: 'Áo khoác', searchAliases: ['khoác', 'áo gió', 'jacket'] },
  {
    slug: 'quan-short',
    name: 'Quần short',
    searchAliases: ['quần đùi', 'quần sooc', 'quần shorts', 'short', 'shorts', 'quần ngắn'],
  },
  { slug: 'quan-dai', name: 'Quần dài', searchAliases: [] },
  { slug: 'that-lung', name: 'Thắt lưng', searchAliases: ['dây lưng', 'dây nịt', 'belt'] },
  { slug: 'mu', name: 'Mũ', searchAliases: ['nón', 'mũ lưỡi trai'] },
  { slug: 'ao', name: 'Áo', searchAliases: [] },
  { slug: 'quan', name: 'Quần', searchAliases: [] },
  { slug: 'phu-kien', name: 'Phụ kiện', searchAliases: [] },
];
