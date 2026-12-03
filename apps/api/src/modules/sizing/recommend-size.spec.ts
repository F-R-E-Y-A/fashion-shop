import { describe, expect, it } from 'vitest';

import type { SizeChartResponse } from '../products/index.js';
import { FIT_FEEDBACK_THRESHOLD, MIN_FIT_FEEDBACK, recommendSize } from './recommend-size.js';
import type { BodyMeasurementsDto } from './sizing.dto.js';

const chart: SizeChartResponse = {
  id: 'chart',
  name: 'Áo thun',
  fit: 'REGULAR',
  note: null,
  sizes: ['S', 'M', 'L'].map((code, sortOrder) => ({ id: code, code, sortOrder, system: 'ALPHA' })),
  measurements: ['HEIGHT', 'WEIGHT', 'WAIST'].map((code, sortOrder) => ({
    code,
    sortOrder,
    name: code,
    unit: code === 'WEIGHT' ? 'kg' : 'cm',
    kind: 'BODY',
    howToMeasure: '',
  })),
  entries: [
    { sizeId: 'S', measurementCode: 'HEIGHT', minValue: 155, maxValue: 170 },
    { sizeId: 'M', measurementCode: 'HEIGHT', minValue: 160, maxValue: 175 },
    { sizeId: 'L', measurementCode: 'HEIGHT', minValue: 165, maxValue: 182 },
    { sizeId: 'S', measurementCode: 'WEIGHT', minValue: 47, maxValue: 61 },
    { sizeId: 'M', measurementCode: 'WEIGHT', minValue: 52, maxValue: 69 },
    { sizeId: 'L', measurementCode: 'WEIGHT', minValue: 60, maxValue: 79 },
    { sizeId: 'S', measurementCode: 'WAIST', minValue: 66, maxValue: 73 },
    { sizeId: 'M', measurementCode: 'WAIST', minValue: 72, maxValue: 80 },
    { sizeId: 'L', measurementCode: 'WAIST', minValue: 79, maxValue: 86 },
  ],
};
const stock = new Map([
  ['S', true],
  ['M', true],
  ['L', true],
]);
const typical = { heightCm: 169, weightKg: 60 };

describe('Size recommendation', () => {
  it('UC-03.5/AC4 lấy cỡ gần tâm nhất, dùng số đo tuỳ chọn và tính cả hai đầu mút', () => {
    expect(recommendSize(chart, typical, stock).sizeCode).toBe('M');
    expect(recommendSize(chart, { ...typical, waistCm: 86 }, stock).sizeCode).toBe('L');
    expect(recommendSize(chart, { heightCm: 155, weightKg: 47 }, stock).sizeCode).toBe('S');
    expect(recommendSize(chart, { heightCm: 182, weightKg: 79 }, stock).sizeCode).toBe('L');
    expect(recommendSize(chart, { ...typical, waistCm: 99 }, stock).sizeCode).toBeNull();
  });

  it('UC-03.5/AC4 dịch theo phom ưa thích khi ở biên và cỡ liền kề còn khớp', () => {
    expect(recommendSize(chart, { heightCm: 174, weightKg: 60 }, stock).sizeCode).toBe('M');
    expect(
      recommendSize(chart, { heightCm: 174, weightKg: 60, fitPreference: 'LOOSE' }, stock),
    ).toMatchObject({ sizeCode: 'L' });
    expect(
      recommendSize(chart, { heightCm: 161, weightKg: 60, fitPreference: 'TIGHT' }, stock),
    ).toMatchObject({ sizeCode: 'S' });
    expect(recommendSize(chart, { ...typical, fitPreference: 'LOOSE' }, stock).sizeCode).toBe('M');
  });

  it('UC-03.5/AC5 có cỡ thay thế liền kề chỉ khi tồn kho xác nhận hết hàng', () => {
    expect(
      recommendSize(
        chart,
        typical,
        new Map([
          ['M', false],
          ['L', true],
        ]),
      ),
    ).toMatchObject({
      sizeCode: 'M',
      inStock: false,
      alternateSizeCode: 'L',
    });
    expect(
      recommendSize(
        chart,
        typical,
        new Map([
          ['M', false],
          ['L', false],
        ]),
      ),
    ).toMatchObject({
      sizeCode: 'M',
      inStock: false,
      alternateSizeCode: null,
    });
    expect(recommendSize(chart, typical, new Map([['L', true]]))).toMatchObject({
      sizeCode: 'M',
      inStock: null,
      alternateSizeCode: null,
    });
  });

  it('UC-03.5/AC5 không đoán cỡ khi thiếu chiều cao, cân nặng hoặc bảng', () => {
    expect(recommendSize(null, typical, stock).sizeCode).toBeNull();
    expect(
      recommendSize(chart, { heightCm: 169 } as BodyMeasurementsDto, stock).sizeCode,
    ).toBeNull();
    expect(
      recommendSize(
        { ...chart, measurements: chart.measurements.slice(2) },
        { ...typical, waistCm: 75 },
        stock,
      ).sizeCode,
    ).toBeNull();
  });

  it('UC-03.5/AC8 chỉ dịch một cỡ khi vượt cả điều kiện mẫu và tỷ lệ', () => {
    const thresholdCount = MIN_FIT_FEEDBACK * FIT_FEEDBACK_THRESHOLD;
    expect(
      recommendSize(chart, typical, stock, {
        total: MIN_FIT_FEEDBACK,
        tooSmall: thresholdCount,
        trueToSize: MIN_FIT_FEEDBACK - thresholdCount,
        tooLarge: 0,
      }).sizeCode,
    ).toBe('M');
    expect(
      recommendSize(chart, typical, stock, { total: 9, tooSmall: 9, trueToSize: 0, tooLarge: 0 })
        .sizeCode,
    ).toBe('M');
    const up = recommendSize(chart, typical, stock, {
      total: 10,
      tooSmall: 7,
      trueToSize: 3,
      tooLarge: 0,
    });
    expect(up.sizeCode).toBe('L');
    expect(up.explanation).toContain('70% trong 10 phản hồi nói chật');
    const down = recommendSize(chart, typical, stock, {
      total: 10,
      tooSmall: 0,
      trueToSize: 3,
      tooLarge: 7,
    });
    expect(down.sizeCode).toBe('S');
    expect(down.explanation).toContain('rộng nên gợi ý xuống một cỡ');
    expect(
      recommendSize(chart, { heightCm: 182, weightKg: 79 }, stock, {
        total: 10,
        tooSmall: 10,
        trueToSize: 0,
        tooLarge: 0,
      }).sizeCode,
    ).toBe('L');
  });
});
