import 'reflect-metadata';

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { NestFactory } from '@nestjs/core';

import type { DictEntry } from '../../src/modules/products/search/dictionary.js';
import { ascii, hasAccent, lower } from '../../src/modules/products/search/normalize-vi.js';
import {
  buildLexicon,
  correctWord,
  editDistance,
  type LexiconSource,
  type LexiconWord,
  TYPO,
  type TypoOptions,
} from '../../src/modules/products/search/typo-correction.js';

/**
 * Do bo sua go sai (ADR-230) de chon nguong, khong doan. Hai phia:
 * - duong tinh: go sai tong hop tren tu vung cua chinh catalog (thieu chu, dao chu, thay phim ke,
 *   thua chu; hai loi tren tu dai; thieu dau, dau lech cho). Dung = sua ve dung tu goc.
 * - am tinh: tu that ma tu vung khong co. Bi sua = sua nham. Mac dinh lay tu trong cac bo cau cua
 *   kho; --words=<tep> them mot danh sach tu ngoai kho (moi dong mot cum tu).
 * Loi tong hop khong phai loi cua khach that: so nay de so cac cau hinh voi nhau, khong phai do
 * chinh xac tren cau khach go.
 *
 *   npm run search:eval:typo -w apps/api [-- --words=/duong/dan/tu-ngoai.txt]
 */
const KEYS: Record<string, string> = {
  q: 'wa',
  w: 'qes',
  e: 'wrd',
  r: 'etf',
  t: 'ryg',
  y: 'tuh',
  u: 'yij',
  i: 'uok',
  o: 'ipl',
  p: 'o',
  a: 'qsz',
  s: 'adwx',
  d: 'sfec',
  f: 'dgrv',
  g: 'fhtb',
  h: 'gjyn',
  j: 'hkum',
  k: 'jli',
  l: 'ko',
  z: 'ax',
  x: 'zsc',
  c: 'xdv',
  v: 'cfb',
  b: 'vgn',
  n: 'bhm',
  m: 'nj',
};

interface Typo {
  typed: string;
  first: boolean;
}

/** Moi loi mot ky tu tren tu khong dau; `first` danh dau loi roi vao chu cai dau. */
function oneEdit(word: string): Typo[] {
  const out: Typo[] = [];
  for (let i = 0; i < word.length; i++) {
    const first = i === 0;
    out.push({ typed: word.slice(0, i) + word.slice(i + 1), first });
    if (i + 1 < word.length && word[i] !== word[i + 1]) {
      out.push({ typed: word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2), first });
    }
    for (const key of KEYS[word[i]] ?? '') {
      out.push({ typed: word.slice(0, i) + key + word.slice(i + 1), first });
    }
    out.push({ typed: word.slice(0, i + 1) + word[i] + word.slice(i + 1), first: false });
  }
  return out.filter((t) => t.typed !== word && t.typed.length >= 2);
}

/** Bo mot dau, hoac day dau sang chu ke ben ("thắt" -> "thăt", "áo" -> "aó"). */
function accentSlips(word: string): string[] {
  const d = word.normalize('NFD');
  const out: string[] = [];
  for (let i = 0; i < d.length; i++) {
    if (!/\p{M}/u.test(d[i])) continue;
    out.push((d.slice(0, i) + d.slice(i + 1)).normalize('NFC'));
    if (i + 1 < d.length && !/\p{M}/u.test(d[i + 1])) {
      out.push((d.slice(0, i) + d[i + 1] + d[i] + d.slice(i + 2)).normalize('NFC'));
    }
  }
  return out.filter((typed) => typed !== word && hasAccent(typed));
}

class Tally {
  n = 0;
  right = 0;
  wrong = 0;
  add(fixed: LexiconWord | null, source: LexiconWord): void {
    this.n++;
    if (fixed?.low === source.low || (fixed && fixed.asc === source.asc)) this.right++;
    else if (fixed) this.wrong++;
  }
  cell(): string {
    const pct = (x: number): string => (this.n ? ((100 * x) / this.n).toFixed(1) : '-');
    return `${pct(this.right)} / ${pct(this.wrong)} (${this.n})`;
  }
}

const GRID: Array<[string, TypoOptions]> = [
  ['A. khong luat am tiet, khong gop chu lap', { ...TYPO, keepSyllables: false, collapseFrom: 0 }],
  ['B. A + luat am tiet', { ...TYPO, collapseFrom: 0 }],
  ['**C. B + gop chu lap tu 6 chu (dang dung)**', { ...TYPO }],
  ['D. C nhung tu 3 chu cho thay chu', { ...TYPO, shortNoSubstitute: false }],
  ['E. C nhung toi thieu 4 chu', { ...TYPO, minLength: 4 }],
  ['F. C nhung hai loi tu 6 chu', { ...TYPO, twoEditsFrom: 6 }],
  ['G. C nhung hai loi tu 8 chu', { ...TYPO, twoEditsFrom: 8 }],
  ['H. C nhung khong bat cung chu dau', { ...TYPO, sameInitial: false }],
  ['I. C nhung tu trong mo ta cung la ung vien', { ...TYPO, textCandidates: true }],
];

