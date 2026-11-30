import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  assertLiveTestDatabaseName,
  assertSafeTestDatabaseUrl,
  assertTestDatabaseConnection,
  parseDbIdentity,
} from './database-url-safety.js';

describe('database-url-safety', () => {
  beforeEach(() => vi.stubEnv('CI', 'false'));
  afterEach(() => vi.unstubAllEnvs());
  it('parses database URL identity accurately', () => {
    const id = parseDbIdentity(
      'postgresql://fashion:secret@127.0.0.1:5432/fashion_shop_test?schema=public',
    );
    expect(id).toEqual({
      host: '127.0.0.1',
      port: '5432',
      database: 'fashion_shop_test',
    });
  });

  it('rejects missing or empty test URL', () => {
    expect(() =>
      assertTestDatabaseConnection(undefined, 'postgresql://localhost:5432/fashion_shop'),
    ).toThrow('BAT BUOC phai co bien moi truong DATABASE_URL_TEST');
    expect(() =>
      assertTestDatabaseConnection('', 'postgresql://localhost:5432/fashion_shop'),
    ).toThrow('BAT BUOC phai co bien moi truong DATABASE_URL_TEST');
  });

  it('rejects test URL without test in database name', () => {
    expect(() =>
      assertTestDatabaseConnection(
        'postgresql://localhost:5432/fashion_shop',
        'postgresql://localhost:5432/other',
      ),
    ).toThrow("Co so du lieu test khong hop le (fashion_shop). Ten database test phai chua 'test'");
  });

  it('rejects test URL pointing to the exact same database as primary URL', () => {
    expect(() =>
      assertTestDatabaseConnection(
        'postgresql://fashion:secret@127.0.0.1:5432/fashion_shop_test',
        'postgresql://fashion:secret@localhost:5432/fashion_shop_test',
      ),
    ).toThrow('NGUY HIEM: DATABASE_URL_TEST dang tro vao cung database');
  });

  it('BUG-081: rejects query-param bypass, IPv6 loopback, and default port differences on the same DB', () => {
    expect(() =>
      assertSafeTestDatabaseUrl(
        'postgresql://fashion:secret@localhost/fashion_shop_test?schema=public&application_name=bypass',
        'postgresql://fashion:secret@[::1]:5432/fashion_shop_test?schema=public',
      ),
    ).toThrow('NGUY HIEM: DATABASE_URL_TEST dang tro vao cung database');

    expect(() =>
      assertSafeTestDatabaseUrl(
        'postgresql://fashion:secret@localhost:5432/fashion_shop?application_name=bypass',
        'postgresql://fashion:secret@localhost:5432/fashion_shop?schema=public',
        { allowNonTestNameInCi: true },
      ),
    ).toThrow('Co so du lieu test khong hop le (fashion_shop)');
  });

  it('BUG-081: allows local disposable CI database only when allowNonTestNameInCi and loopback host', () => {
    vi.stubEnv('CI', 'true');
    const localCiUrl = 'postgresql://fashion:fashion@localhost:5432/fashion_shop?schema=public';
    expect(assertSafeTestDatabaseUrl(localCiUrl, localCiUrl, { allowNonTestNameInCi: true })).toBe(
      localCiUrl,
    );

    const remoteUrl = 'postgresql://fashion:secret@dpg-prod.render.com:5432/fashion_shop';
    expect(() =>
      assertSafeTestDatabaseUrl(remoteUrl, remoteUrl, { allowNonTestNameInCi: true }),
    ).toThrow('Co so du lieu test khong hop le');
  });

  it('BUG-081: assertLiveTestDatabaseName blocks resetDatabase on non-test or mismatched live DB', () => {
    expect(() =>
      assertLiveTestDatabaseName('fashion_shop', {
        testUrl: 'postgresql://localhost:5432/fashion_shop_test',
        primaryUrl: 'postgresql://localhost:5432/fashion_shop',
      }),
    ).toThrow('NGUY HIEM: current_database() (fashion_shop) khong khop DATABASE_URL_TEST');

    expect(() =>
      assertLiveTestDatabaseName('fashion_shop', {
        primaryUrl: 'postgresql://localhost:5432/fashion_shop',
      }),
    ).toThrow('NGUY HIEM: Tu choi resetDatabase() tren co so du lieu khong phai test');

    expect(() =>
      assertLiveTestDatabaseName('fashion_shop_test', {
        testUrl: 'postgresql://localhost:5432/fashion_shop_test',
        primaryUrl: 'postgresql://127.0.0.1:5432/fashion_shop_test',
      }),
    ).toThrow('NGUY HIEM: Tu choi resetDatabase() vi CSDL dang ket noi trung voi DATABASE_URL');

    expect(() =>
      assertLiveTestDatabaseName('fashion_shop_test', {
        testUrl: 'postgresql://localhost:5432/fashion_shop_test',
        primaryUrl: 'postgresql://localhost:5432/fashion_shop',
      }),
    ).not.toThrow();
  });

  it('accepts valid distinct test database URL', () => {
    const testUrl = 'postgresql://fashion:secret@localhost:5432/fashion_shop_test';
    const primaryUrl = 'postgresql://fashion:secret@localhost:5432/fashion_shop';
    expect(assertTestDatabaseConnection(testUrl, primaryUrl)).toBe(testUrl);
  });

  it('allows the shared disposable test database explicitly on CI', () => {
    vi.stubEnv('CI', 'true');
    const url = 'postgresql://localhost:5432/fashion_shop_test';
    expect(assertTestDatabaseConnection(url, url)).toBe(url);
  });

  it('still rejects a non-test database name on CI', () => {
    vi.stubEnv('CI', 'true');
    const url = 'postgresql://localhost:5432/fashion_shop';
    expect(() => assertTestDatabaseConnection(url, url)).toThrow('Co so du lieu test khong hop le');
  });
});
