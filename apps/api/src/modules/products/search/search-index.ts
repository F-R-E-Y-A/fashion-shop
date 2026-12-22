import { createHash } from 'node:crypto';

import { bm25, type Bm25fParams, type Field, FIELDS, fieldTf, idf } from './bm25f.js';
import { ascii, hasAccent, lower } from './normalize-vi.js';

/**
 * Chi muc nguoc (inverted index) trong bo nho cho tim kiem san pham (ADR-245).
 *
 * Moi tu (token) tro toi danh sach san pham chua no (postings), kem so lan xuat hien o tung truong.
 * Tim mot tu chi doc danh sach cua tu do, khong quet van ban cua ca catalog nhu ban truoc
 * (`String.includes` tren tung san pham). Hai bang tu: ban co dau va ban khong dau, giu luat cu
 * "co dau so ban co dau, khong dau so ban khong dau" (UC-03.2/BR2).
 *
 * Cap nhat tung phan (muc A cua ADR-245): `sync` bam noi dung tung san pham, chi danh lai chi muc
 * cho san pham moi hay da sua, go san pham da mat. Cong `SearchIndex` de sau nay thay bang chi muc
 * ngoai (OpenSearch, muc C) ma bo hieu cau va bo loc khong doi.
 */

export type IndexFields = Readonly<Record<Field, string>>;

export interface IndexDoc {
  id: string;
  fields: IndexFields;
}

export type UpsertResult = 'added' | 'updated' | 'unchanged';

export interface SyncStats {
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
  ms: number;
}

export interface SearchIndex {
  readonly size: number;
  upsert(doc: IndexDoc): UpsertResult;
  remove(id: string): boolean;
  /** Dong bo voi danh sach day du: them, sua san pham doi noi dung, go san pham khong con. */
  sync(docs: Iterable<IndexDoc>): SyncStats;
  /**
   * Diem BM25F cua mot nhom tu dong nghia tren moi san pham khop it nhat mot tu, theo id. Ca nhom
   * tinh nhu MOT tu: cong tf cac tu, df la so san pham khop bat ky tu nao (cach cua SynonymQuery
   * trong Lucene), de tu mo rong hiem ("coolmax" trong nhom "the thao") khong lan at ca nhom. Tu mot
   * chu khop dau tu ("jean" khop "jeans"); cum nhieu chu khop lien nhau. San pham khong khop dung tu
   * nao ma co tu khong dau tu 4 chu gan dung mot hai chu thi lay diem theo `params.typo`. `tagged`
   * la mot truong ao them tu ngoai van ban (dip mac da gan cho san pham, ADR-216).
   */
  scoreTerms(
    terms: readonly string[],
    params: Bm25fParams,
    tagged?: Tagged,
  ): ReadonlyMap<string, number>;
  /** So san pham co nguyen tu hay cum tu nay (khong khop dau tu, khong go sai) trong cac truong cho. */
  countIn(term: string, fields: readonly Field[]): number;
}

/** San pham duoc gan nhan cua nhom (theo id) va tf~ cua nhan do. */
export interface Tagged {
  ids: ReadonlySet<string>;
  tf: number;
}

const F = FIELDS.length;
const MAX_TF = 255;

/** Danh sach san pham cua mot tu: slot va tf cua 4 truong dong goi 8 bit mot truong. */
class Postings {
  slots = new Int32Array(4);
  tfs = new Uint32Array(4);
  n = 0;

  push(slot: number, packed: number): void {
    if (this.n === this.slots.length) {
      const slots = new Int32Array(this.n * 2);
      slots.set(this.slots);
      this.slots = slots;
      const tfs = new Uint32Array(this.n * 2);
      tfs.set(this.tfs);
      this.tfs = tfs;
    }
    this.slots[this.n] = slot;
    this.tfs[this.n] = packed;
    this.n++;
  }
}

interface Doc {
  id: string;
  slot: number;
  hash: string;
  /** Tung truong da chuan hoa, chen dau cach hai dau; dung dem cum nhieu chu. */
  low: string[];
  asc: string[];
  /** So tu cua tung truong (ban co dau). */
  len: Uint16Array;
}

const pad = (s: string): string => ` ${s} `;
const normLow = (s: string): string =>
  lower(s)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const normAsc = (s: string): string =>
  ascii(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function levenshtein(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    count++;
  }
  return count;
}

