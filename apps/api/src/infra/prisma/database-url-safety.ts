export interface DbIdentity {
  host: string;
  port: string;
  database: string;
}

export interface TestDatabaseGuardOptions {
  /**
   * Chi cho phep DB ten khong chua 'test' tren container CI cuc bo (localhost/127.0.0.1/::1),
   * noi job CI dung Postgres dung mot lan roi huy (vd .github/workflows/ci.yml job 4).
   */
  allowNonTestNameInCi?: boolean;
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/gu, '');
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

export function parseDbIdentity(urlString: string): DbIdentity {
  const parsed = new URL(urlString);
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/gu, '');
  const port = parsed.port || '5432';
  const database = decodeURIComponent(parsed.pathname.replace(/^\//u, '')).trim().toLowerCase();
  if (!host || !database) {
    throw new Error('Chuoi ket noi CSDL khong hop le: thieu host hoac ten database.');
  }
  return { host, port, database };
}

export function isSameDbIdentity(a: DbIdentity, b: DbIdentity): boolean {
  const isSameHost = a.host === b.host || (isLoopbackHost(a.host) && isLoopbackHost(b.host));
  return isSameHost && a.port === b.port && a.database === b.database;
}

export function isTestDatabaseName(database: string): boolean {
  const normalized = database.trim().toLowerCase();
  return Boolean(normalized) && (normalized.endsWith('_test') || normalized.includes('test'));
}

/**
 * Bao ve co so du lieu: ngan chan tuyet doi viec chay script test/seed vao DB chinh/phat trien.
 * So sanh theo danh tinh DB thuc te (host/port/database) de khong bi vuot qua bang query params
 * (vd ?application_name=...) hay localhost vs 127.0.0.1.
 */
export function assertSafeTestDatabaseUrl(
  testUrl: string | undefined,
  primaryUrl: string | undefined,
  options: TestDatabaseGuardOptions = {},
): string {
  if (!testUrl || !testUrl.trim()) {
    throw new Error('BAT BUOC phai co bien moi truong DATABASE_URL_TEST de chay script test/seed.');
  }

  const testIdentity = parseDbIdentity(testUrl);
  const allowCiDisposable = Boolean(
    options.allowNonTestNameInCi && process.env.CI === 'true' && isLoopbackHost(testIdentity.host),
  );

  if (!allowCiDisposable && !isTestDatabaseName(testIdentity.database)) {
    throw new Error(
      `Co so du lieu test khong hop le (${testIdentity.database}). Ten database test phai chua 'test' hoac ket thuc bang '_test'.`,
    );
  }

  if (primaryUrl && primaryUrl.trim() && process.env.CI !== 'true') {
    let primaryIdentity: DbIdentity;
    try {
      primaryIdentity = parseDbIdentity(primaryUrl);
    } catch {
      throw new Error(
        'NGUY HIEM: Khong the phan tich DATABASE_URL de doi chieu an toan voi DATABASE_URL_TEST.',
      );
    }

    if (isSameDbIdentity(testIdentity, primaryIdentity)) {
      throw new Error(
        `NGUY HIEM: DATABASE_URL_TEST dang tro vao cung database voi DATABASE_URL (${primaryIdentity.database}). Tu choi ket noi!`,
      );
    }
  }

  return testUrl;
}

export function assertTestDatabaseConnection(
  testUrl: string | undefined,
  primaryUrl: string | undefined,
): string {
  return assertSafeTestDatabaseUrl(testUrl, primaryUrl, { allowNonTestNameInCi: false });
}

/**
 * Xac minh lai ten database thuc te ma PostgreSQL tra ve qua `SELECT current_database()`
 * ngay truoc khi thuc thi `TRUNCATE ... CASCADE` trong resetDatabase().
 */
export function assertLiveTestDatabaseName(
  liveDatabase: string | undefined,
  context: {
    testUrl?: string;
    primaryUrl?: string;
    allowNonTestNameInCi?: boolean;
  } = {},
): void {
  const normalizedLive = liveDatabase?.trim().toLowerCase() ?? '';
  if (!normalizedLive) {
    throw new Error('NGUY HIEM: Khong xac dinh duoc current_database() truoc khi reset CSDL test.');
  }

  const testIdentity = context.testUrl?.trim() ? parseDbIdentity(context.testUrl) : undefined;
  if (testIdentity && normalizedLive !== testIdentity.database) {
    throw new Error(
      `NGUY HIEM: current_database() (${normalizedLive}) khong khop DATABASE_URL_TEST (${testIdentity.database}). Tu choi reset!`,
    );
  }

  const allowCiDisposable = Boolean(
    context.allowNonTestNameInCi &&
    process.env.CI === 'true' &&
    (!testIdentity || isLoopbackHost(testIdentity.host)),
  );

  if (!allowCiDisposable && !isTestDatabaseName(normalizedLive)) {
    throw new Error(
      `NGUY HIEM: Tu choi resetDatabase() tren co so du lieu khong phai test (${normalizedLive}).`,
    );
  }

  if (process.env.CI !== 'true' && context.primaryUrl?.trim()) {
    const primaryIdentity = parseDbIdentity(context.primaryUrl);
    const sameServer =
      !testIdentity ||
      isSameDbIdentity({ ...testIdentity, database: primaryIdentity.database }, primaryIdentity);
    if (sameServer && normalizedLive === primaryIdentity.database) {
      throw new Error(
        `NGUY HIEM: Tu choi resetDatabase() vi CSDL dang ket noi trung voi DATABASE_URL (${normalizedLive}).`,
      );
    }
  }
}
