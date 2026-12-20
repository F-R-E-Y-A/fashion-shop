import 'reflect-metadata';

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import {
  averageScores,
  EVAL_K,
  isNegative,
  type Labels,
  percentile,
  type QueryScore,
  scoreQuery,
} from '../../src/modules/products/search/eval/scoring.js';

/**
 * Danh gia tim kiem v2 (viec 100): bo ~80 cau co nhan theo slug (bo-cau-v2.json), ba che do
 * luat / ngu nghia / lai, in Recall@10, MRR, nDCG@10 va p95 do tre. Chi hieu chinh tren `dev`; so
 * tren `test` chi de bao. Lenh cu `npm run search:eval` (cases.json) van giu nguyen.
 *
 *   npm run search:eval:v2 -w apps/api [-- --modes=rules,semantic,hybrid --set=all|dev|test]
 *
 * Che do ngu nghia can mo hinh (SEARCH_MODEL_DIR hoac cache transformers.js). Khong co mo hinh thi
 * dung --modes=rules: script khong tu chon noi tai mo hinh, thu muc tai do SEARCH_MODEL_DIR quyet dinh.
 */
type Mode = 'rules' | 'semantic' | 'hybrid';
interface EvalQuery {
  id: string;
  set: 'dev' | 'test';
  q: string;
  tags: string[];
  status: string;
  nhan: Labels;
}
interface CatalogView {
  products: { id: string }[];
  byId: Map<string, { slug: string }>;
}

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const modes = arg('modes', 'rules,semantic,hybrid').split(',') as Mode[];
const setArg = arg('set', 'all');
const useModel = modes.includes('semantic') || modes.includes('hybrid');
process.env.SEARCH_SEMANTIC = useModel ? 'local' : 'off';
// Danh gia chat luong khong de qua han cat ngang; do tre do rieng o duoi.
process.env.SEARCH_SEMANTIC_TIMEOUT_MS = '5000';

const { queries, duyet } = JSON.parse(
  readFileSync(new URL('./bo-cau-v2.json', import.meta.url), 'utf8'),
) as { queries: EvalQuery[]; duyet?: string };
// Ai duyet nhan ghi o truong `duyet` cua bo cau; khong co thi nhan con la nhap.
const labelNote = duyet ? 'nguoi duyet: truong duyet cua bo-cau-v2.json' : 'chua duyet';
const f3 = (x: number): string => x.toFixed(3).replace('.', ',');
const ms = (x: number): string => `${x.toFixed(1).replace('.', ',')} ms`;

interface Run {
  ranked: string[];
  total: number;
  applied: boolean;
  cold: number;
  warm: number[];
}