/** Vi tri dau tien trong mang da sap khong nho hon `key`. */
function lowerBound(sorted: readonly string[], key: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid] < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

const CACHE_LIMIT = 500;
/** Diem go sai toi da bang ti le nay cua diem khop dung thap nhat cung nhom (UC-03.2/AC21). */
const TYPO_BELOW_EXACT = 0.99;

export class InvertedIndex implements SearchIndex {
  private readonly docs = new Map<string, Doc>();
  private bySlot: (Doc | null)[] = [];
  private dead = 0;
  private readonly lenSum = new Float64Array(F);
  private readonly low = new Map<string, Postings>();
  private readonly asc = new Map<string, Postings>();
  private sortedLow: string[] | null = null;
  private sortedAsc: string[] | null = null;
  private cache = new WeakMap<Bm25fParams, Map<string, ReadonlyMap<string, number>>>();

  get size(): number {
    return this.docs.size;
  }

  /** So tu va so muc postings, de do bo nho (scripts/search-eval/scale-bench.ts). */
  stats(): { docs: number; tokens: number; postings: number } {
    let postings = 0;
    for (const p of this.low.values()) postings += p.n;
    for (const p of this.asc.values()) postings += p.n;
    return { docs: this.docs.size, tokens: this.low.size + this.asc.size, postings };
  }

  upsert(doc: IndexDoc): UpsertResult {
    const hash = createHash('sha1')
      .update(FIELDS.map((f) => doc.fields[f]).join('\u0001'))
      .digest('base64');
    const old = this.docs.get(doc.id);
    if (old?.hash === hash) return 'unchanged';
    if (old) this.drop(old);
    this.add(doc, hash);
    this.cache = new WeakMap();
    return old ? 'updated' : 'added';
  }

  remove(id: string): boolean {
    const old = this.docs.get(id);
    if (!old) return false;
    this.drop(old);
    this.cache = new WeakMap();
    return true;
  }

  sync(docs: Iterable<IndexDoc>): SyncStats {
    const started = performance.now();
    const stats: SyncStats = { added: 0, updated: 0, removed: 0, unchanged: 0, ms: 0 };
    const seen = new Set<string>();
    for (const doc of docs) {
      seen.add(doc.id);
      stats[this.upsert(doc)]++;
    }
    for (const id of [...this.docs.keys()]) {
      if (!seen.has(id) && this.remove(id)) stats.removed++;
    }
    stats.ms = performance.now() - started;
    return stats;
  }

  scoreTerms(
    terms: readonly string[],
    params: Bm25fParams,
    tagged?: Tagged,
  ): ReadonlyMap<string, number> {
    // Nhan phu thuoc ban catalog cua noi goi nen khong luu dem.
    if (tagged) return this.computeGroup(terms, params, tagged);
    let byKey = this.cache.get(params);
    if (!byKey) this.cache.set(params, (byKey = new Map()));
    const key = terms.join('\u0001');
    const hit = byKey.get(key);
    if (hit) return hit;
    const result = this.computeGroup(terms, params);
    if (byKey.size >= CACHE_LIMIT) byKey.clear();
    byKey.set(key, result);
    return result;
  }

