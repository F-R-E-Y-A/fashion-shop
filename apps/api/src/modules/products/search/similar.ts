import { idf } from './bm25f.js';
import { indexDocOf, type PreparedProduct } from './catalog-engine.js';
import { ascii } from './normalize-vi.js';

/**
 * San pham tuong tu cho trang chi tiet (UC-03.4, ADR-246). Ham thuan, khong doc DB.
 *
 * 1. Moi san pham thanh mot vector TF-IDF tren tu khong dau cua ten, danh muc, thuoc tinh, mo ta
 *    (Salton va Buckley 1988): (1 + ln tf) * idf, chuan hoa do dai 1, nen tich vo huong la cosine.
 * 2. Diem lien quan = cosine voi san pham dang xem + cong nho khi cung doi tuong va gia gan.
 * 3. Chon bang MMR (Carbonell va Goldstein 1998): moi buoc lay san pham co
 *    lambda * lien quan - (1 - lambda) * giong nhat voi san pham da chon
 *    de bon o goi y khong la bon ban gan nhu trung nhau.
 * Pham vi giu luat cu: cung danh muc con, tru chinh no.
 */
export const SIMILAR = {
  /** So ung vien xep theo lien quan truoc khi chon bang MMR. */
  pool: 30,
  /** 1 = chi theo lien quan, 0 = chi theo da dang. */
  lambda: 0.7,
  /** Cong khi cung doi tuong (nam / nu). */
  audience: 0.1,
  /** Cong toi da khi cung gia, giam dan toi 0 khi gia gap doi hay bang mot nua. */
  price: 0.1,
} as const;

/** Trong so lap tu theo truong: ten nang nhat, nhu BM25F. */
const FIELD_REPEAT = { name: 3, category: 2, attrs: 1, description: 1 } as const;

interface Vector {
  /** Ma tu, tang dan. */
  terms: Int32Array;
  weights: Float32Array;
}

const tokens = (text: string): string[] =>
  ascii(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length >= 2);

const MODELS = new WeakMap<readonly PreparedProduct[], Map<string, Vector>>();

/** Vector TF-IDF cua moi san pham, dung lai theo mang san pham (catalog nap lai thi dung lai). */
export function similarModel(products: readonly PreparedProduct[]): Map<string, Vector> {
  const cached = MODELS.get(products);
  if (cached) return cached;
  const vocab = new Map<string, number>();
  const df: number[] = [];
  const counts = products.map((p) => {
    const tf = new Map<number, number>();
    const { fields } = indexDocOf(p);
    for (const field of Object.keys(FIELD_REPEAT) as (keyof typeof FIELD_REPEAT)[]) {
      for (const token of tokens(fields[field])) {
        let id = vocab.get(token);
        if (id === undefined) {
          id = vocab.size;
          vocab.set(token, id);
          df.push(0);
        }
        tf.set(id, (tf.get(id) ?? 0) + FIELD_REPEAT[field]);
      }
    }
    for (const id of tf.keys()) df[id]++;
    return tf;
  });
  const model = new Map<string, Vector>();
  products.forEach((p, i) => {
    const entries = [...counts[i]].sort((a, b) => a[0] - b[0]);
    const weights = entries.map(([id, tf]) => (1 + Math.log(tf)) * idf(products.length, df[id]));
    const norm = Math.hypot(...weights) || 1;
    model.set(p.id, {
      terms: Int32Array.from(entries, ([id]) => id),
      weights: Float32Array.from(weights, (w) => w / norm),
    });
  });
  MODELS.set(products, model);
  return model;
}

/** Cosine cua hai vector da chuan hoa: tron hai day ma tu da sap. */
export function cosine(a: Vector, b: Vector): number {
  let i = 0;
  let j = 0;
  let dot = 0;
  while (i < a.terms.length && j < b.terms.length) {
    if (a.terms[i] === b.terms[j]) dot += a.weights[i++] * b.weights[j++];
    else if (a.terms[i] < b.terms[j]) i++;
    else j++;
  }
  return dot;
}

function priceCloseness(a: number, b: number): number {
  if (a <= 0 || b <= 0) return 0;
  return Math.max(0, 1 - Math.abs(Math.log(a / b)) / Math.LN2);
}

export function similarProducts(
  products: readonly PreparedProduct[],
  targetId: string,
  limit: number,
): PreparedProduct[] {
  const target = products.find((p) => p.id === targetId);
  if (!target) return [];
  const model = similarModel(products);
  const vt = model.get(target.id)!;
  const pool = products
    .filter((p) => p.cat === target.cat && p.id !== target.id)
    .map((p) => ({
      p,
      v: model.get(p.id)!,
      rel:
        cosine(vt, model.get(p.id)!) +
        (target.audience && p.audience === target.audience ? SIMILAR.audience : 0) +
        SIMILAR.price * priceCloseness(p.price, target.price),
    }))
    .sort((a, b) => b.rel - a.rel || a.p.i - b.p.i)
    .slice(0, SIMILAR.pool);

  const picked: typeof pool = [];
  while (picked.length < limit && pool.length) {
    let best = 0;
    let bestScore = -Infinity;
    pool.forEach((c, k) => {
      const redundancy = picked.reduce((m, s) => Math.max(m, cosine(c.v, s.v)), 0);
      const score = SIMILAR.lambda * c.rel - (1 - SIMILAR.lambda) * redundancy;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    });
    picked.push(pool.splice(best, 1)[0]);
  }
  return picked.map((c) => c.p);
}
