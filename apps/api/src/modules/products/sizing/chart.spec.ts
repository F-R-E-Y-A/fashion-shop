import { describe, expect, it } from 'vitest';

import {
  referenceChartKey,
  referenceCharts,
  referenceEntries,
  sizeSystemOf,
} from '../../../../prisma/seed/sizing-data.js';

const chartOf = (key: string) => referenceCharts.find((chart) => chart.key === key)!;
const range = (key: string, size: string, measurement: string) => {
  const entry = referenceEntries(chartOf(key)).find(
    (row) => row.sizeCode === size && row.measurementCode === measurement,
  );
  return entry && [entry.minValue, entry.maxValue];
};

describe('Reference size chart seed', () => {
  it('UC-03.5/AC1 phân loại cỡ và gán theo phom cụ thể khi danh mục dùng chung', () => {
    expect(['S', '29', 'FREE'].map(sizeSystemOf)).toEqual(['ALPHA', 'NUMERIC_WAIST', 'FREE']);
    const category = { slug: 'ao-thun', parent: { slug: 'ao' } };
    expect(referenceChartKey({ name: 'Áo polo cotton', audience: 'nam', category })).toBe('polo');
    expect(referenceChartKey({ name: 'Áo thun nữ', audience: 'nu', category })).toBe('women-tee');
  });

  it('UC-03.5/AC2 bỏ qua sản phẩm chưa nhận diện được', () => {
    expect(
      referenceChartKey({ name: 'Mũ len', audience: null, category: { slug: 'mu', parent: null } }),
    ).toBeUndefined();
  });

  it('UC-03.5/AC3 tất cả khoảng mẫu đều tăng và dùng mã cỡ hợp lệ', () => {
    expect(new Set(referenceCharts.map(({ key }) => key)).size).toBe(13);
    for (const chart of referenceCharts) {
      expect(chart.ranges).toHaveProperty('HEIGHT');
      expect(chart.ranges).toHaveProperty('WEIGHT');
      for (const [start, step, width] of Object.values(chart.ranges)) {
        expect(Math.min(start, step, width)).toBeGreaterThan(0);
      }
    }
  });

  it('UC-03.5/AC1 bảng theo số eo cho quần nữ và short bán theo số, giữ bảng chữ khi bán S–XL', () => {
    const category = { slug: 'quan-dai', parent: { slug: 'quan' } };
    const shorts = { slug: 'quan-short', parent: { slug: 'quan' } };
    const waist = ['25', '26', '27', '28', '29', '30'];
    expect(
      referenceChartKey({ name: 'Jeans nữ ống suông', audience: 'nu', category, sizeCodes: waist }),
    ).toBe('women-trousers-waist');
    expect(
      referenceChartKey({ name: 'Quần tây nữ', audience: 'nu', category, sizeCodes: ['S', 'M'] }),
    ).toBe('women-trousers');
    expect(
      referenceChartKey({ name: 'Jeans nam', audience: 'nam', category, sizeCodes: ['29'] }),
    ).toBe('men-trousers');
    expect(
      referenceChartKey({
        name: 'Short kaki nam',
        audience: 'nam',
        category: shorts,
        sizeCodes: ['29', '33'],
      }),
    ).toBe('men-shorts-waist');
    expect(
      referenceChartKey({
        name: 'Short jeans nữ',
        audience: 'nu',
        category: shorts,
        sizeCodes: ['25', '26'],
      }),
    ).toBe('women-shorts-waist');
    expect(
      referenceChartKey({
        name: 'Short nỉ nam',
        audience: 'nam',
        category: shorts,
        sizeCodes: ['L', 'XL'],
      }),
    ).toBe('shorts');
  });

  it('UC-03.5/AC3 nối cỡ lớn và số eo mà không đổi khoảng cũ của S–XL và 29–32', () => {
    // Gia tri cu cua seed truoc ADR-222: dau = start + step * vi tri trong mang co cu.
    expect(range('men-tee', 'S', 'HEIGHT')).toEqual([155, 165]);
    expect(range('men-tee', 'XL', 'CHEST')).toEqual([97, 105]);
    expect(range('women-tee', 'XS', 'WEIGHT')).toEqual([40, 49]);
    expect(range('shirt', 'S', 'SHOULDER')).toEqual([41, 42]);
    expect(range('men-trousers', '29', 'WAIST')).toEqual([71, 75]);
    expect(range('men-trousers', '32', 'INSEAM')).toEqual([75, 76]);
    // Co lon: rong ra moi co mot buoc, chieu cao dung o khoang cua XL.
    expect(range('men-tee', '2XL', 'CHEST')).toEqual([102, 110]);
    expect(range('men-tee', '4XL', 'WEIGHT')).toEqual([90, 102]);
    expect(range('men-tee', '4XL', 'HEIGHT')).toEqual([170, 180]);
    expect(range('women-tee', '3XL', 'HEIGHT')).toEqual([163, 173]);
    // Co dung truoc goc: XS cua so mi, 28 cua quan nam lui mot buoc.
    expect(range('shirt', 'XS', 'CHEST')).toEqual([77, 85]);
    expect(range('men-trousers', '28', 'WAIST')).toEqual([68, 72]);
    expect(range('men-trousers', '34', 'GARMENT_WAIST')).toEqual([41, 42]);
    // Buoc le (2,54 cm moi so eo) lam tron tung co.
    expect(range('women-trousers-waist', '26', 'WAIST')).toEqual([65, 69]);
    expect(range('women-trousers-waist', '32', 'WAIST')).toEqual([80, 84]);
  });

  it('UC-03.5/AC3 mỗi bảng mẫu có đủ ô, không giảm theo cỡ và nằm trong ràng buộc DB', () => {
    for (const chart of referenceCharts) {
      const rows = referenceEntries(chart);
      expect(rows).toHaveLength(chart.sizes.length * Object.keys(chart.ranges).length);
      for (const measurement of Object.keys(chart.ranges)) {
        const mins = chart.sizes.map(
          (size) =>
            rows.find((r) => r.sizeCode === size && r.measurementCode === measurement)!.minValue,
        );
        expect(mins).toEqual([...mins].sort((a, b) => a - b));
      }
      for (const row of rows) {
        expect(row.minValue).toBeGreaterThan(0);
        expect(row.maxValue).toBeGreaterThan(row.minValue);
        expect(row.maxValue).toBeLessThanOrEqual(400);
      }
    }
  });
});
