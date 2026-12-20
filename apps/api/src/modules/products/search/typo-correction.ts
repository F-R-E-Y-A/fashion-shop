import type { DictEntry } from './dictionary.js';
import { STOP_WORDS } from './dictionary.js';
import { ascii, hasAccent, lower } from './normalize-vi.js';
import { UNAVAILABLE_PHRASES } from './unavailable-items.js';
import { isVietnameseSyllable } from './vi-syllable.js';

/**
 * Sua tu go sai trong cau tim kiem (UC-03.2/BR2, ADR-230). Ham thuan, khong doc DB.
 *
 * Tu vung khong viet tay: lay tu tu dien dang dung (ten va alias danh muc, kieu dang, dip mac, mau)
 * va tu chinh catalog (ten san pham, ten danh muc). Cua hang nhap hang moi thi tu vung tu co them.
 * Mot tu chi bi sua khi no khong khop gi: khong la tu da biet, cung khong la phan dau cua tu nao
 * (khach dang go do "kho" van la "khoác", khong bi sua).
 */

/** Tu ung vien de sua thanh. `rank` 3 = tu cua tu dien, 2 = tu trong ten san pham hay ten danh muc. */
export interface LexiconWord {
  /** Ban co dau de hien cho khach ("khoác"). */
  low: string;
  asc: string;
  rank: 1 | 2 | 3;
  /** So san pham co tu nay trong ten; tu cua tu dien khong co trong ten nao thi la 0. */
  df: number;
}

export interface Lexicon {
  /** Moi phan dau cua moi tu da biet, ban co dau va ban khong dau. */
  lowPrefixes: ReadonlySet<string>;
  ascPrefixes: ReadonlySet<string>;
  /** Ung vien theo chu cai dau cua ban khong dau. */
  byInitial: ReadonlyMap<string, readonly LexiconWord[]>;
  /** Ung vien theo ban co dau, de tra nhanh loi hoi/nga. */
  byWord: ReadonlyMap<string, LexiconWord>;
}

/** Phan cua san pham ma tu vung can. */
export interface LexiconSource {
  name: string;
  catName: string;
  rootName: string;
  /** Toan bo van ban tim kiem cua san pham (ten, danh muc, mau, chat lieu, mo ta), da chuan hoa. */
  textLow: string;
}

export interface TypoOptions {
  /** Tu ngan hon so chu nay khong sua chu, chi sua dau. */
  minLength: number;
  /** Tu dai tu so chu nay nhan hai loi; ngan hon nhan mot loi. */
  twoEditsFrom: number;
  /** Tu dung `minLength` chu chi nhan loi thieu chu hoac dao chu, khong nhan thay chu. */
  shortNoSubstitute: boolean;
  /** Ung vien dai tu so chu nay duoc so them ban gop chu lap ("legging" nhu "leging"); 0 la tat. */
  collapseFrom: number;
  /** Chu khach go la am tiet tieng Viet dung chinh ta thi khong sua (tru loi hoi/nga). */
  keepSyllables: boolean;
  /** Ung vien phai cung chu cai dau. */
  sameInitial: boolean;
  /** Tu chi co trong mo ta cung lam ung vien (rank 1). */
  textCandidates: boolean;
}

/** Nguong chon bang bo do, khong doan: xem ADR-230, muc Thuc te. */
export const TYPO: TypoOptions = {
  minLength: 3,
  twoEditsFrom: 7,
  shortNoSubstitute: true,
  collapseFrom: 6,
  keepSyllables: true,
  sameInitial: true,
  textCandidates: false,
};

const split = (text: string): string[] =>
  lower(text)
    .replace(/[^\p{L}\p{N}-]+/gu, ' ')
    .split(' ')
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter(Boolean);

const collapse = (s: string): string => s.replace(/(.)\1+/gu, '$1');
const nfd = (s: string): string => s.normalize('NFD');
const letters = (s: string): string => [...s].sort().join('');

