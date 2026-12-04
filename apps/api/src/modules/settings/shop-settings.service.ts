import { BadRequestException, ConflictException, Injectable, Optional } from '@nestjs/common';
import { Decimal } from 'decimal.js';

import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { UploadsService } from '../uploads/index.js';
import type {
  AdminShopSettingsResponse,
  PublicShopSettingsResponse,
  UpdateHomepageCmsDto,
  UpdateShopSettingsDto,
} from './dto/settings.dto.js';
import {
  cloneDefaultHomepageConfig,
  DEFAULT_FREE_SHIP_THRESHOLD,
  DEFAULT_HOTLINE,
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_SHOP_NAME,
  DEFAULT_TAX_CODE,
  type HomepageCmsConfig,
  isSafeSettingUrl,
  normalizeHomepageConfig,
  SHOP_SETTINGS_AUDIT_ENTITY_ID,
  SHOP_SETTINGS_ID,
  SHOP_SETTINGS_LOCK_KEY,
} from './settings.defaults.js';

interface ShopSettingsSnapshot {
  shopName: string;
  taxCode: string;
  hotline: string;
  freeShipThreshold: string;
  lowStockThreshold: number;
  homepage: HomepageCmsConfig;
  updatedAt: string | null;
}

interface CacheEntry {
  value: ShopSettingsSnapshot;
  expiresAt: number;
}

const CACHE_TTL_MS = 30_000;

