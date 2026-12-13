import { describe, expect, it } from 'vitest';

import { formatStyleNumber, materialFitLine, occasionParam } from './product-labels.js';

describe('nhan san pham V2.1', () => {
  it('so hieu dem ba chu so, an khi chua danh so', () => {
    expect(formatStyleNumber(59)).toBe('No.059');
    expect(formatStyleNumber(7)).toBe('No.007');
    expect(formatStyleNumber(1234)).toBe('No.1234');
    expect(formatStyleNumber(null)).toBeNull();
    expect(formatStyleNumber(undefined)).toBeNull();
  });

  it('dong chat lieu · dang bo phan thieu', () => {
    expect(materialFitLine('Polyester, Lyocell', 'REGULAR')).toBe('Polyester, Lyocell · Dáng vừa');
    expect(materialFitLine(null, 'RELAXED')).toBe('Dáng rộng vừa');
    expect(materialFitLine('Cotton', null)).toBe('Cotton');
    expect(materialFitLine('  ', undefined)).toBeNull();
  });

  it('ma dip sang khoa bo loc kebab', () => {
    expect(occasionParam('CONG_SO')).toBe('cong-so');
    expect(occasionParam('HANG_NGAY')).toBe('hang-ngay');
  });
});
