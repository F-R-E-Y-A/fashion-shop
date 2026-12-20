import { createHmac } from 'node:crypto';

import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { RateLimitedException } from '../../common/rate-limit/rate-limited.exception.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { RateLimiter, type RateLimitResult } from '../../infra/rate-limit/rate-limiter.js';
import {
  IMAGE_FORMATS,
  IMAGE_MAX_BYTES,
  ImageStorage,
  type StoredImage,
} from '../../infra/storage/image-storage.js';
import type {
  UploadConfigResponse,
  UploadPurpose,
  UploadTicketResponse,
} from './dto/upload.dto.js';
import { MEDIA_KEY_PATTERN } from './media-key.js';

/** Moi nguoi mot thu muc: khoa cua nguoi khac khong bao gio qua duoc buoc kiem tien to. */
export const REVIEW_MEDIA_ROOT = 'freya/reviews';
/** Anh kem yeu cau tra hang (ADR-067): cung luat kiem, thu muc rieng. */
export const RETURN_MEDIA_ROOT = 'freya/returns';
/** Anh san pham quan tri (ADR-109): cap qua duong rieng co kiem vai ADMIN. */
export const PRODUCT_MEDIA_ROOT = 'freya/products';
/** Anh banner CMS trang chu (PH-03): cap qua duong rieng co kiem vai ADMIN. */
export const HOMEPAGE_MEDIA_ROOT = 'freya/homepage';
const MEDIA_ROOTS: Record<UploadPurpose, string> = {
  review: REVIEW_MEDIA_ROOT,
  return: RETURN_MEDIA_ROOT,
  product: PRODUCT_MEDIA_ROOT,
  homepage: HOMEPAGE_MEDIA_ROOT,
};
/** Phieu upload het han sau 1 gio (Cloudinary `TICKET_TTL_SECONDS = 60 * 60`). */
export const UPLOAD_TICKET_TTL_MS = 60 * 60 * 1000;
/** Phieu moi gio moi tai khoan: mot danh gia toi da 5 anh, du cho vai lan thu lai. */
const TICKETS_PER_HOUR = 30;
/** Cloudinary bao JPEG la jpg; nhan ca jpeg cho kho khac. */
const ACCEPTED_FORMATS = new Set<string>([...IMAGE_FORMATS, 'jpeg']);

export interface AttachMediaOptions {
  /** Neu dat 'product', siet thoi han phieu 1 gio thay vi doi worker don 24h. */
  purpose?: UploadPurpose;
  now?: Date;
}

/** Thu muc quan tri duoc xem trong thu vien anh; anh khach (danh gia, tra hang) khong lo ra. */
export const LIBRARY_FOLDERS = ['homepage', 'product'] as const;
export type LibraryFolder = (typeof LIBRARY_FOLDERS)[number];
/** Admin API Cloudinary goi Free 500 lenh/gio: cache 5 phut moi trang, tran 50 trang. */
const LIBRARY_CACHE_TTL_MS = 5 * 60 * 1000;
const LIBRARY_CACHE_MAX = 50;
const LIBRARY_PAGE_SIZE = 48;

export interface LibraryImage extends ResolvedMedia {
  width: number | null;
  height: number | null;
}

export interface LibraryPage {
  items: LibraryImage[];
  nextCursor: string | null;
}

export interface ResolvedMedia {
  key: string;
  url: string;
  thumbnailUrl: string;
}

/**
 * Cap phieu tai anh va kiem anh truoc khi phan he khac gan vao du lieu (ADR-055). Phan he goi
 * (reviews) chi nhan URL da kiem, khong tu tin khoa do trinh duyet gui len. Moi anh chua gan nam
 * trong so `media_uploads` (ADR-056) de MediaCleanupService don theo lo.
 */
