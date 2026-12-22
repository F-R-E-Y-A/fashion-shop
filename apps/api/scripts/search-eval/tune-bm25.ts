import 'reflect-metadata';

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

import {
  averageScores,
  EVAL_K,
  isNegative,
  type Labels,
  type QueryScore,
  scoreQuery,
} from '../../src/modules/products/search/eval/scoring.js';

/**
 * Hoc tham so BM25F (ADR-245) bang leo toa do (coordinate ascent, Metzler va Croft 2007): lan luot
 * thu tung tham so tren mot luoi gia tri, giu gia tri cho nDCG@10 trung binh cao nhat tren bo DEV,
 * lap toi khi mot vong khong doi gi. Chi doi khi nDCG@10 tang it nhat --min-gain (mac dinh 0,001):
 * 50 cau dev it, muc tang nho hon la nhieu, giu gia tri mac dinh thi de giai thich hon. Bo TEST chi de
 * bao, khong dung de chon.
 *
 *   npm run search:tune -w apps/api [-- --out=<tep.md> --min-gain=0.001]
 *
 * Chay tren catalog cua DB trong DATABASE_URL (giong search:eval:v2). In bang tham so va so do
 * Recall@10 / MRR / nDCG@10 cua ba cach: diem co dinh cu (ghi tay tu ADR-230), BM25F mac dinh,
 * BM25F da hoc. Ket qua dan vao BM25F_PARAMS (bm25f.ts) bang tay, kem lenh va commit.
 */
interface EvalQuery {
  id: string;
  set: 'dev' | 'test';
  q: string;
  nhan: Labels;
}
const arg = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

const { queries } = JSON.parse(
  readFileSync(new URL('./bo-cau-v2.json', import.meta.url), 'utf8'),
) as { queries: EvalQuery[] };
const f3 = (x: number): string => x.toFixed(3).replace('.', ',');
const minGain = Number(arg('min-gain') ?? '0.001');

type Params = import('../../src/modules/products/search/bm25f.js').Bm25fParams;
type Path =
  | 'k1'
  | 'typo'
  | 'occasionTag'
  | 'occasionScale'
  | 'featuredBonus'
  | `${'weight' | 'b'}.${'name' | 'category' | 'attrs' | 'description'}`;

const GRID: Array<[Path, number[]]> = [
  ['k1', [0.3, 0.6, 0.9, 1.2, 1.6, 2, 3]],
  ['weight.name', [1, 2, 3, 5, 8, 12]],
  ['weight.category', [0.5, 1, 2, 3, 5]],
  ['weight.attrs', [0.25, 0.5, 1, 2, 3]],
  ['b.name', [0, 0.25, 0.5, 0.75, 1]],
  ['b.category', [0, 0.5, 1]],
  ['b.attrs', [0, 0.5, 1]],
  ['b.description', [0, 0.25, 0.5, 0.75, 1]],
  ['typo', [0.1, 0.25, 0.5, 1]],
  ['occasionTag', [0.5, 1, 2, 4]],
  ['occasionScale', [0.25, 0.5, 0.75, 1]],
  ['featuredBonus', [0, 0.05, 0.1, 0.2, 0.4]],
];

function get(p: Params, path: Path): number {
  const [head, field] = path.split('.') as [keyof Params, string | undefined];
  return field ? (p[head] as Record<string, number>)[field] : (p[head] as number);
}
function set(p: Params, path: Path, value: number): Params {
  const next = structuredClone(p) as Params & Record<string, unknown>;
  const [head, field] = path.split('.');
  if (field) (next[head] as Record<string, number>)[field] = value;
  else next[head] = value;
  return next;
}

