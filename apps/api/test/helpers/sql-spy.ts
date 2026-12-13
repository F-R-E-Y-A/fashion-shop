import pg from 'pg';
import { vi } from 'vitest';

/**
 * Dem lenh SQL thuc su gui toi Postgres co van ban khop `pattern`. Do o tang driver pg (duoi Prisma)
 * nen ket qua khong phu thuoc service goi Prisma kieu gi: dung de chot "so lenh ghi khong tang theo
 * so dong". Nho goi restore() trong finally.
 */
export function countSql(pattern: RegExp): { count(): number; restore(): void } {
  const spy = vi.spyOn(pg.Client.prototype as { query(...args: unknown[]): unknown }, 'query');
  return {
    count: () => spy.mock.calls.filter(([query]) => pattern.test(sqlText(query))).length,
    restore: () => spy.mockRestore(),
  };
}

function sqlText(query: unknown): string {
  if (typeof query === 'string') return query;
  if (query && typeof query === 'object' && 'text' in query && typeof query.text === 'string') {
    return query.text;
  }
  return '';
}