async function main(): Promise<void> {
  // Nap ban da bien dich (dist/): tsx khong sinh decorator metadata nen DI cua Nest se hong.
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { SemanticIndexService } =
    await import('../../dist/modules/products/search/semantic/semantic-index.service.js');
  const { ListProductsQuery } =
    await import('../../dist/modules/products/dto/list-products.query.js');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const service = app.get(CatalogSearchService, { strict: false });
  const semantic = app.get(SemanticIndexService, { strict: false });
  const listQuery = (search: string) =>
    Object.assign(new ListProductsQuery(), { log: false, search, page: 1, pageSize: EVAL_K });
  // catalog() la private; script danh gia doc de lay hang ngu nghia thuan tren ca catalog.
  const catalog = await (service as unknown as { catalog(): Promise<CatalogView> }).catalog();

  const slugs = new Set([...catalog.byId.values()].map((p) => p.slug));
  const unknown = queries.flatMap((c) => Object.keys(c.nhan).filter((s) => !slugs.has(s)));
  if (unknown.length)
    throw new Error(`Slug khong co trong catalog: ${unknown.slice(0, 5).join(', ')}`);

  let warmup = 0;
  if (useModel) {
    const started = Date.now();
    // Cau co tu tu do: cau chi gom rang buoc khong bao gio gop hang (UC-03.2/AC9).
    while ((await service.list(listQuery('áo mặc mùa lạnh'))).ranking !== 'hybrid') {
      if (Date.now() - started > 300_000) throw new Error('Mo hinh khong san sang sau 5 phut');
      await new Promise((r) => setTimeout(r, 500));
    }
    warmup = Date.now() - started;
  }

  const exec = async (
    mode: Mode,
    text: string,
  ): Promise<Pick<Run, 'ranked' | 'total' | 'applied'>> => {
    if (mode === 'semantic') {
      const scores = await semantic.scores(text, catalog.products as never);
      if (!scores) return { ranked: [], total: 0, applied: false };
      const ranked = [...scores.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, EVAL_K)
        .map(([id]) => catalog.byId.get(id)!.slug);
      return { ranked, total: scores.size, applied: true };
    }
    const r = await service.list(listQuery(text), { semantic: mode === 'hybrid' });
    return { ranked: r.items.map((i) => i.slug), total: r.total, applied: r.ranking === 'hybrid' };
  };

  const results = new Map<Mode, Map<string, Run>>();
  for (const mode of modes) {
    const byQuery = new Map<string, Run>();
    for (const c of queries) {
      const t0 = performance.now();
      const first = await exec(mode, c.q);
      const cold = performance.now() - t0;
      const warm: number[] = [];
      for (let rep = 0; rep < 2; rep++) {
        const t = performance.now();
        await exec(mode, c.q);
        warm.push(performance.now() - t);
      }
      byQuery.set(c.id, { ...first, cold, warm });
    }
    results.set(mode, byQuery);
  }
  await app.close();

  const sha = execSync('git rev-parse --short HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim()
    ? ' (cay lam viec co thay doi chua commit)'
    : '';
  const model = process.env.SEARCH_EMBED_MODEL ?? 'Xenova/multilingual-e5-small';
  const out: string[] = ['# Danh gia tim kiem v2: luat / ngu nghia / lai\n'];
  const sets = setArg === 'all' ? (['dev', 'test'] as const) : ([setArg] as ('dev' | 'test')[]);
  out.push(
    `Xuat bang \`npm run search:eval:v2 -w apps/api\` tai commit \`${sha}\`${dirty}, ngay ${new Date().toISOString().slice(0, 10)}. ${slugs.size} san pham, ${queries.length} cau trong \`bo-cau-v2.json\`, nhan status: ${[...new Set(queries.map((c) => c.status))].join(', ')} (${labelNote}). Mo hinh: ${useModel ? `${model}, nap va nhung catalog ${(warmup / 1000).toFixed(1)} s` : 'khong dung'}.\n`,
  );
  out.push(
    `Recall@${EVAL_K} = lien quan trong ${EVAL_K} dau / min(tong lien quan, ${EVAL_K}); MRR = 1/hang lien quan dau tien; nDCG@${EVAL_K} theo nhan 2/1. Trung binh tren cau co nhan; cau am tinh rieng. Che do lai = luat roi xep lai bang ngu nghia (hanh vi hien tai); ngu nghia = cosine thuan tren ca catalog, chua co nguong nen luon tra du ${EVAL_K} san pham.\n`,
  );
  for (const set of sets) {
    const cases = queries.filter((c) => c.set === set);
    const positives = cases.filter((c) => !isNegative(c.nhan));
    const negatives = cases.filter((c) => isNegative(c.nhan));
    out.push(
      `## Bo ${set} (${set === 'dev' ? 'dung de hieu chinh' : 'chi de bao, khong hieu chinh'}): ${positives.length} cau co nhan, ${negatives.length} cau am\n`,
    );
    out.push(
      '| Che do | Recall@10 | MRR | nDCG@10 | p95 lanh | p95 nong | Cau am tra 0 |\n|---|---:|---:|---:|---:|---:|---:|',
    );
    for (const mode of modes) {
      const runs = results.get(mode)!;
      const scores = positives
        .map((c) => scoreQuery(runs.get(c.id)!.ranked, c.nhan))
        .filter((s): s is QueryScore => s !== null);
      const avg = averageScores(scores);
      const cold = cases.map((c) => runs.get(c.id)!.cold);
      const warm = cases.flatMap((c) => runs.get(c.id)!.warm);
      const zero = negatives.filter((c) => runs.get(c.id)!.ranked.length === 0).length;
      out.push(
        `| ${mode} | ${f3(avg.recall)} | ${f3(avg.mrr)} | ${f3(avg.ndcg)} | ${ms(percentile(cold, 95))} | ${ms(percentile(warm, 95))} | ${zero}/${negatives.length} |`,
      );
    }
    out.push('');
    if (modes.includes('hybrid')) {
      const runs = results.get('hybrid')!;
      const applied = cases.filter((c) => runs.get(c.id)!.applied).length;
      out.push(
        `Che do lai thuc su gop ngu nghia o ${applied}/${cases.length} cau (cac cau con lai ve luat).\n`,
      );
    }
  }
  out.push('## Tung cau\n');
  out.push(
    `| Id | Cau | Nhom | So nhan | ${modes.map((m) => `${m} R/MRR/nDCG`).join(' | ')} |\n|---|---|---|---:|${modes.map(() => '---|').join('')}`,
  );
  for (const c of queries.filter((q) => sets.some((s) => s === q.set))) {
    const cells = modes.map((m) => {
      const run = results.get(m)!.get(c.id)!;
      const s = scoreQuery(run.ranked, c.nhan);
      if (s) return `${f3(s.recall)} / ${f3(s.mrr)} / ${f3(s.ndcg)}`;
      return `am: ${run.ranked.length === 0 ? 'dung (0)' : `sai (${run.total})`}`;
    });
    out.push(
      `| ${c.id} | ${c.q} | ${c.tags.join(', ')} | ${Object.keys(c.nhan).length} | ${cells.join(' | ')} |`,
    );
  }
  process.stdout.write(`${out.join('\n')}\n`);
}

main().catch((error: unknown) => {
  new Logger('search-eval-v2').error(error);
  process.exit(1);
});
