/**
 * Ham thuan cham diem cho bo danh gia tim kiem v2 (viec 100). Khong doc CSDL, khong goi mo hinh: moi
 * thu vao la danh sach slug da xep hang va nhan lien quan, nen kiem thu duoc bang vai so tay.
 * Nhan: 2 = dung y, 1 = chap nhan duoc, vang mat = 0 (khong lien quan).
 */
export type Grade = 1 | 2;
export type Labels = Readonly<Record<string, Grade>>;

export interface QueryScore {
  recall: number;
  mrr: number;
  ndcg: number;
}

export const EVAL_K = 10;

/** Cau khong co nhan nao la cau "shop khong ban": khong co so do xep hang, chi co "co tra 0 khong". */
export function isNegative(labels: Labels): boolean {
  return Object.keys(labels).length === 0;
}

/**
 * Recall@k = so san pham lien quan trong k dau / min(tong so lien quan, k): cau co hon k san pham
 * lien quan van dat 1,0 khi top k toan lien quan. MRR = 1/hang cua san pham lien quan dau tien.
 * nDCG@k dung nhan lam muc loi (2 hon 1), ly tuong la cac nhan cao xep truoc. Tra null cho cau am.
 */
export function scoreQuery(
  ranked: readonly string[],
  labels: Labels,
  k = EVAL_K,
): QueryScore | null {
  const grades = Object.values(labels);
  if (grades.length === 0) return null;
  const gains = ranked.slice(0, k).map((slug) => labels[slug] ?? 0);
  const hits = gains.filter((g) => g > 0).length;
  const first = gains.findIndex((g) => g > 0);
  const dcg = (xs: readonly number[]): number =>
    xs.reduce((sum, g, i) => sum + g / Math.log2(i + 2), 0);
  const ideal = dcg([...grades].sort((a, b) => b - a).slice(0, k));
  return {
    recall: hits / Math.min(grades.length, k),
    mrr: first < 0 ? 0 : 1 / (first + 1),
    ndcg: ideal === 0 ? 0 : dcg(gains) / ideal,
  };
}

export function mean(xs: readonly number[]): number {
  return xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Phan vi p (0-100) theo hang gan nhat; mang rong tra 0. */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;
}

export function averageScores(scores: readonly QueryScore[]): QueryScore {
  return {
    recall: mean(scores.map((s) => s.recall)),
    mrr: mean(scores.map((s) => s.mrr)),
    ndcg: mean(scores.map((s) => s.ndcg)),
  };
}
