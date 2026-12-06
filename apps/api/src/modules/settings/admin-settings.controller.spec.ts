import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';

import type { UploadsService } from '../uploads/index.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { UpdateShopSettingsDto } from './dto/settings.dto.js';
import type { ShopSettingsService } from './shop-settings.service.js';

describe('AdminSettingsController & UpdateShopSettingsDto', () => {
  it('chấp nhận payload cập nhật đầy đủ hợp lệ cho Việc 82 và Việc 58', async () => {
    const dto = plainToInstance(UpdateShopSettingsDto, {
      shopName: 'F.R.E.Y.A. Flagship',
      taxCode: '0312345678-001',
      hotline: '1900 6868',
      freeShipThreshold: 300000,
      lowStockThreshold: 10,
      homepage: {
        announcement: {
          enabled: true,
          text: 'Miễn phí vận chuyển cho đơn từ 300.000đ',
          linkUrl: '/tim-kiem',
        },
        hero: {
          title: 'Bộ sưu tập mới',
          subtitle: 'Phong cách tối giản',
          imageUrl: '/images/home/hero.webp',
          imageAlt: 'Hero',
          searchPlaceholder: 'áo sơ mi trắng',
          ctaLabel: 'Khám phá ngay',
          ctaUrl: '/danh-muc/ao',
        },
        productBlocks: [
          {
            id: 'newest',
            eyebrow: 'Vừa lên kệ',
            title: 'Hàng mới về',
            source: 'newest',
            query: '',
            limit: 10,
            linkLabel: 'Xem tất cả',
            linkUrl: '/tim-kiem',
            enabled: true,
          },
          {
            id: 'ao-polo',
            eyebrow: 'Gợi ý',
            title: 'Áo Polo bán chạy',
            source: 'category',
            query: 'ao',
            limit: 8,
            linkLabel: 'Xem danh mục Áo',
            linkUrl: '/danh-muc/ao',
            enabled: true,
          },
        ],
        visibility: {
          showCategoryMarquee: true,
          showCategoryBento: true,
          showOccasionTiles: false,
          showAudienceDuo: true,
          showMaterialStory: false,
        },
      },
    });

    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('chấp nhận ngưỡng freeship = 0 (miễn phí mọi đơn)', async () => {
    const dto = plainToInstance(UpdateShopSettingsDto, { freeShipThreshold: 0 });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it.each([
    [{ freeShipThreshold: -1 }, 'freeShipThreshold'],
    [{ freeShipThreshold: null }, 'freeShipThreshold'],
    [{ lowStockThreshold: 0 }, 'lowStockThreshold'],
    [{ lowStockThreshold: 101 }, 'lowStockThreshold'],
    [{ lowStockThreshold: 2.5 }, 'lowStockThreshold'],
    [{ lowStockThreshold: null }, 'lowStockThreshold'],
    [{ shopName: '   ' }, 'shopName'],
    [{ shopName: null }, 'shopName'],
    [{ expectedUpdatedAt: '2026-W01-1' }, 'expectedUpdatedAt'],
    [{ expectedUpdatedAt: '20261203' }, 'expectedUpdatedAt'],
    [{ homepage: [] }, 'homepage'],
    [{ homepage: null }, 'homepage'],
    [{ homepage: { hero: [] } }, 'homepage'],
    [{ homepage: { announcement: [] } }, 'homepage'],
    [{ homepage: { visibility: [] } }, 'homepage'],
    [{ homepage: { productBlocks: [[]] } }, 'homepage'],
    [{ homepage: { hero: { imageUrl: 'javascript:alert(1)' } } }, 'homepage'],
    [{ homepage: { hero: { imageUrl: 'https:example.com/no-slashes.png' } } }, 'homepage'],
    [{ homepage: { hero: { ctaUrl: 'data:text/html,<script>' } } }, 'homepage'],
    [
      { homepage: { announcement: { enabled: true, text: 'Sale', linkUrl: '//evil.com' } } },
      'homepage',
    ],
    [
      {
        homepage: {
          productBlocks: [
            {
              id: 'short-search',
              eyebrow: 'Tìm',
              title: 'Quá ngắn',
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
      'homepage',
    ],
    [
      {
        homepage: {
          productBlocks: [
            {
              id: 'bad',
              eyebrow: 'A',
              title: 'B',
              source: 'invalid',
              query: '',
              limit: 8,
              linkLabel: 'Xem',
              linkUrl: '/tim-kiem',
              enabled: true,
            },
          ],
        },
      },
      'homepage',
    ],
  ])('từ chối payload không hợp lệ: %o', async (payload, _field) => {
    const dto = plainToInstance(UpdateShopSettingsDto, payload);
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('controller uỷ quyền đúng tới ShopSettingsService và UploadsService', async () => {
    const mockSettings = {
      getAdminSettings: vi.fn().mockResolvedValue({ shopName: 'F.R.E.Y.A.' }),
      updateSettings: vi.fn().mockResolvedValue({ shopName: 'FREYA 2' }),
    } as unknown as ShopSettingsService;
    const mockUploads = {
      ticket: vi.fn().mockResolvedValue({ key: 'freya/homepage/admin-1/abc' }),
    } as unknown as UploadsService;

    const controller = new AdminSettingsController(mockSettings, mockUploads);
    const actor = { id: 'admin-1', email: 'admin@example.test', roles: ['ADMIN'] };

    await controller.get();
    expect(mockSettings.getAdminSettings).toHaveBeenCalledTimes(1);

    const dto = plainToInstance(UpdateShopSettingsDto, { shopName: 'FREYA 2' });
    await controller.update(dto, actor);
    expect(mockSettings.updateSettings).toHaveBeenCalledWith(dto, 'admin-1');

    await controller.createUploadTicket(actor);
    expect(mockUploads.ticket).toHaveBeenCalledWith('admin-1', 'homepage');
  });
});
