import { describe, expect, it } from 'vitest';

import { CsvParseError, parseCsv } from './csv-parser.js';

describe('parseCsv', () => {
  it('parses BOM, CRLF, quoted commas, newlines, and escaped double quotes', () => {
    const csv =
      '\uFEFFname,slug,description,list_price\r\n' +
      '"Áo thun, cổ tròn",ao-thun-co-tron,"Cotton 100%\r\nChất ""mát""",250000\r\n' +
      '\r\n' +
      'Quần jean,quan-jean,Form rộng,450000\r\n';

    const doc = parseCsv(csv);
    expect(doc.headers).toEqual(['name', 'slug', 'description', 'list_price']);
    expect(doc.rows).toHaveLength(2);
    expect(doc.rows[0]).toEqual({
      rowNumber: 2,
      values: {
        name: 'Áo thun, cổ tròn',
        slug: 'ao-thun-co-tron',
        description: 'Cotton 100%\nChất "mát"',
        list_price: '250000',
      },
    });
    expect(doc.rows[1]).toEqual({
      rowNumber: 5,
      values: {
        name: 'Quần jean',
        slug: 'quan-jean',
        description: 'Form rộng',
        list_price: '450000',
      },
    });
  });

  it('rejects unclosed quotes', () => {
    expect(() => parseCsv('name,slug\n"Broken,abc')).toThrow(CsvParseError);
  });

  it('rejects empty CSV or header-only CSV', () => {
    expect(() => parseCsv('   \n  ')).toThrow(CsvParseError);
    expect(() => parseCsv('name,slug\n')).toThrow(CsvParseError);
  });

  it('rejects duplicate header columns and rows exceeding limit', () => {
    expect(() => parseCsv('name,name\na,b')).toThrow(CsvParseError);
    expect(() => parseCsv('name\na\nb\nc', 2)).toThrow(CsvParseError);
  });
});
