import { formatPrice } from '@/core';

import type { CategoryNode, Product, SuggestResponse } from '../api/index.js';
import { EXAMPLE_QUERIES, MIN_QUERY_LENGTH } from './search-content.js';

export type OverlayAction =
  | { type: 'query'; value: string }
  | { type: 'category'; slug: string }
  | { type: 'product'; slug: string };

export interface OverlayOption {
  id: string;
  action: OverlayAction;
  primary: string;
  secondary?: string;
  trailing?: string;
  product?: Product;
}

export interface OverlayGroup {
  id: string;
  title: string;
  /** Cach ve: 'chips' la hang vien thuoc (cau goi y, danh muc), 'rows' la tung dong (san pham). */
  layout: 'chips' | 'rows';
  options: OverlayOption[];
}

interface GroupInput {
  /** Chu khach dang go (da cat khoang trang). */
  text: string;
  recent: readonly string[];
  categories: readonly CategoryNode[];
  suggestion: SuggestResponse | undefined;
  /** Cac cau goi y lay tu du lieu danh muc that; thieu thi dung EXAMPLE_QUERIES. */
  examples?: readonly string[];
}

const quoted = (items: readonly string[]): string => items.map((item) => `“${item}”`).join(', ');

/** Dong "Da hieu: ..." va phan noi truy van; rong khi khong co y nao duoc hieu. */
export function describeUnderstanding(suggestion: SuggestResponse | undefined): string {
  if (!suggestion) return '';
  // UC-03.2/AC15: cau hoi loai hang cua hang chua ban thi noi thang, khong liet ke y da hieu.
  const unavailable = suggestion.unavailable ?? [];
  if (unavailable.length > 0) return `Cửa hàng chưa bán ${unavailable.join(', ')}`;
  // UC-03.2/AC18: tu go sai da sua thi noi ra, de khach biet cua hang dang tim theo tu nao.
  const fixes = suggestion.interpretation.corrections ?? [];
  const fixed = fixes.length
    ? `Đang tìm ${quoted(fixes.map((fix) => fix.to))} thay cho ${quoted(fixes.map((fix) => fix.from))} · `
    : '';
  // UC-03.2/AC19: khong con ket qua vi mot cum khong khop thi noi cum do.
  const unmatched = suggestion.unmatched ?? [];
  if (suggestion.total === 0 && unmatched.length > 0) {
    return `${fixed}Không tìm thấy ${quoted(unmatched)}`;
  }
  const labels = suggestion.interpretation.chips.map((chip) => chip.label).join(' · ');
  const understood = labels ? `Đã hiểu: ${labels}` : 'Tìm theo chữ';
  return suggestion.relaxed.length > 0
    ? `${fixed}${understood} · đã ${suggestion.relaxed.join(', ')}`
    : `${fixed}${understood}`;
}

/**
 * Dung cac nhom lua chon cua hop thoai tu trang thai hien tai. Ham thuan: khong goi API,
 * khong doc localStorage. `id` cua lua chon danh so lien tuc de aria-activedescendant tro dung.
 */
export function buildGroups(input: GroupInput, idPrefix: string): OverlayGroup[] {
  let next = 0;
  const option = (o: Omit<OverlayOption, 'id'>): OverlayOption => ({
    ...o,
    id: `${idPrefix}-${next++}`,
  });
  const groups: OverlayGroup[] = [];
  const add = (
    title: string,
    options: OverlayOption[],
    layout: OverlayGroup['layout'] = 'chips',
  ) => {
    if (options.length > 0) {
      groups.push({ id: `${idPrefix}-g${groups.length}`, title, layout, options });
    }
  };
  const { text, suggestion } = input;

  if (text.length === 0) {
    add(
      'Tìm gần đây',
      input.recent.map((q) =>
        option({ action: { type: 'query', value: q }, primary: q, trailing: '↵' }),
      ),
    );
    add(
      'Thử hỏi',
      (input.examples ?? EXAMPLE_QUERIES).map((q) =>
        option({ action: { type: 'query', value: q }, primary: q }),
      ),
    );
    add(
      'Danh mục',
      input.categories
        .filter((c) => c.productCount > 0)
        .map((c) =>
          option({
            action: { type: 'category', slug: c.slug },
            primary: c.name,
            trailing: `${c.productCount} sp`,
          }),
        ),
    );
    return groups;
  }

  const understanding = describeUnderstanding(suggestion);
  add(
    'Tìm kiếm',
    [
      option({
        action: { type: 'query', value: text },
        primary: `Xem tất cả kết quả cho “${text}”`,
        secondary: text.length >= MIN_QUERY_LENGTH ? understanding || undefined : undefined,
        trailing: suggestion ? `${suggestion.total} sp ↵` : '↵',
      }),
    ],
    'rows',
  );
  if (!suggestion) return groups;

  add(
    'Gợi ý',
    suggestion.queries.map((q) =>
      option({
        action: { type: 'query', value: q.text },
        primary: q.text,
        trailing: `${q.count} sp`,
      }),
    ),
  );
  add(
    'Danh mục',
    suggestion.categories.map((c) =>
      option({
        action: { type: 'category', slug: c.slug },
        primary: c.name,
        trailing: `${c.count} sp`,
      }),
    ),
  );
  add(
    'Sản phẩm',
    suggestion.products.map((p) =>
      option({
        action: { type: 'product', slug: p.slug },
        primary: p.name,
        secondary: p.categoryName,
        trailing: formatPrice(p.price),
        product: p,
      }),
    ),
    'rows',
  );
  return groups;
}