  private computeGroup(
    terms: readonly string[],
    params: Bm25fParams,
    tagged?: Tagged,
  ): Map<string, number> {
    const out = new Map<string, number>();
    const total = this.docs.size;
    if (!total) return out;
    const avgLen = Array.from(this.lenSum, (sum) => sum / total);
    // tf tung truong, cong qua cac tu cua nhom.
    const exact = new Map<number, Uint16Array>();
    for (const term of terms) {
      for (const [slot, tf] of this.exactTf(term)) {
        const sum = exact.get(slot);
        if (!sum) exact.set(slot, tf);
        else for (let f = 0; f < F; f++) sum[f] += tf[f];
      }
    }
    const taggedOnly: Doc[] = [];
    for (const id of tagged?.ids ?? []) {
      const doc = this.docs.get(id);
      if (doc && !exact.has(doc.slot)) taggedOnly.push(doc);
    }
    // Go sai mot hai chu (UC-03.2/BR2): chi cho san pham khong khop dung, khong mang nhan.
    const taggedSlots = new Set(taggedOnly.map((doc) => doc.slot));
    const fuzzy = new Set<number>();
    for (const term of terms) {
      for (const slot of this.fuzzySlots(term)) {
        if (!exact.has(slot) && !taggedSlots.has(slot)) fuzzy.add(slot);
      }
    }
    // Khop dung, nhan va go sai tinh chung df cua ca nhom, cung y voi Lucene tron df cac tu mo rong
    // go sai (TopTermsBlendedFreqScoringRewrite). Tinh idf rieng tren tap go sai thi tu gan dung hiem
    // (vd "pollo") co idf lon va vuot moi san pham khop dung tu pho bien (ADR-245, review cua Duy).
    const groupIdf = idf(total, exact.size + taggedOnly.length + fuzzy.size);
    const tagTf = (doc: Doc): number => (tagged?.ids.has(doc.id) ? tagged.tf : 0);
    let lowest = Infinity;
    const put = (id: string, score: number): void => {
      out.set(id, score);
      if (score < lowest) lowest = score;
    };
    for (const [slot, tf] of exact) {
      const doc = this.bySlot[slot]!;
      const tfTilde = fieldTf(tf, doc.len, avgLen, params) + tagTf(doc);
      put(doc.id, bm25(tfTilde, groupIdf, params.k1));
    }
    for (const doc of taggedOnly) put(doc.id, bm25(tagTf(doc), groupIdf, params.k1));

    if (fuzzy.size) {
      // UC-03.2/AC21: khop dung luon dung truoc khop go sai trong cung nhom, ke ca khi khop dung chi
      // nam trong mo ta rat dai nen tf~ nho hon params.typo.
      const typoScore = Math.min(bm25(params.typo, groupIdf, params.k1), lowest * TYPO_BELOW_EXACT);
      for (const slot of fuzzy) out.set(this.bySlot[slot]!.id, typoScore);
    }
    return out;
  }

  countIn(term: string, fields: readonly Field[]): number {
    const wanted = fields.map((f) => FIELDS.indexOf(f));
    let count = 0;
    for (const tf of this.exactTf(term, true).values()) if (wanted.some((f) => tf[f] > 0)) count++;
    return count;
  }

  /**
   * tf tung truong cua moi san pham khop dung mot tu: tu mot chu khop dau tu, cum khop lien nhau.
   * `whole` buoc khop nguyen tu (chu cuoi cung phai het tu).
   */
  private exactTf(term: string, whole = false): Map<number, Uint16Array> {
    const exact = new Map<number, Uint16Array>();
    const accented = hasAccent(term);
    const needle = accented ? normLow(term) : normAsc(term);
    if (!needle) return exact;
    const words = needle.split(' ');
    const postings = accented ? this.low : this.asc;
    if (words.length === 1 && whole) {
      const list = postings.get(needle);
      for (let k = 0; list && k < list.n; k++) {
        const slot = list.slots[k];
        if (!this.bySlot[slot]) continue;
        const tf = new Uint16Array(F);
        for (let f = 0; f < F; f++) tf[f] = (list.tfs[k] >>> (8 * f)) & 0xff;
        exact.set(slot, tf);
      }
    } else if (words.length === 1) {
      const sorted = this.sorted(accented);
      for (let i = lowerBound(sorted, needle); i < sorted.length; i++) {
        const token = sorted[i];
        if (!token.startsWith(needle)) break;
        const list = postings.get(token)!;
        for (let k = 0; k < list.n; k++) {
          const slot = list.slots[k];
          if (!this.bySlot[slot]) continue;
          let tf = exact.get(slot);
          if (!tf) exact.set(slot, (tf = new Uint16Array(F)));
          const packed = list.tfs[k];
          for (let f = 0; f < F; f++) tf[f] += (packed >>> (8 * f)) & 0xff;
        }
      }
    } else {
      // Cum nhieu chu: chu dau phai la mot tu tron ven; dem lai cum tren van ban cua tung ung vien.
      const first = postings.get(words[0]);
      const phrase = whole ? ` ${needle} ` : ` ${needle}`;
      for (let k = 0; first && k < first.n; k++) {
        const doc = this.bySlot[first.slots[k]];
        if (!doc) continue;
        const fields = accented ? doc.low : doc.asc;
        const tf = new Uint16Array(F);
        let any = false;
        for (let f = 0; f < F; f++) {
          tf[f] = countOccurrences(fields[f], phrase);
          any ||= tf[f] > 0;
        }
        if (any) exact.set(doc.slot, tf);
      }
    }
    return exact;
  }

