import { describe, expect, it } from 'vitest';

import { codPhoneLockKey, normalizeCodPhone } from './cod-phone.js';

describe('ADR-236 SDT dem chong bom COD', () => {
  it('UC-07.1/AC28 doi +84, 84 va dau cach ve dang 0xxxxxxxxx', () => {
    for (const phone of [
      '0901234567',
      ' 0901234567 ',
      '+84901234567',
      '84901234567',
      '090 123.45-67',
    ])
      expect(normalizeCodPhone(phone)).toBe('0901234567');
  });

  it('UC-07.1/AC28 rong, khoang trang hay sai dang thi null de bo nhanh dem theo SDT', () => {
    for (const phone of ['', '   ', null, undefined, '12345', '090123456', '09012345678', 'abc'])
      expect(normalizeCodPhone(phone)).toBeNull();
  });

  it('UC-07.1/AC27 khoa theo SDT khong chua SDT tho', () => {
    const key = codPhoneLockKey('0901234567');
    expect(key).toMatch(/^cod-phone:[0-9a-f]{64}$/);
    expect(key).not.toContain('0901234567');
    expect(codPhoneLockKey('0901234567')).toBe(key);
  });
});