@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private readonly libraryCache = new Map<string, { at: number; page: LibraryPage }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ImageStorage,
    private readonly limiter: RateLimiter,
    private readonly config: ConfigService<Env, true>,
  ) {}

  get enabled(): boolean {
    return this.storage.enabled;
  }

  uploadConfig(): UploadConfigResponse {
    return {
      enabled: this.storage.enabled,
      maxBytes: IMAGE_MAX_BYTES,
      formats: [...IMAGE_FORMATS],
    };
  }

  /** Moi muc dich mot thu muc goc; them muc dich moi (anh san pham) thi them nhanh o day. */
  async ticket(userId: string, purpose: UploadPurpose): Promise<UploadTicketResponse> {
    this.assertEnabled();
    await this.enforceRate(userId);
    const root = MEDIA_ROOTS[purpose];
    const ticket = this.storage.createUploadTicket(`${root}/${userId}`);
    // Ghi so truoc khi tra phieu: anh nao len kho bang phieu nay cung co dong de don neu bi bo.
    await this.prisma.mediaUpload.create({ data: { storageKey: ticket.key, ownerId: userId } });
    return { ...ticket, maxBytes: IMAGE_MAX_BYTES, formats: [...IMAGE_FORMATS] };
  }

  /**
   * Kiem moi khoa: dung thu muc cua nguoi nay, da co tren kho, dung dinh dang va co. Kiem tien to cho
   * ca lo truoc, roi hoi kho SONG SONG: N anh mot luot cho thay vi N luot noi tiep. So lenh Admin API
   * khong doi (mot lenh mot anh), chi giam thoi gian cho. Anh sai dinh dang hay qua co vao hang xoa.
   */
  resolveReviewMedia(userId: string, keys: readonly string[]): Promise<ResolvedMedia[]> {
    return this.resolveMedia(userId, 'review', keys);
  }

  /** Nhu resolveReviewMedia, cho moi muc dich: khoa phai nam trong thu muc cua muc dich do. */
  async resolveMedia(
    userId: string,
    purpose: UploadPurpose,
    keys: readonly string[],
  ): Promise<ResolvedMedia[]> {
    if (keys.length === 0) return [];
    this.assertEnabled();
    if (new Set(keys).size !== keys.length) throw invalidMedia('Một ảnh bị gửi hai lần.');
    const prefix = `${MEDIA_ROOTS[purpose]}/${userId}/`;
    // Mau khoa chan `.`/`..`/doan rong truoc ca so lan kho (BUG-020): qua tien to chua du.
    if (
      keys.some(
        (key) =>
          !MEDIA_KEY_PATTERN.test(key) || !key.startsWith(prefix) || key.length === prefix.length,
      )
    ) {
      throw invalidMedia('Ảnh không thuộc phiên tải lên của bạn.');
    }
    // Khoa tu che hoac da gan thi khong ton lenh Admin API (BUG-056): chi hoi kho khi con phieu cho.
    const pending = await this.prisma.mediaUpload.count({
      where: { storageKey: { in: [...keys] }, ownerId: userId, status: 'PENDING' },
    });
    if (pending !== keys.length) throw expiredMedia();
    const images = await Promise.all(keys.map((key) => this.inspect(key)));
    if (images.some((image) => image === null)) {
      throw invalidMedia('Ảnh chưa tải lên xong hoặc đã bị xoá.');
    }
    const rejected = keys.filter((_, index) => {
      const image = images[index]!;
      return !ACCEPTED_FORMATS.has(image.format) || image.bytes > IMAGE_MAX_BYTES;
    });
    if (rejected.length > 0) {
      await this.queueRemoval(this.prisma, userId, rejected);
      throw invalidMedia('Ảnh phải là JPG, PNG hoặc WebP và không quá 5 MB.');
    }
    return keys.map((key) => ({
      key,
      url: this.storage.deliveryUrl(key),
      thumbnailUrl: this.storage.thumbnailUrl(key),
    }));
  }

  /**
   * Goi TRONG giao dich cua phan he gan anh: lay dong PENDING cua tung khoa bang mot lenh DELETE co
   * dieu kien. Worker da nhan dong (DELETING) hay da don thi thieu dong, 422 va giao dich rollback:
   * khong bao gio gan anh dang bi xoa. Rieng `product` siet them han phieu 1 gio ke tu luc cap.
   */
  async attach(
    userId: string,
    keys: readonly string[],
    transaction: Prisma.TransactionClient,
    options?: AttachMediaOptions,
  ): Promise<void> {
    if (keys.length === 0) return;
    const productCutoff =
      options?.purpose === 'product'
        ? new Date((options.now ?? new Date()).getTime() - UPLOAD_TICKET_TTL_MS)
        : undefined;
    const taken = await transaction.mediaUpload.deleteMany({
      where: {
        storageKey: { in: [...keys] },
        ownerId: userId,
        status: 'PENDING',
        ...(productCutoff ? { createdAt: { gt: productCutoff } } : {}),
      },
    });
    if (taken.count !== keys.length) {
      throw expiredMedia();
    }
  }

  /** Goi TRONG giao dich: anh go khoi du lieu vao hang xoa; rollback thi khong anh nao bi xoa nham. */
  async release(
    userId: string,
    keys: readonly string[],
    transaction: Prisma.TransactionClient,
  ): Promise<void> {
    await this.queueRemoval(transaction, userId, keys);
  }

  /** Dong PENDING doi sang DISCARDED; khoa chua co dong (anh gan truoc khi co so) thi them dong. */
  private async queueRemoval(
    client: Prisma.TransactionClient,
    userId: string,
    keys: readonly string[],
  ): Promise<void> {
    if (keys.length === 0) return;
    await client.mediaUpload.updateMany({
      where: { storageKey: { in: [...keys] }, status: 'PENDING' },
      data: { status: 'DISCARDED' },
    });
    await client.mediaUpload.createMany({
      data: keys.map((storageKey) => ({
        storageKey,
        ownerId: userId,
        status: 'DISCARDED' as const,
      })),
      skipDuplicates: true,
    });
  }

  /**
   * Thu vien anh quan tri: anh da gan vao du lieu trong thu muc san pham hoac trang chu. Bo anh con
   * trong so `media_uploads` (chua gan hoac cho xoa) vi bo don se xoa chung. Cache theo trang de
   * mo hop chon anh nhieu lan khong ton han muc Admin API; `fresh` bo qua cache.
   */
  async listLibrary(
    folder: LibraryFolder,
    cursor: string | null = null,
    options: { fresh?: boolean; now?: number } = {},
  ): Promise<LibraryPage> {
    this.assertEnabled();
    const now = options.now ?? Date.now();
    const cacheKey = `${folder}|${cursor ?? ''}`;
    const cached = this.libraryCache.get(cacheKey);
    if (!options.fresh && cached && now - cached.at < LIBRARY_CACHE_TTL_MS) return cached.page;

    let raw: Awaited<ReturnType<ImageStorage['list']>>;
    try {
      raw = await this.storage.list(MEDIA_ROOTS[folder], cursor, LIBRARY_PAGE_SIZE);
    } catch (error) {
      this.logger.warn(`Kho anh loi khi liet ke: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        error: 'UPLOADS_UNAVAILABLE',
        message: 'Kho ảnh đang lỗi, hãy thử lại sau ít phút.',
      });
    }
    const keys = raw.items.map((item) => item.key);
    const pending = keys.length
      ? await this.prisma.mediaUpload.findMany({
          where: { storageKey: { in: keys } },
          select: { storageKey: true },
        })
      : [];
    const skip = new Set(pending.map((row) => row.storageKey));
    const page: LibraryPage = {
      items: raw.items
        .filter((item) => !skip.has(item.key))
        .map((item) => ({
          key: item.key,
          url: this.storage.deliveryUrl(item.key),
          thumbnailUrl: this.storage.thumbnailUrl(item.key),
          width: item.width,
          height: item.height,
        })),
      nextCursor: raw.nextCursor,
    };
    if (this.libraryCache.size >= LIBRARY_CACHE_MAX) this.libraryCache.clear();
    this.libraryCache.set(cacheKey, { at: now, page });
    return page;
  }

  private async inspect(key: string): Promise<StoredImage | null> {
    try {
      return await this.storage.inspect(key);
    } catch (error) {
      this.logger.warn(`Kho anh loi khi kiem anh: ${(error as Error).message}`);
      throw new ServiceUnavailableException({
        error: 'UPLOADS_UNAVAILABLE',
        message: 'Kho ảnh đang lỗi, hãy thử lại sau ít phút.',
      });
    }
  }

  private assertEnabled(): void {
    if (!this.storage.enabled) {
      throw new ServiceUnavailableException({
        error: 'UPLOADS_DISABLED',
        message: 'Máy chủ chưa bật tải ảnh.',
      });
    }
  }

  /** Redis loi thi cho qua: chu ky van het han sau 1 gio va moi anh van bi kiem truoc khi gan. */
  private async enforceRate(userId: string): Promise<void> {
    const digest = createHmac('sha256', this.config.get('RATE_LIMIT_PEPPER', { infer: true }))
      .update(`user:${userId}`)
      .digest('hex');
    let result: RateLimitResult;
    try {
      result = await this.limiter.consume(`upload-ticket:user:${digest}`, TICKETS_PER_HOUR, 3600);
    } catch {
      return;
    }
    if (!result.allowed) {
      throw new RateLimitedException(result.retryAfterSeconds);
    }
  }
}

function expiredMedia(): UnprocessableEntityException {
  return invalidMedia('Ảnh đã quá hạn hoặc đang được dọn, hãy tải lại ảnh.');
}

function invalidMedia(message: string): UnprocessableEntityException {
  return new UnprocessableEntityException({ error: 'INVALID_MEDIA', message });
}
