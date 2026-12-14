import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { assignReferenceCharts, syncReferenceCharts } from '../prisma/seed/sizing.seed.js';
import { type Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import { targetOf } from './import-curated-catalog.js';

/**
 * Bu so do cho co dang ban ma bang mau con thieu (ADR-222), chay lai bao nhieu lan cung duoc:
 *   - tao bang mau chua co (bang theo so eo moi them), bu dong cho bang mau admin chua sua (version 1);
 *   - bang admin da sua, gan rieng va lan tra ve mac dinh cua admin giu nguyen;
 *   - gan bang mau cho san pham chua co bang dung duoc (cung luat voi seed).
 * Chay thu lam tat ca trong mot giao dich roi huy, nen so lieu in ra dung bang luc ghi that.
 *
 *   npm run sizing:sync -w apps/api                                   # chay thu
 *   npm run sizing:sync -w apps/api -- --apply --confirm-db fashion_shop
 */

const root = fileURLToPath(new URL('../../../', import.meta.url));

type Db = PrismaClient | Prisma.TransactionClient;

interface Coverage {
  pairs: number;
  missing: number;
  products: number;
}

/** Cap (san pham, co dang ban) va so cap bang hieu luc khong co dong so do nao (UC-03.5/AC3). */
export async function sizeChartCoverage(
  db: Db,
): Promise<Coverage & { gaps: Array<{ chart: string; size: string; products: number }> }> {
  const gaps = await db.$queryRaw<Array<{ chart: string; size: string; products: number }>>`
    WITH pairs AS (
      SELECT DISTINCT p.id AS product_id, COALESCE(own.id, def.id) AS chart_id, v.size_id
      FROM products p
      JOIN product_variants v ON v.product_id = p.id AND v.is_active
      LEFT JOIN size_charts own ON own.id = p.size_chart_id AND own.is_active
      LEFT JOIN size_charts def ON def.category_id = p.category_id AND def.is_active
    )
    SELECT COALESCE(c.name, '(không có bảng)') AS chart, s.code AS size,
           COUNT(*)::int AS products
    FROM pairs
    JOIN sizes s ON s.id = pairs.size_id
    LEFT JOIN size_charts c ON c.id = pairs.chart_id
    WHERE NOT EXISTS (
      SELECT 1 FROM size_chart_entries e
      WHERE e.size_chart_id = pairs.chart_id AND e.size_id = pairs.size_id
    )
    GROUP BY c.name, s.code, s.sort_order
    ORDER BY 1, s.sort_order
  `;
  const [total] = await db.$queryRaw<Coverage[]>`
    WITH pairs AS (
      SELECT DISTINCT p.id AS product_id, COALESCE(own.id, def.id) AS chart_id, v.size_id
      FROM products p
      JOIN product_variants v ON v.product_id = p.id AND v.is_active
      LEFT JOIN size_charts own ON own.id = p.size_chart_id AND own.is_active
      LEFT JOIN size_charts def ON def.category_id = p.category_id AND def.is_active
    ), missing AS (
      SELECT * FROM pairs WHERE NOT EXISTS (
        SELECT 1 FROM size_chart_entries e
        WHERE e.size_chart_id = pairs.chart_id AND e.size_id = pairs.size_id
      )
    )
    SELECT (SELECT COUNT(*) FROM pairs)::int AS pairs,
           (SELECT COUNT(*) FROM missing)::int AS missing,
           (SELECT COUNT(DISTINCT product_id) FROM missing)::int AS products
  `;
  return { ...(total ?? { pairs: 0, missing: 0, products: 0 }), gaps };
}

class DryRun extends Error {
  constructor(readonly summary: Awaited<ReturnType<typeof run>>) {
    super('dry-run');
  }
}

async function run(tx: Prisma.TransactionClient) {
  const before = await sizeChartCoverage(tx);
  const charts = await syncReferenceCharts(tx);
  const assigned = await assignReferenceCharts(tx);
  const after = await sizeChartCoverage(tx);
  return {
    ...charts,
    assigned,
    coverage: {
      before: { pairs: before.pairs, missing: before.missing, products: before.products },
      after: { pairs: after.pairs, missing: after.missing, products: after.products },
      remaining: after.gaps,
    },
  };
}

export async function syncSizeCharts(prisma: PrismaClient, apply: boolean) {
  try {
    const summary = await prisma.$transaction(async (tx) => {
      const result = await run(tx);
      if (!apply) throw new DryRun(result);
      return result;
    });
    return { mode: 'apply' as const, ...summary };
  } catch (error) {
    if (error instanceof DryRun) return { mode: 'dry-run' as const, ...error.summary };
    throw error;
  }
}

async function main() {
  loadEnv({ path: resolve(root, '.env'), quiet: true });
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean' },
      'confirm-db': { type: 'string' },
      remote: { type: 'boolean' },
    },
  });
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('Thiếu DATABASE_URL.');
  // Cung lop chan voi nap catalog: mac dinh chi DB fashion_shop* tren may, DB o xa can --remote.
  const { database, url } = targetOf(connectionString, values.remote ?? false);
  if (values.apply && values['confirm-db'] !== database) {
    throw new Error('--apply yêu cầu --confirm-db trùng với tên DB đích.');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg(prismaConnection(url)),
    // DB o Singapore: moi bang mau mot vai truy van, 5 giay mac dinh khong du.
    transactionOptions: { maxWait: 30_000, timeout: 120_000 },
  });
  try {
    const summary = await syncSizeCharts(prisma, values.apply ?? false);
    process.stdout.write(JSON.stringify({ database, ...summary }, null, 2) + '\n');
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
