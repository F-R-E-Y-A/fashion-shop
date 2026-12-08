import type { Prisma, PrismaClient } from '../../src/generated/prisma/client.js';
import {
  DEFAULT_FREE_SHIP_THRESHOLD,
  DEFAULT_HOMEPAGE_CONFIG,
  DEFAULT_HOTLINE,
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_SHOP_NAME,
  DEFAULT_TAX_CODE,
  SHOP_SETTINGS_ID,
} from '../../src/modules/settings/settings.defaults.js';
// Import thang tep hang so, khong qua index.js: index keo theo module NestJS, DTO va service,
// ma image runtime chi chep vai tep nguon cho seed (apps/api/Dockerfile, tang runtime).

/**
 * Nap ban ghi cai dat cua hang mac dinh (PH-03).
 * Dung upsert voi `update: {}` de khong ghi de cau hinh admin da luu khi chay seed lai.
 */
export async function seedSettings(prisma: PrismaClient): Promise<{ createdOrKept: number }> {
  await prisma.shopSetting.upsert({
    where: { id: SHOP_SETTINGS_ID },
    update: {},
    create: {
      id: SHOP_SETTINGS_ID,
      shopName: DEFAULT_SHOP_NAME,
      taxCode: DEFAULT_TAX_CODE,
      hotline: DEFAULT_HOTLINE,
      freeShipThreshold: DEFAULT_FREE_SHIP_THRESHOLD,
      lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
      homepageConfig: DEFAULT_HOMEPAGE_CONFIG as unknown as Prisma.InputJsonValue,
    },
  });
  return { createdOrKept: 1 };
}