async function main(): Promise<void> {
  // Ban da bien dich (dist/): tsx khong sinh decorator metadata nen DI cua Nest se hong.
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { SearchDictionaryService } =
    await import('../../dist/modules/products/search/search-dictionary.service.js');
  const engine = await import('../../dist/modules/products/search/catalog-engine.js');
  const { BM25F_DEFAULTS } = await import('../../dist/modules/products/search/bm25f.js');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const service = app.get(CatalogSearchService, { strict: false });
  const dictionary = app.get(SearchDictionaryService, { strict: false });
  // catalog() la private; script doc de chay engine thang, khong qua tang HTTP.
  const catalog = await (
    service as unknown as {
      catalog(): Promise<{
        products: Parameters<typeof engine.search>[0];
        byId: Map<string, { slug: string }>;
        index: NonNullable<Parameters<typeof engine.search>[5]>['index'];
      }>;
    }
  ).catalog();
  const dict = await dictionary.get();
  const lexicon = engine.lexiconFor(catalog.products, dict);

  const evaluate = (params: Params, set: 'dev' | 'test') => {
    const scores = queries
      .filter((c) => c.set === set && !isNegative(c.nhan))
      .map((c) => {
        const r = engine.search(catalog.products, { q: c.q }, dict, null, lexicon, {
          index: catalog.index,
          params,
        });
        const ranked = r.items.slice(0, EVAL_K).map((p) => catalog.byId.get(p.id)!.slug);
        return scoreQuery(ranked, c.nhan);
      })
      .filter((s): s is QueryScore => s !== null);
    return averageScores(scores);
  };

  const started = Date.now();
  let best = BM25F_DEFAULTS as Params;
  let bestScore = evaluate(best, 'dev').ndcg;
  const trace: string[] = [];
  for (let round = 1; round <= 5; round++) {
    let changed = false;
    for (const [path, grid] of GRID) {
      for (const value of grid) {
        if (value === get(best, path)) continue;
        const candidate = set(best, path, value);
        const score = evaluate(candidate, 'dev').ndcg;
        if (score >= bestScore + minGain) {
          trace.push(
            `vong ${round}: ${path} ${get(best, path)} -> ${value}, nDCG@10 dev ${bestScore.toFixed(4)} -> ${score.toFixed(4)}`,
          );
          best = candidate;
          bestScore = score;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(0);

  const sha = execSync('git rev-parse --short HEAD').toString().trim();
  const dirty = execSync('git status --porcelain').toString().trim()
    ? ' (cay lam viec co thay doi chua commit)'
    : '';
  const out: string[] = [
    '# Hoc tham so BM25F (ADR-245)\n',
    `Xuat bang \`npm run search:tune -w apps/api\` tai commit \`${sha}\`${dirty}, ngay ${new Date().toISOString().slice(0, 10)}. ${catalog.products.length} san pham, bo cau \`bo-cau-v2.json\`, chon tren DEV theo nDCG@${EVAL_K}, chi doi khi tang tu ${minGain}, leo toa do ${seconds} s.\n`,
    '## Tham so\n',
    '| Tham so | Mac dinh | Da hoc |\n|---|---:|---:|',
    ...GRID.map(([path]) => `| ${path} | ${get(BM25F_DEFAULTS, path)} | ${get(best, path)} |`),
    '',
    '## Ket qua\n',
    '| Cach | Bo | Recall@10 | MRR | nDCG@10 |\n|---|---|---:|---:|---:|',
  ];
  for (const [label, params] of [
    ['BM25F mac dinh', BM25F_DEFAULTS as Params],
    ['BM25F da hoc', best],
  ] as const) {
    for (const s of ['dev', 'test'] as const) {
      const avg = evaluate(params, s);
      out.push(`| ${label} | ${s} | ${f3(avg.recall)} | ${f3(avg.mrr)} | ${f3(avg.ndcg)} |`);
    }
  }
  out.push(
    '',
    '## Cac buoc doi\n',
    ...(trace.length
      ? trace.map((t) => `- ${t}`)
      : ['- Khong buoc nao tang du nguong: giu mac dinh.']),
    '',
  );
  // Do nhay: doi tung tham so tren luoi, giu cac tham so khac o bo da hoc.
  out.push(
    '## Do nhay quanh bo da hoc (nDCG@10 dev)\n',
    '| Tham so | Thap nhat | Cao nhat | Gia tri cho cao nhat |\n|---|---:|---:|---|',
  );
  for (const [path, grid] of GRID) {
    const scores = grid.map((v) => ({ v, s: evaluate(set(best, path, v), 'dev').ndcg }));
    const top = Math.max(...scores.map((x) => x.s));
    out.push(
      `| ${path} | ${Math.min(...scores.map((x) => x.s)).toFixed(4)} | ${top.toFixed(4)} | ${scores
        .filter((x) => x.s === top)
        .map((x) => x.v)
        .join(', ')} |`,
    );
  }
  out.push('');
  out.push(
    'Tham so da hoc (dan vao BM25F_PARAMS):\n',
    '```json',
    JSON.stringify(best, null, 2),
    '```',
  );
  await app.close();
  const text = out.join('\n');
  const file = arg('out');
  if (file) writeFileSync(file, `${text}\n`);
  process.stdout.write(`${text}\n`);
}

void main();
