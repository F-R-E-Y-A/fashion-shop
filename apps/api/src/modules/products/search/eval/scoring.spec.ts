import { describe, expect, it } from 'vitest';

import { averageScores, isNegative, type Labels, mean, percentile, scoreQuery } from './scoring.js';

const labels: Labels = { a: 2, b: 1, c: 1 };

describe('scoreQuery (viec 100)', () => {
  it('xep dung thu tu ly tuong thi ca ba chi so deu bang 1', () => {
    const s = scoreQuery(['a', 'b', 'c', 'x'], labels)!;
    expect(s.recall).toBe(1);
    expect(s.mrr).toBe(1);
    expect(s.ndcg).toBeCloseTo(1, 10);
  });

  it('khong trung nhan nao thi ca ba chi so bang 0', () => {
    expect(scoreQuery(['x', 'y', 'z'], labels)).toEqual({ recall: 0, mrr: 0, ndcg: 0 });
  });

  it('MRR theo hang cua san pham lien quan dau tien', () => {
    expect(scoreQuery(['x', 'y', 'b'], labels)!.mrr).toBeCloseTo(1 / 3, 10);
  });

  it('Recall chia cho min(so lien quan, k): 12 lien quan, top 10 toan lien quan thi bang 1', () => {
    const many: Labels = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [`p${i}`, 1 as const]),
    );
    const ranked = Array.from({ length: 10 }, (_, i) => `p${i}`);
    expect(scoreQuery(ranked, many)!.recall).toBe(1);
  });

  it('chi tinh k ket qua dau: san pham lien quan o hang 11 khong duoc tinh', () => {
    const ranked = [...Array.from({ length: 10 }, (_, i) => `x${i}`), 'a'];
    expect(scoreQuery(ranked, { a: 2 })).toEqual({ recall: 0, mrr: 0, ndcg: 0 });
  });

  it('nDCG phat khi nhan 1 dung truoc nhan 2', () => {
    const s = scoreQuery(['b', 'a'], { a: 2, b: 1 })!;
    const expected = (1 + 2 / Math.log2(3)) / (2 + 1 / Math.log2(3));
    expect(s.ndcg).toBeCloseTo(expected, 10);
    expect(s.ndcg).toBeLessThan(1);
  });

  it('cau am (khong nhan) tra null va duoc nhan ra bang isNegative', () => {
    expect(scoreQuery(['a'], {})).toBeNull();
    expect(isNegative({})).toBe(true);
    expect(isNegative(labels)).toBe(false);
  });
});

describe('thong ke', () => {
  it('percentile theo hang gan nhat', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 50)).toBe(50);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBe(0);
  });

  it('mean va averageScores', () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(mean([])).toBe(0);
    expect(
      averageScores([
        { recall: 1, mrr: 0.5, ndcg: 1 },
        { recall: 0, mrr: 0.5, ndcg: 0 },
      ]),
    ).toEqual({ recall: 0.5, mrr: 0.5, ndcg: 0.5 });
  });
});
