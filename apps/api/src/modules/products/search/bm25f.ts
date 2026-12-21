/**
 * Diem BM25F cho tim kiem san pham (ADR-242). Ham thuan, khong doc DB.
 *
 * BM25 (Robertson va Zaragoza 2009) cho diem mot tu t trong san pham d:
 *   idf(t) * tf / (k1 + tf)
 * idf thuong tu hiem (Sparck Jones 1972); tf / (k1 + tf) bao hoa: xuat hien lan thu muoi cong it hon
 * lan thu hai. BM25F (Robertson, Zaragoza, Taylor 2004) gop nhieu truong TRUOC khi bao hoa:
 *   tf~ = tong theo truong f cua weight_f * tf_f / ((1 - b_f) + b_f * len_f / avglen_f)
 * nen mot tu nam trong ten nang hon nam trong mo ta, va mo ta dai khong an diem vi lap tu.
 * Thay diem co dinh 3 / 1 / 0,6 (ten / van ban / go sai) cua ban truoc.
 */

export const FIELDS = ['name', 'category', 'attrs', 'description'] as const;
export type Field = (typeof FIELDS)[number];

export interface Bm25fParams {
  /** Muc bao hoa tan suat: nho thi lan xuat hien thu hai gan nhu khong cong them. */
  k1: number;
  /** Trong so tung truong; mo ta co dinh 1 lam moc. */
  weight: Readonly<Record<Field, number>>;
  /** Muc chuan hoa theo do dai tung truong, 0 (khong chuan hoa) toi 1 (chuan hoa het). */
  b: Readonly<Record<Field, number>>;
  /** tf~ cua mot lan khop go sai mot hai chu (truong ao, khong chuan hoa do dai). */
  typo: number;
  /** tf~ cua dip mac da gan cho san pham (product_occasions, ADR-216). */
  occasionTag: number;
  /** He so cua ca nhom dip mac: y dip khong lan at loai hang trong cau. */
  occasionScale: number;
  /** Cong them cho san pham noi bat, cung don vi voi diem BM25F. */
  featuredBonus: number;
}

/** Diem xuat phat truoc khi hoc: k1, b theo gia tri hay dung (Robertson va Zaragoza 2009, muc 3.3). */
export const BM25F_DEFAULTS: Bm25fParams = {
  k1: 1.2,
  weight: { name: 3, category: 2, attrs: 1, description: 1 },
  b: { name: 0.75, category: 0.75, attrs: 0.75, description: 0.75 },
  typo: 0.5,
  occasionTag: 1,
  occasionScale: 0.5,
  featuredBonus: 0.1,
};

/**
 * Tham so dung that. Da chay leo toa do (coordinate ascent, Metzler va Croft 2007) tren 50 cau bo dev,
 * muc tieu nDCG@10, chi doi khi tang tu 0,001: khong tham so nao dat nguong, nen giu mac dinh; rieng
 * trong so ten la nhay (nDCG@10 dev 0,889 toi 0,904 tren luoi 1 toi 12). Lenh:
 * `npm run search:tune -w apps/api`; ket qua va bang do nhay o ADR-242.
 */
export const BM25F_PARAMS: Bm25fParams = BM25F_DEFAULTS;

/** idf dang Lucene: khong am khi tu xuat hien o hon nua so san pham. */
export function idf(total: number, df: number): number {
  return Math.log(1 + (total - df + 0.5) / (df + 0.5));
}

/** Gop tf cac truong cua mot san pham thanh tf~ (chua bao hoa). */
export function fieldTf(
  tf: ArrayLike<number>,
  len: ArrayLike<number>,
  avgLen: ArrayLike<number>,
  params: Bm25fParams,
): number {
  let total = 0;
  for (let f = 0; f < FIELDS.length; f++) {
    if (!tf[f]) continue;
    const field = FIELDS[f];
    const b = params.b[field];
    const norm = avgLen[f] > 0 ? 1 - b + (b * len[f]) / avgLen[f] : 1;
    total += (params.weight[field] * tf[f]) / norm;
  }
  return total;
}

/** Diem BM25 tu tf~ da gop. */
export function bm25(tfTilde: number, termIdf: number, k1: number): number {
  return tfTilde > 0 ? (termIdf * tfTilde) / (k1 + tfTilde) : 0;
}