  /** San pham co tu gan dung mot hai chu: chi tu khong dau, mot chu, tu 4 ky tu (ca khop dung). */
  private fuzzySlots(term: string): Set<number> {
    const out = new Set<number>();
    if (hasAccent(term)) return out;
    const needle = normAsc(term);
    if (needle.length < 4 || needle.includes(' ')) return out;
    const limit = needle.length >= 7 ? 2 : 1;
    for (const token of this.sorted(false)) {
      if (token.length < 3 || Math.abs(token.length - needle.length) > limit) continue;
      if (levenshtein(needle, token) > limit) continue;
      const list = this.asc.get(token)!;
      for (let k = 0; k < list.n; k++) if (this.bySlot[list.slots[k]]) out.add(list.slots[k]);
    }
    return out;
  }

  private sorted(accented: boolean): string[] {
    if (accented) return (this.sortedLow ??= [...this.low.keys()].sort());
    return (this.sortedAsc ??= [...this.asc.keys()].sort());
  }

  private add(input: IndexDoc, hash: string): void {
    const slot = this.bySlot.length;
    const doc: Doc = { id: input.id, slot, hash, low: [], asc: [], len: new Uint16Array(F) };
    const counts = { low: new Map<string, number[]>(), asc: new Map<string, number[]>() };
    FIELDS.forEach((field, f) => {
      const low = normLow(input.fields[field]);
      const asc = normAsc(input.fields[field]);
      doc.low.push(pad(low));
      doc.asc.push(pad(asc));
      const lowTokens = low ? low.split(' ') : [];
      doc.len[f] = Math.min(lowTokens.length, 0xffff);
      this.lenSum[f] += doc.len[f];
      for (const [tokens, map] of [
        [lowTokens, counts.low],
        [asc ? asc.split(' ') : [], counts.asc],
      ] as const) {
        for (const token of tokens) {
          let tf = map.get(token);
          if (!tf) map.set(token, (tf = new Array<number>(F).fill(0)));
          tf[f]++;
        }
      }
    });
    for (const [map, postings, which] of [
      [counts.low, this.low, 'low'],
      [counts.asc, this.asc, 'asc'],
    ] as const) {
      for (const [token, tf] of map) {
        let list = postings.get(token);
        if (!list) {
          postings.set(token, (list = new Postings()));
          if (which === 'low') this.sortedLow = null;
          else this.sortedAsc = null;
        }
        let packed = 0;
        for (let f = 0; f < F; f++) packed |= Math.min(tf[f], MAX_TF) << (8 * f);
        list.push(slot, packed >>> 0);
      }
    }
    this.bySlot.push(doc);
    this.docs.set(doc.id, doc);
  }

  private drop(doc: Doc): void {
    this.bySlot[doc.slot] = null;
    this.docs.delete(doc.id);
    for (let f = 0; f < F; f++) this.lenSum[f] -= doc.len[f];
    this.dead++;
    if (this.dead > 256 && this.dead > this.docs.size / 4) this.compact();
  }

  /** Bo muc cua san pham da go khoi postings, danh so slot lai tu dau. */
  private compact(): void {
    const renumber = new Int32Array(this.bySlot.length).fill(-1);
    const live: Doc[] = [];
    for (const doc of this.bySlot) {
      if (!doc) continue;
      renumber[doc.slot] = live.length;
      doc.slot = live.length;
      live.push(doc);
    }
    for (const postings of [this.low, this.asc]) {
      for (const [token, list] of postings) {
        let n = 0;
        for (let k = 0; k < list.n; k++) {
          const slot = renumber[list.slots[k]];
          if (slot < 0) continue;
          list.slots[n] = slot;
          list.tfs[n] = list.tfs[k];
          n++;
        }
        list.n = n;
        if (!n) postings.delete(token);
      }
    }
    this.bySlot = live;
    this.dead = 0;
    this.sortedLow = null;
    this.sortedAsc = null;
  }
}
