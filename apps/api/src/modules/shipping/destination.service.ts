import { createHash } from 'node:crypto';

import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { Env } from '../../infra/config/env.js';
import { GhnApiRejectedError, GhnCarrierGateway } from './ghn.carrier.js';
import { type GhnRejection, rejectionFor } from './ghn-rejection.js';

export interface DestinationInput {
  administrativeAreaId: string;
  recipientName: string;
  phone: string;
  detailAddress: string;
  /** Mac dinh mot mon 200 g: luc luu dia chi chua co gio. */
  weightGrams?: number;
  insuranceValue?: number;
}

/**
 * ACCEPTED: GHN nhan nguoi nhan nay. REJECTED: GHN noi ro o nao sai, chan va chi o. UNVERIFIED: GHN tat,
 * chua dong bo xa, het gio hay loi khong ro o: khong chan, don tiep tuc theo bang gia (ADR-239 diem 3).
 */
export type DestinationCheck =
  | { status: 'ACCEPTED' }
  | { status: 'REJECTED'; rejection: GhnRejection }
  | { status: 'UNVERIFIED'; reason: string };

const DEFAULT_PROBE_WEIGHT_GRAMS = 200;
const COVERAGE_TTL_MS = 60_000;
// Khong kiem duoc thi chi nho ngan: GHN song lai la kiem lai ngay, nhung trang khong goi GHN moi lan.
const UNVERIFIED_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 2_000;

/**
 * ADR-239: kiem dia chi giao voi GHN ngay luc nhap (so dia chi) va luc xem truoc thanh toan. Chi dung
 * GHN Preview, khong tao don. Ket qua nho theo bam SHA-256 cua nguoi nhan, khong giu so dien thoai
 * tran trong khoa.
 */
@Injectable()
export class ShippingDestinationService {
  private readonly logger = new Logger(ShippingDestinationService.name);
  private readonly cache = new Map<string, { expiresAt: number; value: DestinationCheck }>();
  private readonly inflight = new Map<string, Promise<DestinationCheck>>();
  private coverage?: { expiresAt: number; source: Promise<string | null> };

  constructor(
    private readonly ghn: GhnCarrierGateway,
    @Optional() private readonly config?: ConfigService<Env, true>,
  ) {}

  /**
   * Host GHN dang dung de loc xa, hoac null khi GHN tat hay chua dong bo xa nao. Loi DB cung tra null:
   * danh sach xa day du con hon form trong.
   */
  coverageSource(): Promise<string | null> {
    const now = Date.now();
    if (!this.coverage || this.coverage.expiresAt <= now) {
      const source = this.ghn.coverageSource().catch((err: unknown) => {
        this.logger.warn(
          `Không đọc được phạm vi GHN: ${err instanceof Error ? err.message : String(err)}`,
        );
        return null;
      });
      this.coverage = { expiresAt: now + COVERAGE_TTL_MS, source };
    }
    return this.coverage.source;
  }

  async check(input: DestinationInput): Promise<DestinationCheck> {
    const source = await this.coverageSource();
    if (!source) return { status: 'UNVERIFIED', reason: 'GHN chưa bật hoặc chưa đồng bộ xã.' };
    const weightGrams = input.weightGrams ?? DEFAULT_PROBE_WEIGHT_GRAMS;
    const insuranceValue = input.insuranceValue ?? 0;
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          source,
          input.administrativeAreaId,
          input.recipientName,
          input.phone,
          input.detailAddress,
          weightGrams,
          insuranceValue,
        ]),
      )
      .digest('hex');
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;
    const running = this.inflight.get(key);
    if (running) return running;

    const task = this.probe({ ...input, weightGrams, insuranceValue }).then((value) => {
      const ttl =
        value.status === 'UNVERIFIED'
          ? UNVERIFIED_TTL_MS
          : Number(this.config?.get('GHN_QUOTE_CACHE_TTL_MS', { infer: true }) ?? 300_000);
      if (ttl > 0) {
        if (this.cache.size >= MAX_CACHE_ENTRIES) {
          const oldest = this.cache.keys().next().value;
          if (oldest !== undefined) this.cache.delete(oldest);
        }
        this.cache.set(key, { expiresAt: Date.now() + ttl, value });
      }
      return value;
    });
    this.inflight.set(key, task);
    try {
      return await task;
    } finally {
      this.inflight.delete(key);
    }
  }

  /** Cho test va lenh dong bo xa: xoa ket qua da nho. */
  clearCache(): void {
    this.cache.clear();
    this.coverage = undefined;
  }

  private async probe(
    input: DestinationInput & { weightGrams: number; insuranceValue: number },
  ): Promise<DestinationCheck> {
    try {
      const preview = await this.ghn.previewOrder(input);
      if (!preview) {
        // GHN da dong bo nhung xa nay khong khop: GHN khong giao toi day theo danh muc hien tai.
        this.logger.warn(
          `GHN từ chối địa chỉ giao: areaId=${input.administrativeAreaId} chưa có mã GHN`,
        );
        return {
          status: 'REJECTED',
          rejection: rejectionFor('area', 'Xã chưa có mã GHN trong bảng ánh xạ.'),
        };
      }
      return { status: 'ACCEPTED' };
    } catch (err) {
      const rejection = err instanceof GhnApiRejectedError ? err.rejection : null;
      if (rejection) {
        // Khong log SDT, dia chi hay nguyen van GHN (cau GHN co the nhac lai SDT). Nhieu dong nay cung
        // luc thuong la GHN_FROM_* cau hinh sai chu khong phai khach nhap sai.
        const ghnCode = err instanceof GhnApiRejectedError ? (err.codeMessage ?? '') : '';
        this.logger.warn(
          `GHN từ chối địa chỉ giao: areaId=${input.administrativeAreaId} errorCode=${rejection.errorCode} ghnCode=${ghnCode}`,
        );
        return { status: 'REJECTED', rejection };
      }
      const reason = err instanceof Error ? err.message : String(err);
      this.logger.warn(`GHN không kiểm được địa chỉ giao, cho qua theo bảng giá: ${reason}`);
      return { status: 'UNVERIFIED', reason };
    }
  }
}