@Injectable()
export class ShopSettingsService {
  private cache: CacheEntry | null = null;
  private cacheVersion = 0;
  private readonly cacheTtlMs = process.env.NODE_ENV === 'test' ? 0 : CACHE_TTL_MS;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly uploads?: UploadsService,
  ) {}

  invalidateCache(): void {
    this.cacheVersion += 1;
    this.cache = null;
  }

  private toSnapshot(
    row: {
      shopName: string;
      taxCode: string;
      hotline: string;
      freeShipThreshold: { toFixed: (dp?: number) => string } | string | number;
      lowStockThreshold: number;
      homepageConfig: unknown;
      updatedAt: Date;
    } | null,
  ): ShopSettingsSnapshot {
    if (!row) {
      return {
        shopName: DEFAULT_SHOP_NAME,
        taxCode: DEFAULT_TAX_CODE,
        hotline: DEFAULT_HOTLINE,
        freeShipThreshold: DEFAULT_FREE_SHIP_THRESHOLD,
        lowStockThreshold: DEFAULT_LOW_STOCK_THRESHOLD,
        homepage: cloneDefaultHomepageConfig(),
        updatedAt: null,
      };
    }

    const threshold =
      typeof row.freeShipThreshold === 'object' && row.freeShipThreshold !== null
        ? new Decimal(row.freeShipThreshold.toFixed(2)).toFixed(2)
        : new Decimal(row.freeShipThreshold).toFixed(2);

    return {
      shopName: row.shopName || DEFAULT_SHOP_NAME,
      taxCode: row.taxCode ?? DEFAULT_TAX_CODE,
      hotline: row.hotline ?? DEFAULT_HOTLINE,
      freeShipThreshold: threshold,
      lowStockThreshold: row.lowStockThreshold,
      homepage: normalizeHomepageConfig(row.homepageConfig),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async loadSnapshot(
    tx?: Prisma.TransactionClient,
    bypassCache = false,
  ): Promise<ShopSettingsSnapshot> {
    const useCache = !tx && !bypassCache && this.cacheTtlMs > 0;
    if (useCache && this.cache && this.cache.expiresAt > Date.now()) {
      return this.cache.value;
    }
    const readVersion = this.cacheVersion;
    const db = tx ?? this.prisma;
    const row = await db.shopSetting.findUnique({ where: { id: SHOP_SETTINGS_ID } });
    const snapshot = this.toSnapshot(row);
    // Chi ghi cache neu khong co luot update/invalidate nao xen vao trong luc cho DB.
    if (useCache && readVersion === this.cacheVersion) {
      this.cache = { value: snapshot, expiresAt: Date.now() + this.cacheTtlMs };
    }
    return snapshot;
  }

  async getPublicSettings(): Promise<PublicShopSettingsResponse> {
    const s = await this.loadSnapshot(undefined, false);
    return {
      shopName: s.shopName,
      taxCode: s.taxCode,
      hotline: s.hotline,
      freeShipThreshold: s.freeShipThreshold,
      homepage: s.homepage,
      updatedAt: s.updatedAt,
    };
  }

  /** Admin luon doc thang DB (khong qua cache 30s) de tranh ket vong 409 khi tai lai ban moi nhat. */
  async getAdminSettings(): Promise<AdminShopSettingsResponse> {
    const s = await this.loadSnapshot(undefined, true);
    return {
      shopName: s.shopName,
      taxCode: s.taxCode,
      hotline: s.hotline,
      freeShipThreshold: s.freeShipThreshold,
      lowStockThreshold: s.lowStockThreshold,
      homepage: s.homepage,
      updatedAt: s.updatedAt,
    };
  }

  async getFreeShipThreshold(tx?: Prisma.TransactionClient): Promise<Decimal> {
    const s = await this.loadSnapshot(tx);
    return new Decimal(s.freeShipThreshold);
  }

  async getLowStockThreshold(tx?: Prisma.TransactionClient): Promise<number> {
    const s = await this.loadSnapshot(tx);
    return s.lowStockThreshold;
  }

  private assertSafeHomepageUrls(patch: UpdateHomepageCmsDto): void {
    const candidates: Array<[string, string | undefined]> = [
      ['homepage.announcement.linkUrl', patch.announcement?.linkUrl],
      ['homepage.hero.imageUrl', patch.hero?.imageUrl],
      ['homepage.hero.ctaUrl', patch.hero?.ctaUrl],
    ];
    for (const block of patch.productBlocks ?? []) {
      candidates.push([`homepage.productBlocks.${block.id}.linkUrl`, block.linkUrl]);
      if (block.source === 'search' && (block.query ?? '').trim().length < 2) {
        throw new BadRequestException({
          error: 'INVALID_BLOCK_QUERY',
          message: 'Từ khóa tìm kiếm cho khối sản phẩm cần ít nhất 2 ký tự.',
        });
      }
    }
    for (const [field, url] of candidates) {
      if (url !== undefined && !isSafeSettingUrl(url)) {
        throw new BadRequestException({
          error: 'INVALID_SETTING_URL',
          message: `URL không an toàn tại trường ${field}.`,
        });
      }
    }
  }

  private mergeHomepage(
    current: HomepageCmsConfig,
    patch: UpdateHomepageCmsDto | undefined,
    resolvedHeroImageUrl?: string,
  ): HomepageCmsConfig {
    if (!patch) return current;
    const merged: HomepageCmsConfig = {
      announcement: {
        ...current.announcement,
        ...(patch.announcement?.enabled !== undefined
          ? { enabled: patch.announcement.enabled }
          : {}),
        ...(patch.announcement?.text !== undefined ? { text: patch.announcement.text.trim() } : {}),
        ...(patch.announcement?.linkUrl !== undefined
          ? { linkUrl: patch.announcement.linkUrl.trim() }
          : {}),
      },
      hero: {
        ...current.hero,
        ...(patch.hero?.title !== undefined ? { title: patch.hero.title.trim() } : {}),
        ...(patch.hero?.subtitle !== undefined ? { subtitle: patch.hero.subtitle.trim() } : {}),
        ...(patch.hero?.imageUrl !== undefined
          ? { imageUrl: patch.hero.imageUrl.trim() || current.hero.imageUrl }
          : {}),
        ...(resolvedHeroImageUrl ? { imageUrl: resolvedHeroImageUrl } : {}),
        ...(patch.hero?.imageAlt !== undefined ? { imageAlt: patch.hero.imageAlt.trim() } : {}),
        ...(patch.hero?.searchPlaceholder !== undefined
          ? { searchPlaceholder: patch.hero.searchPlaceholder.trim() }
          : {}),
        ...(patch.hero?.ctaLabel !== undefined ? { ctaLabel: patch.hero.ctaLabel.trim() } : {}),
        ...(patch.hero?.ctaUrl !== undefined ? { ctaUrl: patch.hero.ctaUrl.trim() } : {}),
      },
      productBlocks: patch.productBlocks
        ? patch.productBlocks.map((b) => ({
            id: b.id.trim(),
            eyebrow: (b.eyebrow ?? '').trim(),
            title: b.title.trim(),
            source: b.source,
            query: (b.query ?? '').trim(),
            limit: b.limit,
            linkLabel: (b.linkLabel ?? 'Xem tất cả').trim(),
            linkUrl: (b.linkUrl ?? '/tim-kiem').trim(),
            enabled: b.enabled,
          }))
        : current.productBlocks,
      visibility: {
        ...current.visibility,
        ...(patch.visibility?.showCategoryMarquee !== undefined
          ? { showCategoryMarquee: patch.visibility.showCategoryMarquee }
          : {}),
        ...(patch.visibility?.showCategoryBento !== undefined
          ? { showCategoryBento: patch.visibility.showCategoryBento }
          : {}),
        ...(patch.visibility?.showOccasionTiles !== undefined
          ? { showOccasionTiles: patch.visibility.showOccasionTiles }
          : {}),
        ...(patch.visibility?.showAudienceDuo !== undefined
          ? { showAudienceDuo: patch.visibility.showAudienceDuo }
          : {}),
        ...(patch.visibility?.showMaterialStory !== undefined
          ? { showMaterialStory: patch.visibility.showMaterialStory }
          : {}),
      },
    };
    return normalizeHomepageConfig(merged);
  }

  async updateSettings(
    dto: UpdateShopSettingsDto,
    actorUserId: string,
  ): Promise<AdminShopSettingsResponse> {
    if (dto.homepage) {
      this.assertSafeHomepageUrls(dto.homepage);
    }

    let expectedDate: Date | null = null;
    if (dto.expectedUpdatedAt !== undefined) {
      expectedDate = new Date(dto.expectedUpdatedAt);
      if (Number.isNaN(expectedDate.getTime())) {
        throw new BadRequestException({
          error: 'INVALID_EXPECTED_UPDATED_AT',
          message: 'expectedUpdatedAt không phải mốc thời gian ISO 8601 hợp lệ.',
        });
      }
    }

    const uploadKey = dto.homepage?.hero?.imageUploadKey?.trim();
    let resolvedHeroImageUrl: string | undefined;
    if (uploadKey) {
      if (!this.uploads) {
        throw new BadRequestException('Chưa kích hoạt dịch vụ tải ảnh cho banner trang chủ.');
      }
      const [resolved] = await this.uploads.resolveMedia(actorUserId, 'homepage', [uploadKey]);
      if (!resolved) {
        throw new BadRequestException('Không xác minh được ảnh banner vừa tải lên.');
      }
      resolvedHeroImageUrl = resolved.url;
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Tuan tu hoa moi luot ghi ban ghi singleton trong Postgres de chong lost update / dua CAS.
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SHOP_SETTINGS_LOCK_KEY})`;
      }

      const existing = await tx.shopSetting.findUnique({ where: { id: SHOP_SETTINGS_ID } });

      if (expectedDate && existing) {
        if (existing.updatedAt.toISOString() !== expectedDate.toISOString()) {
          throw new ConflictException({
            error: 'SETTINGS_CONFLICT',
            message: 'Cài đặt vừa được cập nhật ở nơi khác. Tải lại trang để xem bản mới nhất.',
          });
        }
      }

      const current = this.toSnapshot(existing);
      const nextShopName = dto.shopName !== undefined ? dto.shopName.trim() : current.shopName;
      if (!nextShopName) {
        throw new BadRequestException('Tên shop không được để trống.');
      }
      const nextTaxCode = dto.taxCode !== undefined ? dto.taxCode.trim() : current.taxCode;
      const nextHotline = dto.hotline !== undefined ? dto.hotline.trim() : current.hotline;
      const nextFreeShipThreshold =
        dto.freeShipThreshold !== undefined
          ? new Decimal(dto.freeShipThreshold).toFixed(2)
          : current.freeShipThreshold;
      const nextLowStockThreshold =
        dto.lowStockThreshold !== undefined ? dto.lowStockThreshold : current.lowStockThreshold;
      const nextHomepage = this.mergeHomepage(current.homepage, dto.homepage, resolvedHeroImageUrl);

      if (uploadKey && this.uploads) {
        await this.uploads.attach(actorUserId, [uploadKey], tx, { purpose: 'homepage' });
      }

      const now = new Date();
      const nextUpdatedAt =
        existing && now.getTime() <= existing.updatedAt.getTime()
          ? new Date(existing.updatedAt.getTime() + 1)
          : now;

      const saved = await tx.shopSetting.upsert({
        where: { id: SHOP_SETTINGS_ID },
        create: {
          id: SHOP_SETTINGS_ID,
          shopName: nextShopName,
          taxCode: nextTaxCode,
          hotline: nextHotline,
          freeShipThreshold: nextFreeShipThreshold,
          lowStockThreshold: nextLowStockThreshold,
          homepageConfig: nextHomepage as unknown as Prisma.InputJsonValue,
          updatedAt: nextUpdatedAt,
        },
        update: {
          shopName: nextShopName,
          taxCode: nextTaxCode,
          hotline: nextHotline,
          freeShipThreshold: nextFreeShipThreshold,
          lowStockThreshold: nextLowStockThreshold,
          homepageConfig: nextHomepage as unknown as Prisma.InputJsonValue,
          updatedAt: nextUpdatedAt,
        },
      });

      const changedFields: string[] = [];
      if (dto.shopName !== undefined) changedFields.push('shopName');
      if (dto.taxCode !== undefined) changedFields.push('taxCode');
      if (dto.hotline !== undefined) changedFields.push('hotline');
      if (dto.freeShipThreshold !== undefined) changedFields.push('freeShipThreshold');
      if (dto.lowStockThreshold !== undefined) changedFields.push('lowStockThreshold');
      if (dto.homepage !== undefined) changedFields.push('homepage');

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'SHOP_SETTINGS_UPDATED',
          entityType: 'SHOP_SETTINGS',
          entityId: SHOP_SETTINGS_AUDIT_ENTITY_ID,
          metadata: {
            changedFields,
            freeShipThreshold: nextFreeShipThreshold,
            lowStockThreshold: nextLowStockThreshold,
          } as Prisma.InputJsonValue,
        },
      });

      return this.toSnapshot(saved);
    });

    this.invalidateCache();
    return {
      shopName: updated.shopName,
      taxCode: updated.taxCode,
      hotline: updated.hotline,
      freeShipThreshold: updated.freeShipThreshold,
      lowStockThreshold: updated.lowStockThreshold,
      homepage: updated.homepage,
      updatedAt: updated.updatedAt,
    };
  }
}
