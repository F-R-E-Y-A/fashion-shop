/**
 * In ra cac thu dang cho trong email_outbox cua CSDL KIEM THU gui toi mot dia chi, moi truoc cu sau:
 *
 *   npm run e2e:emails -w apps/api -- <email>
 *
 * API cua E2E chay NODE_ENV=test nen khong gui hang doi thu; noi dung con nguyen de bai Playwright doc
 * ma OTP va link don ma khong can may chu thu. Chi chay tren DATABASE_URL_TEST, nhu seed.ts.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PrismaPg } from '@prisma/adapter-pg';
import { config as loadEnv } from 'dotenv';

import { PrismaClient } from '../../src/generated/prisma/client.js';
import { prismaConnection } from '../../src/infra/prisma/connection.js';
import { assertTestDatabaseConnection } from '../../src/infra/prisma/database-url-safety.js';

loadEnv({
  path: resolve(fileURLToPath(new URL('../../../../', import.meta.url)), '.env'),
  quiet: true,
});

const testUrl = assertTestDatabaseConnection(
  process.env.DATABASE_URL_TEST,
  process.env.DATABASE_URL,
);

async function main() {
  const recipient = process.argv[2];
  if (!recipient) throw new Error('Thieu email nguoi nhan');
  const prisma = new PrismaClient({ adapter: new PrismaPg(prismaConnection(testUrl!)) });
  try {
    const emails = await prisma.emailOutbox.findMany({
      where: { recipient },
      orderBy: { createdAt: 'desc' },
      select: { subject: true, text: true },
    });
    console.log(JSON.stringify(emails));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Loi khong xac dinh');
  process.exitCode = 1;
});
