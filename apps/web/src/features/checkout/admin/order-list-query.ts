import { ORDER_TABS, type OrderTab } from './admin-orders.api.js';

export interface OrderListQuery {
  tab: OrderTab;
  q: string;
  from: string;
  to: string;
  page: number;
}
export type OrderListQueryInput = Omit<OrderListQuery, 'from' | 'to'> & {
  from?: string;
  to?: string;
};

export const ORDER_QUERY_MAX = 254;
/** Gioi han dieu huong client, khong phai thay doi rang buoc API. */
const MAX_PAGE = 100_000;
export const normalizeOrderSearch = (text: string) => text.trim().slice(0, ORDER_QUERY_MAX).trim();

export function isValidOrderDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const ORDER_MAX_RANGE_DAYS = 366;

export function orderDateRangeDays(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const start = Date.UTC(fy, fm - 1, fd);
  const end = Date.UTC(ty, tm - 1, td);
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Mot codec cho URL, dieu kien query/request va duong ve tu chi tiet; khong nhan return URL. */
export function parseOrderListSearch(search: string): { query: OrderListQuery; canonical: string } {
  const params = new URLSearchParams(search);
  const single = (key: string) => {
    const values = params.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  const tab = ORDER_TABS.find((item) => item.key === single('tab'))?.key ?? 'attention';
  const rawPage = single('page') ?? '';
  const page = /^[1-9]\d{0,5}$/u.test(rawPage) && Number(rawPage) <= MAX_PAGE ? Number(rawPage) : 1;
  const rawFrom = (single('from') ?? '').trim();
  const rawTo = (single('to') ?? '').trim();
  let from = isValidOrderDate(rawFrom) ? rawFrom : '';
  let to = isValidOrderDate(rawTo) ? rawTo : '';
  if (from && to && (from > to || orderDateRangeDays(from, to) > ORDER_MAX_RANGE_DAYS)) {
    from = '';
    to = '';
  }
  const query: OrderListQuery = {
    tab,
    q: normalizeOrderSearch(single('q') ?? ''),
    from,
    to,
    page,
  };
  return { query, canonical: serializeOrderListQuery(query) };
}

export function serializeOrderListQuery(query: OrderListQueryInput): string {
  const params = new URLSearchParams();
  if (query.tab !== 'attention') params.set('tab', query.tab);
  if (query.q) params.set('q', query.q);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.page > 1) params.set('page', String(query.page));
  const text = params.toString();
  return text ? `?${text}` : '';
}
export const orderListPath = (query: OrderListQueryInput) =>
  `/admin/orders${serializeOrderListQuery(query)}`;
