/**
 * Dong bo bang anh xa xa/phuong noi bo -> ma GHN (ghn_area_mappings) cho host GHN dang cau hinh.
 *
 *   npm run ghn:sync-areas -w apps/api -- [--overrides=<tep.json>] [--report=<tep.json>] [--dry-run]
 *
 * Dung DATABASE_URL va GHN_* hien tai (.env o goc kho cho dev; staging/production dat bien truoc lenh).
 * Chay lai bao nhieu lan cung duoc: hieu chinh tay da luu giu nguyen, xa khong khop duy nhat duoc bao.
 * Chua co GHN_TOKEN/GHN_SHOP_ID thi chay thu tren danh muc mau va KHONG ghi DB. Duong dan tuong doi
 * tinh tu apps/api. Chi in thong diep loi, khong in token hay chuoi ket noi.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

import { PrismaClient } from '../src/generated/prisma/client.js';
import { envSchema } from '../src/infra/config/env.js';
import { prismaConnection } from '../src/infra/prisma/connection.js';
import { GhnCarrierGateway, type GhnPlace } from '../src/modules/shipping/ghn.carrier.js';
import {
  fetchGhnCatalog,
  type GhnCatalog,
  syncGhnAreas,
} from '../src/modules/shipping/ghn-area-sync.js';

const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));
loadEnv({ path: resolve(repositoryRoot, '.env'), quiet: true });

const FIXTURE_URL = new URL('../prisma/data/ghn-areas.fixture.json', import.meta.url);
const PREVIEW_LIMIT = 20;

// Chi doc cac bien lenh nay dung, cung luat voi env.ts: cau hinh MoMo/VNPAY/SMTP dang sai
// khong duoc chan viec dong bo dia gioi.
const cliEnvSchema = z.object({
  NODE_ENV: envSchema.shape.NODE_ENV,
  DATABASE_URL: envSchema.shape.DATABASE_URL,
  GHN_API_URL: envSchema.shape.GHN_API_URL,
  GHN_TOKEN: envSchema.shape.GHN_TOKEN,
  GHN_SHOP_ID: envSchema.shape.GHN_SHOP_ID,
});
type CliEnv = z.infer<typeof cliEnvSchema>;

function readEnv(): CliEnv {
  const result = cliEnvSchema.safeParse(process.env);
  if (result.success) return result.data;
  const lines = result.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`Bien moi truong khong hop le:\n${lines.join('\n')}`);
}

const overridesSchema = z.record(
  z.string().min(1),
  z
    .strictObject({
      provinceId: z.number().int().positive(),
      wardId: z.number().int().positive(),
      districtId: z.number().int().positive().optional(),
      legacyWardCode: z.string().min(1).optional(),
    })
    .refine((o) => (o.districtId === undefined) === (o.legacyWardCode === undefined), {
      message: 'districtId va legacyWardCode phai di cung nhau',
    })
    .nullable(),
);

/** host:port/ten-csdl, bo user va mat khau, de nguoi chay thay minh dang tro vao dau. */
function describeTarget(connectionString: string): string {
  const url = new URL(connectionString);
  return `${url.hostname}:${url.port || '5432'}${url.pathname}`;
}

async function loadFixture(): Promise<GhnCatalog> {
  const raw = JSON.parse(await readFile(FIXTURE_URL, 'utf8')) as {
    provinces: { data: GhnPlace[] };
    wards: { data: GhnPlace[] };
  };
  return { provinces: raw.provinces.data, wards: raw.wards.data };
}

async function loadCatalog(env: CliEnv, gateway: GhnCarrierGateway) {
  if (gateway.configured()) return { catalog: await fetchGhnCatalog(gateway), fixture: false };
  // Thieu mot nua cau hinh thi dung han: lang le chay mau se tuong la da dong bo that.
  if (env.NODE_ENV === 'production' || env.GHN_TOKEN.trim() || String(env.GHN_SHOP_ID).trim()) {
    throw new Error('Cau hinh GHN chua du (can ca GHN_TOKEN va GHN_SHOP_ID): khong dong bo.');
  }
  return { catalog: await loadFixture(), fixture: true };
}

async function main(): Promise<void> {
  const { values: args } = parseArgs({
    options: {
      overrides: { type: 'string' },
      report: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  const env = readEnv();
  const gateway = new GhnCarrierGateway(new ConfigService(env));
  const source = gateway.mappingSource();
  const overrides = overridesSchema.parse(
    args.overrides ? JSON.parse(await readFile(args.overrides, 'utf8')) : {},
  );
  const { catalog, fixture } = await loadCatalog(env, gateway);
  // Ma _id mau khong chac dung voi host that, nen che do mau khong bao gio ghi DB.
  const dryRun = args['dry-run'] || fixture;

  console.log(`Nguon: ${source} | CSDL dich: ${describeTarget(env.DATABASE_URL)}`);
  if (fixture) console.log('Chua cau hinh GHN: chay thu tren danh muc mau, khong ghi DB.');
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(env.DATABASE_URL)) });
  try {
    const plan = await syncGhnAreas({ prisma, source, catalog, overrides, dryRun });
    const count = (by: string) => plan.mappings.filter((m) => m.matchedBy === by).length;
    console.log(
      `Xa giao duoc: ${plan.total} | anh xa: ${plan.mappings.length} (ten ${count('name')}, ten rut gon ${count('short_name')}, tay ${count('manual')}) | chua khop: ${plan.unmatched.length}`,
    );
    for (const u of plan.unmatched.slice(0, PREVIEW_LIMIT)) {
      console.log(`  ${u.code} | ${u.name} | ${u.province} | ${u.reason}`);
    }
    if (plan.unmatched.length > PREVIEW_LIMIT) {
      console.log(`  ... con ${plan.unmatched.length - PREVIEW_LIMIT} xa, xem --report`);
    }
    for (const u of plan.staleManual) {
      console.warn(`Bo hieu chinh tay het hieu luc: ${u.code} -> phuong GHN ${u.ghnWardId}`);
    }
    if (args.report) {
      const report = {
        source,
        generatedAt: new Date().toISOString(),
        dryRun,
        total: plan.total,
        mapped: plan.mappings.length,
        unmatched: plan.unmatched,
        staleManual: plan.staleManual,
        // Khop sau khi bo tien to ("Xa X" ~ "Phuong X"): nen co nguoi xem lai.
        shortNameMatches: plan.mappings.filter((m) => m.matchedBy === 'short_name'),
      };
      await writeFile(args.report, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      console.log(`Bao cao: ${resolve(args.report)}`);
    }
    console.log(dryRun ? 'Chay thu: khong ghi DB.' : 'Da ghi bang anh xa.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  // Chi in thong diep, khong in ca doi tuong loi: loi ket noi cua pg co the chua chuoi ket noi.
  console.error(error instanceof Error ? error.message : 'Loi khong xac dinh');
  process.exitCode = 1;
});
