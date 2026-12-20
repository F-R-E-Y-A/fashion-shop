import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeImageStorage } from '../../../test/helpers/fake-image-storage.js';
import { DisabledImageStorage } from '../../infra/storage/image-storage.js';
import { HOMEPAGE_MEDIA_ROOT, PRODUCT_MEDIA_ROOT, UploadsService } from './uploads.service.js';

describe('UploadsService.listLibrary: thu vien anh quan tri cho o CMS', () => {
  let storage: FakeImageStorage;
  let findMany: ReturnType<typeof vi.fn>;
  let service: UploadsService;

  const make = (s: FakeImageStorage | DisabledImageStorage) =>
    new UploadsService(
      { mediaUpload: { findMany } } as never,
      s,
      { consume: vi.fn() } as never,
      { get: vi.fn() } as never,
    );

  beforeEach(() => {
    storage = new FakeImageStorage();
    findMany = vi.fn().mockResolvedValue([]);
    service = make(storage);
  });

  it('chi lay dung thu muc, tra URL phat va anh nho; bo anh con trong so cho xoa', async () => {
    storage.put(`${HOMEPAGE_MEDIA_ROOT}/a/1`);
    storage.put(`${HOMEPAGE_MEDIA_ROOT}/a/2`);
    storage.put(`${PRODUCT_MEDIA_ROOT}/a/3`);
    storage.put('freya/reviews/u/4');
    findMany.mockResolvedValue([{ storageKey: `${HOMEPAGE_MEDIA_ROOT}/a/2` }]);

    const page = await service.listLibrary('homepage');

    expect(page.items.map((i) => i.key)).toEqual([`${HOMEPAGE_MEDIA_ROOT}/a/1`]);
    expect(page.items[0]).toMatchObject({
      url: `https://cdn.test/${HOMEPAGE_MEDIA_ROOT}/a/1.jpg`,
      thumbnailUrl: `https://cdn.test/thumb/${HOMEPAGE_MEDIA_ROOT}/a/1.jpg`,
      width: 800,
    });
    expect((await service.listLibrary('product')).items.map((i) => i.key)).toEqual([
      `${PRODUCT_MEDIA_ROOT}/a/3`,
    ]);
  });

  it('cache 5 phut moi trang; fresh hoac het han thi goi kho lai', async () => {
    storage.put(`${HOMEPAGE_MEDIA_ROOT}/a/1`);
    await service.listLibrary('homepage', null, { now: 0 });
    await service.listLibrary('homepage', null, { now: 60_000 });
    expect(storage.listCalls).toHaveLength(1);
    await service.listLibrary('homepage', null, { now: 60_000, fresh: true });
    await service.listLibrary('homepage', null, { now: 60_000 + 5 * 60_000 + 1 });
    expect(storage.listCalls).toHaveLength(3);
  });

  it('kho tat thi 503 UPLOADS_DISABLED; kho loi thi 503 UPLOADS_UNAVAILABLE', async () => {
    await expect(make(new DisabledImageStorage()).listLibrary('homepage')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    vi.spyOn(storage, 'list').mockRejectedValue(new Error('mang'));
    await expect(service.listLibrary('homepage')).rejects.toMatchObject({
      response: { error: 'UPLOADS_UNAVAILABLE' },
    });
  });
});
