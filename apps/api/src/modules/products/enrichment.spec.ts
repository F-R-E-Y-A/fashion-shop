import { describe, expect, it } from 'vitest';

import {
  fitFromName,
  occasionKey,
  occasionsFromRules,
  resolveFit,
  resolveOccasions,
} from './enrichment.js';

describe('luat dang mac (ADR-216)', () => {
  it('CRAWL thang RULE; gia tri crawl la thi bo qua', () => {
    expect(resolveFit({ name: 'Quần âu baggy nam', attributes: { fit: 'SLIM' } })).toEqual({
      fit: 'SLIM',
      source: 'CRAWL',
    });
    expect(resolveFit({ name: 'Quần âu baggy nam', attributes: { fit: 'LOOSE' } })).toEqual({
      fit: 'RELAXED',
      source: 'RULE',
    });
    expect(resolveFit({ name: 'Áo khoác gió', attributes: null })).toBeNull();
  });

  it.each([
    ['Áo thun crop nữ phom ôm', 'SLIM'],
    ['Quần tây nam slim polyester', 'SLIM'],
    ['Áo thun oversize unisex', 'OVERSIZE'],
    ['Jeans nữ chàm ống rộng chiết ly', 'RELAXED'],
    ['Kaki cotton nam phom relax', 'RELAXED'],
    ['Jeans cotton nữ ống suông cúc sau', 'REGULAR'],
    ['Polo nam pique dáng cơ bản', 'REGULAR'],
    ['Quần tây nữ ống đứng thắt lưng bản rộng', 'REGULAR'],
  ])('ten "%s" -> %s', (name, fit) => {
    expect(fitFromName(name)).toBe(fit);
  });

  it('khong doan khi mo ho, khi chi co chu "rộng" le, hay voi phu kien', () => {
    expect(fitFromName('Áo sơ mi cổ mở rộng')).toBeNull();
    expect(fitFromName('Quần suông ống rộng')).toBeNull();
    expect(fitFromName('Mũ ôm đầu', 'phu-kien')).toBeNull();
    expect(fitFromName('Áo om sòm')).toBeNull();
  });
});

describe('luat dip mac (ADR-216)', () => {
  it('CRAWL giu nguyen, RULE chi them ma chua co, thu tu co dinh', () => {
    expect(
      resolveOccasions({
        name: 'Sơ mi nam thể thao',
        attributes: { occasions: ['THE_THAO', 'BI_LA', 'THE_THAO'], style: 'so-mi' },
      }),
    ).toEqual([
      { code: 'CONG_SO', source: 'RULE' },
      { code: 'THE_THAO', source: 'CRAWL' },
    ]);
  });

  it('kieu so-mi, quan-tay -> CONG_SO; ten tap luyen -> THE_THAO; "sưu tập" khong tinh', () => {
    expect(occasionsFromRules({ name: 'Quần âu nam', attributes: { style: 'quan-tay' } })).toEqual([
      'CONG_SO',
    ]);
    expect(occasionsFromRules({ name: 'Áo tập gym nữ', attributes: {} })).toEqual(['THE_THAO']);
    expect(occasionsFromRules({ name: 'Short chạy bộ', attributes: null })).toEqual(['THE_THAO']);
    expect(occasionsFromRules({ name: 'Áo thun bộ sưu tập hè', attributes: {} })).toEqual([]);
    expect(occasionsFromRules({ name: 'Áo khoác du lịch', attributes: {} })).toEqual(['DU_LICH']);
  });

  it('khoa URL cua ma dip', () => {
    expect(occasionKey('CONG_SO')).toBe('cong-so');
    expect(occasionKey('THE_THAO')).toBe('the-thao');
  });
});
