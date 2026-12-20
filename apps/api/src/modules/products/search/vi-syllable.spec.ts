import { describe, expect, it } from 'vitest';

import { isVietnameseSyllable } from './vi-syllable.js';

const words = (text: string): string[] => text.split(' ');

describe('isVietnameseSyllable (ADR-230)', () => {
  it('UC-03.2/BR2 nhan am tiet dung chinh ta, co dau va khong dau', () => {
    const valid = words(
      'áo quần khoác thắt lưng nữ sơ mi thun tiệc truyền thống học sọt cưới đám váy giày quà tặng ' +
        'phỏng vấn nghiêng giường gì gìn giữ giúp giếng quả quý quốc quýt quyển khuya khuỷu ngoài ' +
        'xoáy của mùa kìa phía túi kéo người rượu cứu được hoặc tuần thuế uống yêu oai trẻ đầm ' +
        'that tiec khoat thum hoc',
    );
    expect(valid.filter((w) => !isVietnameseSyllable(w))).toEqual([]);
  });

  it('UC-03.2/BR2 hai cach dat dau cua oa, oe, uy deu dung', () => {
    for (const w of words('hoà hòa khoẻ khỏe thuý thúy hoạ họa')) {
      expect(isVietnameseSyllable(w), w).toBe(true);
    }
  });

  it('UC-03.2/BR2 chu go sai va tu muon khong phai am tiet', () => {
    const invalid = words(
      'khaoc jen legin thnu khoca shrot bomer jeen poloo aothun hoodie croptop jean polo short ' +
        'legging bomber jacket shirt belt denim kaki nm mj quna',
    );
    expect(invalid.filter((w) => isVietnameseSyllable(w))).toEqual([]);
  });

  it('UC-03.2/BR2 dau sai luat: thieu dau o van tac, dau dat sai nguyen am, hai dau thanh', () => {
    for (const w of ['thăt', 'thât', 'aó', 'tuí', 'khóac', 'qùân', 'quầ́n']) {
      expect(isVietnameseSyllable(w), w).toBe(false);
    }
  });
});
