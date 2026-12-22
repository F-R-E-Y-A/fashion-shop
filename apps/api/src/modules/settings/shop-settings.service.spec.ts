import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { UploadsService } from '../uploads/index.js';
import {
  DEFAULT_FREE_SHIP_THRESHOLD,
  DEFAULT_HOMEPAGE_CONFIG,
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_SHOP_NAME,
  normalizeHomepageConfig,
  SHOP_SETTINGS_AUDIT_ENTITY_ID,
  SHOP_SETTINGS_ID,
} from './settings.defaults.js';
import { ShopSettingsService } from './shop-settings.service.js';

function createMockRow(overrides: Record<string, unknown> = {}) {
  const updatedAt = new Date('2026-12-03T10:00:00.000Z');
  return {
    id: SHOP_SETTINGS_ID,
    shopName: 'F.R.E.Y.A.',
    taxCode: '0312345678',
    hotline: '1900 6868',
    freeShipThreshold: new Decimal('500000.00'),
    lowStockThreshold: 5,
    homepageConfig: DEFAULT_HOMEPAGE_CONFIG,
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  };
}

function setup(
  overrides: {
    findUnique?: ReturnType<typeof vi.fn>;
    upsert?: ReturnType<typeof vi.fn>;
    auditCreate?: ReturnType<typeof vi.fn>;
    resolveMedia?: ReturnType<typeof vi.fn>;
    attach?: ReturnType<typeof vi.fn>;
  } = {},
) {
  const findUnique = overrides.findUnique ?? vi.fn().mockResolvedValue(null);
  const upsert = overrides.upsert ?? vi.fn().mockResolvedValue(createMockRow());
  const auditCreate = overrides.auditCreate ?? vi.fn().mockResolvedValue({ id: 'audit-1' });
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(0),
    shopSetting: { findUnique, upsert },
    auditLog: { create: auditCreate },
  };
  const prisma = {
    shopSetting: { findUnique, upsert },
    $transaction: vi.fn().mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)),
  } as unknown as PrismaService;

  const uploads = {
    resolveMedia: overrides.resolveMedia ?? vi.fn().mockResolvedValue([]),
    attach: overrides.attach ?? vi.fn().mockResolvedValue(undefined),
  } as unknown as UploadsService;

  const service = new ShopSettingsService(prisma, uploads);
  return { service, prisma, tx, findUnique, upsert, auditCreate, uploads };
}

