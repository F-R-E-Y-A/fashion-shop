import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import type { PrismaService } from '../src/infra/prisma/prisma.service.js';
import { InventoryService } from '../src/modules/inventory/index.js';
import {
  LOOK_SEED_MAX,
  planLooks,
  type PlannedLook,
} from '../src/modules/products/looks/look-seed.js';
import { activeOccasions } from '../src/modules/products/product-occasions.js';
import { storefrontProductWhere } from '../src/modules/products/storefront.js';
import { targetOf } from './import-curated-catalog.js';

/**
 * Ghep toi da 8 bo phoi tu san pham that bang luat (ADR-217, src/modules/products/looks/look-seed.ts),
 * chay lai bao nhieu lan cung duoc:
 *   - bo cung slug chua co thi tao (`source = RULE`), da co va con RULE thi cap nhat theo ke hoach;
 *   - bo quan tri da tao hay sua (`source = ADMIN`, ke ca bo da tat) thi khong dung toi;
 *   - bo RULE khong con trong ke hoach (du lieu doi) thi xoa: chua ai soan, khong bang nao tro toi.
 *
 *   npm run looks:seed -w apps/api                                   # chay thu, in ke hoach
 *   npm run looks:seed -w apps/api -- --apply --confirm-db fashion_shop
 */

const root = fileURLToPath(new URL('../../../', import.meta.url));

async function readCandidates(prisma: PrismaClient) {
  const products = await prisma.product.findMany({
    where: storefrontProductWhere(),
    select: {
      id: true,
      name: true,
      styleNumber: true,
      audience: true,
      category: { select: { slug: true, parent: { select: { slug: true } } } },
      variants: { where: { isActive: true }, select: { id: true } },
      occasions: {
        where: { occasion: { isActive: true } },
        select: { occasion: { select: { code: true } } },
      },
    },
  });
  const quantities = await new InventoryService(prisma as PrismaService).getAvailableQuantities(
    products.flatMap((p) => p.variants.map((v) => v.id)),
  );
  return products.map((p) => ({
    id: p.id,
    name: p.name,
    styleNumber: p.styleNumber,
    audience: p.audience,
    rootCategorySlug: p.category.parent?.slug ?? p.category.slug,
    occasionCodes: p.occasions.map((o) => o.occasion.code),
    // Ton chua biet (chua co dong inventory) coi la con, cung luat bo loc cua tim kiem.
    inStock: p.variants.some((v) => {
      const q = quantities.get(v.id);
      return q === undefined || q === null || q > 0;
    }),
  }));
}

type Existing = Awaited<ReturnType<typeof readExisting>>[number];

function readExisting(prisma: PrismaClient) {
  return prisma.look.findMany({
    select: {
      id: true,
      slug: true,
      title: true,
      audience: true,
      sortOrder: true,
      isActive: true,
      source: true,
      occasion: { select: { code: true } },
      items: { orderBy: { sortOrder: 'asc' }, select: { productId: true, colorId: true } },
    },
  });
}

function sameAsPlan(look: Existing, plan: PlannedLook): boolean {
  return (
    look.title === plan.title &&
    look.audience === plan.audience &&
    look.occasion?.code === plan.occasionCode &&
    look.sortOrder === plan.sortOrder &&
    look.isActive &&
    look.items.length === plan.productIds.length &&
    look.items.every((item, i) => item.productId === plan.productIds[i] && item.colorId === null)
  );
}

export async function seedLooks(prisma: PrismaClient, apply: boolean) {
  const [candidates, occasions, existing] = await Promise.all([
    readCandidates(prisma),
    activeOccasions(prisma),
    readExisting(prisma),
  ]);
  const plan = planLooks(candidates, occasions, LOOK_SEED_MAX);
  const bySlug = new Map(existing.map((look) => [look.slug, look]));
  const planned = new Set(plan.map((look) => look.slug));
  const occasionId = new Map(occasions.map((o) => [o.code, o.id]));

  const create = plan.filter((look) => !bySlug.has(look.slug));
  const keptAdmin = plan.filter((look) => bySlug.get(look.slug)?.source === 'ADMIN');
  const update = plan.filter((look) => {
    const current = bySlug.get(look.slug);
    return current?.source === 'RULE' && !sameAsPlan(current, look);
  });
  const stale = existing.filter((look) => look.source === 'RULE' && !planned.has(look.slug));

  if (apply) {
    await prisma.$transaction(async (tx) => {
      if (stale.length) await tx.look.deleteMany({ where: { id: { in: stale.map((l) => l.id) } } });
      for (const look of [...create, ...update]) {
        const data = {
          title: look.title,
          audience: look.audience,
          occasionId: occasionId.get(look.occasionCode) ?? null,
          sortOrder: look.sortOrder,
          isActive: true,
          source: 'RULE' as const,
        };
        const saved = await tx.look.upsert({
          where: { slug: look.slug },
          create: { slug: look.slug, ...data },
          update: data,
          select: { id: true },
        });
        await tx.lookItem.deleteMany({ where: { lookId: saved.id } });
        await tx.lookItem.createMany({
          data: look.productIds.map((productId, sortOrder) => ({
            lookId: saved.id,
            productId,
            sortOrder,
          })),
        });
      }
    });
  }

  const nameOf = new Map(candidates.map((p) => [p.id, p]));
  return {
    mode: apply ? 'apply' : 'dry-run',
    candidates: candidates.length,
    planned: plan.length,
    created: create.map((l) => l.slug),
    updated: update.map((l) => l.slug),
    unchanged: plan
      .filter((l) => !create.includes(l) && !update.includes(l) && !keptAdmin.includes(l))
      .map((l) => l.slug),
    keptAdmin: keptAdmin.map((l) => l.slug),
    deletedStale: stale.map((l) => l.slug),
    looks: plan.map((look) => ({
      slug: look.slug,
      title: look.title,
      items: look.productIds.map((id) => {
        const p = nameOf.get(id);
        return `No.${p?.styleNumber ?? '?'} ${p?.name ?? id}${p?.inStock === false ? ' (hết hàng)' : ''}`;
      }),
    })),
  };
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
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(url)) });
  try {
    const summary = await seedLooks(prisma, values.apply ?? false);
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
