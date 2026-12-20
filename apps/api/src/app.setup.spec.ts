import type { INestApplication } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { configureApp, SERVER_APP_OPTIONS } from './app.setup.js';

function fakeApp() {
  const config = { get: vi.fn((key: string) => (key === 'CORS_ORIGINS' ? '' : undefined)) };
  return {
    get: vi.fn(() => config),
    setGlobalPrefix: vi.fn(),
    use: vi.fn(),
    getHttpAdapter: () => ({ getInstance: () => ({ set: vi.fn(), disable: vi.fn() }) }),
    enableCors: vi.fn(),
    useGlobalPipes: vi.fn(),
    useGlobalFilters: vi.fn(),
    enableShutdownHooks: vi.fn(),
  };
}

describe('configureApp: don dep khi may chu bi tat (BUG-021)', () => {
  it('BUG-021: may chu that lang nghe SIGTERM va SIGINT de chay hook tat may', () => {
    const app = fakeApp();
    configureApp(app as unknown as INestApplication, { ...SERVER_APP_OPTIONS, swagger: false });
    expect(app.enableShutdownHooks).toHaveBeenCalledWith(['SIGTERM', 'SIGINT']);
  });

  it('bo kiem thu HTTP khong gan lang nghe tin hieu vao tien trinh test', () => {
    const app = fakeApp();
    configureApp(app as unknown as INestApplication);
    expect(app.enableShutdownHooks).not.toHaveBeenCalled();
  });
});