describe('ShopSettingsService', () => {
  it('trả về giá trị mặc định an toàn khi bảng shop_settings chưa có bản ghi', async () => {
    const { service } = setup();

    const admin = await service.getAdminSettings();
    expect(admin.shopName).toBe(DEFAULT_SHOP_NAME);
    expect(admin.freeShipThreshold).toBe(DEFAULT_FREE_SHIP_THRESHOLD);
    expect(admin.lowStockThreshold).toBe(DEFAULT_LOW_STOCK_THRESHOLD);
    expect(admin.homepage.hero.title).toBe(DEFAULT_HOMEPAGE_CONFIG.hero.title);
    expect(admin.homepage.productBlocks).toHaveLength(2);
    expect(admin.updatedAt).toBeNull();
  });

  it('endpoint công khai trả thông tin shop + ngưỡng freeship + CMS nhưng ẩn lowStockThreshold', async () => {
    const row = createMockRow({
      shopName: 'FREYA Boutique',
      taxCode: '0319999999',
      hotline: '0909 123 456',
      freeShipThreshold: new Decimal('350000.00'),
      lowStockThreshold: 12,
    });
    const { service } = setup({ findUnique: vi.fn().mockResolvedValue(row) });

    const pub = await service.getPublicSettings();
    expect(pub.shopName).toBe('FREYA Boutique');
    expect(pub.taxCode).toBe('0319999999');
    expect(pub.hotline).toBe('0909 123 456');
    expect(pub.freeShipThreshold).toBe('350000.00');
    expect(pub.homepage.hero.title).toBe(DEFAULT_HOMEPAGE_CONFIG.hero.title);
    expect('lowStockThreshold' in pub).toBe(false);
  });

  it('đọc ngưỡng freeship và tồn thấp động từ bản ghi đã lưu (hỗ trợ chạy trong transaction)', async () => {
    const row = createMockRow({
      freeShipThreshold: new Decimal('300000.00'),
      lowStockThreshold: 12,
    });
    const { service } = setup({ findUnique: vi.fn().mockResolvedValue(row) });
    const tx = {
      shopSetting: { findUnique: vi.fn().mockResolvedValue(row) },
    };

    const freeShip = await service.getFreeShipThreshold(tx as never);
    const lowStock = await service.getLowStockThreshold(tx as never);

    expect(freeShip.toFixed(2)).toBe('300000.00');
    expect(lowStock).toBe(12);
    expect(tx.shopSetting.findUnique).toHaveBeenCalledTimes(2);
  });

  it('cập nhật cài đặt shop + CMS trang chủ, ghi audit log và xoá cache ngay', async () => {
    const existing = createMockRow();
    const updated = createMockRow({
      shopName: 'FREYA Flagship',
      taxCode: '0318888888',
      hotline: '1800 9999',
      freeShipThreshold: new Decimal('250000.00'),
      lowStockThreshold: 8,
      homepageConfig: {
        ...DEFAULT_HOMEPAGE_CONFIG,
        announcement: {
          enabled: true,
          text: 'Freeship đơn từ 250.000đ toàn quốc',
          linkUrl: '/tim-kiem',
        },
        hero: {
          ...DEFAULT_HOMEPAGE_CONFIG.hero,
          title: 'Bộ sưu tập Thu Đông 2026',
        },
      },
      updatedAt: new Date('2026-12-03T11:00:00.000Z'),
    });
    const { service, upsert, auditCreate } = setup({
      findUnique: vi.fn().mockResolvedValue(existing),
      upsert: vi.fn().mockResolvedValue(updated),
    });

    const result = await service.updateSettings(
      {
        shopName: '  FREYA Flagship  ',
        taxCode: '0318888888',
        hotline: '1800 9999',
        freeShipThreshold: 250_000,
        lowStockThreshold: 8,
        expectedUpdatedAt: existing.updatedAt.toISOString(),
        homepage: {
          announcement: {
            enabled: true,
            text: 'Freeship đơn từ 250.000đ toàn quốc',
            linkUrl: '/tim-kiem',
          },
          hero: {
            title: 'Bộ sưu tập Thu Đông 2026',
          },
        },
      },
      'admin-uuid-1',
    );

    expect(result.shopName).toBe('FREYA Flagship');
    expect(result.freeShipThreshold).toBe('250000.00');
    expect(result.lowStockThreshold).toBe(8);
    expect(result.homepage.announcement.enabled).toBe(true);
    expect(result.homepage.hero.title).toBe('Bộ sưu tập Thu Đông 2026');
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: 'admin-uuid-1',
        action: 'SHOP_SETTINGS_UPDATED',
        entityType: 'SHOP_SETTINGS',
        entityId: SHOP_SETTINGS_AUDIT_ENTITY_ID,
      }),
    });
  });

  it('ADR-238 quyền lợi 1: ngưỡng freeship thành viên mặc định 350.000đ, không cao hơn ngưỡng chung khi đọc', async () => {
    const { service } = setup({
      findUnique: vi
        .fn()
        .mockResolvedValueOnce(createMockRow({ memberFreeShipThreshold: new Decimal('350000.00') }))
        .mockResolvedValueOnce(
          createMockRow({
            freeShipThreshold: new Decimal('300000.00'),
            memberFreeShipThreshold: new Decimal('350000.00'),
          }),
        ),
    });
    const pub = await service.getPublicSettings();
    expect(pub.memberFreeShipThreshold).toBe('350000.00');
    // Admin chi ha nguong chung: thanh vien dung so nho hon, khong bao gio chiu nguong cao hon khach.
    const lowered = await service.getFreeShipThresholds();
    expect(lowered.member.toFixed(2)).toBe('300000.00');
    expect(lowered.guest.toFixed(2)).toBe('300000.00');
  });

  it('ADR-238 quyền lợi 1: gửi ngưỡng thành viên cao hơn ngưỡng chung thì 400, không ghi gì', async () => {
    const { service, upsert } = setup({ findUnique: vi.fn().mockResolvedValue(createMockRow()) });
    await expect(
      service.updateSettings({ memberFreeShipThreshold: 600_000 }, 'admin-uuid-1'),
    ).rejects.toThrow(BadRequestException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('trả 409 SETTINGS_CONFLICT khi expectedUpdatedAt không khớp bản mới nhất', async () => {
    const existing = createMockRow({ updatedAt: new Date('2026-12-03T12:00:00.000Z') });
    const { service } = setup({
      findUnique: vi.fn().mockResolvedValue(existing),
    });

    await expect(
      service.updateSettings(
        {
          freeShipThreshold: 400_000,
          expectedUpdatedAt: '2026-12-03T10:00:00.000Z',
        },
        'admin-uuid-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('gắn ảnh hero đã tải lên qua UploadsService khi truyền imageUploadKey', async () => {
    const existing = createMockRow();
    const resolvedUrl =
      'https://res.cloudinary.com/demo/image/upload/v1/freya/homepage/u1/hero.webp';
    const upsert = vi.fn().mockImplementation(async ({ update }) =>
      createMockRow({
        homepageConfig: update.homepageConfig,
        updatedAt: new Date('2026-12-03T12:30:00.000Z'),
      }),
    );
    const { service, uploads } = setup({
      findUnique: vi.fn().mockResolvedValue(existing),
      upsert,
      resolveMedia: vi.fn().mockResolvedValue([
        {
          key: 'freya/homepage/admin-1/banner-1',
          url: resolvedUrl,
          thumbnailUrl: resolvedUrl,
        },
      ]),
    });

    const result = await service.updateSettings(
      {
        homepage: {
          hero: {
            imageUploadKey: 'freya/homepage/admin-1/banner-1',
          },
        },
      },
      'admin-1',
    );

    expect(uploads.resolveMedia).toHaveBeenCalledWith('admin-1', 'homepage', [
      'freya/homepage/admin-1/banner-1',
    ]);
    expect(uploads.attach).toHaveBeenCalledTimes(1);
    expect(result.homepage.hero.imageUrl).toBe(resolvedUrl);
  });

  it('từ chối URL độc hại (javascript:, data:, //evil.com) ngay ở tầng service', async () => {
    const { service } = setup();

    await expect(
      service.updateSettings(
        {
          homepage: {
            hero: { imageUrl: 'javascript:alert(1)' },
          },
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateSettings(
        {
          homepage: {
            announcement: { enabled: true, text: 'Sale', linkUrl: '//evil.example/phish' },
          },
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('từ chối expectedUpdatedAt không parse được thành Date (400) và từ khóa tìm kiếm 1 ký tự (400)', async () => {
    const { service } = setup();

    await expect(
      service.updateSettings({ expectedUpdatedAt: '2026-W01-1' }, 'admin-1'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateSettings(
        {
          homepage: {
            productBlocks: [
              {
                id: 's1',
                eyebrow: '',
                title: 'Tìm kiếm',
                source: 'search',
                query: 'M',
                limit: 8,
                linkLabel: 'Xem',
                linkUrl: '/tim-kiem',
                enabled: true,
              },
            ],
          },
        },
        'admin-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('getAdminSettings luôn đọc thẳng DB (bỏ qua cache) và updateSettings khoá pg_advisory_xact_lock', async () => {
    const row1 = createMockRow({ shopName: 'Ban 1' });
    const row2 = createMockRow({ shopName: 'Ban 2' });
    const findUnique = vi.fn().mockResolvedValueOnce(row1).mockResolvedValueOnce(row2);
    const { service, tx } = setup({ findUnique });
    // Bat cache TTL gia lap moi truong production
    (service as unknown as { cacheTtlMs: number }).cacheTtlMs = 30_000;

    const pub = await service.getPublicSettings();
    expect(pub.shopName).toBe('Ban 1');

    // Admin phai doc thang DB (thay Ban 2), khong bi ket cache 30s
    const admin = await service.getAdminSettings();
    expect(admin.shopName).toBe('Ban 2');
    expect(findUnique).toHaveBeenCalledTimes(2);

    await service.updateSettings({ shopName: 'Ban 3' }, 'admin-1');
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('normalizeHomepageConfig sinh id duy nhất khi nhiều khối bị trùng fallback id', () => {
    const normalized = normalizeHomepageConfig({
      productBlocks: [
        { id: 'block-2', title: 'Khối A', source: 'newest', limit: 4, enabled: true },
        { id: 'block-2', title: 'Khối B', source: 'featured', limit: 4, enabled: true },
      ],
    });
    const ids = normalized.productBlocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(2);
  });
  describe('ADR-218 cau hinh trang chu v2 khi ghi', () => {
    const legacyRow = () =>
      createMockRow({
        homepageConfig: {
          ...DEFAULT_HOMEPAGE_CONFIG,
          occasionTiles: undefined,
          visibility: {
            showCategoryMarquee: true,
            showCategoryBento: true,
            showOccasionTiles: true,
            showAudienceDuo: true,
            showMaterialStory: true,
          },
        },
      });
    const savedConfig = (upsert: ReturnType<typeof vi.fn>) =>
      (upsert.mock.calls[0]![0] as { update: { homepageConfig: Record<string, unknown> } }).update
        .homepageConfig;

    it('nhan khoa cu cua trang quan tri cu, chi luu dang moi', async () => {
      const upsert = vi
        .fn()
        .mockImplementation((args: { update: Record<string, unknown> }) =>
          Promise.resolve(createMockRow(args.update)),
        );
      const { service } = setup({ findUnique: vi.fn().mockResolvedValue(legacyRow()), upsert });

      const result = await service.updateSettings(
        {
          homepage: {
            visibility: {
              showCategoryBento: false,
              showAudienceDuo: false,
              showCategoryMarquee: true,
              showMaterialStory: false,
            },
          },
        },
        'admin-1',
      );

      const stored = savedConfig(upsert);
      expect(stored.visibility).toEqual({
        showOccasionTiles: true,
        showLooks: true,
        showCategoryTiles: false,
        showAudienceLinks: false,
      });
      expect(stored.occasionTiles).toHaveLength(4);
      // Phan hoi van kem khoa cu de web cu doc duoc.
      expect(result.homepage.visibility).toMatchObject({
        showCategoryTiles: false,
        showCategoryBento: false,
        showAudienceDuo: false,
        showCategoryMarquee: false,
      });
    });

    it('hero.imageUrl rong nghia la dung bieu tuong, khong con giu anh cu', async () => {
      const upsert = vi
        .fn()
        .mockImplementation((args: { update: Record<string, unknown> }) =>
          Promise.resolve(createMockRow(args.update)),
        );
      const withImage = createMockRow({
        homepageConfig: {
          ...DEFAULT_HOMEPAGE_CONFIG,
          hero: { ...DEFAULT_HOMEPAGE_CONFIG.hero, imageUrl: '/anh/hero-2.webp' },
        },
      });
      const { service } = setup({ findUnique: vi.fn().mockResolvedValue(withImage), upsert });

      const result = await service.updateSettings(
        { homepage: { hero: { imageUrl: '' } } },
        'admin-1',
      );
      expect((savedConfig(upsert).hero as { imageUrl: string }).imageUrl).toBe('');
      expect(result.homepage.hero.imageUrl).toBe('');
    });

    it('occasionTiles: chi nhan dip dang bat, ma nhan ca dang cong-so', async () => {
      const upsert = vi
        .fn()
        .mockImplementation((args: { update: Record<string, unknown> }) =>
          Promise.resolve(createMockRow(args.update)),
        );
      const { service } = setup({ upsert });
      const activeOccasionCodes = vi.fn().mockResolvedValue(['CONG_SO', 'THE_THAO']);
      service.registerOccasionSource({ activeOccasionCodes });

      await service.updateSettings(
        {
          homepage: {
            occasionTiles: [
              { id: 'di-lam', occasionCode: 'cong-so', label: 'Đi làm', imageUrl: '' },
              { id: 'tap', occasionCode: 'THE_THAO' },
            ],
          },
        },
        'admin-1',
      );
      expect(savedConfig(upsert).occasionTiles).toEqual([
        { id: 'di-lam', occasionCode: 'CONG_SO', label: 'Đi làm', imageUrl: '' },
        { id: 'tap', occasionCode: 'THE_THAO', label: '', imageUrl: '' },
      ]);

      await expect(
        service.updateSettings(
          { homepage: { occasionTiles: [{ id: 'x', occasionCode: 'DU_LICH' }] } },
          'admin-1',
        ),
      ).rejects.toThrow(UnprocessableEntityException);
      await expect(
        service.updateSettings(
          {
            homepage: {
              occasionTiles: [
                { id: 'a', occasionCode: 'CONG_SO' },
                { id: 'b', occasionCode: 'cong-so' },
              ],
            },
          },
          'admin-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(upsert).toHaveBeenCalledTimes(1);
    });

    it('chua co nguon dip mac (products chua dang ky) thi tu choi 503 thay vi luu ma chua kiem', async () => {
      const { service, upsert } = setup();
      await expect(
        service.updateSettings(
          { homepage: { occasionTiles: [{ id: 'a', occasionCode: 'CONG_SO' }] } },
          'admin-1',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(upsert).not.toHaveBeenCalled();
    });
  });
});
