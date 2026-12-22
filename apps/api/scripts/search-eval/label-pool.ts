import 'reflect-metadata';

import { readFileSync, writeFileSync } from 'node:fs';

import { NestFactory } from '@nestjs/core';

/**
 * Dung trang danh nhan cho nguoi duyet bo cau test (viec tim kiem bac 1). Ung vien cua moi cau la
 * hop (pooling kieu TREC) cua: top-K cua bo may luat hien tai, top-K cua mot BM25 toi gian tinh ngay
 * trong script, va nhan AI cu khi cau co it nhan. San pham ngoai hop giu nhan AI (chi anh huong mau
 * so cua Recall@10, von bi chan o 10). Bo may moi xep ra san pham chua cham thi bo sung vong 2.
 *
 *   npm run build -w apps/api && npx tsx apps/api/scripts/search-eval/label-pool.ts \
 *     -- --set=test --k=15 --out=<tep.html>
 */
interface EvalQuery {
  id: string;
  set: 'dev' | 'test';
  q: string;
  tags: string[];
  status: string;
  nhan: Record<string, number>;
}
interface Row {
  slug: string;
  name: string;
  category: string;
  audience: string | null;
  price: string;
  image: string | null;
  colors: string | null;
  description: string | null;
  material: string | null;
}

const arg = (name: string, fallback: string): string =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const setArg = arg('set', 'test');
const K = Number(arg('k', '15'));
const AI_ALL_MAX = Number(arg('ai-all-max', '25'));
const out = arg('out', '');
if (!out) throw new Error('Thieu --out=<tep.html>');
process.env.SEARCH_SEMANTIC = 'off';

const bo = JSON.parse(readFileSync(new URL('./bo-cau-v2.json', import.meta.url), 'utf8')) as {
  queries: EvalQuery[];
  duyet?: string;
  _doc?: string;
};
const queries = bo.queries.filter((q) => setArg === 'all' || q.set === setArg);

const fold = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const tokens = (s: string): string[] => fold(s).match(/[a-z0-9]+/g) ?? [];

/** BM25 toi gian (k1 = 1,2, b = 0,75), ten nhan ba lan: chi de lay ung vien, khong phai bo may that. */
function bm25Top(rows: Row[], q: string, k: number): string[] {
  const docs = rows.map((r) =>
    tokens(
      [
        r.name,
        r.name,
        r.name,
        r.category,
        r.colors ?? '',
        r.material ?? '',
        r.description ?? '',
      ].join(' '),
    ),
  );
  const avg = docs.reduce((s, d) => s + d.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const qt = [...new Set(tokens(q))];
  const N = docs.length;
  const scored = docs.map((d, i) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let s = 0;
    for (const t of qt) {
      const f = tf.get(t);
      if (!f) continue;
      const n = df.get(t)!;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * d.length) / avg));
    }
    return { slug: rows[i].slug, s };
  });
  return scored
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .map((x) => x.slug);
}

async function main(): Promise<void> {
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { ListProductsQuery } =
    await import('../../dist/modules/products/dto/list-products.query.js');
  const { PrismaService } = await import('../../dist/infra/prisma/prisma.service.js');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const service = app.get(CatalogSearchService, { strict: false });
  const prisma = app.get(PrismaService, { strict: false });

  const rows = (await prisma.$queryRawUnsafe(`
    SELECT p.slug, p.name, c.name AS category, p.audience, p.price_from::text AS price,
           p.description, p.material,
           (SELECT i.url FROM product_images i WHERE i.product_id = p.id
             ORDER BY (i.kind = 'MODEL') DESC, i.sort_order LIMIT 1) AS image,
           (SELECT string_agg(DISTINCT co.name, ', ') FROM product_variants v
              JOIN colors co ON co.id = v.color_id
             WHERE v.product_id = p.id AND v.is_active) AS colors
      FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.is_active AND NOT p.admin_disabled`)) as Row[];
  const bySlug = new Map(rows.map((r) => [r.slug, r]));

  const listQuery = (search: string) =>
    Object.assign(new ListProductsQuery(), { log: false, search, page: 1, pageSize: K });

  const data = [];
  for (const q of queries) {
    const res = await service.list(listQuery(q.q));
    const rules = res.items.map((i: { slug: string }) => i.slug);
    const bm25 = bm25Top(rows, q.q, K);
    const aiSlugs = Object.keys(q.nhan);
    const takeAllAi = aiSlugs.length <= AI_ALL_MAX;
    const pool = new Map<string, string[]>();
    const add = (slug: string, src: string): void => {
      if (!bySlug.has(slug)) return;
      pool.set(slug, [...(pool.get(slug) ?? []), src]);
    };
    rules.forEach((s: string) => add(s, 'luat'));
    bm25.forEach((s) => add(s, 'bm25'));
    if (takeAllAi) aiSlugs.forEach((s) => add(s, 'ai'));
    else aiSlugs.filter((s) => pool.has(s)).forEach((s) => add(s, 'ai'));
    const outside = takeAllAi ? 0 : aiSlugs.filter((s) => !pool.has(s)).length;
    data.push({
      id: q.id,
      q: q.q,
      tags: q.tags,
      outsideAi: outside,
      rulesTotal: res.total,
      items: [...pool.entries()].map(([slug, src]) => ({
        ...bySlug.get(slug)!,
        ai: q.nhan[slug] ?? 0,
        src: [...new Set(src)],
        rulesRank: rules.indexOf(slug) + 1 || null,
      })),
    });
  }
  await app.close();

  const page = readFileSync(new URL('./label-page.html', import.meta.url), 'utf8')
    // Ham thay the: du lieu co '$' (vd '$&') khong bi hieu la mau thay the cua String.replace.
    .replace(/\/\*__DATA__\*\/\s*null/, () => JSON.stringify({ set: setArg, k: K, queries: data }))
    .replace('__RULE__', (bo.duyet ?? '').replace(/</g, '&lt;'));
  writeFileSync(out, page);
  const total = data.reduce((s, d) => s + d.items.length, 0);
  process.stdout.write(`Da ghi ${out}: ${data.length} cau, ${total} cap can cham\n`);
}

void main();
