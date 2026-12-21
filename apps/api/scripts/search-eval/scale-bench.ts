import 'reflect-metadata';

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { percentile } from '../../src/modules/products/search/eval/scoring.js';

/**
 * Do tai tim kiem voi catalog gia lon (ADR-242, muc A): nhan ban catalog that thanh 10 000 va
 * 50 000 san pham, do thoi gian dung chi muc, cap nhat tung phan khi 1% san pham doi, bo nho, do tre
 * mot luot tim voi 80 cau cua bo-cau-v2.json, va do tre san pham tuong tu.
 *
 *   npm run search:scale -w apps/api [-- --sizes=10000,50000 --old-dist=<duong dan dist cu> --out=<tep.md>]
 *
 * --old-dist tro toi thu muc dist/ cua mot ban truoc ADR-242 (vd. worktree khac da `npm run build`)
 * de do bo may cu (quet `includes` tren tung san pham) tren cung du lieu. Chay voi
 * NODE_OPTIONS=--expose-gc de so bo nho on dinh hon.
 */
const arg = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const sizes = (arg('sizes') ?? '10000,50000').split(',').map(Number);
const { queries } = JSON.parse(
  readFileSync(new URL('./bo-cau-v2.json', import.meta.url), 'utf8'),
) as { queries: Array<{ q: string }> };
const ms = (x: number): string => x.toFixed(1).replace('.', ',');
const mb = (x: number): string => (x / 1024 / 1024).toFixed(0);
const gc = (): void => (globalThis as { gc?: () => void }).gc?.();

/** Sinh so gia ngau nhien co dinh hat giong (mulberry32) de lan chay nao cung cung du lieu. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Row = Record<string, unknown> & {
  id: string;
  name: string;
  price: number;
  description: string | null;
};

/** Nhan ban: moi ban sao doi ten (them ma bo suu tap va mot tu lay tu san pham khac), doi gia. */
function synthesize(base: readonly Row[], n: number): Row[] {
  const random = rng(42);
  const words = [...new Set(base.flatMap((r) => r.name.split(/\s+/)))];
  return Array.from({ length: n }, (_, k) => {
    const src = base[k % base.length];
    if (k < base.length) return src;
    const extra = words[Math.floor(random() * words.length)];
    return {
      ...src,
      id: `${src.id}-s${k}`,
      name: `${src.name} ${extra} BST${k % 997}`,
      price: Math.round((src.price * (0.7 + random() * 0.6)) / 1000) * 1000,
      featured: random() < 0.02,
    };
  });
}

