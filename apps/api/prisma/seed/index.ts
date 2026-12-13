/**
 * Bo du lieu gia dung chung. Chay: npm run db:seed  (prisma db seed -> tsx prisma/seed/index.ts).
 *
 * Moi phan he co mot tep <ten>.seed.ts xuat ham seedXxx(prisma). Ai them bang thi them tep seed
 * cho bang do va goi o day, TRONG CUNG pull request (docs/CONTRIBUTING.md).
 * Ma dinh danh CO DINH va upsert nen chay lai bao nhieu lan cung ra cung mot bo du lieu, khong trung.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { PrismaClient } from '../../src/generated/prisma/client.js';
import { prismaConnection } from '../../src/infra/prisma/connection.js';
import { seedAdministrativeAreas } from './administrative-areas.seed.js';
import { seedCatalog } from './catalog.seed.js';
import { seedIdentity } from './identity.seed.js';
import { seedNotifications } from './notifications.seed.js';
import { seedPromotions } from './promotions.seed.js';
import { seedSettings } from './settings.seed.js';
import { seedShipping } from './shipping.seed.js';
import { seedSizing } from './sizing.seed.js';

loadEnv({ path: '../../.env' });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Thieu DATABASE_URL. Chep .env.example thanh .env o goc kho ma.');
}

const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(connectionString)) });

async function main(): Promise<void> {
  const [catalog, identity, areas, promotions, notifications] = await Promise.all([
    seedCatalog(prisma),
    seedIdentity(prisma),
    seedAdministrativeAreas(prisma),
    seedPromotions(prisma),
    seedNotifications(prisma),
  ]);
  await seedShipping(prisma);
  await seedSizing(prisma);
  await seedSettings(prisma);
  console.log(
    `Da nap du lieu nen: ${catalog.categories} danh muc, ${catalog.brands} thuong hieu, ${catalog.colors} mau, ${catalog.sizes} co, ${identity.roles} vai tro, ${notifications.notifications} thong bao.`,
  );
  console.log(
    `Khu vuc hanh chinh: ${areas.provinces} tinh, ${areas.communes} xa; them ${areas.inserted}, doi ten ${areas.updated}, giu nguyen ${areas.unchanged}.`,
  );
  console.log(
    `Khuyen mai: ${promotions.vouchers} ma voucher, ${promotions.promotions} chuong trinh khuyen mai.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
