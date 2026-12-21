#!/usr/bin/env node
/**
 * Do toc do staging tu may cua nguoi do (ADR-240): thoi gian toi byte dau (TTFB) cua cac API cong
 * khai khi am va ngay sau mot quang nghi, va dung luong anh the san pham ma trang danh sach tai.
 * Chi goi GET cong khai; khong dang nhap, khong ghi gi len staging. Ket qua la bang Markdown.
 *
 *   node tools/perf/staging-latency.mjs [--api=<url>] [--web=<url>] [--pause=35] [--rounds=3]
 *
 * Mac dinh tro staging that. In kem gitSha ma /api/healthz tra ve de biet dang do ban nao.
 */
import { performance } from 'node:perf_hooks';

const arg = (name, fallback) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const API = arg('api', 'https://fashion-shop-api-rivi.onrender.com/api');
const WEB = arg('web', 'https://fashion-shop-phi-three.vercel.app');
const PAUSE = Number(arg('pause', '35'));
const ROUNDS = Number(arg('rounds', '3'));
const WARM = Number(arg('warm', '5'));

const ENDPOINTS = [
  '/healthz',
  '/home',
  '/categories',
  '/products',
  '/products?search=ao%20khoac%20nu',
  '/products?search=quan%20jean%20nam&facets=true',
  '/search/suggest?q=ao%20kh',
];

const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const ms = (x) => `${Math.round(x)} ms`;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const max = (xs) => Math.max(...xs);

/** TTFB: tu luc gui toi luc fetch tra ve header; than doc het de dong ket noi. */
async function timeGet(url, headers = {}) {
  const t0 = performance.now();
  const res = await fetch(url, { headers: { 'accept-encoding': 'br, gzip', ...headers } });
  const ttfb = performance.now() - t0;
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, ttfb, bytes: body.length, headers: res.headers };
}

async function main() {
  const health = await (await fetch(`${API}/healthz`)).json();
  const lines = [];
  const out = (s = '') => lines.push(s);
  out(`# Đo tốc độ staging`);
  out();
  out(`- Thời điểm: ${new Date().toISOString()}`);
  out(`- API: ${API} (gitSha ${health.gitSha ?? '?'}); web: ${WEB}`);
  out(`- Lệnh: \`node tools/perf/staging-latency.mjs --pause=${PAUSE} --rounds=${ROUNDS}\``);
  out();

  out(`## Khi ấm (${WARM} lượt liên tiếp mỗi API)`);
  out();
  out('| API | Trung vị TTFB | Lâu nhất | Mã | Dung lượng (đã giải nén) |');
  out('|---|---:|---:|---:|---:|');
  for (const path of ENDPOINTS) {
    const runs = [];
    for (let i = 0; i < WARM; i++) runs.push(await timeGet(API + path));
    out(
      `| \`${path}\` | ${ms(median(runs.map((r) => r.ttfb)))} | ${ms(max(runs.map((r) => r.ttfb)))} | ${runs[0].status} | ${runs[0].bytes} B |`,
    );
  }
  out();

  out(`## Ngay sau khi nghỉ ${PAUSE} giây (${ROUNDS} vòng)`);
  out();
  out('| Vòng | API | TTFB lượt đầu | TTFB lượt ngay sau |');
  out('|---:|---|---:|---:|');
  const probes = ['/products?search=ao%20polo', '/home', '/products?search=quan%20short'];
  for (let r = 0; r < ROUNDS; r++) {
    await sleep(PAUSE);
    const path = probes[r % probes.length];
    const first = await timeGet(API + path);
    const second = await timeGet(API + path);
    out(`| ${r + 1} | \`${path}\` | ${ms(first.ttfb)} | ${ms(second.ttfb)} |`);
  }
  out();

  out('## Ảnh thẻ của trang danh sách đầu tiên');
  out();
  const list = await (await fetch(`${API}/products?pageSize=20`)).json();
  const urls = list.items.map((p) => p.imageUrl).filter(Boolean);
  if (urls.length === 0) {
    out('- Không có sản phẩm nào có ảnh: bỏ qua đo ảnh.');
    console.log(lines.join('\n'));
    return;
  }
  const sizes = [];
  for (const u of urls) {
    const r = await timeGet(u);
    sizes.push({ bytes: r.bytes, ttfb: r.ttfb, type: r.headers.get('content-type') });
  }
  const total = sizes.reduce((s, x) => s + x.bytes, 0);
  out(
    `- ${urls.length} ảnh, tổng ${(total / 1024).toFixed(0)} KB, trung bình ${(total / urls.length / 1024).toFixed(1)} KB/ảnh, trung vị TTFB ${ms(median(sizes.map((s) => s.ttfb)))}.`,
  );
  out(
    `- Host: ${[...new Set(urls.map((u) => new URL(u).host))].join(', ')}; kiểu: ${[...new Set(sizes.map((s) => s.type))].join(', ')}.`,
  );
  console.log(lines.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