async function main(): Promise<void> {
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { SearchDictionaryService } =
    await import('../../dist/modules/products/search/search-dictionary.service.js');
  const engine = await import('../../dist/modules/products/search/catalog-engine.js');
  const { InvertedIndex } = await import('../../dist/modules/products/search/search-index.js');
  const { similarModel, similarProducts } =
    await import('../../dist/modules/products/search/similar.js');
  const oldDist = arg('old-dist');
  const oldEngine = oldDist
    ? ((await import(
        resolve(oldDist, 'modules/products/search/catalog-engine.js')
      )) as typeof engine)
    : null;

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const service = app.get(CatalogSearchService, { strict: false });
  const dict = await app.get(SearchDictionaryService, { strict: false }).get();
  const catalog = await (
    service as unknown as { catalog(): Promise<{ products: Row[] }> }
  ).catalog();
  await app.close();
  // Bo cac truong da chuan hoa: prepareProducts dung lai tu CatalogRow.
  const base = catalog.products.map((p) => {
    const { i, families, nameLow, nameAsc, textLow, textAsc, words, ...row } = p as Row &
      Record<string, unknown>;
    void [i, families, nameLow, nameAsc, textLow, textAsc, words];
    return row as Row;
  });

  const out: string[] = [
    '# Do tai tim kiem voi catalog gia (ADR-242)\n',
    `Xuat bang \`npm run search:scale -w apps/api\` tai commit \`${execSync('git rev-parse --short HEAD').toString().trim()}\`, ngay ${new Date().toISOString().slice(0, 10)}, ${process.version}, may ${execSync('uname -m').toString().trim()}. Catalog that ${base.length} san pham, nhan ban co dinh hat giong. Tim: ${queries.length} cau, moi cau 1 lan lanh + 3 lan nong, do tre tinh tren lan nong; chi muc dung san ngoai lan do. Bo may cu: ${oldEngine ? `\`${oldDist}\`` : 'khong do'}.\n`,
    '| San pham | Chuan bi | Dung chi muc | Cap nhat 1% | Bo nho chi muc | Tu, postings | Tim p50 / p95 (moi) | Tim + facet (moi) | Tim, luon co facet (cu) | Tuong tu p95 |',
    '|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const n of [base.length, ...sizes]) {
    const rows = synthesize(base, n);
    gc();
    let t = performance.now();
    const products = engine.prepareProducts(rows as never);
    const prepareMs = performance.now() - t;
    const lexicon = engine.lexiconFor(products, dict);

    gc();
    const heap0 = process.memoryUsage().heapUsed;
    t = performance.now();
    const index = new InvertedIndex();
    index.sync(products.map(engine.indexDocOf));
    const buildMs = performance.now() - t;
    gc();
    const indexBytes = process.memoryUsage().heapUsed - heap0;
    const stats = index.stats();

    // 1% san pham doi ten: chi danh lai cac san pham do.
    const changed = products.map((p, k) =>
      k % 100 === 7
        ? {
            ...engine.indexDocOf(p),
            fields: { ...engine.indexDocOf(p).fields, name: `${p.name} mới` },
          }
        : engine.indexDocOf(p),
    );
    t = performance.now();
    const synced = index.sync(changed);
    const syncMs = performance.now() - t;
    index.sync(products.map(engine.indexDocOf));

    const time = (run: (q: string) => void): number[] => {
      const warm: number[] = [];
      for (const { q } of queries) {
        run(q);
        for (let rep = 0; rep < 3; rep++) {
          const s = performance.now();
          run(q);
          warm.push(performance.now() - s);
        }
      }
      return warm;
    };
    const fresh = time((q) => engine.search(products, { q }, dict, null, lexicon, { index }));
    // Bo may cu luon dem facet; ban moi chi dem khi doc `facets` (trang co bo loc) nen do ca hai.
    const withFacets = time((q) => {
      void engine.search(products, { q }, dict, null, lexicon, { index }).facets;
    });
    let old = '—';
    if (oldEngine) {
      const oldProducts = oldEngine.prepareProducts(rows as never);
      const oldLexicon = oldEngine.lexiconFor(oldProducts, dict);
      const warm = time((q) => oldEngine.search(oldProducts, { q }, dict, null, oldLexicon));
      old = `${ms(percentile(warm, 50))} / ${ms(percentile(warm, 95))} ms`;
    }
    similarModel(products);
    const similar: number[] = [];
    for (let k = 0; k < 200; k++) {
      const s = performance.now();
      similarProducts(products, products[(k * 7919) % products.length].id, 4);
      similar.push(performance.now() - s);
    }
    out.push(
      `| ${n.toLocaleString('vi-VN')} | ${ms(prepareMs)} ms | ${ms(buildMs)} ms | ${ms(syncMs)} ms (sua ${synced.updated}) | ${mb(indexBytes)} MB | ${stats.tokens.toLocaleString('vi-VN')}, ${stats.postings.toLocaleString('vi-VN')} | ${ms(percentile(fresh, 50))} / ${ms(percentile(fresh, 95))} ms | ${ms(percentile(withFacets, 50))} / ${ms(percentile(withFacets, 95))} ms | ${old} | ${ms(percentile(similar, 95))} ms |`,
    );
    process.stderr.write(`xong ${n}\n`);
  }
  const text = out.join('\n');
  const file = arg('out');
  if (file) writeFileSync(file, `${text}\n`);
  process.stdout.write(`${text}\n`);
}

void main();
