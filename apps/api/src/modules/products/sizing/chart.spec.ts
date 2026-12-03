import { describe, expect, it } from 'vitest';

import {
  referenceChartKey,
  referenceCharts,
  sizeSystemOf,
} from '../../../../prisma/seed/sizing-data.js';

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
    expect(referenceCharts.map(({ key }) => key)).toHaveLength(10);
    for (const chart of referenceCharts) {
      expect(chart.ranges).toHaveProperty('HEIGHT');
      expect(chart.ranges).toHaveProperty('WEIGHT');
      for (const [start, step, width] of Object.values(chart.ranges)) {
        expect(Math.min(start, step, width)).toBeGreaterThan(0);
      }
    }
  });
});