/**
 * Khoang cach sua kieu OSA: them, bot, thay mot ky tu hoac dao hai ky tu ke nhau, moi thu tinh mot
 * loi. Tra `max + 1` khi vuot `max` de khoi tinh het bang.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2] + 1);
      }
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

export function buildLexicon(
  products: readonly LexiconSource[],
  dict: readonly DictEntry[],
  options: TypoOptions = TYPO,
): Lexicon {
  const lowPrefixes = new Set<string>();
  const ascPrefixes = new Set<string>();
  const words = new Map<string, LexiconWord>();
  const know = (word: string): void => {
    for (let n = 1; n <= word.length; n++) lowPrefixes.add(word.slice(0, n));
    const asc = ascii(word);
    for (let n = 1; n <= asc.length; n++) ascPrefixes.add(asc.slice(0, n));
  };
  const offer = (word: string, rank: 1 | 2 | 3, seen: number): void => {
    know(word);
    // Tu hai chu ("áo", "nữ") van la ung vien, nhung chi de sua dau, khong de sua chu.
    if (!/^\p{L}+$/u.test(word) || word.length < 2) return;
    const have = words.get(word);
    if (have) {
      have.df += seen;
      if (rank > have.rank) have.rank = rank;
    } else {
      words.set(word, { low: word, asc: ascii(word), rank, df: seen });
    }
  };

  for (const entry of dict) {
    if (entry.dim === 'stop') entry.low.forEach(know);
    else entry.low.forEach((word) => offer(word, 3, 0));
    for (const term of entry.terms ?? []) split(term).forEach(know);
  }
  for (const p of products) {
    for (const word of new Set(split(p.name))) offer(word, 2, 1);
    for (const word of split(`${p.catName} ${p.rootName}`)) offer(word, 2, 0);
    // Mo ta, mau, chat lieu: chi de biet tu do la that, khong lam ung vien. Sua thanh mot tu chi co
    // trong mo ta ("khaoc" -> "khác") cho ket qua lac de.
    for (const word of p.textLow.split(' ')) {
      if (!word) continue;
      if (options.textCandidates) offer(word, 1, 0);
      else know(word);
    }
  }
  for (const word of STOP_WORDS) know(lower(word));
  for (const phrase of UNAVAILABLE_PHRASES) split(phrase).forEach(know);

  const byInitial = new Map<string, LexiconWord[]>();
  for (const word of words.values()) {
    const key = options.sameInitial ? word.asc[0] : '';
    const list = byInitial.get(key);
    if (list) list.push(word);
    else byInitial.set(key, [word]);
  }
  return { lowPrefixes, ascPrefixes, byInitial, byWord: words };
}

/**
 * Tu sua cho mot tu khach go, hoac null khi tu do da khop hoac khong co ung vien du gan. Khach go
 * co dau thi so ca dau (dau sai hay thieu la mot loi: "thăt" -> "thắt"), nhung khong bo han dau, vi
 * bo dau thi "cưới" thanh "cuối". Go khong dau thi so ban khong dau.
 */
export function correctWord(
  typed: string,
  lexicon: Lexicon,
  options: TypoOptions = TYPO,
): LexiconWord | null {
  const low = lower(typed);
  const asc = ascii(low);
  const accented = hasAccent(low);
  if (!/^\p{L}+$/u.test(low)) return null;
  if (accented ? lexicon.lowPrefixes.has(low) : lexicon.ascPrefixes.has(asc)) return null;
  if (options.keepSyllables && isVietnameseSyllable(low)) {
    // Tu that ma cua hang khong co thi de nguyen. Rieng lan dau hoi va dau nga ("nử" -> "nữ") la
    // loi chinh ta quen thuoc, sua khi ban doi dau co trong tu vung.
    if (!accented) return null;
    const swapped = nfd(low)
      .replace(/[\u0303\u0309]/, (m) => (m === '\u0303' ? '\u0309' : '\u0303'))
      .normalize('NFC');
    return (swapped !== low && lexicon.byWord.get(swapped)) || null;
  }
  const candidates = lexicon.byInitial.get(options.sameInitial ? asc[0] : '');
  if (!candidates) return null;

  const max = asc.length < options.minLength ? 0 : asc.length >= options.twoEditsFrom ? 2 : 1;
  const short = options.shortNoSubstitute && asc.length === options.minLength;
  const typedForm = accented ? nfd(low) : asc;
  let best: LexiconWord | null = null;
  let bestCost = Infinity;
  for (const cand of candidates) {
    const candForm = accented ? nfd(cand.low) : cand.asc;
    let cost: number;
    if (accented && cand.asc === asc) {
      // Cung chu, chi lech dau: nhan mot loi dau du tu ngan ("aó" -> "áo").
      cost = editDistance(typedForm, candForm, 1);
      if (cost > 1) continue;
    } else {
      if (max === 0 || cand.asc.length < options.minLength) continue;
      cost = editDistance(typedForm, candForm, max);
      if (cost > max && options.collapseFrom > 0 && cand.asc.length >= options.collapseFrom) {
        const flat = collapse(candForm);
        if (flat !== candForm) cost = editDistance(typedForm, flat, max);
      }
      if (cost > max) continue;
      // Tu ngan nhat: ung vien phai dai hon (khach go thieu chu) hoac la dao chu cua chinh tu do.
      if (short && cand.asc.length <= asc.length && letters(cand.asc) !== letters(asc)) continue;
    }
    const better =
      best === null ||
      cost < bestCost ||
      (cost === bestCost &&
        (cand.rank > best.rank ||
          (cand.rank === best.rank &&
            (cand.df > best.df || (cand.df === best.df && cand.asc < best.asc)))));
    if (better) {
      best = cand;
      bestCost = cost;
    }
  }
  return best;
}
