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
 * commas or newlines, and escaped double quotes ("").
 */
export function parseCsv(raw: string, maxRows = MAX_CSV_IMPORT_ROWS): ParsedCsvDocument {
  if (Buffer.byteLength(raw, 'utf8') > MAX_CSV_IMPORT_BYTES) {
    throw new CsvParseError(
      `Tệp CSV vượt quá giới hạn ${(MAX_CSV_IMPORT_BYTES / 1_000_000).toFixed(0)}MB.`,
    );
  }

  const input = raw.startsWith('\uFEFF') ? raw.slice(1) : raw;
  const records: Array<{ rowNumber: number; fields: string[] }> = [];

  let field = '';
  let fields: string[] = [];
  let inQuotes = false;
  let line = 1;
  let recordStartLine = 1;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\r') {
          if (input[i + 1] === '\n') i++;
          field += '\n';
          line++;
        } else if (ch === '\n') {
          field += '\n';
          line++;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      continue;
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
      records.push({ rowNumber: recordStartLine, fields });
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

  if (field.length > 0 || fields.length > 0) {
    fields.push(field);
    records.push({ rowNumber: recordStartLine, fields });
  }

  const nonEmpty = records.filter((rec) => rec.fields.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    throw new CsvParseError('Nội dung CSV trống.');
  }

  const headerRecord = nonEmpty[0]!;
  const headers = headerRecord.fields.map((h) => h.trim().toLowerCase());
  const seenHeaders = new Set<string>();
  for (const h of headers) {
    if (!h) {
      throw new CsvParseError('Dòng tiêu đề CSV chứa tên cột rỗng.');
    }
    if (seenHeaders.has(h)) {
      throw new CsvParseError(`Cột "${h}" bị trùng lặp trong dòng tiêu đề CSV.`);
    }
    seenHeaders.add(h);
  }

  const dataRecords = nonEmpty.slice(1);
  if (dataRecords.length === 0) {
    throw new CsvParseError('Tệp CSV không có dòng dữ liệu nào.');
  }
  if (dataRecords.length > maxRows) {
    throw new CsvParseError(`Tệp CSV vượt quá tối đa ${maxRows} dòng dữ liệu mỗi lần nhập.`);
  }

  const rows: ParsedCsvRow[] = dataRecords.map((rec) => {
    const values: Record<string, string> = {};
    for (let idx = 0; idx < headers.length; idx++) {
      const key = headers[idx]!;
      values[key] = (rec.fields[idx] ?? '').trim();
    }
    return { rowNumber: rec.rowNumber, values };
  });

  return { headers, rows };
}
