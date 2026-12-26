import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Decimal } from 'decimal.js';
import { describe, expect, it, vi } from 'vitest';

import type { Prisma } from '../../generated/prisma/client.js';
import type { Env } from '../../infra/config/env.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import type { InventoryService } from '../inventory/index.js';
import type { NotificationsService } from '../notifications/index.js';
import { type OrdersService, registerPostCommitHook } from '../orders/index.js';
import type { PaymentsService } from '../payments/index.js';
import type { ShopSettingsService } from '../settings/index.js';
import { GhnApiRejectedError, type GhnCarrierGateway } from './ghn.carrier.js';
import { ShippingService } from './shipping.service.js';

describe('ShippingService', () => {
  describe('quote', () => {
    it('miễn phí vận chuyển khi đơn từ 500.000đ trở lên và vẫn lưu cước gốc để shop đối chiếu (ADR-027, ADR-203)', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const result = await service.quote('area-1', '500000.00');

      expect(result).toEqual({
        rateId: 'rate-1',
        fee: '0.00',
        carrierFee: '30000.00',
        source: 'RATE_TABLE',
        expectedDeliveryAt: null,
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });
    });

    it('tính phí chuẩn khi đơn dưới 500.000đ', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const result = await service.quote('area-1', '250000.00');

      expect(result).toEqual({
        rateId: 'rate-1',
        fee: '30000.00',
        carrierFee: '30000.00',
        source: 'RATE_TABLE',
        expectedDeliveryAt: null,
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });
    });

    it('báo lỗi 422 khi không có biểu phí cho khu vực', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(service.quote('area-unknown', '100000.00')).rejects.toThrow(
        UnprocessableEntityException,
      );
    });

    it('dùng ngưỡng freeship động từ ShopSettingsService (truyền tx), gồm trường hợp ngưỡng 0 miễn phí mọi đơn (PH-03, #194)', async () => {
      const mockTx = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as Prisma.TransactionClient;
      const mockPrisma = {} as unknown as PrismaService;
      const pair = (guest: string, member: string) => ({
        guest: new Decimal(guest),
        member: new Decimal(member),
      });
      const getFreeShipThreshold = vi
        .fn()
        .mockResolvedValueOnce(pair('300000.00', '300000.00'))
        .mockResolvedValueOnce(pair('800000.00', '600000.00'))
        .mockResolvedValueOnce(pair('0.00', '0.00'));
      const mockSettings = {
        getFreeShipThresholds: getFreeShipThreshold,
      } as unknown as ShopSettingsService;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        mockSettings,
      );

      const freeAtLowerThreshold = await service.quote('area-1', '350000.00', mockTx, {
        carrierQuote: {
          source: 'GHN',
          fee: 28000,
          expectedDeliveryAt: '2026-12-06T10:00:00.000Z',
        },
      });
      expect(getFreeShipThreshold).toHaveBeenNthCalledWith(1, mockTx);
      expect(freeAtLowerThreshold).toEqual({
        rateId: 'rate-1',
        fee: '0.00',
        carrierFee: '28000.00',
        source: 'GHN',
        expectedDeliveryAt: '2026-12-06T10:00:00.000Z',
        freeShippingThreshold: 300_000,
        memberFreeShippingThreshold: 300_000,
      });

      const chargedAtHigherThreshold = await service.quote('area-1', '500000.00', mockTx);
      expect(getFreeShipThreshold).toHaveBeenNthCalledWith(2, mockTx);
      expect(chargedAtHigherThreshold).toEqual({
        rateId: 'rate-1',
        fee: '30000.00',
        carrierFee: '30000.00',
        source: 'RATE_TABLE',
        expectedDeliveryAt: null,
        freeShippingThreshold: 800_000,
        memberFreeShippingThreshold: 600_000,
      });

      // Nguong = 0 trong cai dat shop -> mien phi ship cho moi don, van giu cuoc GHN goc de doi chieu.
      const freeForAllOrders = await service.quote('area-1', '100000.00', mockTx, {
        carrierQuote: {
          source: 'GHN',
          fee: 41000,
          expectedDeliveryAt: null,
        },
      });
      expect(getFreeShipThreshold).toHaveBeenNthCalledWith(3, mockTx);
      expect(freeForAllOrders).toEqual({
        rateId: 'rate-1',
        fee: '0.00',
        carrierFee: '41000.00',
        source: 'GHN',
        expectedDeliveryAt: null,
        freeShippingThreshold: 0,
        memberFreeShippingThreshold: 0,
      });
    });

    it('ADR-238 quyền lợi 1: đơn đặt bằng tài khoản dùng ngưỡng freeship thành viên, đơn khách dùng ngưỡng chung', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as PrismaService;
      const mockSettings = {
        getFreeShipThresholds: vi.fn().mockResolvedValue({
          guest: new Decimal('500000.00'),
          member: new Decimal('350000.00'),
        }),
      } as unknown as ShopSettingsService;
      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        mockSettings,
      );
      const member = await service.quote('area-1', '400000.00', undefined, { member: true });
      const guest = await service.quote('area-1', '400000.00');
      expect(member).toMatchObject({ fee: '0.00', freeShippingThreshold: 350_000 });
      expect(guest).toMatchObject({
        fee: '30000.00',
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });
    });

    it('resolveCarrierQuote cache theo cặp (xã, cân nặng), tính phí GHN và giữ cước GHN khi đạt ngưỡng freeship', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as PrismaService;
      const quoteFee = vi
        .fn()
        .mockResolvedValueOnce({ fee: 24000, expectedDeliveryAt: '2026-12-05T10:00:00.000Z' })
        .mockResolvedValueOnce({ fee: 39000, expectedDeliveryAt: '2026-12-07T10:00:00.000Z' });
      const mockGhn = {
        configured: () => true,
        mappingSource: () => 'dev-online-gateway.ghn.vn',
        quoteFee,
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      const first = await service.resolveCarrierQuote({ areaId: 'area-hcm', weightGrams: 400 });
      const secondCached = await service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
      });
      const heavier = await service.resolveCarrierQuote({ areaId: 'area-hcm', weightGrams: 800 });

      expect(quoteFee).toHaveBeenCalledTimes(2);
      expect(first).toMatchObject({ source: 'GHN', fee: 24000, cacheHit: false });
      expect(secondCached).toMatchObject({ source: 'GHN', fee: 24000, cacheHit: true });
      expect(heavier).toMatchObject({ source: 'GHN', fee: 39000, cacheHit: false });

      const underThreshold = await service.quote('area-hcm', '250000.00', undefined, {
        carrierQuote: first,
      });
      expect(underThreshold).toEqual({
        rateId: 'rate-1',
        fee: '24000.00',
        carrierFee: '24000.00',
        source: 'GHN',
        expectedDeliveryAt: '2026-12-05T10:00:00.000Z',
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });

      // Dat nguong freeship: khach tra 0.00 nhung carrierFee van luu cuoc GHN that 39000.00 de doi chieu.
      const freeShip = await service.quote('area-hcm', '600000.00', undefined, {
        carrierQuote: heavier,
      });
      expect(freeShip).toEqual({
        rateId: 'rate-1',
        fee: '0.00',
        carrierFee: '39000.00',
        source: 'GHN',
        expectedDeliveryAt: '2026-12-07T10:00:00.000Z',
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });
    });

    it('rơi về biểu phí dự phòng và ghi log cảnh báo khi GHN lỗi/timeout hoặc xã chưa ánh xạ', async () => {
      const mockPrisma = {
        shippingRate: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: 'rate-1', fee: { toFixed: () => '30000.00' } }),
        },
      } as unknown as PrismaService;
      const quoteFee = vi
        .fn()
        .mockRejectedValueOnce(new ServiceUnavailableException('GHN timeout'))
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ fee: 41000, expectedDeliveryAt: null });
      const mockGhn = {
        configured: () => true,
        mappingSource: () => 'dev-online-gateway.ghn.vn',
        quoteFee,
      } as unknown as GhnCarrierGateway;
      const mockConfig = {
        get: vi.fn((key: keyof Env) =>
          key === 'GHN_QUOTE_CACHE_TTL_MS' ? 0 : key === 'GHN_QUOTE_TIMEOUT_MS' ? 1500 : undefined,
        ),
      } as unknown as ConfigService<Env, true>;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
        undefined,
        undefined,
        mockConfig,
      );

      const errFallback = await service.resolveCarrierQuote({ areaId: 'area-1', weightGrams: 200 });
      expect(errFallback).toMatchObject({ source: 'RATE_TABLE', fee: null });
      const quotedOnErr = await service.quote('area-1', '250000.00', undefined, {
        carrierQuote: errFallback,
      });
      expect(quotedOnErr).toEqual({
        rateId: 'rate-1',
        fee: '30000.00',
        carrierFee: '30000.00',
        source: 'RATE_TABLE',
        expectedDeliveryAt: null,
        freeShippingThreshold: 500_000,
        memberFreeShippingThreshold: 350_000,
      });

      const unmappedFallback = await service.resolveCarrierQuote({
        areaId: 'area-2',
        weightGrams: 200,
      });
      expect(unmappedFallback).toMatchObject({
        source: 'RATE_TABLE',
        fee: null,
        fallbackReason: 'area_unmapped',
      });

      const ghnPaid = await service.resolveCarrierQuote({ areaId: 'area-1', weightGrams: 200 });
      const quotedUnderThreshold = await service.quote('area-1', '250000.00', undefined, {
        carrierQuote: ghnPaid,
      });
      expect(quotedUnderThreshold.fee).toBe('41000.00');
      expect(quotedUnderThreshold.source).toBe('GHN');
    });

    it('resolveCarrierQuote tách khóa cache theo insuranceValue và gộp yêu cầu đồng thời (single-flight)', async () => {
      const mockPrisma = {} as unknown as PrismaService;
      let releaseFirst!: (val: { fee: number; expectedDeliveryAt: string | null }) => void;
      const quoteFee = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              releaseFirst = resolve;
            }),
        )
        .mockResolvedValueOnce({ fee: 54000, expectedDeliveryAt: '2026-12-06T10:00:00.000Z' })
        .mockResolvedValueOnce({ fee: 62000, expectedDeliveryAt: '2026-12-06T10:00:00.000Z' });
      const mockGhn = {
        configured: () => true,
        mappingSource: () => 'dev-online-gateway.ghn.vn',
        quoteFee,
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      // 1. Hai request dong thoi cung (areaId, weightGrams, insuranceValue) -> chi goi GHN 1 lan (single-flight).
      const p1 = service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 200_000,
      });
      const p2 = service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 200_000,
      });
      releaseFirst({ fee: 22000, expectedDeliveryAt: '2026-12-05T10:00:00.000Z' });
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(quoteFee).toHaveBeenCalledTimes(1);
      expect(r1).toMatchObject({ source: 'GHN', fee: 22000 });
      expect(r2).toMatchObject({ source: 'GHN', fee: 22000 });

      // 2. Cung xa + can nang nhung insuranceValue khac (4.5M) -> khong trung cache cua don 200k.
      const highValue = await service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 4_500_000,
      });
      expect(quoteFee).toHaveBeenCalledTimes(2);
      expect(highValue).toMatchObject({ source: 'GHN', fee: 54000, cacheHit: false });

      // 3. insuranceValue vuot tran 5M duoc kep ve 5M nen 5M va 6M dung chung mot o cache.
      const capFive = await service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 5_000_000,
      });
      const capSix = await service.resolveCarrierQuote({
        areaId: 'area-hcm',
        weightGrams: 400,
        insuranceValue: 6_000_000,
      });
      expect(quoteFee).toHaveBeenCalledTimes(3);
      expect(capFive).toMatchObject({ source: 'GHN', fee: 62000, cacheHit: false });
      expect(capSix).toMatchObject({ source: 'GHN', fee: 62000, cacheHit: true });
    });
  });

  describe('createShipment', () => {
    it('từ chối tạo vận đơn cho đơn chưa sẵn sàng (PENDING_PAYMENT)', async () => {
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({ id: 'ord-1', status: 'PENDING_PAYMENT' }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(service.createShipment('ord-1', { carrierName: 'GHN' })).rejects.toThrow(
        ConflictException,
      );
    });

    it('từ chối nếu không tìm thấy đơn hàng', async () => {
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue(null),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(service.createShipment('ord-none', { carrierName: 'GHN' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('tạo vận đơn thành công với tiền tố Sandbox GHN-SBX-... và isMock: true', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-261113ABCDEFGH',
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR261113ABCDEFGH',
                status: 'PROCESSING',
              }),
            },
            shipment: {
              upsert: vi.fn().mockResolvedValue(mockShipment),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const res = await service.createShipment('ord-1', { carrierName: 'GHN' });

      expect(res.trackingNumber).toBe('GHN-SBX-261113ABCDEFGH');
      expect(res.carrierName).toBe('GHN');
      expect(res.status).toBe('PENDING');
      expect(res.isMock).toBe(true);
    });

    it('khoá đơn trước khi tạo vận đơn và chặn ghi đè khi vận đơn đã rời kho (khác PENDING)', async () => {
      const callOrder: string[] = [];
      const mockOrders = {
        lock: vi.fn().mockImplementation(async () => {
          callOrder.push('orders.lock');
        }),
        transition: vi.fn(),
      } as unknown as OrdersService;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => {
                callOrder.push('order.findUnique');
                return {
                  id: 'ord-1',
                  orderCode: 'FR261113ABCDEFGH',
                  status: 'SHIPPED',
                  shipment: { id: 'ship-1', status: 'IN_TRANSIT' },
                };
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      await expect(service.createShipment('ord-1', { carrierName: 'GHN' })).rejects.toThrow(
        ConflictException,
      );
      expect(callOrder).toEqual(['orders.lock', 'order.findUnique']);
    });

    it('chạy post-commit hook sau khi transaction createShipment hoàn tất', async () => {
      const now = new Date();
      const events: string[] = [];
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi
          .fn()
          .mockImplementation(
            async (_id: string, _status: string, tx: Prisma.TransactionClient) => {
              events.push('inside-tx');
              registerPostCommitHook(tx, async () => {
                events.push('post-commit');
              });
            },
          ),
      } as unknown as OrdersService;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
          const res = await fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR261113ABCDEFGH',
                status: 'CONFIRMED',
              }),
            },
            shipment: {
              upsert: vi.fn().mockResolvedValue({
                id: 'ship-1',
                orderId: 'ord-1',
                carrierName: 'GHN',
                trackingNumber: 'GHN-SBX-261113ABCDEFGH',
                status: 'PENDING',
                createdAt: now,
                updatedAt: now,
              }),
            },
          });
          events.push('tx-committed');
          return res;
        }),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      await service.createShipment('ord-1', { carrierName: 'GHN' }, 'admin-1');

      expect(events).toEqual(['inside-tx', 'tx-committed', 'post-commit']);
    });
  });

  describe('updateShipmentStatus', () => {
    it('chặn lùi trạng thái khi vận đơn đã DELIVERED nhưng nhận sự kiện IN_TRANSIT', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'DELIVERED',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                status: 'DELIVERED',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
            shipment: {
              update: vi.fn(),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(service.updateShipmentStatus('ord-1', 'IN_TRANSIT')).rejects.toThrow(
        ConflictException,
      );
    });

    it('chặn cập nhật trạng thái vận đơn khi đơn hàng đã bị hủy (CANCELLED)', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR123',
                status: 'CANCELLED',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(service.updateShipmentStatus('ord-1', 'IN_TRANSIT')).rejects.toThrow(
        new ConflictException('Đơn hàng đã bị hủy, không thể cập nhật vận chuyển.'),
      );
    });

    it('xử lý trùng trạng thái idempotent mà không cập nhật DB hay nhảy trạng thái đơn', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'DELIVERED',
        createdAt: now,
        updatedAt: now,
      };
      const mockUpdate = vi.fn();
      const mockOrders = { lock: vi.fn(), transition: vi.fn() } as unknown as OrdersService;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                status: 'DELIVERED',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
            shipment: {
              update: mockUpdate,
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      const res = await service.updateShipmentStatus('ord-1', 'DELIVERED');

      expect(res.status).toBe('DELIVERED');
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mockOrders.transition).not.toHaveBeenCalled();
    });

    it('giao thành công: chuyển đơn sang DELIVERED và chốt thu COD với receipt chuẩn COD:<orderCode>:<uuid> (tương thích Reporting #112)', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'IN_TRANSIT',
        createdAt: now,
        updatedAt: now,
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;
      const mockPayments = {
        record: vi.fn().mockResolvedValue(true),
      } as unknown as PaymentsService;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR123',
                status: 'SHIPPED',
                shipment: mockShipment,
                payments: [{ id: 'pay-1', gateway: 'COD', status: 'PENDING' }],
                items: [{ productVariantId: 'var-1', quantity: 2 }],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue({ ...mockShipment, status: 'DELIVERED' }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders, undefined, mockPayments);
      const res = await service.updateShipmentStatus(
        'ord-1',
        'DELIVERED',
        undefined,
        'Shipper đã giao thành công',
      );

      expect(res.status).toBe('DELIVERED');
      // Điểm sửa P2: Định dạng receipt COD SUCCEEDED phải có tiền tố COD:<orderCode>:<uuid>
      expect(mockPayments.record).toHaveBeenCalledWith(
        'pay-1',
        'SUCCEEDED',
        expect.stringMatching(/^COD:FR123:[0-9a-f]{8}$/),
        expect.objectContaining({ note: 'Shipper đã giao thành công' }),
        expect.anything(),
      );
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-1',
        'DELIVERED',
        expect.anything(),
        undefined,
        expect.objectContaining({ note: 'Shipper đã giao thành công' }),
      );
    });

    /** Dựng service với vận đơn/đơn cho các ca FAILED, RETURNED. */
    function setupReturnFlow(opts: {
      orderStatus: string;
      shipmentStatus: string;
      payments: { id: string; gateway: string; status: string }[];
    }) {
      const now = new Date();
      const shipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: opts.shipmentStatus,
        createdAt: now,
        updatedAt: now,
      };
      const calls: string[] = [];
      const orders = {
        lock: vi.fn().mockImplementation(async () => void calls.push('lock')),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;
      const inventory = {
        restock: vi.fn().mockResolvedValue(true),
      } as unknown as InventoryService;
      const payments = {
        record: vi.fn().mockResolvedValue(true),
      } as unknown as PaymentsService;
      const update = vi.fn().mockImplementation(async ({ data }: { data: { status: string } }) => ({
        ...shipment,
        status: data.status,
      }));
      const findUnique = vi.fn().mockImplementation(async () => {
        calls.push('findUnique');
        return {
          id: 'ord-1',
          orderCode: 'FR123',
          status: opts.orderStatus,
          shipment,
          payments: opts.payments,
          items: [{ productVariantId: 'var-1', quantity: 2 }],
        };
      });
      const prisma = {
        $transaction: vi
          .fn()
          .mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({ order: { findUnique }, shipment: { update } }),
          ),
      } as unknown as PrismaService;
      return {
        calls,
        orders,
        inventory,
        payments,
        update,
        service: new ShippingService(prisma, orders, inventory, payments),
      };
    }
    const cod = [{ id: 'pay-1', gateway: 'COD', status: 'PENDING' }];

    it('khoá đơn trước khi đọc trạng thái (cùng khoá với thao tác admin)', async () => {
      const t = setupReturnFlow({
        orderStatus: 'SHIPPED',
        shipmentStatus: 'PENDING',
        payments: [],
      });

      await t.service.updateShipmentStatus('ord-1', 'IN_TRANSIT');

      expect(t.calls.slice(0, 2)).toEqual(['lock', 'findUnique']);
      expect(t.orders.lock).toHaveBeenCalledWith('ord-1', expect.anything());
    });

    it('FAILED chỉ ghi nhận vận đơn: chưa trả kho, chưa ghi thanh toán, chưa hủy đơn (hàng còn trên xe)', async () => {
      const t = setupReturnFlow({
        orderStatus: 'SHIPPED',
        shipmentStatus: 'IN_TRANSIT',
        payments: cod,
      });

      const res = await t.service.updateShipmentStatus(
        'ord-1',
        'FAILED',
        undefined,
        'Khách từ chối',
      );

      expect(res.status).toBe('FAILED');
      expect(t.update).toHaveBeenCalledWith({
        where: { orderId: 'ord-1' },
        data: { status: 'FAILED', statusNote: 'Khách từ chối' },
      });
      expect(t.inventory.restock).not.toHaveBeenCalled();
      expect(t.payments.record).not.toHaveBeenCalled();
      expect(t.orders.transition).not.toHaveBeenCalled();
    });

    it('FAILED -> RETURNED với đơn COD: hàng về kho thì trả kho một lần, ghi COD-FAILED và hủy đơn', async () => {
      const t = setupReturnFlow({
        orderStatus: 'SHIPPED',
        shipmentStatus: 'FAILED',
        payments: cod,
      });

      const res = await t.service.updateShipmentStatus(
        'ord-1',
        'RETURNED',
        undefined,
        'Hàng đã về kho',
      );

      expect(res.status).toBe('RETURNED');
      expect(t.payments.record).toHaveBeenCalledWith(
        'pay-1',
        'FAILED',
        'COD-FAILED:FR123',
        expect.objectContaining({ note: 'Hàng đã về kho' }),
        expect.anything(),
      );
      expect(t.inventory.restock).toHaveBeenCalledTimes(1);
      expect(t.inventory.restock).toHaveBeenCalledWith(
        'ord-1',
        [{ variantId: 'var-1', quantity: 2 }],
        expect.anything(),
      );
      expect(t.orders.transition).toHaveBeenCalledWith(
        'ord-1',
        'CANCELLED',
        expect.anything(),
        undefined,
        expect.objectContaining({ cancelSource: 'DELIVERY_FAILED', reason: 'Hàng đã về kho' }),
      );
    });

    it('BUG-045: RETURNED với đơn trả trước (đã có payment SUCCEEDED) trả kho, nhả voucher và chuyển CANCELLED để vào hàng đợi hoàn tiền', async () => {
      const t = setupReturnFlow({
        orderStatus: 'SHIPPED',
        shipmentStatus: 'FAILED',
        payments: [{ id: 'pay-2', gateway: 'VNPAY', status: 'SUCCEEDED' }],
      });

      const res = await t.service.updateShipmentStatus(
        'ord-1',
        'RETURNED',
        undefined,
        'Hàng đã hoàn về kho',
      );

      expect(res.status).toBe('RETURNED');
      // Không đánh FAILED payment đã thu thành công để vẫn hoàn tiền được cho khách
      expect(t.payments.record).not.toHaveBeenCalled();
      expect(t.inventory.restock).toHaveBeenCalledTimes(1);
      expect(t.inventory.restock).toHaveBeenCalledWith(
        'ord-1',
        [{ variantId: 'var-1', quantity: 2 }],
        expect.anything(),
      );
      expect(t.orders.transition).toHaveBeenCalledWith(
        'ord-1',
        'CANCELLED',
        expect.anything(),
        undefined,
        expect.objectContaining({
          cancelSource: 'DELIVERY_FAILED',
          prepaid: true,
          reason: 'Hàng đã hoàn về kho',
        }),
      );
    });

    it('đơn đã hủy (shop bấm Giao thất bại trước): vẫn xác nhận RETURNED nhưng không hoàn kho hay ghi thanh toán lần nữa', async () => {
      const t = setupReturnFlow({
        orderStatus: 'CANCELLED',
        shipmentStatus: 'FAILED',
        payments: cod,
      });

      const res = await t.service.updateShipmentStatus('ord-1', 'RETURNED');

      expect(res.status).toBe('RETURNED');
      expect(t.update).toHaveBeenCalledTimes(1);
      expect(t.inventory.restock).not.toHaveBeenCalled();
      expect(t.payments.record).not.toHaveBeenCalled();
      expect(t.orders.transition).not.toHaveBeenCalled();
    });

    it.each(['IN_TRANSIT', 'DELIVERED'] as const)(
      'đơn đã hủy vẫn bị chặn chuyển sang %s',
      async (status) => {
        const t = setupReturnFlow({
          orderStatus: 'CANCELLED',
          shipmentStatus: 'PENDING',
          payments: cod,
        });

        await expect(t.service.updateShipmentStatus('ord-1', status)).rejects.toThrow(
          new ConflictException('Đơn hàng đã bị hủy, không thể cập nhật vận chuyển.'),
        );
        expect(t.update).not.toHaveBeenCalled();
      },
    );

    it.each(['DELIVERED', 'REFUNDED'] as const)(
      'BUG-053: đơn đã ở trạng thái kết thúc %s bị chặn cập nhật vận chuyển sang trạng thái khác',
      async (terminalStatus) => {
        const t = setupReturnFlow({
          orderStatus: terminalStatus,
          shipmentStatus: 'IN_TRANSIT',
          payments: cod,
        });

        await expect(t.service.updateShipmentStatus('ord-1', 'RETURNED')).rejects.toThrow(
          new ConflictException(
            'Đơn hàng đã ở trạng thái kết thúc, không thể cập nhật vận chuyển.',
          ),
        );
        expect(t.update).not.toHaveBeenCalled();
      },
    );

    it('chạy post-commit hook thông báo sau khi updateShipmentStatus commit', async () => {
      const now = new Date();
      const events: string[] = [];
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi
          .fn()
          .mockImplementation(
            async (_id: string, _status: string, tx: Prisma.TransactionClient) => {
              events.push('inside-tx');
              registerPostCommitHook(tx, async () => {
                events.push('post-commit-notified');
              });
            },
          ),
      } as unknown as OrdersService;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
          const res = await fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR123',
                status: 'PROCESSING',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue({ ...mockShipment, status: 'IN_TRANSIT' }),
            },
          });
          events.push('tx-committed');
          return res;
        }),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      await service.updateShipmentStatus('ord-1', 'IN_TRANSIT');

      expect(events).toEqual(['inside-tx', 'tx-committed', 'post-commit-notified']);
    });
  });

  describe('handleWebhook', () => {
    it('bỏ qua nếu không tìm thấy vận đơn', async () => {
      const mockPrisma = {
        shipment: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const res = await service.handleWebhook({
        orderId: '00000000-0000-0000-0000-000000000001',
        status: 'IN_TRANSIT',
      });

      expect(res.received).toBe(true);
      expect(res.processed).toBe(false);
    });

    it('cập nhật IN_TRANSIT và chuyển đơn sang SHIPPED với actorUserId = undefined (tách danh tính hãng khỏi UUID)', async () => {
      const now = new Date();
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;

      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'IN_TRANSIT',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        shipment: {
          findUnique: vi.fn().mockResolvedValue({
            id: 'ship-1',
            orderId: 'ord-1',
            trackingNumber: 'GHN-SBX-123',
          }),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                status: 'PROCESSING',
                shipment: { ...mockShipment, status: 'PENDING' },
                payments: [],
                items: [],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue(mockShipment),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      const res = await service.handleWebhook({
        orderId: 'ord-1',
        status: 'IN_TRANSIT',
        carrierName: 'GHN',
      });

      expect(res.processed).toBe(true);
      // ĐIỂM SỬA P1: Phải là undefined, không được truyền 'GHN' hay 'CARRIER_WEBHOOK' vào actorUserId
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-1',
        'SHIPPED',
        expect.anything(),
        undefined,
        expect.objectContaining({ fromCarrierWebhook: true }),
      );
    });

    it('bảo vệ tính toàn vẹn khi webhook gửi sự kiện đến muộn (vận đơn đã DELIVERED nhưng nhận IN_TRANSIT)', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'DELIVERED',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        shipment: {
          findUnique: vi.fn().mockResolvedValue(mockShipment),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                status: 'DELIVERED',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const res = await service.handleWebhook({
        orderId: 'ord-1',
        status: 'IN_TRANSIT',
      });

      expect(res.received).toBe(true);
      expect(res.processed).toBe(false);
      expect((res as { ignored?: boolean }).ignored).toBe(true);
      expect(res.status).toBe('DELIVERED');
    });

    it('bảo vệ tính toàn vẹn khi webhook gửi sự kiện cho đơn hàng đã bị hủy (CANCELLED)', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-123',
        status: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };

      const mockPrisma = {
        shipment: {
          findUnique: vi.fn().mockResolvedValue(mockShipment),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR123',
                status: 'CANCELLED',
                shipment: mockShipment,
                payments: [],
                items: [],
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      const res = await service.handleWebhook({
        orderId: 'ord-1',
        status: 'IN_TRANSIT',
      });

      expect(res.received).toBe(true);
      expect(res.processed).toBe(false);
      expect((res as { ignored?: boolean }).ignored).toBe(true);
      expect((res as { reason?: string }).reason).toBe(
        'Đơn hàng đã bị hủy, không thể cập nhật vận chuyển.',
      );
      expect(res.status).toBe('PENDING');
    });
  });

  describe('GHN Sandbox & Dự phòng mô phỏng', () => {
    function sampleOrderSnapshot() {
      return {
        id: 'ord-ghn-1',
        orderCode: 'FR2611160001',
        userId: 'user-1',
        customerEmail: 'khach@freya.test',
        status: 'PROCESSING',
        shipment: null,
        subtotalAmount: { toString: () => '350000' },
        totalAmount: { toString: () => '380000' },
        shippingAddressSnapshot: {
          recipientName: 'Nguyễn Văn A',
          phone: '0909123456',
          detailAddress: '12 Nguyễn Huệ',
          commune: 'Phường Bến Nghé',
          province: 'Thành phố Hồ Chí Minh',
        },
        items: [
          {
            productVariantId: 'var-1',
            quantity: 1,
            unitPrice: { toString: () => '350000' },
            productSnapshot: { name: 'Áo sơ mi', variantLabel: 'Trắng / M' },
          },
        ],
        payments: [{ gateway: 'COD', status: 'PENDING' }],
      };
    }

    it('tạo vận đơn GHN Sandbox thành công (isMock=false), chốt intent dưới khóa trước khi gọi GHN ngoài $transaction và gửi notifyShipmentCreated', async () => {
      const now = new Date();
      const events: string[] = [];
      let currentShipment: Record<string, unknown> | null = null;
      const savedShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: 'Đã tạo vận đơn thành công trên GHN Sandbox, chờ lấy hàng.',
        expectedDeliveryAt: new Date('2026-11-18T10:00:00.000Z'),
        createdAt: now,
        updatedAt: now,
      };
      let txCount = 0;

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation(async (fn: (tx: unknown) => unknown) => {
          txCount += 1;
          const phase = txCount;
          events.push(`tx${phase}Start`);
          const res = await fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: currentShipment,
              })),
            },
            shipment: {
              upsert: vi
                .fn()
                .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
                  currentShipment = create.trackingNumber
                    ? savedShipment
                    : { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
                  return currentShipment;
                }),
            },
          });
          events.push(`tx${phase}End`);
          return res;
        }),
      } as unknown as PrismaService;

      const mockOrders = { lock: vi.fn().mockResolvedValue(undefined) } as unknown as OrdersService;
      const mockNotifications = {
        notifyShipmentCreated: vi.fn().mockImplementation(async () => {
          events.push('persist');
          return ['customer'];
        }),
        publish: vi.fn().mockImplementation(async () => void events.push('publish')),
      } as unknown as NotificationsService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockImplementation(async () => {
          events.push('ghnCreate');
          return {
            carrierName: 'GHN',
            trackingNumber: 'L4ABCDEF',
            isMock: false,
            carrierStatus: 'ready_to_pick',
            statusNote: 'Đã tạo vận đơn thành công trên GHN Sandbox, chờ lấy hàng.',
            expectedDeliveryAt: '2026-11-18T10:00:00.000Z',
          };
        }),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        mockOrders,
        undefined,
        undefined,
        mockNotifications,
        mockGhn,
      );

      const res = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(res.trackingNumber).toBe('L4ABCDEF');
      expect(res.isMock).toBe(false);
      expect(res.carrierStatus).toBe('ready_to_pick');
      expect(res.fallbackUsed).toBeUndefined();
      // Pha 1 khóa đơn + ghi intent trước, gọi GHN ngoài lock, rồi Pha 2 mới commit mã thật + gửi thông báo
      expect(events).toEqual([
        'tx1Start',
        'tx1End',
        'ghnCreate',
        'tx2Start',
        'persist',
        'tx2End',
        'publish',
      ]);
      expect(mockOrders.lock).toHaveBeenCalledTimes(2);
      expect(mockNotifications.notifyShipmentCreated).toHaveBeenCalledTimes(1);
    });

    it('mode AUTO tự động dự phòng sang mô phỏng (isMock=true, fallbackUsed=true) khi GHN Sandbox lỗi', async () => {
      const now = new Date();
      let currentShipment: Record<string, unknown> | null = null;
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: currentShipment,
              })),
            },
            shipment: {
              upsert: vi
                .fn()
                .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
                  currentShipment = create.trackingNumber
                    ? {
                        id: 'ship-mock-1',
                        orderId: 'ord-ghn-1',
                        carrierName: 'GHN',
                        trackingNumber: 'GHN-SBX-2611160001',
                        status: 'PENDING',
                        isMock: true,
                        carrierStatus: 'mock_ready_to_pick',
                        statusNote: 'Vận đơn mô phỏng Sandbox nội bộ.',
                        expectedDeliveryAt: null,
                        createdAt: now,
                        updatedAt: now,
                      }
                    : { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
                  return currentShipment;
                }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi
          .fn()
          .mockRejectedValue(new ServiceUnavailableException('GHN timeout simulation')),
        queryOrderByClientCode: vi.fn().mockResolvedValue(null),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      const res = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(mockGhn.queryOrderByClientCode).toHaveBeenCalledWith('FR2611160001');
      expect(res.isMock).toBe(true);
      expect(res.fallbackUsed).toBe(true);
      expect(res.fallbackReason).toContain('GHN timeout');
      expect(res.trackingNumber).toBe('GHN-SBX-2611160001');
    });

    it('mode AUTO khi GHN timeout nhưng tra client_order_code thấy vận đơn thật thì khôi phục vận đơn thật (không tạo mock)', async () => {
      const now = new Date();
      let currentShipment: Record<string, unknown> | null = null;
      const upsert = vi
        .fn()
        .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
          currentShipment = create.trackingNumber
            ? {
                id: 'ship-ghn-recovered',
                orderId: 'ord-ghn-1',
                carrierName: 'GHN',
                trackingNumber: 'L4RECOVERED',
                status: 'PENDING',
                isMock: false,
                carrierStatus: 'ready_to_pick',
                statusNote: 'Đã khôi phục vận đơn thật từ GHN Sandbox theo mã đơn hàng.',
                expectedDeliveryAt: null,
                createdAt: now,
                updatedAt: now,
              }
            : { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
          return currentShipment;
        });
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: currentShipment,
              })),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;

      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockRejectedValue(new ServiceUnavailableException('GHN timeout')),
        queryOrderByClientCode: vi.fn().mockResolvedValue({
          carrierName: 'GHN',
          trackingNumber: 'L4RECOVERED',
          isMock: false,
          carrierStatus: 'ready_to_pick',
          statusNote: 'Đã khôi phục vận đơn thật từ GHN Sandbox theo mã đơn hàng.',
          expectedDeliveryAt: null,
        }),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      const res = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(res.isMock).toBe(false);
      expect(res.trackingNumber).toBe('L4RECOVERED');
      expect(res.fallbackUsed).toBeUndefined();
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ trackingNumber: 'L4RECOVERED', isMock: false }),
        }),
      );
    });

    it('mode AUTO khi createOrder timeout và tra cứu client_order_code cũng lỗi mạng thì ghi create_uncertain và báo 503, không tự tạo vận đơn mô phỏng lệch nhau', async () => {
      const now = new Date();
      let currentShipment: Record<string, unknown> | null = null;
      const upsert = vi
        .fn()
        .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
          currentShipment = { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
          return currentShipment;
        });
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: currentShipment,
              })),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;

      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockRejectedValue(new ServiceUnavailableException('fetch timeout')),
        queryOrderByClientCode: vi
          .fn()
          .mockRejectedValue(new ServiceUnavailableException('lookup timeout')),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      await expect(
        service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1'),
      ).rejects.toThrow(ServiceUnavailableException);
      // Pha 1 ghi `creating#<attemptId>`, Pha 2 chuyển sang `create_uncertain` (isMock=false, trackingNumber=null), tuyệt đối không tạo mock
      expect(upsert).toHaveBeenCalledTimes(2);
      expect(upsert).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          create: expect.objectContaining({
            isMock: false,
            trackingNumber: null,
            carrierStatus: expect.stringMatching(/^creating#[0-9a-f]{8}$/),
          }),
        }),
      );
      expect(upsert).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          update: expect.objectContaining({
            isMock: false,
            trackingNumber: null,
            carrierStatus: 'create_uncertain',
          }),
        }),
      );
    });

    it('chặn thao tác mô phỏng thủ công (manualSimulation=true) trên vận đơn GHN thật (isMock=false)', async () => {
      const now = new Date();
      const update = vi.fn();
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                status: 'SHIPPED',
                shipment: {
                  id: 'ship-ghn-1',
                  orderId: 'ord-ghn-1',
                  carrierName: 'GHN',
                  trackingNumber: 'L4ABCDEF',
                  status: 'IN_TRANSIT',
                  isMock: false,
                  createdAt: now,
                  updatedAt: now,
                },
                items: [],
                payments: [],
              }),
            },
            shipment: { update },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);

      await expect(
        service.updateShipmentStatus('ord-ghn-1', 'DELIVERED', 'admin-1', 'Bấm mô phỏng', {
          manualSimulation: true,
        }),
      ).rejects.toThrow(ConflictException);
      expect(update).not.toHaveBeenCalled();
    });

    it('cho phép giao lại thành công từ FAILED (waiting_to_return) sang DELIVERED và chốt COD', async () => {
      const now = new Date();
      const currentShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'FAILED',
        isMock: false,
        carrierStatus: 'waiting_to_return',
        statusNote: 'Chờ hoàn',
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;
      const mockPayments = {
        record: vi.fn().mockResolvedValue(true),
      } as unknown as PaymentsService;
      const mockPrisma = {
        shipment: { findFirst: vi.fn().mockResolvedValue(currentShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                status: 'SHIPPED',
                shipment: currentShipment,
                items: [],
                payments: [{ id: 'pay-cod-1', gateway: 'COD', status: 'PENDING' }],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue({
                ...currentShipment,
                status: 'DELIVERED',
                carrierStatus: 'delivered',
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders, undefined, mockPayments);
      const res = await service.handleGhnWebhook({
        OrderCode: 'L4ABCDEF',
        Status: 'delivered',
        Description: 'Giao lại thành công',
      });

      expect(res.processed).toBe(true);
      expect((res as { status?: string }).status).toBe('DELIVERED');
      expect(mockPayments.record).toHaveBeenCalledWith(
        'pay-cod-1',
        'SUCCEEDED',
        expect.stringMatching(/^COD:FR2611160001:[0-9a-f]{8}$/),
        expect.anything(),
        expect.anything(),
      );
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-ghn-1',
        'DELIVERED',
        expect.anything(),
        undefined,
        expect.objectContaining({ fromCarrierWebhook: true }),
      );
    });

    it('webhook GHN trạng thái scrap đi vào luồng sự cố FAILED, gửi thông báo và KHÔNG cộng lại tồn kho', async () => {
      const now = new Date();
      const currentShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'IN_TRANSIT',
        isMock: false,
        carrierStatus: 'delivering',
        statusNote: null,
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn(),
      } as unknown as OrdersService;
      const mockInventory = { restock: vi.fn() } as unknown as InventoryService;
      const mockPayments = { record: vi.fn() } as unknown as PaymentsService;
      const mockNotifications = {
        notifyShipmentFailed: vi.fn().mockResolvedValue(['customer']),
        publish: vi.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService;
      const mockPrisma = {
        shipment: { findFirst: vi.fn().mockResolvedValue(currentShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                userId: 'u1',
                customerEmail: 'khach@freya.test',
                status: 'SHIPPED',
                shipment: currentShipment,
                items: [{ productVariantId: 'var-1', quantity: 2 }],
                payments: [{ id: 'pay-cod-1', gateway: 'COD', status: 'PENDING' }],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue({
                ...currentShipment,
                status: 'FAILED',
                carrierStatus: 'scrap',
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(
        mockPrisma,
        mockOrders,
        mockInventory,
        mockPayments,
        mockNotifications,
      );
      const res = await service.handleGhnWebhook({
        OrderCode: 'L4ABCDEF',
        Status: 'scrap',
      });

      expect(res.processed).toBe(true);
      expect((res as { status?: string }).status).toBe('FAILED');
      expect(mockInventory.restock).not.toHaveBeenCalled();
      expect(mockPayments.record).not.toHaveBeenCalled();
      expect(mockOrders.transition).not.toHaveBeenCalled();
      expect(mockNotifications.notifyShipmentFailed).toHaveBeenCalledTimes(1);
    });

    it('webhook GHN trạng thái picking chỉ cập nhật sub-status trong PENDING, chưa chuyển đơn sang SHIPPED', async () => {
      const now = new Date();
      const currentShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: null,
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn(),
      } as unknown as OrdersService;
      const update = vi.fn().mockResolvedValue({
        ...currentShipment,
        carrierStatus: 'picking',
        statusNote: 'Tài xế GHN đang đến shop lấy hàng.',
      });
      const mockPrisma = {
        shipment: { findFirst: vi.fn().mockResolvedValue(currentShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                status: 'PROCESSING',
                shipment: currentShipment,
                items: [],
                payments: [],
              }),
            },
            shipment: { update },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      const res = await service.handleGhnWebhook({
        OrderCode: 'L4ABCDEF',
        Status: 'picking',
      });

      expect(res.processed).toBe(true);
      expect((res as { status?: string }).status).toBe('PENDING');
      expect((res as { carrierStatus?: string }).carrierStatus).toBe('picking');
      expect(mockOrders.transition).not.toHaveBeenCalled();
    });

    it('webhook GHN fallback theo ClientOrderCode bỏ qua nếu bản ghi là mô phỏng hoặc khác mã vận đơn thật', async () => {
      const now = new Date();
      const mockShipmentRecord = {
        id: 'ship-mock-1',
        orderId: 'ord-1',
        carrierName: 'GHN',
        trackingNumber: 'GHN-SBX-001',
        status: 'PENDING',
        isMock: true,
        createdAt: now,
        updatedAt: now,
      };
      const mockUpdate = vi.fn();
      const mockPrisma1 = {
        shipment: {
          findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(mockShipmentRecord),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR001',
                status: 'PROCESSING',
                shipment: mockShipmentRecord,
                items: [],
                payments: [],
              }),
            },
            shipment: { update: mockUpdate },
          }),
        ),
      } as unknown as PrismaService;

      const resMock = await new ShippingService(mockPrisma1).handleGhnWebhook({
        OrderCode: 'L4OTHER',
        ClientOrderCode: 'FR001',
        Status: 'delivered',
      });
      expect(resMock.processed).toBe(false);
      expect((resMock as { ignored?: boolean }).ignored).toBe(true);
      expect(mockUpdate).not.toHaveBeenCalled();

      const realOtherTracking = {
        ...mockShipmentRecord,
        isMock: false,
        trackingNumber: 'L4CURRENT',
      };
      const mockPrisma2 = {
        shipment: {
          findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(realOtherTracking),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-1',
                orderCode: 'FR001',
                status: 'SHIPPED',
                shipment: realOtherTracking,
                items: [],
                payments: [],
              }),
            },
            shipment: { update: mockUpdate },
          }),
        ),
      } as unknown as PrismaService;

      const resMismatch = await new ShippingService(mockPrisma2).handleGhnWebhook({
        OrderCode: 'L4STALE',
        ClientOrderCode: 'FR001',
        Status: 'delivered',
      });
      expect(resMismatch.processed).toBe(false);
      expect((resMismatch as { ignored?: boolean }).ignored).toBe(true);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('mode GHN báo lỗi 503 ngay khi chưa cấu hình token/shopId', async () => {
      const mockPrisma = {} as unknown as PrismaService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(false),
      } as unknown as GhnCarrierGateway;
      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      await expect(service.createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('syncShipmentFromCarrier đồng bộ sub-status GHN và chuyển trạng thái vận đơn + gửi notifyShipmentFailed khi FAILED', async () => {
      const now = new Date();
      const currentShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'IN_TRANSIT',
        isMock: false,
        carrierStatus: 'delivering',
        statusNote: 'Shipper đang giao',
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const updatedShipment = {
        ...currentShipment,
        status: 'FAILED',
        carrierStatus: 'delivery_fail',
        statusNote: 'Khách hẹn giao lại ngày mai',
      };

      const mockPrisma = {
        shipment: { findUnique: vi.fn().mockResolvedValue(currentShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                userId: 'u1',
                customerEmail: 'khach@freya.test',
                status: 'SHIPPED',
                shipment: currentShipment,
                items: [],
                payments: [],
              }),
            },
            shipment: { update: vi.fn().mockResolvedValue(updatedShipment) },
          }),
        ),
      } as unknown as PrismaService;

      const mockNotifications = {
        notifyShipmentFailed: vi.fn().mockResolvedValue(['customer']),
        publish: vi.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L4ABCDEF',
          status: 'FAILED',
          carrierStatus: 'delivery_fail',
          note: 'Khách hẹn giao lại ngày mai',
        }),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        mockNotifications,
        mockGhn,
      );

      const res = await service.syncShipmentFromCarrier('ord-ghn-1', 'admin-1');

      expect(res.status).toBe('FAILED');
      expect(res.carrierStatus).toBe('delivery_fail');
      expect(mockNotifications.notifyShipmentFailed).toHaveBeenCalledWith(
        expect.objectContaining({
          orderCode: 'FR2611160001',
          note: 'Khách hẹn giao lại ngày mai',
        }),
        expect.objectContaining({ shipment: expect.any(Object) }),
      );
    });

    it('UC-12.2/AC11 GHN báo cancel (shop huỷ vận đơn) thì vận đơn FAILED nhưng không gửi thông báo giao chưa thành công', async () => {
      const now = new Date();
      const currentShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L145CANCEL',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: null,
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const mockPrisma = {
        shipment: { findUnique: vi.fn().mockResolvedValue(currentShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2612010001',
                userId: 'u1',
                customerEmail: 'khach@freya.test',
                status: 'PROCESSING',
                shipment: currentShipment,
                items: [],
                payments: [],
              }),
            },
            shipment: {
              update: vi.fn().mockResolvedValue({
                ...currentShipment,
                status: 'FAILED',
                carrierStatus: 'cancel',
              }),
            },
          }),
        ),
      } as unknown as PrismaService;
      const mockNotifications = {
        notifyShipmentFailed: vi.fn().mockResolvedValue(['customer']),
        publish: vi.fn().mockResolvedValue(undefined),
      } as unknown as NotificationsService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L145CANCEL',
          status: 'FAILED',
          carrierStatus: 'cancel',
          note: 'Vận đơn đã bị hủy trên GHN',
        }),
      } as unknown as GhnCarrierGateway;
      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        mockNotifications,
        mockGhn,
      );

      const res = await service.syncShipmentFromCarrier('ord-ghn-1', 'admin-1');

      expect(res).toMatchObject({ status: 'FAILED', carrierStatus: 'cancel' });
      expect(mockNotifications.notifyShipmentFailed).not.toHaveBeenCalled();
      expect(mockNotifications.publish).not.toHaveBeenCalled();
    });

    it('handleGhnWebhook chuyển đổi payload GHN (OrderCode + Status=delivered) sang DELIVERED', async () => {
      const now = new Date();
      const mockShipment = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'IN_TRANSIT',
        isMock: false,
        carrierStatus: 'delivering',
        statusNote: null,
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const updatedShipment = { ...mockShipment, status: 'DELIVERED', carrierStatus: 'delivered' };

      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;

      const mockPrisma = {
        shipment: { findFirst: vi.fn().mockResolvedValue(mockShipment) },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                id: 'ord-ghn-1',
                orderCode: 'FR2611160001',
                status: 'SHIPPED',
                shipment: mockShipment,
                items: [],
                payments: [],
              }),
            },
            shipment: { update: vi.fn().mockResolvedValue(updatedShipment) },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      const res = await service.handleGhnWebhook({
        OrderCode: 'L4ABCDEF',
        Status: 'delivered',
        Description: 'Giao hàng thành công',
      });

      expect(res.processed).toBe(true);
      expect((res as { status?: string }).status).toBe('DELIVERED');
      expect((res as { carrierStatus?: string }).carrierStatus).toBe('delivered');
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-ghn-1',
        'DELIVERED',
        expect.anything(),
        undefined,
        expect.objectContaining({ fromCarrierWebhook: true }),
      );
    });

    it('R2-P1.2: createOrder timeout + queryOrderByClientCode gặp HTTP 400 CLIENT_NOT_OWNER_OF_SHOP thì ghi create_uncertain và báo 503, không rơi sang mock', async () => {
      const now = new Date();
      let currentShipment: Record<string, unknown> | null = null;
      const upsert = vi
        .fn()
        .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
          currentShipment = { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
          return currentShipment;
        });
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: currentShipment,
              })),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockRejectedValue(new ServiceUnavailableException('GHN timeout')),
        queryOrderByClientCode: vi
          .fn()
          .mockRejectedValue(
            new GhnApiRejectedError(
              'GHN Sandbox từ chối hoặc gặp lỗi: Client không thuộc shop',
              400,
              400,
              'CLIENT_NOT_OWNER_OF_SHOP',
              'Client không thuộc shop',
            ),
          ),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      await expect(
        service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1'),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ isMock: false, carrierStatus: 'create_uncertain' }),
        }),
      );
      expect(upsert.mock.calls.every(([arg]) => arg.create?.isMock !== true)).toBe(true);

      // Kể cả khi createOrder trả 400 (ví dụ client_order_code đã tồn tại khi thử lại) mà lookup cũng lỗi -> vẫn báo 503, không tạo mock
      upsert.mockClear();
      currentShipment = null;
      const duplicate400Ghn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi
          .fn()
          .mockRejectedValue(
            new GhnApiRejectedError('Duplicate client_order_code', 400, 400, 'ORDER_EXISTED'),
          ),
        queryOrderByClientCode: vi
          .fn()
          .mockRejectedValue(new ServiceUnavailableException('lookup network timeout')),
      } as unknown as GhnCarrierGateway;
      await expect(
        new ShippingService(
          mockPrisma,
          undefined,
          undefined,
          undefined,
          undefined,
          duplicate400Ghn,
        ).createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1'),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(upsert.mock.calls.every(([arg]) => arg.create?.isMock !== true)).toBe(true);
    });

    it('R2-P1.3: chặn tạo vận đơn MOCK từ tab cũ ghi đè vận đơn GHN thật đang ở PENDING dưới khóa đơn', async () => {
      const now = new Date();
      const upsert = vi.fn();
      const mockOrders = { lock: vi.fn().mockResolvedValue(undefined) } as unknown as OrdersService;
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                ...sampleOrderSnapshot(),
                shipment: {
                  id: 'ship-real-1',
                  orderId: 'ord-ghn-1',
                  carrierName: 'GHN',
                  trackingNumber: 'L4REALPENDING',
                  status: 'PENDING',
                  isMock: false,
                  createdAt: now,
                  updatedAt: now,
                },
              }),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma, mockOrders);
      await expect(
        service.createShipment('ord-ghn-1', { mode: 'MOCK' }, 'admin-2'),
      ).rejects.toThrow(ConflictException);
      expect(mockOrders.lock).toHaveBeenCalledWith('ord-ghn-1', expect.anything());
      expect(upsert).not.toHaveBeenCalled();
    });

    it('R2-P2.4: khôi phục vận đơn GHN đã DELIVERED sẽ chạy luôn nhánh chuyển trạng thái đơn + chốt thu COD trong cùng transaction', async () => {
      const now = new Date();
      let currentShipment: Record<string, unknown> | null = null;
      const orderRow = {
        ...sampleOrderSnapshot(),
        payments: [{ id: 'pay-cod-1', gateway: 'COD', status: 'PENDING' }],
      };
      const baseShipment = {
        id: 'ship-ghn-rec',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4RECDELIVERED',
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'ready_to_pick',
        statusNote: 'Đã khôi phục vận đơn thật từ GHN Sandbox theo mã đơn hàng.',
        expectedDeliveryAt: null,
        carrierUpdatedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const deliveredShipment = {
        ...baseShipment,
        status: 'DELIVERED',
        carrierStatus: 'delivered',
        statusNote: 'GHN đã giao hàng thành công đến người nhận.',
        carrierUpdatedAt: new Date('2026-11-20T02:00:00.000Z'),
      };
      const mockOrders = {
        lock: vi.fn().mockResolvedValue(undefined),
        transition: vi.fn().mockResolvedValue(undefined),
      } as unknown as OrdersService;
      const mockPayments = {
        record: vi.fn().mockResolvedValue(true),
      } as unknown as PaymentsService;
      const update = vi.fn().mockResolvedValue(deliveredShipment);
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...orderRow,
                shipment: currentShipment,
              })),
            },
            shipment: {
              upsert: vi
                .fn()
                .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
                  currentShipment = create.trackingNumber
                    ? baseShipment
                    : { id: 'ship-intent-1', ...create, createdAt: now, updatedAt: now };
                  return currentShipment;
                }),
              update,
            },
          }),
        ),
      } as unknown as PrismaService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockRejectedValue(new ServiceUnavailableException('GHN timeout')),
        queryOrderByClientCode: vi.fn().mockResolvedValue({
          carrierName: 'GHN',
          trackingNumber: 'L4RECDELIVERED',
          isMock: false,
          status: 'DELIVERED',
          carrierStatus: 'delivered',
          statusNote: 'GHN đã giao hàng thành công đến người nhận.',
          expectedDeliveryAt: null,
          occurredAt: '2026-11-20T02:00:00.000Z',
        }),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        mockOrders,
        undefined,
        mockPayments,
        undefined,
        mockGhn,
      );

      const res = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(res.status).toBe('DELIVERED');
      expect(res.carrierStatus).toBe('delivered');
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'DELIVERED',
            carrierStatus: 'delivered',
            carrierUpdatedAt: new Date('2026-11-20T02:00:00.000Z'),
          }),
        }),
      );
      expect(mockPayments.record).toHaveBeenCalledWith(
        'pay-cod-1',
        'SUCCEEDED',
        expect.stringMatching(/^COD:FR2611160001:[0-9a-f]{8}$/),
        expect.anything(),
        expect.anything(),
      );
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-ghn-1',
        'SHIPPED',
        expect.anything(),
        'admin-1',
      );
      expect(mockOrders.transition).toHaveBeenCalledWith(
        'ord-ghn-1',
        'DELIVERED',
        expect.anything(),
        'admin-1',
        expect.objectContaining({ trackingNumber: 'L4RECDELIVERED' }),
      );
    });

    it('R2-P2.5: syncShipmentFromCarrier trả dữ liệu cũ hơn (hoặc DB vừa đổi lúc đang sync) bị chặn 409, không ghi đè FAILED về IN_TRANSIT', async () => {
      const t0 = new Date('2026-11-20T01:00:00.000Z');
      const tWebhook = new Date('2026-11-20T01:05:00.000Z');
      const tNewer = new Date('2026-11-20T01:10:00.000Z');

      const failedShipment: {
        id: string;
        orderId: string;
        carrierName: string;
        trackingNumber: string;
        status: string;
        isMock: boolean;
        carrierStatus: string;
        statusNote: string;
        expectedDeliveryAt: null;
        carrierUpdatedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      } = {
        id: 'ship-ghn-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: 'L4ABCDEF',
        status: 'FAILED',
        isMock: false,
        carrierStatus: 'waiting_to_return',
        statusNote: 'Chờ hoàn',
        expectedDeliveryAt: null,
        carrierUpdatedAt: tWebhook,
        createdAt: t0,
        updatedAt: tWebhook,
      };
      const update = vi.fn().mockResolvedValue({
        ...failedShipment,
        status: 'IN_TRANSIT',
        carrierStatus: 'delivering',
        carrierUpdatedAt: tNewer,
      });

      const makePrisma = (
        outsideShipment: typeof failedShipment,
        lockedShipment: typeof failedShipment,
      ) =>
        ({
          shipment: { findUnique: vi.fn().mockResolvedValue(outsideShipment) },
          $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({
              order: {
                findUnique: vi.fn().mockResolvedValue({
                  id: 'ord-ghn-1',
                  orderCode: 'FR2611160001',
                  status: 'SHIPPED',
                  shipment: lockedShipment,
                  items: [],
                  payments: [],
                }),
              },
              shipment: { update },
            }),
          ),
        }) as unknown as PrismaService;

      // Ca 1: Sync trả về delivering có updated_date CŨ HƠN (01:00 < 01:05) -> phải chặn 409
      const staleGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L4ABCDEF',
          status: 'IN_TRANSIT',
          carrierStatus: 'delivering',
          note: 'Đang giao (cũ)',
          occurredAt: t0.toISOString(),
        }),
      } as unknown as GhnCarrierGateway;
      await expect(
        new ShippingService(
          makePrisma(failedShipment, failedShipment),
          undefined,
          undefined,
          undefined,
          undefined,
          staleGhn,
        ).syncShipmentFromCarrier('ord-ghn-1', 'admin-1'),
      ).rejects.toThrow(ConflictException);
      expect(update).not.toHaveBeenCalled();

      // Ca 2: Sync thiếu updated_date và DB đã bị webhook cập nhật trong lúc sync đang bay (updatedAt > expectedUpdatedAt) -> chặn 409
      const beforeWebhookShipment = {
        ...failedShipment,
        status: 'IN_TRANSIT',
        carrierUpdatedAt: null,
        updatedAt: t0,
      };
      const afterWebhookNoCarrierTime = {
        ...failedShipment,
        carrierUpdatedAt: null,
        updatedAt: tWebhook,
      };
      const noTimeGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L4ABCDEF',
          status: 'IN_TRANSIT',
          carrierStatus: 'delivering',
          note: 'Đang giao',
        }),
      } as unknown as GhnCarrierGateway;
      await expect(
        new ShippingService(
          makePrisma(beforeWebhookShipment, afterWebhookNoCarrierTime),
          undefined,
          undefined,
          undefined,
          undefined,
          noTimeGhn,
        ).syncShipmentFromCarrier('ord-ghn-1', 'admin-1'),
      ).rejects.toThrow(ConflictException);
      expect(update).not.toHaveBeenCalled();

      // Ca 2b: Dù cả bản ghi cũ lẫn sync đều có carrierUpdatedAt/occurredAt (01:03 > 01:00),
      // nhưng webhook không kèm Time vừa cập nhật DB lên FAILED trong lúc sync đang bay (updatedAt > expectedUpdatedAt) -> vẫn phải chặn 409
      const beforeWebhookWithCarrierTime = {
        ...failedShipment,
        status: 'PENDING',
        carrierUpdatedAt: t0,
        updatedAt: t0,
      };
      const afterWebhookKeepingOldCarrierTime = {
        ...failedShipment,
        status: 'FAILED',
        carrierUpdatedAt: t0,
        updatedAt: tWebhook,
      };
      const midTimeGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L4ABCDEF',
          status: 'IN_TRANSIT',
          carrierStatus: 'delivering',
          note: 'Đang giao trước khi webhook FAILED tới',
          occurredAt: '2026-11-20T01:03:00.000Z',
        }),
      } as unknown as GhnCarrierGateway;
      await expect(
        new ShippingService(
          makePrisma(beforeWebhookWithCarrierTime, afterWebhookKeepingOldCarrierTime),
          undefined,
          undefined,
          undefined,
          undefined,
          midTimeGhn,
        ).syncShipmentFromCarrier('ord-ghn-1', 'admin-1'),
      ).rejects.toThrow(ConflictException);
      expect(update).not.toHaveBeenCalled();

      // Ca 3: Sync trả về delivering MỚI HƠN (01:10 > 01:05, giao lại thành công) -> cho phép chuyển sang IN_TRANSIT
      const newerGhn = {
        configured: vi.fn().mockReturnValue(true),
        queryOrder: vi.fn().mockResolvedValue({
          trackingNumber: 'L4ABCDEF',
          status: 'IN_TRANSIT',
          carrierStatus: 'delivering',
          note: 'Kích hoạt giao lại',
          occurredAt: tNewer.toISOString(),
        }),
      } as unknown as GhnCarrierGateway;
      const synced = await new ShippingService(
        makePrisma(failedShipment, failedShipment),
        undefined,
        undefined,
        undefined,
        undefined,
        newerGhn,
      ).syncShipmentFromCarrier('ord-ghn-1', 'admin-1');
      expect(synced.status).toBe('IN_TRANSIT');
      expect(update).toHaveBeenCalledTimes(1);
    });

    it('R3-P1.1 + R4-P2.2: đơn CONFIRMED chỉ ghi intent creating#<attemptId> ở Pha 1 (giữ CONFIRMED), và chỉ chuyển PROCESSING ở Pha 2 khi tạo thành công', async () => {
      const now = new Date();
      const events: string[] = [];
      let currentStatus = 'CONFIRMED';
      let currentShipment: Record<string, unknown> | null = null;
      const upsert = vi
        .fn()
        .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
          const cs = String(create.carrierStatus);
          events.push(`upsert:${cs.startsWith('creating#') ? 'creating#<id>' : cs}`);
          currentShipment = {
            id: 'ship-1',
            orderId: 'ord-ghn-1',
            carrierName: 'GHN',
            trackingNumber: create.trackingNumber ?? null,
            status: 'PENDING',
            isMock: false,
            carrierStatus: create.carrierStatus,
            createdAt: now,
            updatedAt: now,
          };
          return currentShipment;
        });
      const mockOrders = {
        lock: vi.fn().mockImplementation(async () => void events.push('lock')),
        transition: vi.fn().mockImplementation(async (_id: string, next: string) => {
          events.push(`transition:${next}`);
          currentStatus = next;
        }),
      } as unknown as OrdersService;
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                status: currentStatus,
                shipment: currentShipment,
              })),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn().mockImplementation(async () => {
          events.push(`ghnCreate(orderStatus=${currentStatus})`);
          return {
            carrierName: 'GHN',
            trackingNumber: 'L4LOCKED',
            isMock: false,
            status: 'PENDING',
            carrierStatus: 'ready_to_pick',
            statusNote: 'OK',
            expectedDeliveryAt: null,
          };
        }),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        mockOrders,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );
      const res = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(res.trackingNumber).toBe('L4LOCKED');
      expect(events).toEqual([
        'lock',
        'upsert:creating#<id>',
        'ghnCreate(orderStatus=CONFIRMED)',
        'lock',
        'upsert:ready_to_pick',
        'transition:PROCESSING',
      ]);
    });

    it('R3-P1.1: chặn yêu cầu tạo đồng thời khi intent creating còn hiệu lực; khi create_uncertain thì chặn MOCK và cho đối soát GHN trước khi tạo mới', async () => {
      const now = new Date();
      const activeCreating = {
        ...sampleOrderSnapshot(),
        shipment: {
          id: 'ship-int',
          orderId: 'ord-ghn-1',
          carrierName: 'GHN',
          trackingNumber: null,
          status: 'PENDING',
          isMock: false,
          carrierStatus: 'creating#a1b2c3d4',
          createdAt: now,
          updatedAt: now,
        },
      };
      const createOrder = vi.fn();
      const mockGhnActive = {
        configured: vi.fn().mockReturnValue(true),
        createOrder,
      } as unknown as GhnCarrierGateway;
      const prismaActive = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: { findUnique: vi.fn().mockResolvedValue(activeCreating) },
            shipment: { upsert: vi.fn() },
          }),
        ),
      } as unknown as PrismaService;

      await expect(
        new ShippingService(
          prismaActive,
          undefined,
          undefined,
          undefined,
          undefined,
          mockGhnActive,
        ).createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-2'),
      ).rejects.toThrow(ConflictException);
      expect(createOrder).not.toHaveBeenCalled();

      // Với intent create_uncertain: chặn MOCK 409, nhưng cho phép AUTO đối soát qua queryOrderByClientCode TRƯỚC (không gọi lại createOrder nếu đã tìm thấy)
      let uncertainShipment: Record<string, unknown> = {
        ...activeCreating.shipment,
        carrierStatus: 'create_uncertain:FR2611160001-R1A2B',
      };
      const prismaUncertain = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: uncertainShipment,
              })),
            },
            shipment: {
              upsert: vi
                .fn()
                .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
                  uncertainShipment = {
                    ...uncertainShipment,
                    ...create,
                    trackingNumber: create.trackingNumber ?? null,
                  };
                  return uncertainShipment;
                }),
            },
          }),
        ),
      } as unknown as PrismaService;

      await expect(
        new ShippingService(prismaUncertain).createShipment('ord-ghn-1', { mode: 'MOCK' }),
      ).rejects.toThrow(ConflictException);

      const queryOrderByClientCode = vi.fn().mockResolvedValue({
        carrierName: 'GHN',
        trackingNumber: 'L4RECONCILED',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'Khôi phục thành công',
        expectedDeliveryAt: null,
      });
      const reconcileGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder,
        queryOrderByClientCode,
      } as unknown as GhnCarrierGateway;

      const res = await new ShippingService(
        prismaUncertain,
        undefined,
        undefined,
        undefined,
        undefined,
        reconcileGhn,
      ).createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(queryOrderByClientCode).toHaveBeenCalledWith('FR2611160001-R1A2B');
      expect(createOrder).not.toHaveBeenCalled();
      expect(res.trackingNumber).toBe('L4RECONCILED');
    });

    it('R3-P1.1: mode GHN bị GHN từ chối và xác nhận chưa có đơn (null) thì dọn sạch intent creating thay vì để kẹt', async () => {
      const now = new Date();
      let storedShipment: Record<string, unknown> | null = null;
      const deleteMany = vi.fn().mockImplementation(async () => {
        storedShipment = null;
        return { count: 1 };
      });
      const upsert = vi
        .fn()
        .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
          storedShipment = { id: 'ship-int', ...create, createdAt: now, updatedAt: now };
          return storedShipment;
        });
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                shipment: storedShipment,
              })),
            },
            shipment: { upsert, deleteMany },
          }),
        ),
      } as unknown as PrismaService;
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi
          .fn()
          .mockRejectedValue(new GhnApiRejectedError('Invalid address', 400, 400)),
        queryOrderByClientCode: vi.fn().mockResolvedValue(null),
      } as unknown as GhnCarrierGateway;

      await expect(
        new ShippingService(
          mockPrisma,
          undefined,
          undefined,
          undefined,
          undefined,
          mockGhn,
        ).createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1'),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(deleteMany).toHaveBeenCalledWith({ where: { orderId: 'ord-ghn-1' } });
      expect(storedShipment).toBeNull();
    });

    it('R3-P2.3: vận đơn GHN bị cancel trước lúc lấy hàng (PROCESSING) cho phép tạo vận đơn thay thế với client_order_code hậu tố -Rxxxx, nhưng bị chặn nếu đơn đã SHIPPED', async () => {
      const now = new Date();
      const cancelledBeforePickup = {
        ...sampleOrderSnapshot(),
        status: 'PROCESSING',
        shipment: {
          id: 'ship-old',
          orderId: 'ord-ghn-1',
          carrierName: 'GHN',
          trackingNumber: 'L4OLDCANCEL',
          status: 'FAILED',
          isMock: false,
          carrierStatus: 'cancel',
          createdAt: now,
          updatedAt: now,
        },
      };
      let stored: Record<string, unknown> = cancelledBeforePickup.shipment;
      const upsert = vi
        .fn()
        .mockImplementation(async ({ update }: { update: Record<string, unknown> }) => {
          stored = { ...stored, ...update };
          return stored;
        });
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...cancelledBeforePickup,
                shipment: stored,
              })),
            },
            shipment: { upsert },
          }),
        ),
      } as unknown as PrismaService;
      const createOrder = vi.fn().mockResolvedValue({
        carrierName: 'GHN',
        trackingNumber: 'L4REPLACEMENT',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'Đã tạo vận đơn thay thế',
        expectedDeliveryAt: null,
      });
      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder,
      } as unknown as GhnCarrierGateway;

      const replaced = await new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      ).createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');

      expect(replaced.trackingNumber).toBe('L4REPLACEMENT');
      expect(replaced.status).toBe('PENDING');
      expect(createOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderCode: expect.stringMatching(/^FR2611160001-R[0-9A-F]{4}$/),
        }),
      );

      // Nếu đơn đã SHIPPED (hàng đã rời kho) mà gặp cancel -> vẫn phải chặn tạo thay thế 409
      const shippedCancelled = {
        ...cancelledBeforePickup,
        status: 'SHIPPED',
      };
      const prismaShipped = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: { findUnique: vi.fn().mockResolvedValue(shippedCancelled) },
            shipment: { upsert: vi.fn() },
          }),
        ),
      } as unknown as PrismaService;
      await expect(
        new ShippingService(
          prismaShipped,
          undefined,
          undefined,
          undefined,
          undefined,
          mockGhn,
        ).createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1'),
      ).rejects.toThrow(ConflictException);
    });

    it('R4-P1.1: lượt tạo GHN cũ (A) sau 45s bị lượt mới (B) tiếp quản sẽ KHÔNG thể xóa hoặc ghi đè bản ghi giữ chỗ của B ở mọi nhánh kết thúc', async () => {
      let storedShipment = null as Record<string, unknown> | null;
      const readStoredCarrierStatus = () => String(storedShipment?.carrierStatus ?? '');
      const readStoredIsMock = () => storedShipment?.isMock;
      let currentNow = new Date('2026-11-20T03:00:00.000Z');
      vi.useFakeTimers();
      vi.setSystemTime(currentNow);

      try {
        const deleteMany = vi.fn().mockImplementation(async () => {
          storedShipment = null;
          return { count: 1 };
        });
        const upsert = vi
          .fn()
          .mockImplementation(async ({ create }: { create: Record<string, unknown> }) => {
            storedShipment = {
              id: 'ship-int',
              ...create,
              createdAt: currentNow,
              updatedAt: currentNow,
            };
            return storedShipment;
          });
        const mockPrisma = {
          $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({
              order: {
                findUnique: vi.fn().mockImplementation(async () => ({
                  ...sampleOrderSnapshot(),
                  status: 'CONFIRMED',
                  shipment: storedShipment,
                })),
              },
              shipment: { upsert, deleteMany },
            }),
          ),
        } as unknown as PrismaService;

        let rejectA!: (err: unknown) => void;
        let resolveB!: (val: unknown) => void;
        let callIdx = 0;
        const mockGhn = {
          configured: vi.fn().mockReturnValue(true),
          createOrder: vi.fn().mockImplementation(() => {
            callIdx += 1;
            if (callIdx === 1) {
              return new Promise((_res, rej) => {
                rejectA = rej;
              });
            }
            return new Promise((res) => {
              resolveB = res;
            });
          }),
          queryOrderByClientCode: vi.fn().mockResolvedValue(null),
        } as unknown as GhnCarrierGateway;

        const service = new ShippingService(
          mockPrisma,
          undefined,
          undefined,
          undefined,
          undefined,
          mockGhn,
        );

        // 1. Lượt A bắt đầu tạo (mode: GHN) -> ghi creating#<attemptA>
        const promiseA = service.createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1');
        await vi.waitFor(() => expect(callIdx).toBe(1));
        const carrierStatusA = readStoredCarrierStatus();
        expect(carrierStatusA).toMatch(/^creating#[0-9a-f]{8}$/);

        // 2. Sau 46 giây (> 45s TTL), lượt B được phép tiếp quản -> ghi creating#<attemptB> mới
        currentNow = new Date(currentNow.getTime() + 46_000);
        vi.setSystemTime(currentNow);
        const promiseB = service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-2');
        await vi.waitFor(() => expect(callIdx).toBe(2));
        const carrierStatusB = readStoredCarrierStatus();
        expect(carrierStatusB).toMatch(/^creating#[0-9a-f]{8}$/);
        expect(carrierStatusB).not.toBe(carrierStatusA);

        // 3. Lượt A thất bại -> nhánh dọn dẹp kiểm tra attemptId không khớp nên TUYỆT ĐỐI KHÔNG xóa bản ghi của B
        rejectA(new GhnApiRejectedError('A failed late', 400, 400));
        await expect(promiseA).rejects.toThrow(ServiceUnavailableException);
        expect(deleteMany).not.toHaveBeenCalled();
        expect(readStoredCarrierStatus()).toBe(carrierStatusB);

        // 4. Trong lúc B vẫn đang chạy, một lượt C thử xen vào -> vẫn bị chặn 409 vì bản ghi của B còn nguyên!
        await expect(
          service.createShipment('ord-ghn-1', { mode: 'MOCK' }, 'admin-3'),
        ).rejects.toThrow(ConflictException);

        // 5. Lượt B hoàn tất bình thường và lưu mã vận đơn thật
        resolveB({
          carrierName: 'GHN',
          trackingNumber: 'L4FROM_B',
          isMock: false,
          status: 'PENDING',
          carrierStatus: 'ready_to_pick',
          statusNote: 'B thành công',
          expectedDeliveryAt: null,
        });
        const resB = await promiseB;
        expect(resB.trackingNumber).toBe('L4FROM_B');

        // 6. Kiểm tra thêm nhánh verificationFailed (timeout tra cứu) và nhánh fallback mock khi lượt cũ mất attemptId:
        //    đều không được ghi đè lên bản ghi của lượt mới!
        storedShipment = null;
        callIdx = 0;
        let lookupIdx = 0;
        let rejectA2!: (err: unknown) => void;
        let rejectA3!: (err: unknown) => void;
        const mockGhnUncertainAndFallback = {
          configured: vi.fn().mockReturnValue(true),
          createOrder: vi.fn().mockImplementation(() => {
            callIdx += 1;
            if (callIdx === 1) {
              return new Promise((_res, rej) => {
                rejectA2 = rej;
              });
            }
            if (callIdx === 3) {
              return new Promise((_res, rej) => {
                rejectA3 = rej;
              });
            }
            return new Promise(() => {
              // Lượt B đang giữ khóa in-flight
            });
          }),
          queryOrderByClientCode: vi.fn().mockImplementation(async () => {
            lookupIdx += 1;
            // lookupIdx === 1: preLookup của B2 trả null để B2 vào createOrder (callIdx = 2)
            // lookupIdx === 2: postLookup của A2 ném lỗi mạng để A2 rơi vào nhánh verificationFailed
            if (lookupIdx === 2) {
              throw new ServiceUnavailableException('lookup network error for A2');
            }
            return null;
          }),
        } as unknown as GhnCarrierGateway;

        const service2 = new ShippingService(
          mockPrisma,
          undefined,
          undefined,
          undefined,
          undefined,
          mockGhnUncertainAndFallback,
        );

        // 6a. Nhánh verificationFailed của lượt cũ A2 không được đổi creating#<B> thành create_uncertain
        const pA2 = service2.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');
        await vi.waitFor(() => expect(callIdx).toBe(1));
        currentNow = new Date(currentNow.getTime() + 46_000);
        vi.setSystemTime(currentNow);
        void service2.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-2');
        await vi.waitFor(() => expect(callIdx).toBe(2));
        const bStatus2 = readStoredCarrierStatus();
        expect(bStatus2).toMatch(/^creating#[0-9a-f]{8}$/);

        rejectA2(new ServiceUnavailableException('A2 create timeout'));
        await expect(pA2).rejects.toThrow(ServiceUnavailableException);
        expect(readStoredCarrierStatus()).toBe(bStatus2);

        // 6b. Nhánh fallback mock (mode AUTO, GHN trả null) của lượt cũ A3 phải ném 409, không được ghi đè mock lên creating#<B>
        storedShipment = null;
        const pA3 = service2.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-1');
        await vi.waitFor(() => expect(callIdx).toBe(3));
        currentNow = new Date(currentNow.getTime() + 46_000);
        vi.setSystemTime(currentNow);
        void service2.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-2');
        await vi.waitFor(() => expect(callIdx).toBe(4));
        const bStatus3 = readStoredCarrierStatus();
        expect(bStatus3).toMatch(/^creating#[0-9a-f]{8}$/);

        rejectA3(new GhnApiRejectedError('A3 rejected', 400, 400));
        await expect(pA3).rejects.toThrow(ConflictException);
        expect(readStoredCarrierStatus()).toBe(bStatus3);
        expect(readStoredIsMock()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('R4-P2.3: webhook GHN đến lúc bản ghi đang creating còn hiệu lực thì ném 503 để GHN retry (không trả 200 làm mất sự kiện)', async () => {
      const now = new Date();
      const creatingShipment = {
        id: 'ship-creating-1',
        orderId: 'ord-ghn-1',
        carrierName: 'GHN',
        trackingNumber: null,
        status: 'PENDING',
        isMock: false,
        carrierStatus: 'creating#11223344',
        statusNote: 'Đang khởi tạo...',
        expectedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      const mockPrisma = {
        shipment: {
          findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(creatingShipment),
        },
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue({
                ...sampleOrderSnapshot(),
                status: 'CONFIRMED',
                shipment: creatingShipment,
              }),
            },
            shipment: { update: vi.fn() },
          }),
        ),
      } as unknown as PrismaService;

      const service = new ShippingService(mockPrisma);
      await expect(
        service.handleGhnWebhook({
          OrderCode: 'L4WEBHOOK01',
          ClientOrderCode: 'FR2611160001',
          Status: 'picked',
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('R5-P1: từ chối tạo vận đơn (cả Pha 1 GHN, Pha 2 GHN và MOCK) khi đơn đang có lệnh hoàn tiền chờ kết quả (REFUND-INTENT RECEIVED) hoặc đã hoàn tiền', async () => {
      const now = new Date();
      let refundTransactions: Array<{ externalTransactionId: string; status: string }> = [
        {
          externalTransactionId: 'REFUND-INTENT:00000000-0000-0000-0000-000000000001',
          status: 'RECEIVED',
        },
      ];
      let storedShipment: Record<string, unknown> | null = null;
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
          fn({
            order: {
              findUnique: vi.fn().mockImplementation(async () => ({
                ...sampleOrderSnapshot(),
                status: 'CONFIRMED',
                shipment: storedShipment,
                payments: [
                  {
                    id: 'pay-vnpay-1',
                    gateway: 'VNPAY',
                    status: 'SUCCEEDED',
                    transactions: refundTransactions,
                  },
                ],
              })),
            },
            shipment: {
              upsert: vi.fn().mockImplementation(async ({ create, update }) => {
                storedShipment = storedShipment
                  ? { ...storedShipment, ...update, updatedAt: now }
                  : { id: 'ship-r5-1', ...create, createdAt: now, updatedAt: now };
                return storedShipment;
              }),
            },
          }),
        ),
      } as unknown as PrismaService;

      const mockGhn = {
        configured: vi.fn().mockReturnValue(true),
        createOrder: vi.fn(),
        queryOrderByClientCode: vi.fn(),
      } as unknown as GhnCarrierGateway;

      const service = new ShippingService(
        mockPrisma,
        undefined,
        undefined,
        undefined,
        undefined,
        mockGhn,
      );

      // 1. Khi đang có REFUND-INTENT RECEIVED: cả GHN/AUTO lẫn MOCK đều bị từ chối 409 trước khi gọi GHN
      await expect(service.createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1')).rejects.toThrow(
        ConflictException,
      );
      await expect(
        service.createShipment('ord-ghn-1', { mode: 'MOCK' }, 'admin-1'),
      ).rejects.toThrow(ConflictException);
      expect(mockGhn.createOrder).not.toHaveBeenCalled();
      expect(storedShipment).toBeNull();

      // 2. Nếu trong lúc GHN đang chạy ngoài lock mà đơn phát sinh REFUND-INTENT RECEIVED (hoặc REFUND:), Pha 2 cũng từ chối lưu vận đơn
      refundTransactions = [];
      let resolveGhn!: (val: unknown) => void;
      mockGhn.createOrder = vi.fn().mockImplementation(
        () =>
          new Promise((res) => {
            resolveGhn = res;
          }),
      );
      const pendingCreate = service.createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1');
      await vi.waitFor(() => expect(mockGhn.createOrder).toHaveBeenCalledTimes(1));

      refundTransactions = [
        {
          externalTransactionId: 'REFUND-INTENT:00000000-0000-0000-0000-000000000002',
          status: 'RECEIVED',
        },
      ];
      resolveGhn({
        carrierName: 'GHN',
        trackingNumber: 'L4R5REFUND',
        isMock: false,
        status: 'PENDING',
        carrierStatus: 'ready_to_pick',
        statusNote: 'GHN đã tạo',
        expectedDeliveryAt: null,
      });

      await expect(pendingCreate).rejects.toThrow(ConflictException);
    });

    it('R5-P2: phản hồi tạo GHN cũ trả về cùng trackingNumber nhưng thiếu occurredAt (hoặc cũ hơn) không được ghi lùi carrierStatus từ picking về ready_to_pick', async () => {
      vi.useFakeTimers();
      try {
        let currentNow = new Date('2026-11-20T10:00:00.000Z');
        vi.setSystemTime(currentNow);
        let storedShipment = null as Record<string, unknown> | null;
        let currentOrderStatus = 'CONFIRMED';

        const mockPrisma = {
          $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({
              order: {
                findUnique: vi.fn().mockImplementation(async () => ({
                  ...sampleOrderSnapshot(),
                  status: currentOrderStatus,
                  shipment: storedShipment ? { ...storedShipment } : null,
                })),
              },
              shipment: {
                upsert: vi
                  .fn()
                  .mockImplementation(
                    async ({
                      create,
                      update,
                    }: {
                      create: Record<string, unknown>;
                      update: Record<string, unknown>;
                    }) => {
                      storedShipment = storedShipment
                        ? {
                            ...storedShipment,
                            ...update,
                            createdAt: storedShipment.createdAt,
                            updatedAt: currentNow,
                          }
                        : {
                            id: 'ship-r5-p2',
                            ...create,
                            createdAt: currentNow,
                            updatedAt: currentNow,
                          };
                      return { ...storedShipment };
                    },
                  ),
                update: vi
                  .fn()
                  .mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
                    storedShipment = {
                      ...(storedShipment ?? {}),
                      ...data,
                      updatedAt: currentNow,
                    };
                    return { ...storedShipment };
                  }),
              },
            }),
          ),
        } as unknown as PrismaService;

        const mockOrders = {
          lock: vi.fn().mockResolvedValue(undefined),
          transition: vi.fn().mockImplementation(async (_id: string, nextStatus: string) => {
            currentOrderStatus = nextStatus;
          }),
        } as unknown as OrdersService;

        let resolveCreateA!: (val: unknown) => void;
        const mockGhn = {
          configured: vi.fn().mockReturnValue(true),
          createOrder: vi.fn().mockImplementation(
            () =>
              new Promise((res) => {
                resolveCreateA = res;
              }),
          ),
          queryOrderByClientCode: vi.fn().mockResolvedValue({
            carrierName: 'GHN',
            trackingNumber: 'L4SAME_CODE',
            isMock: false,
            status: 'PENDING',
            carrierStatus: 'picking',
            statusNote: 'Tài xế GHN đang đến lấy hàng',
            expectedDeliveryAt: null,
            occurredAt: '2026-11-20T10:05:00.000Z',
          }),
        } as unknown as GhnCarrierGateway;

        const service = new ShippingService(
          mockPrisma,
          mockOrders,
          undefined,
          undefined,
          undefined,
          mockGhn,
        );

        // 1. Lượt A bắt đầu gọi createOrder và bị treo > 45 giây
        const promiseA = service.createShipment('ord-ghn-1', { mode: 'GHN' }, 'admin-1');
        await vi.waitFor(() => expect(mockGhn.createOrder).toHaveBeenCalledTimes(1));

        // 2. Sau 46 giây, lượt B tiếp quản và đối soát thấy vận đơn đã ở trạng thái picking (mốc 10:05)
        currentNow = new Date('2026-11-20T10:00:46.000Z');
        vi.setSystemTime(currentNow);
        const resB = await service.createShipment('ord-ghn-1', { mode: 'AUTO' }, 'admin-2');
        expect(resB.trackingNumber).toBe('L4SAME_CODE');
        expect(resB.carrierStatus).toBe('picking');
        expect(storedShipment?.carrierStatus).toBe('picking');
        expect((storedShipment?.carrierUpdatedAt as Date | undefined)?.toISOString()).toBe(
          '2026-11-20T10:05:00.000Z',
        );

        // 3. Lượt A trả về muộn cùng mã L4SAME_CODE nhưng ở trạng thái tạo ban đầu ready_to_pick (không có occurredAt)
        resolveCreateA({
          carrierName: 'GHN',
          trackingNumber: 'L4SAME_CODE',
          isMock: false,
          status: 'PENDING',
          carrierStatus: 'ready_to_pick',
          statusNote: 'Đã tạo vận đơn trên GHN',
          expectedDeliveryAt: null,
        });
        const resA = await promiseA;

        // Lượt A phải trả về bản ghi hiện tại (picking), tuyệt đối không ghi lùi carrierStatus về ready_to_pick!
        expect(resA.trackingNumber).toBe('L4SAME_CODE');
        expect(resA.carrierStatus).toBe('picking');
        expect(storedShipment?.carrierStatus).toBe('picking');
        expect((storedShipment?.carrierUpdatedAt as Date | undefined)?.toISOString()).toBe(
          '2026-11-20T10:05:00.000Z',
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it.each(['cancel', 'lost', 'damage', 'scrap'] as const)(
      'BUG-054: vận đơn FAILED với mã kết thúc %s bị chặn chuyển ngược sang IN_TRANSIT hoặc DELIVERED',
      async (terminalCode) => {
        const now = new Date('2026-12-03T10:00:00.000Z');
        const shipment = {
          id: 'ship-terminal',
          orderId: 'ord-term',
          carrierName: 'GHN',
          trackingNumber: 'L4TERM01',
          status: 'FAILED',
          isMock: false,
          carrierStatus: terminalCode,
          statusNote: 'Đã kết thúc trên GHN',
          expectedDeliveryAt: null,
          carrierUpdatedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        const mockPrisma = {
          $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({
              order: {
                findUnique: vi.fn().mockResolvedValue({
                  id: 'ord-term',
                  orderCode: 'FRTERM01',
                  userId: 'u1',
                  customerEmail: 'u@test.com',
                  status: 'SHIPPED',
                  shipment,
                  items: [],
                  payments: [],
                }),
              },
              shipment: { update: vi.fn() },
            }),
          ),
        } as unknown as PrismaService;
        const mockOrders = {
          lock: vi.fn().mockResolvedValue(undefined),
        } as unknown as OrdersService;
        const service = new ShippingService(mockPrisma, mockOrders);

        await expect(
          service.updateShipmentStatus('ord-term', 'IN_TRANSIT', undefined, 'Giao lại', {
            carrierStatus: 'delivering',
            occurredAt: '2026-12-03T11:00:00.000Z',
          }),
        ).rejects.toBeInstanceOf(ConflictException);

        await expect(
          service.updateShipmentStatus('ord-term', 'DELIVERED', undefined, 'Đã giao', {
            carrierStatus: 'delivered',
            occurredAt: '2026-12-03T11:00:00.000Z',
          }),
        ).rejects.toBeInstanceOf(ConflictException);
      },
    );

    it('ADR-165: cho phép tạo vận đơn cho đơn đã hoàn phần thu thừa từ PAYMENT_REVIEW khi netHeld vẫn đủ totalAmount, nhưng vẫn chặn lệnh hoàn đang chờ hoặc đơn hoàn thông thường', async () => {
      const now = new Date('2026-12-26T00:00:00.000Z');
      const makeService = (orderRow: Record<string, unknown>) => {
        const mockPrisma = {
          $transaction: vi.fn().mockImplementation((fn: (tx: unknown) => unknown) =>
            fn({
              order: { findUnique: vi.fn().mockResolvedValue(orderRow) },
              shipment: {
                upsert: vi.fn().mockResolvedValue({
                  id: 'ship-overpaid',
                  orderId: 'ord-overpaid',
                  carrierName: 'GHN',
                  trackingNumber: 'GHN-MOCK-1',
                  status: 'PENDING',
                  isMock: true,
                  createdAt: now,
                  updatedAt: now,
                }),
              },
            }),
          ),
        } as unknown as PrismaService;
        const mockOrders = {
          lock: vi.fn().mockResolvedValue(undefined),
          transition: vi.fn().mockResolvedValue(undefined),
        } as unknown as OrdersService;
        return new ShippingService(mockPrisma, mockOrders);
      };

      const baseOrder = {
        id: 'ord-overpaid',
        orderCode: 'FROVERPAID01',
        status: 'PAID',
        subtotalAmount: new Decimal('200000.00'),
        totalAmount: new Decimal('200000.00'),
        shippingAddressSnapshot: {},
        shipment: null,
        items: [],
      };

      // 1. Don thu thua 300k (tong 200k), da hoan 100k qua PAYMENT_REVIEW -> netHeld = 200k == totalAmount -> cho phep tao van don.
      const overpaidResumed = makeService({
        ...baseOrder,
        statusHistory: [{ status: 'PAYMENT_REVIEW' }, { status: 'PAID' }],
        payments: [
          {
            id: 'pay-1',
            gateway: 'VNPAY',
            status: 'SUCCEEDED',
            amount: new Decimal('300000.00'),
            transactions: [
              {
                externalTransactionId: 'REFUND:excess-1',
                status: 'PROCESSED',
                payload: { refundedAmount: '100000.00' },
              },
            ],
          },
        ],
      });
      const created = await overpaidResumed.createShipment(
        'ord-overpaid',
        { mode: 'MOCK' },
        'admin-1',
      );
      expect(created.id).toBe('ship-overpaid');

      // 2. Cung don PAYMENT_REVIEW nhung con lenh hoan cho ket qua (REFUND-INTENT RECEIVED) -> van chan 409.
      const withPendingIntent = makeService({
        ...baseOrder,
        statusHistory: [{ status: 'PAYMENT_REVIEW' }, { status: 'PAID' }],
        payments: [
          {
            id: 'pay-1',
            gateway: 'VNPAY',
            status: 'SUCCEEDED',
            amount: new Decimal('300000.00'),
            transactions: [
              {
                externalTransactionId: 'REFUND:excess-1',
                status: 'PROCESSED',
                payload: { refundedAmount: '100000.00' },
              },
              {
                externalTransactionId: 'REFUND-INTENT:pending-1',
                status: 'RECEIVED',
                payload: { refundedAmount: '50000.00' },
              },
            ],
          },
        ],
      });
      await expect(
        withPendingIntent.createShipment('ord-overpaid', { mode: 'MOCK' }, 'admin-1'),
      ).rejects.toThrow('lệnh hoàn tiền chờ kết quả');

      // 3. Don thuong (chua tung PAYMENT_REVIEW) co REFUND PROCESSED -> chan 409.
      const regularRefunded = makeService({
        ...baseOrder,
        statusHistory: [{ status: 'PAID' }],
        payments: [
          {
            id: 'pay-1',
            gateway: 'VNPAY',
            status: 'SUCCEEDED',
            amount: new Decimal('200000.00'),
            transactions: [
              {
                externalTransactionId: 'REFUND:normal-1',
                status: 'PROCESSED',
                payload: { refundedAmount: '50000.00' },
              },
            ],
          },
        ],
      });
      await expect(
        regularRefunded.createShipment('ord-overpaid', { mode: 'MOCK' }, 'admin-1'),
      ).rejects.toThrow('Đơn hàng đã hoàn tiền');
    });
  });
});
