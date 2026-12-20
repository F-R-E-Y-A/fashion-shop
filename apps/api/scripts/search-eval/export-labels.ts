import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { PrismaClient } from '../../src/generated/prisma/client.js';
import { prismaConnection } from '../../src/infra/prisma/connection.js';

/**
 * Xuat bo-cau-v2.json thanh tep Markdown de nguoi doc soat nhan: moi cau kem ten san pham da gan nhan
 * (ten lay tu CSDL theo slug). Ghi ra duyet-nhan.md canh bo cau. Dong dau ghi ai da duyet, lay tu
 * truong `duyet` cua tep JSON; khong co truong do thi nhan con la nhap.
 *
 *   npm run search:labels -w apps/api
 */
const root = fileURLToPath(new URL('../../../../', import.meta.url));
loadEnv({ path: resolve(root, '.env'), quiet: true });

interface EvalQuery {
  id: string;
  set: string;
  q: string;
  tags: string[];
  status: string;
  nhan: Record<string, 1 | 2>;
}

const MAX_SHOWN = 12;

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Thieu DATABASE_URL');
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(url)) });
  try {
    const products = await prisma.product.findMany({ select: { slug: true, name: true } });
    const names = new Map(products.map((p) => [p.slug, p.name]));
    const { queries, duyet } = JSON.parse(
      readFileSync(new URL('./bo-cau-v2.json', import.meta.url), 'utf8'),
    ) as { queries: EvalQuery[]; duyet?: string };
    const reviewed = duyet ? `Nhãn đã duyệt: ${duyet}` : 'Nhãn NHÁP, chờ Bảo duyệt.';

    const out: string[] = [
      '# Duyệt nhãn bộ đánh giá tìm kiếm v2',
      '',
      reviewed,
      '',
      'Sinh từ `bo-cau-v2.json` bằng `npm run search:labels -w apps/api`; sửa nhãn trong tệp JSON rồi sinh lại, không sửa tay tệp này.',
      'Mức 2 = đúng ý, mức 1 = chấp nhận được; sản phẩm không liệt kê = không liên quan. Câu không có nhãn là câu shop không bán (kỳ vọng 0 kết quả).',
      `Mỗi mức chỉ hiện tối đa ${MAX_SHOWN} sản phẩm đầu; danh sách đầy đủ nằm trong JSON.`,
      '',
    ];
    for (const set of ['dev', 'test']) {
      const cases = queries.filter((c) => c.set === set);
      out.push(`## Bộ ${set} (${cases.length} câu)`, '');
      for (const c of cases) {
        out.push(
          `### ${c.id}. ${c.q}`,
          '',
          `Nhóm: ${c.tags.join(', ')}. Trạng thái: ${c.status}.`,
          '',
        );
        const entries = Object.entries(c.nhan);
        if (entries.length === 0) {
          out.push('Shop không bán: kỳ vọng 0 kết quả.', '');
          continue;
        }
        for (const grade of [2, 1] as const) {
          const list = entries
            .filter(([, g]) => g === grade)
            .map(([slug]) => names.get(slug) ?? `(thiếu ${slug})`);
          if (list.length === 0) continue;
          const shown = list.slice(0, MAX_SHOWN).join('; ');
          const more =
            list.length > MAX_SHOWN ? `; ... và ${list.length - MAX_SHOWN} sản phẩm khác` : '';
          out.push(`- Mức ${grade} (${list.length}): ${shown}${more}`);
        }
        out.push('');
      }
    }
    writeFileSync(new URL('./duyet-nhan.md', import.meta.url), `${out.join('\n')}\n`);
    console.warn(`Da ghi duyet-nhan.md: ${queries.length} cau`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