const wordsOf = (text: string): string[] =>
  lower(text)
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 2 && w.length <= 12);

async function main(): Promise<void> {
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { SearchDictionaryService } =
    await import('../../dist/modules/products/search/search-dictionary.service.js');
  process.env.SEARCH_SEMANTIC = 'off';
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const service = app.get(CatalogSearchService, { strict: false });
  const catalog = await (
    service as unknown as { catalog(): Promise<{ products: LexiconSource[] }> }
  ).catalog();
  const dict: readonly DictEntry[] = await app
    .get(SearchDictionaryService, { strict: false })
    .get();
  await app.close();

  const here = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');
  const queries = [
    ...(JSON.parse(here('./bo-cau-v2.json')) as { queries: Array<{ q: string }> }).queries,
    ...(JSON.parse(here('./cases.json')) as { cases: Array<{ q: string }> }).cases,
    ...(
      JSON.parse(here('../../src/modules/products/search/golden-queries.json')) as {
        cases: Array<{ q: string }>;
      }
    ).cases,
  ].map((c) => c.q);
  const inRepo = new Set(queries.flatMap(wordsOf));
  const wordsFile = process.argv.find((a) => a.startsWith('--words='))?.slice(8);
  const outside = new Set(wordsFile ? wordsOf(readFileSync(wordsFile, 'utf8')) : []);

  const rows: string[] = [];
  let sources = 0;
  let mistaken: string[] = [];
  for (const [name, options] of GRID) {
    const lexicon = buildLexicon(catalog.products, dict, options);
    const fix = (typed: string): LexiconWord | null => correctWord(typed, lexicon, options);
    const known = (typed: string): boolean =>
      hasAccent(typed) ? lexicon.lowPrefixes.has(typed) : lexicon.ascPrefixes.has(ascii(typed));
    const tally = {
      one: new Tally(),
      short: new Tally(),
      first: new Tally(),
      two7: new Tally(),
      accent: new Tally(),
    };
    const candidates = [...lexicon.byInitial.values()].flat().filter((w) => w.asc.length >= 3);
    sources = candidates.length;
    for (const word of candidates) {
      const edits = oneEdit(word.asc).filter((t) => !known(t.typed));
      for (const t of edits) {
        if (t.first) tally.first.add(fix(t.typed), word);
        else (t.typed.length <= 3 ? tally.short : tally.one).add(fix(t.typed), word);
      }
      if (word.asc.length === 7) {
        // Hai loi: lay mau co dinh, moi loi thu 5 cua lop mot ghep voi moi loi thu 3 cua lop hai.
        const inner = oneEdit(word.asc).filter((t) => !t.first);
        for (let i = 0; i < inner.length; i += 5) {
          const second = oneEdit(inner[i].typed).filter((t) => !t.first);
          for (let j = 1; j < second.length; j += 3) {
            const typed = second[j].typed;
            if (known(typed) || editDistance(typed, word.asc, 2) !== 2) continue;
            tally.two7.add(fix(typed), word);
          }
        }
      }
      if (hasAccent(word.low)) {
        for (const typed of accentSlips(word.low)) {
          if (!known(typed)) tally.accent.add(fix(typed), word);
        }
      }
    }
    const falseFix = (words: Set<string>): string => {
      const unknown = [...words].filter((w) => !known(w));
      if (!unknown.length) return '-';
      const fixed = unknown.filter((w) => fix(w)).length;
      return `${((100 * fixed) / unknown.length).toFixed(1)} (${fixed}/${unknown.length})`;
    };
    if (options === GRID[2][1]) {
      mistaken = [...inRepo].flatMap((w) => {
        const to = known(w) ? null : fix(w);
        return to ? [`${w} > ${to.low}`] : [];
      });
    }
    rows.push(
      `| ${name} | ${tally.one.cell()} | ${tally.short.cell()} | ${tally.first.cell()} | ${tally.two7.cell()} | ${tally.accent.cell()} | ${falseFix(inRepo)} | ${falseFix(outside)} |`,
    );
  }

  const commit = execSync('git rev-parse --short HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim()
    ? ' (cay lam viec co thay doi)'
    : '';
  process.stdout.write(
    [
      `# Do bo sua go sai · commit ${commit}${dirty} · ${new Date().toISOString().slice(0, 10)}`,
      '',
      `Tu nguon: ${sources} tu (tu dien va ten san pham, tu 3 chu). Tu that ngoai tu vung: ${inRepo.size} tu trong cac bo cau cua kho${wordsFile ? `, ${outside.size} tu tu ${wordsFile}` : ''}.`,
      'O loi tong hop ghi "% sua dung / % sua thanh tu khac (so mau)"; phan con lai la khong sua. O tu that ghi % bi sua nham.',
      '',
      '| Cau hinh | Mot loi, tu 4 chu | Mot loi, tu toi 3 chu | Loi o chu dau | Hai loi, tu 7 chu | Loi dau | Tu that trong bo cau | Tu that ngoai kho |',
      '|---|---:|---:|---:|---:|---:|---:|---:|',
      ...rows,
      '',
      `Tu that trong bo cau bi sua o cau hinh dang dung: ${mistaken.join(', ') || 'khong co'}.`,
      '',
    ].join('\n'),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
