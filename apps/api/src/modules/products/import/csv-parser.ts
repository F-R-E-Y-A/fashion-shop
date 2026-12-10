export const MAX_CSV_IMPORT_ROWS = 500;
export const MAX_CSV_IMPORT_BYTES = 1_000_000;

export interface ParsedCsvRow {
  rowNumber: number;
  values: Record<string, string>;
}

export interface ParsedCsvDocument {
  headers: string[];
  rows: ParsedCsvRow[];
}

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvParseError';
  }
}

/**
 * RFC-4180 compliant zero-dependency CSV parser.
 * Supports UTF-8 BOM, CRLF/LF/CR line endings, quoted fields with embedded
 * commas or newlines, escaped double quotes (""), strict quote syntax,
 * column count enforcement, and incremental maxRows checks.
 */
export function parseCsv(raw: string, maxRows = MAX_CSV_IMPORT_ROWS): ParsedCsvDocument {
  if (Buffer.byteLength(raw, 'utf8') > MAX_CSV_IMPORT_BYTES) {
    throw new CsvParseError(
      `Tệp CSV vượt quá giới hạn ${(MAX_CSV_IMPORT_BYTES / 1_000_000).toFixed(0)}MB.`,
    );
  }

  const input = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  let headers: string[] | null = null;
  const rows: ParsedCsvRow[] = [];

  let field = '';
  let fields: string[] = [];
  let inQuotes = false;
  let justClosedQuote = false;
  let line = 1;
  let recordStartLine = 1;

  const finalizeRecord = () => {
    const isEmpty = fields.every((cell) => cell.trim().length === 0);
    if (isEmpty) return;

    if (headers === null) {
      const parsedHeaders = fields.map((h) => h.trim().toLowerCase());
      const seenHeaders = new Set<string>();
      for (const h of parsedHeaders) {
        if (!h) {
          throw new CsvParseError('Dòng tiêu đề CSV chứa tên cột rỗng.');
        }
        if (seenHeaders.has(h)) {
          throw new CsvParseError(`Cột "${h}" bị trùng lặp trong dòng tiêu đề CSV.`);
        }
        seenHeaders.add(h);
      }
      headers = parsedHeaders;
      return;
    }

    if (rows.length >= maxRows) {
      throw new CsvParseError(`Tệp CSV vượt quá tối đa ${maxRows} dòng dữ liệu mỗi lần nhập.`);
    }

    if (fields.length > headers.length) {
      throw new CsvParseError(
        `Dòng ${recordStartLine} có ${fields.length} cột, vượt quá ${headers.length} cột của dòng tiêu đề.`,
      );
    }

    const values = Object.create(null) as Record<string, string>;
    for (let idx = 0; idx < headers.length; idx++) {
      const key = headers[idx]!;
      values[key] = (fields[idx] ?? '').trim();
    }
    rows.push({ rowNumber: recordStartLine, values });
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else if (ch === '\r') {
        if (input[i + 1] === '\n') i++;
        field += '\n';
        line++;
      } else if (ch === '\n') {
        field += '\n';
        line++;
      } else {
        field += ch;
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === ',') {
        fields.push(field);
        field = '';
        justClosedQuote = false;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && input[i + 1] === '\n') i++;
        fields.push(field);
        field = '';
        justClosedQuote = false;
        finalizeRecord();
        fields = [];
        line++;
        recordStartLine = line;
        continue;
      }
      throw new CsvParseError(
        `Cú pháp dấu ngoặc kép không hợp lệ ở dòng ${recordStartLine} (ký tự thừa sau dấu đóng ngoặc).`,
      );
    }

    if (ch === '"') {
      if (field.length === 0) {
        inQuotes = true;
        continue;
      }
      throw new CsvParseError(
        `Cú pháp dấu ngoặc kép không hợp lệ ở dòng ${recordStartLine} (dấu " nằm giữa ô chưa trích dẫn).`,
      );
    }

    if (ch === ',') {
      fields.push(field);
      field = '';
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      fields.push(field);
      field = '';
      finalizeRecord();
      fields = [];
      line++;
      recordStartLine = line;
      continue;
    }

    field += ch;
  }

  if (inQuotes) {
    throw new CsvParseError(`Chuỗi trích dẫn chưa được đóng ở dòng ${recordStartLine}.`);
  }

  if (field.length > 0 || fields.length > 0 || justClosedQuote) {
    fields.push(field);
    finalizeRecord();
  }

  if (headers === null) {
    throw new CsvParseError('Nội dung CSV trống.');
  }
  if (rows.length === 0) {
    throw new CsvParseError('Tệp CSV không có dòng dữ liệu nào.');
  }

  return { headers, rows };
}
