import { describe, expect, it } from 'vitest';

import {
  buildCsvDocument,
  csvNumberCell,
  csvTextCell,
  formatVietnamDateTime,
  numberCell,
  textCell,
  UTF8_BOM,
} from './csv.util.js';

describe('csv.util', () => {
  it('thêm UTF-8 BOM, xuống dòng CRLF và giữ nguyên tiếng Việt có dấu cho Excel', () => {
    const csv = buildCsvDocument(
      ['Mã đơn', 'Khách hàng', 'Tổng tiền'],
      [[textCell('FR261204ABCD'), textCell('Nguyễn Thị Ánh Tuyết'), numberCell('550000.00')]],
    );

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toBe(
      `${UTF8_BOM}Mã đơn,Khách hàng,Tổng tiền\r\nFR261204ABCD,Nguyễn Thị Ánh Tuyết,550000.00\r\n`,
    );
  });

  it('chống CSV formula injection kể cả khi có khoảng trắng đầu dòng và giữ RFC 4180 quoting', () => {
    expect(csvTextCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(csvTextCell('+1+2')).toBe("'+1+2");
    expect(csvTextCell('-2+3')).toBe("'-2+3");
    expect(csvTextCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(csvTextCell('  =1+1')).toBe("'  =1+1");
    expect(csvTextCell('Ghi chú, "giao gấp"\nLầu 2')).toBe(`"Ghi chú, ""giao gấp""\nLầu 2"`);
  });

  it('giữ số âm hợp lệ cho ô số nhưng trung hòa chuỗi công thức truyền vào csvNumberCell', () => {
    expect(csvNumberCell('-50000.00')).toBe('-50000.00');
    expect(csvNumberCell(0)).toBe('0');
    expect(csvNumberCell('=1+1')).toBe("'=1+1");
  });

  it('định dạng thời điểm theo giờ Việt Nam UTC+7', () => {
    expect(formatVietnamDateTime(new Date('2026-12-03T17:30:45.000Z'))).toBe('2026-12-04 00:30:45');
  });
});
