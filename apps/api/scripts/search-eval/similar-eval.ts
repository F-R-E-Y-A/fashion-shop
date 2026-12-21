import 'reflect-metadata';

import { execSync } from 'node:child_process';

/**
 * So "san pham lien quan" cu (cung danh muc con, moi nhat) va moi (TF-IDF + MMR, ADR-243) tren moi
 * san pham cua catalog. Chua co nhan nguoi cham nen chi do chi so thay the, ghi ro la thay the:
 * cosine TF-IDF voi san pham dang xem (cach moi toi uu chinh chi so nay nen nghieng ve cach moi),
 * ty le cung doi tuong, ty le gia trong khoang +-30%, do da dang trong danh sach
 * (1 - cosine trung binh tung cap) va so cap gan nhu trung nhau (cosine >= 0,9).
 *
 *   npm run build -w apps/api && npx tsx apps/api/scripts/search-eval/similar-eval.ts [--limit=4]
 */
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1] ?? '4');
const f3 = (x: number): string => x.toFixed(3).replace('.', ',');

async function main(): Promise<void> {
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../../dist/app.module.js');
  const { CatalogSearchService } =
    await import('../../dist/modules/products/search/catalog-search.service.js');
  const { cosine, similarModel, similarProducts } =
    await import('../../dist/modules/products/search/similar.js');
  type Product = Parameters<typeof similarProducts>[0][number];
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const service = app.get(CatalogSearchService, { strict: false });
  const { products } = await (
    service as unknown as { catalog(): Promise<{ products: Product[] }> }
  ).catalog();
  await app.close();
  const model = similarModel(products);
  const vec = (p: Product) => model.get(p.id)!;

  const methods: Record<string, (target: Product) => Product[]> = {
    'Cu: cung danh muc, moi nhat': (t) =>
      products.filter((p) => p.cat === t.cat && p.id !== t.id).slice(0, limit),
    'Moi: TF-IDF + MMR': (t) => similarProducts(products, t.id, limit),
  };
  const out = [
    '# San pham lien quan: cu va moi (ADR-243)\n',
    `Xuat tai commit \`${execSync('git rev-parse --short HEAD').toString().trim()}\`, ngay ${new Date().toISOString().slice(0, 10)}; ${products.length} san pham, moi san pham lay ${limit} goi y. Chi so thay the, chua co nhan nguoi cham.\n`,
    '| Cach | Cosine voi san pham dang xem | Cung doi tuong | Gia trong +-30% | Do da dang | Cap gan trung |',
    '|---|---:|---:|---:|---:|---:|',
  ];
  for (const [label, pick] of Object.entries(methods)) {
    let cos = 0;
    let audience = 0;
    let price = 0;
    let diversity = 0;
    let lists = 0;
    let near = 0;
    let n = 0;
    for (const t of products) {
      const picks = pick(t);
      for (const p of picks) {
        cos += cosine(vec(t), vec(p));
        audience += Number(!t.audience || p.audience === t.audience);
        price += Number(Math.abs(p.price - t.price) <= 0.3 * t.price);
        n++;
      }
      if (picks.length >= 2) {
        let sum = 0;
        let pairs = 0;
        for (let i = 0; i < picks.length; i++) {
          for (let j = i + 1; j < picks.length; j++) {
            const c = cosine(vec(picks[i]), vec(picks[j]));
            sum += c;
            pairs++;
            near += Number(c >= 0.9);
          }
        }
        diversity += 1 - sum / pairs;
        lists++;
      }
    }
    out.push(
      `| ${label} | ${f3(cos / n)} | ${f3(audience / n)} | ${f3(price / n)} | ${f3(diversity / lists)} | ${near} |`,
    );
  }
  process.stdout.write(`${out.join('\n')}\n`);
}

void main();
