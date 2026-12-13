export const UTF8_BOM = '\uFEFF';

export type CsvCell =
  | { kind: 'text'; value: string | null | undefined }
  | { kind: 'number'; value: string | number | null | undefined };

const FORMULA_LEADING_PATTERN = /^[\s\u00A0]*[=+\-@\t\r]/;
const NUMERIC_PATTERN = /^-?\d+(?:\.\d+)?$/;

function quoteRfc4180(raw: string): string {
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replaceAll('"', '""')}"`;
  }
  return raw;
}

/**
 * Định dạng ô văn bản CSV an toàn cho Excel:
 * - Chống CSV/Formula Injection (OWASP): chèn dấu nháy đơn đầu chuỗi nếu ký tự có nghĩa đầu tiên là
 *   `=`, `+`, `-`, `@`, `\t`, hoặc `\r` (kể cả sau khoảng trắng).
 * - Bọc dấu ngoặc kép theo chuẩn RFC 4180 khi có dấu phẩy, ngoặc kép hoặc xuống dòng.
 */
export function csvTextCell(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const safe = FORMULA_LEADING_PATTERN.test(str) ? `'${str}` : str;
  return quoteRfc4180(safe);
}

/**
 * Định dạng ô số CSV (số lượng, số tiền VND): giữ nguyên dạng số thuần để Excel tự nhận diện
 * công thức SUM/định dạng tiền tệ; nếu không phải số hợp lệ thì rơi về `csvTextCell`.
 */
export function csvNumberCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'number' ? String(value) : value.trim();
  if (!str) return '';
  if (NUMERIC_PATTERN.test(str)) {
    return str;
  }
  return csvTextCell(str);
}

export function textCell(value: string | null | undefined): CsvCell {
  return { kind: 'text', value };
}

export function numberCell(value: string | number | null | undefined): CsvCell {
  return { kind: 'number', value };
}

/**
 * Tạo chuỗi CSV chuẩn UTF-8 BOM (`\uFEFF`) + CRLF (`\r\n`) để Microsoft Excel trên Windows/macOS
 * mở trực tiếp hiển thị đúng tiếng Việt có dấu.
 */
export function buildCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly CsvCell[])[],
): string {
  const lines: string[] = [headers.map((h) => csvTextCell(h)).join(',')];
  for (const row of rows) {
    lines.push(
      row
        .map((cell) =>
          cell.kind === 'number' ? csvNumberCell(cell.value) : csvTextCell(cell.value),
        )
        .join(','),
    );
  }
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}

/** Định dạng thời điểm theo giờ Việt Nam (UTC+7): `YYYY-MM-DD HH:mm:ss`. */
export function formatVietnamDateTime(date: Date): string {
  const vn = new Date(date.getTime() + 7 * 3_600_000);
  const iso = vn.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
}
