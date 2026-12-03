// tools/db/prepare-test-db.mjs — tao co so du lieu KIEM THU neu chua co roi ap migration len do.
// Kiem thu HTTP xoa sach bang truoc moi lan chay, nen KHONG BAO GIO chay tren fashion_shop that.
// Dung: npm run db:test:prepare   (doc DATABASE_URL va DATABASE_URL_TEST trong .env o goc)
import { spawnSync } from 'node:child_process';

import { config as loadEnv } from 'dotenv';
import pg from 'pg';

loadEnv();

const mainUrl = process.env.DATABASE_URL;
const testUrl = process.env.DATABASE_URL_TEST;
if (!mainUrl || !testUrl) {
  console.error('Thieu DATABASE_URL hoac DATABASE_URL_TEST trong .env. Xem .env.example.');
  process.exit(1);
}
const parseIdentity = (raw) => {
  const u = new URL(raw);
  return {
    host: u.hostname.toLowerCase().replace(/^\[|\]$/gu, ''),
    port: u.port || '5432',
    database: decodeURIComponent(u.pathname.slice(1)).trim().toLowerCase(),
  };
};
const isLoopback = (h) => h === 'localhost' || h === '127.0.0.1' || h === '::1';
const mainId = parseIdentity(mainUrl);
const testId = parseIdentity(testUrl);
if (!testId.database.endsWith('_test') && !testId.database.includes('test')) {
  console.error(
    `DATABASE_URL_TEST khong hop le (${testId.database}): ten database test phai chua 'test'.`,
  );
  process.exit(1);
}
const sameHost =
  mainId.host === testId.host || (isLoopback(mainId.host) && isLoopback(testId.host));
if (sameHost && mainId.port === testId.port && mainId.database === testId.database) {
  console.error('DATABASE_URL_TEST dang tro vao cung database voi DATABASE_URL: tu choi chay.');
  process.exit(1);
}

const testDbName = decodeURIComponent(new URL(testUrl).pathname.slice(1));
const admin = new pg.Client({ connectionString: mainUrl });
await admin.connect();
try {
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [
    testDbName,
  ]);
  if (rowCount) {
    console.log(`CSDL kiem thu "${testDbName}" da co.`);
  } else {
    await admin.query(`CREATE DATABASE "${testDbName.replace(/"/g, '""')}"`);
    console.log(`Da tao CSDL kiem thu "${testDbName}".`);
  }
} finally {
  await admin.end();
}

console.log('Ap migration len CSDL kiem thu...');
const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
  cwd: 'apps/api',
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, DATABASE_URL: testUrl },
});
process.exit(result.status ?? 1);
