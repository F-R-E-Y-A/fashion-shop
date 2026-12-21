#!/usr/bin/env node
/**
 * Chay Lighthouse (gia lap di dong mac dinh: may tam trung, mang 4G cham) len cac trang staging va in
 * bang LCP, CLS, TBT, FCP, diem hieu nang, kem trung vi cua cac lan chay (ADR-241). Can Chrome tren
 * may; Lighthouse lay qua npx dung phien ban ghi duoi day.
 *
 *   node tools/perf/lighthouse-staging.mjs [--web=<url>] [--runs=3] [--pages=/,/tim-kiem?q=...]
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const LIGHTHOUSE = 'lighthouse@13.9.1';
const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const WEB = arg('web', 'https://fashion-shop-phi-three.vercel.app');
const RUNS = Number(arg('runs', '3'));
const PAGES = arg(
  'pages',
  '/,/tim-kiem?q=ao%20khoac%20nu,/san-pham/polo-nu-melange-kieu-co-ban-tay-ngan-ff1669',
).split(',');

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const dir = mkdtempSync(join(tmpdir(), 'lh-'));

function run(url, i) {
  const out = join(dir, `r${i}.json`);
  execFileSync(
    'npx',
    [
      '--yes',
      LIGHTHOUSE,
      url,
      '--only-categories=performance',
      '--output=json',
      `--output-path=${out}`,
      '--quiet',
      '--chrome-flags=--headless=new',
    ],
    // Windows: npx la npx.cmd, Node chi chay tep .cmd qua shell.
    { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' },
  );
  const r = JSON.parse(readFileSync(out, 'utf8'));
  const a = r.audits;
  return {
    score: Math.round(r.categories.performance.score * 100),
    lcp: a['largest-contentful-paint'].numericValue,
    fcp: a['first-contentful-paint'].numericValue,
    tbt: a['total-blocking-time'].numericValue,
    cls: a['cumulative-layout-shift'].numericValue,
    bytes: a['total-byte-weight'].numericValue,
    lcpEl:
      a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.snippet ?? '',
  };
}

const lines = [
  '# Lighthouse trên staging (giả lập di động)',
  '',
  `- Thời điểm: ${new Date().toISOString()}; ${LIGHTHOUSE}; ${RUNS} lần mỗi trang, lấy trung vị.`,
  `- Lệnh: \`node tools/perf/lighthouse-staging.mjs --runs=${RUNS}\``,
  '',
  '| Trang | Điểm | LCP | FCP | TBT | CLS | Tổng tải | Các lần LCP |',
  '|---|---:|---:|---:|---:|---:|---:|---|',
];
const lcpEls = [];
try {
  for (const page of PAGES) {
    const rs = [];
    for (let i = 0; i < RUNS; i++) rs.push(run(WEB + page, i));
    const s = (k) => median(rs.map((r) => r[k]));
    lines.push(
      `| \`${page}\` | ${s('score')} | ${(s('lcp') / 1000).toFixed(2)} s | ${(s('fcp') / 1000).toFixed(2)} s | ${Math.round(s('tbt'))} ms | ${s('cls').toFixed(3)} | ${(s('bytes') / 1024).toFixed(0)} KB | ${rs.map((r) => (r.lcp / 1000).toFixed(2)).join(' / ')} |`,
    );
    lcpEls.push(`- \`${page}\`: ${rs[0].lcpEl.replace(/\s+/g, ' ').slice(0, 160)}`);
  }
} finally {
  // Lighthouse loi giua chung van don thu muc tam lh-*.
  rmSync(dir, { recursive: true, force: true });
}
lines.push('', 'Phần tử LCP (lần đầu):', ...lcpEls);
console.log(lines.join('\n'));
