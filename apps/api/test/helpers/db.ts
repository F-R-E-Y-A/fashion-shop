import { seedCatalog } from '../../prisma/seed/catalog.seed.js';
import { seedIdentity } from '../../prisma/seed/identity.seed.js';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { assertLiveTestDatabaseName } from '../../src/infra/prisma/database-url-safety.js';
import { seedTestCatalogProducts } from '../fixtures/catalog-products.js';

/**
 * Xoa sach cac bang test, roi nap taxonomy va san pham fixture.
 * Khong liet ke ten bang cung: ai them bang moi thi ham nay tu bao ca bang do.
 * Xac minh lai `current_database()` tu PostgreSQL truoc khi TRUNCATE CASCADE.
 *
 * Giu lai hai bang do MIGRATION nap: `_prisma_migrations` va `roles` (danh muc vai, ADR-018). Xoa
 * `roles` thi khong con gi nap lai no, vi seed khong con ghi vai; giu lai con giup bai test chay dung
 * duong production: vai den tu migration, khong den tu seed.
 */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const [current] = await prisma.$queryRaw<{ database: string }[]>`
    SELECT current_database() AS database
  `;
  const primaryUrl =
    process.env.TEST_DB_SETUP === '1'
      ? process.env.DATABASE_URL_PRIMARY
      : (process.env.DATABASE_URL_PRIMARY ?? process.env.DATABASE_URL);
  assertLiveTestDatabaseName(current?.database, {
    testUrl: process.env.DATABASE_URL_TEST,
    primaryUrl,
    allowNonTestNameInCi: true,
  });

  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'roles')
  `;

  if (tables.length > 0) {
    const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  }

  const reportingTables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'reporting'
  `;
  if (reportingTables.length > 0) {
    const repList = reportingTables.map((t) => `"reporting"."${t.tablename}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${repList} RESTART IDENTITY CASCADE`);
  }

  await seedCatalog(prisma);
  await Promise.all([seedTestCatalogProducts(prisma), seedIdentity(prisma)]);
}
