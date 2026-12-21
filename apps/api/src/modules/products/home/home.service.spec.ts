import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../infra/prisma/prisma.service.js';
import type { ShopSettingsService } from '../../settings/index.js';
import { HOME_CACHE_TTL_MS, HomeService } from './home.service.js';

type Built = { tag: number };

/** HomeService voi build() gia: dem so lan dung, tra { tag } tang dan. */
function make(revision: () => string) {
  const settings = {
    getPublicSettings: vi.fn(async () => ({ homepage: {}, updatedAt: '2026-12-01' })),
  };
  const prisma = { $queryRaw: vi.fn(async () => [{ value: revision() }]) };
  const service = new HomeService(
    prisma as unknown as PrismaService,
    settings as unknown as ShopSettingsService,
    ...([{}, {}, {}, {}, {}] as unknown as [never, never, never, never, never]),
  );
  // Moi truong test tat cache (ttl 0); bai nay kiem chinh cache nen bat lai.
  (service as unknown as { ttlMs: number }).ttlMs = HOME_CACHE_TTL_MS;
  let n = 0;
  const build = vi
    .spyOn(service as unknown as { build(): Promise<Built> }, 'build')
    .mockImplementation(async () => ({ tag: ++n }));
  return { service, build };
}

describe('HomeService: cache trang chu (ADR-240)', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('qua han ma khoa khong doi thi tra ngay ban dang co va dung lai o nen', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const { service, build } = make(() => '7:t');
    expect(await service.get()).toEqual({ tag: 1 });
    now.mockReturnValue(1_000_000 + HOME_CACHE_TTL_MS);
    expect(await service.get()).toEqual({ tag: 1 });
    await vi.waitFor(() => expect(build).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => expect(await service.get()).toEqual({ tag: 2 }));
  });

  it('revision doi thi cho dung ban moi', async () => {
    let rev = '7:t';
    const { service, build } = make(() => rev);
    expect(await service.get()).toEqual({ tag: 1 });
    rev = '8:t';
    expect(await service.get()).toEqual({ tag: 2 });
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('dung lai o nen loi thi giu ban cu', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const { service, build } = make(() => '7:t');
    await service.get();
    build.mockRejectedValueOnce(new Error('db down'));
    now.mockReturnValue(1_000_000 + HOME_CACHE_TTL_MS);
    expect(await service.get()).toEqual({ tag: 1 });
    await vi.waitFor(() => expect(Logger.prototype.warn).toHaveBeenCalled());
    expect(await service.get()).toEqual({ tag: 1 });
  });
});
