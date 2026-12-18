import { describe, expect, it } from 'vitest';

import { DEFAULT_DICTIONARY } from './dictionary.js';
import {
  buildLexicon,
  correctWord,
  editDistance,
  type LexiconSource,
  TYPO,
} from './typo-correction.js';

const source = (name: string, description = ''): LexiconSource => ({
  name,
  catName: 'Áo thun',
  rootName: 'Áo',
  textLow: ` ${`${name} áo thun áo ${description}`.toLowerCase()} `,
});

const LEXICON = buildLexicon(
  [
    source('Bomber nam oversize', 'màu khác biệt, hợp đi chơi'),
    source('Legging tập nữ'),
    source('Áo ba lỗ gym sợi tre'),
    source('Thắt lưng da'),
  ],
  DEFAULT_DICTIONARY,
);
const fix = (typed: string): string | null => correctWord(typed, LEXICON)?.low ?? null;

describe('editDistance', () => {
  it('UC-03.2/BR2 them, bot, thay va dao hai chu ke nhau deu la mot loi', () => {
    expect(editDistance('polo', 'polo', 2)).toBe(0);
    expect(editDistance('jen', 'jean', 2)).toBe(1);
    expect(editDistance('poloo', 'polo', 2)).toBe(1);
    expect(editDistance('thum', 'thun', 2)).toBe(1);
    expect(editDistance('khaoc', 'khoac', 2)).toBe(1);
    expect(editDistance('ovrsiez', 'oversize', 2)).toBe(2);
  });

  it('UC-03.2/BR2 vuot nguong thi tra nguong cong mot', () => {
    expect(editDistance('thun', 'quan', 1)).toBe(2);
    expect(editDistance('ao', 'legging', 2)).toBe(3);
  });
});

describe('correctWord: nguong theo do dai (ADR-230)', () => {
  it('UC-03.2/BR2 nguong dang dung la nguong da do', () => {
    expect(TYPO).toEqual({
      minLength: 3,
      twoEditsFrom: 7,
      shortNoSubstitute: true,
      collapseFrom: 6,
      keepSyllables: true,
      sameInitial: true,
      textCandidates: false,
    });
  });

  it('UC-03.2/BR2 tu ba chu: nhan go thieu va dao chu, khong nhan thay chu', () => {
    expect(fix('jen')).toBe('jean');
    expect(fix('gmy')).toBe('gym');
    expect(fix('gyn')).toBeNull();
  });

  it('UC-03.2/BR2 tu bon den sau chu nhan mot loi', () => {
    expect(fix('bomer')).toBe('bomber');
    expect(fix('khaoc')).toBe('khoác');
    expect(fix('shrot')).toBe('short');
    expect(fix('ovrsiz')).toBeNull();
  });

  it('UC-03.2/BR2 tu bay chu tro len nhan hai loi', () => {
    expect(fix('ovrsize')).toBe('oversize');
    expect(fix('ovrsiez')).toBe('oversize');
  });

  it('UC-03.2/BR2 chu lap cua tu dai tinh nhu mot chu: "legin" la "legging"', () => {
    expect(fix('legin')).toBe('legging');
    expect(fix('leging')).toBe('legging');
  });

  it('UC-03.2/BR2 chu cai dau phai dung', () => {
    expect(fix('homber')).toBeNull();
    expect(fix('qhoac')).toBeNull();
  });
});

describe('correctWord: chi sua chu khong the la tu that', () => {
  it('UC-03.2/BR2 chu dang go do (phan dau cua mot tu da biet) khong bi sua', () => {
    for (const typed of ['kho', 'bom', 'leg', 'sơ', 'thắ']) expect(fix(typed), typed).toBeNull();
  });

  it('UC-03.2/BR2 tu da biet khong bi sua: tu dung, hang chua ban, tu chi co trong mo ta', () => {
    for (const typed of ['cho', 'váy', 'giày', 'khác', 'chơi', 'polo']) {
      expect(fix(typed), typed).toBeNull();
    }
  });

  it('UC-03.2/BR2 am tiet tieng Viet dung chinh ta la tu that, khong sua thanh tu khac', () => {
    // "tiệc" khong thanh "tiết", "sọt" khong thanh "sọc", "trẻ" khong thanh "tre".
    for (const typed of ['tiệc', 'sọt', 'trẻ', 'cưới', 'tiec', 'hoc', 'thum']) {
      expect(fix(typed), typed).toBeNull();
    }
  });

  it('UC-03.2/BR2 tu chi co trong mo ta khong lam ung vien: "khaoc" la "khoác", khong la "khác"', () => {
    expect(fix('khaoc')).toBe('khoác');
  });

  it('UC-03.2/BR2 so va ma co khong phai tu', () => {
    expect(fix('2xl')).toBeNull();
    expect(fix('200k')).toBeNull();
  });
});

describe('correctWord: tu go co dau', () => {
  it('UC-03.2/BR2 thieu dau thanh, dau dat sai nguyen am', () => {
    expect(fix('thăt')).toBe('thắt');
    expect(fix('aó')).toBe('áo');
    expect(fix('khóac')).toBe('khoác');
  });

  it('UC-03.2/BR2 lan dau hoi va dau nga', () => {
    expect(fix('nử')).toBe('nữ');
    expect(fix('lổ')).toBe('lỗ');
  });

  it('UC-03.2/BR2 khong bo han dau roi khop: "cưới" khong thanh "cuối", "đám" khong thanh "đậm"', () => {
    expect(fix('cưới')).toBeNull();
    expect(fix('đám')).toBeNull();
  });
});
