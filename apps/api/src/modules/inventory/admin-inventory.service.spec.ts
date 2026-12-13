import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { AdminInventoryService } from './admin-inventory.service.js';
import { LowStockQuery } from './dto/admin-inventory.dto.js';
import { lockStock } from './inventory-operations.js';

function setup() {
  const variant = {
    id: 'v1',
    sku: 'TEST-SKU',
    product: { name: 'Áo thử nghiệm' },
    color: { name: 'Đen' },
    size: { code: 'M' },
    inventory: { quantityOnHand: 10 },
  };
  const tx = {
    productVariant: {
      findMany: vi.fn().mockResolvedValue([variant]),
      count: vi.fn().mockResolvedValue(1),
      findUnique: vi.fn().mockResolvedValue(variant),
    },
    inventory: {
      upsert: vi.fn().mockResolvedValue({ productVariantId: 'v1', quantityOnHand: 10 }),
    },
    inventoryReservation: {
      groupBy: vi.fn().mockResolvedValue([{ productVariantId: 'v1', _sum: { quantity: 3 } }]),
    },
    stockMovement: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: 'sm1' }),
    },
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn().mockResolvedValue(1),
  };
  const prisma = { $transaction: vi.fn(async (fn: (db: typeof tx) => unknown) => fn(tx)) };
  return {
    variant,
    tx,
    prisma,
    service: new AdminInventoryService(prisma as unknown as PrismaService),
  };
}
describe('UC-13.1 quản trị tồn chỉ đọc', () => {
  it('UC-13.1/AC2 giữ snapshot, chỉ tính hold còn hiệu lực, khả dụng=tồn-giữ', async () => {
    const { service, tx, prisma } = setup();
    const data = await service.list({ page: 2, pageSize: 12 });
    expect(data.items[0]).toMatchObject({
      quantityOnHand: 10,
      reservedQuantity: 3,
      availableQuantity: 7,
    });
    expect(tx.inventoryReservation.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          releasedAt: null,
          expiresAt: { gt: new Date(data.asOf) },
        }),
      }),
    );
    expect(tx.productVariant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 12, take: 12, orderBy: [{ sku: 'asc' }, { id: 'asc' }] }),
    );
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  });
  it('UC-13.1/AC2 thiếu tồn là null; không tự tạo tồn và không trả khả dụng âm', async () => {
    const { service, tx, variant } = setup();
    tx.productVariant.findMany.mockResolvedValue([{ ...variant, inventory: null }] as never);
    expect((await service.list({ page: 1, pageSize: 12 })).items[0]).toMatchObject({
      quantityOnHand: null,
      availableQuantity: null,
    });
    tx.productVariant.findMany.mockResolvedValue([
      { ...variant, inventory: { quantityOnHand: 1 } },
    ]);
    expect((await service.list({ page: 1, pageSize: 12 })).items[0]?.availableQuantity).toBe(0);
  });
  it('UC-13.1/AC3 lịch sử phân trang ổn định và chỉ trả allowlist', async () => {
    const { service, tx } = setup();
    tx.stockMovement.findMany.mockResolvedValue([
      {
        id: 'm1',
        movementType: 'SALE',
        quantityDelta: -2,
        createdAt: new Date('2026-11-10T01:00:00Z'),
      },
    ] as never);
    const data = await service.detail('v1', { page: 2, pageSize: 12 });
    expect(data.movements.items[0]).toEqual({
      id: 'm1',
      movementType: 'SALE',
      quantityDelta: -2,
      createdAt: '2026-11-10T01:00:00.000Z',
    });
    expect(tx.stockMovement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { productVariantId: 'v1' },
        skip: 12,
        take: 12,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });
  it('UC-13.1/AC1 biến thể không tồn tại trả404', async () => {
    const { service, tx } = setup();
    tx.productVariant.findUnique.mockResolvedValue(null);
    await expect(service.detail('missing', { page: 1, pageSize: 12 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(tx.stockMovement.findMany).not.toHaveBeenCalled();
  });

  describe('Issue #92: lowStock cảnh báo tồn thấp', () => {
    it('truy vấn phân ngưỡng và đếm toàn cục trong RepeatableRead transaction', async () => {
      const { service, tx, prisma } = setup();
      const mockItems = [
        {
          id: 'v1',
          sku: 'SKU-001',
          productName: 'Áo Thun',
          colorName: 'Đen',
          sizeCode: 'M',
          quantityOnHand: 4,
          reservedQuantity: 1,
          availableQuantity: 3,
        },
      ];
      tx.$queryRaw.mockResolvedValueOnce(mockItems).mockResolvedValueOnce([{ count: '1' }]);

      const result = await service.lowStock({ threshold: 5, limit: 5 });

      expect(result).toMatchObject({
        items: mockItems,
        total: 1,
        threshold: 5,
      });
      expect(typeof result.asOf).toBe('string');
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'RepeatableRead',
      });
      expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    });

    it('áp dụng giá trị mặc định threshold=5 và limit=5 khi không truyền', async () => {
      const { service, tx } = setup();
      tx.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: '0' }]);

      const result = await service.lowStock({} as LowStockQuery);

      expect(result).toEqual({
        items: [],
        total: 0,
        threshold: 5,
        asOf: expect.any(String),
      });
    });

    it('đọc ngưỡng tồn thấp động từ ShopSettingsService khi không truyền threshold (PH-03)', async () => {
      const { prisma, tx } = setup();
      tx.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ count: '0' }]);
      const shopSettings = {
        getLowStockThreshold: vi.fn().mockResolvedValue(12),
      };
      const serviceWithSettings = new AdminInventoryService(prisma as never, shopSettings as never);

      const result = await serviceWithSettings.lowStock({} as LowStockQuery);

      expect(shopSettings.getLowStockThreshold).toHaveBeenCalledTimes(1);
      expect(result.threshold).toBe(12);
    });

    it('tính khả dụng=0 khi reserved vượt quá quantityOnHand (không âm) và kiểm chứng công thức SQL', async () => {
      const { service, tx } = setup();
      const mockItem = {
        id: 'v2',
        sku: 'SKU-OVERHELD',
        productName: 'Quần Jeans',
        colorName: 'Xanh',
        sizeCode: 'L',
        quantityOnHand: 2,
        reservedQuantity: 5,
        availableQuantity: 0,
      };
      tx.$queryRaw.mockResolvedValueOnce([mockItem]).mockResolvedValueOnce([{ count: '1' }]);

      const result = await service.lowStock({ threshold: 5, limit: 10 });
      expect(result.items[0]?.availableQuantity).toBe(0);
      expect(result.total).toBe(1);

      // Kiểm chứng câu truy vấn SQL được tạo bởi Prisma $queryRaw chứa đúng công thức toán học và sắp xếp
      const firstCall = tx.$queryRaw.mock.calls[0] as [
        string[] | { strings?: string[]; values?: unknown[] },
        ...unknown[],
      ];
      const queryText = (
        Array.isArray(firstCall[0])
          ? (firstCall[0] as string[]).join('?')
          : String(firstCall[0]?.strings?.join('?') ?? firstCall[0])
      ).replace(/\s+/g, ' ');
      expect(queryText).toContain('GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0))');
      expect(queryText).toContain(
        'WHERE GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <=',
      );
      expect(queryText).toContain('ORDER BY "availableQuantity" ASC, pv.sku ASC, pv.id ASC');
      expect(queryText).toContain('LIMIT');

      const values = Array.isArray(firstCall[0]?.values) ? firstCall[0].values : firstCall.slice(1);
      expect(values).toEqual(expect.arrayContaining([5, 10]));
    });
  });

  describe('PH-13.2 Nhập hàng và điều chỉnh tồn kho (adjust)', () => {
    it('RECEIPT: nhập thêm hàng thành công, cộng vào tồn hiện tại và ghi StockMovement kèm reason', async () => {
      const { service, tx, prisma } = setup();

      const result = await service.adjust(
        'v1',
        {
          type: 'RECEIPT',
          quantity: 15,
          reason: 'Nhập lô hàng Yody tháng 11',
        },
        'admin-user-1',
      );

      // Khoa advisory lock truoc khi thuc hien
      expect(tx.$executeRaw).toHaveBeenCalled();

      // Cap nhat ton kho: 10 + 15 = 25
      expect(tx.inventory.upsert).toHaveBeenCalledWith({
        where: { productVariantId: 'v1' },
        create: { productVariantId: 'v1', quantityOnHand: 25 },
        update: { quantityOnHand: 25 },
      });

      // Ghi bien dong kho kem actorUserId va afterQuantity (BUG-031)
      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productVariantId: 'v1',
          movementType: 'RECEIPT',
          quantityDelta: 15,
          afterQuantity: 25,
          reason: 'Nhập lô hàng Yody tháng 11',
          actorUserId: 'admin-user-1',
        },
      });

      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: 'ReadCommitted',
      });

      expect(result).toMatchObject({
        id: 'v1',
        quantityOnHand: 25,
        reservedQuantity: 3,
        availableQuantity: 22,
      });
    });

    it('RECEIPT: nhập hàng cho biến thể chưa có bản ghi tồn (null -> quantity)', async () => {
      const { service, tx, variant } = setup();
      tx.productVariant.findUnique.mockResolvedValue({ ...variant, inventory: null });

      const result = await service.adjust('v1', {
        type: 'RECEIPT',
        quantity: 50,
        reason: 'Khởi tạo tồn kho ban đầu',
      });

      expect(tx.inventory.upsert).toHaveBeenCalledWith({
        where: { productVariantId: 'v1' },
        create: { productVariantId: 'v1', quantityOnHand: 50 },
        update: { quantityOnHand: 50 },
      });

      expect(result.quantityOnHand).toBe(50);
      expect(result.availableQuantity).toBe(47);
    });

    it('RECEIPT: từ chối số lượng <= 0', async () => {
      const { service, tx } = setup();

      await expect(
        service.adjust('v1', {
          type: 'RECEIPT',
          quantity: 0,
          reason: 'Nhập không hợp lệ',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    });

    it('ADJUSTMENT: điều chỉnh kiểm kê tăng hoặc giảm tồn thành công', async () => {
      const { service, tx } = setup();

      // Giam ton tu 10 xuong 6 (delta = -4), dang giu la 3 nen 6 >= 3 hop le
      const result = await service.adjust('v1', {
        type: 'ADJUSTMENT',
        quantity: 6,
        reason: 'Hàng rách 4 chiếc khi kiểm kho',
      });

      expect(tx.inventory.upsert).toHaveBeenCalledWith({
        where: { productVariantId: 'v1' },
        create: { productVariantId: 'v1', quantityOnHand: 6 },
        update: { quantityOnHand: 6 },
      });

      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productVariantId: 'v1',
          movementType: 'ADJUSTMENT',
          quantityDelta: -4,
          afterQuantity: 6,
          reason: 'Hàng rách 4 chiếc khi kiểm kho',
          actorUserId: null,
        },
      });

      expect(result).toMatchObject({
        quantityOnHand: 6,
        reservedQuantity: 3,
        availableQuantity: 3,
      });
    });

    it('ADJUSTMENT: từ chối khi số lượng kiểm kê bằng đúng tồn hiện tại (delta = 0)', async () => {
      const { service, tx } = setup();

      await expect(
        service.adjust('v1', {
          type: 'ADJUSTMENT',
          quantity: 10, // ton hien tai la 10
          reason: 'Kiểm kê không lệch',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    });

    it('ADJUSTMENT: từ chối khi số lượng mới nhỏ hơn số lượng đang giữ (reservedQuantity)', async () => {
      const { service, tx } = setup();

      // Dang giu la 3, muon chinh ton ve 2 (nho hon 3) -> phai reject de tranh am kho
      await expect(
        service.adjust('v1', {
          type: 'ADJUSTMENT',
          quantity: 2,
          reason: 'Điều chỉnh thiếu hàng',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    });

    it('ADJUSTMENT: cho phép điều chỉnh về đúng bằng số lượng đang giữ (available = 0)', async () => {
      const { service } = setup();

      const result = await service.adjust('v1', {
        type: 'ADJUSTMENT',
        quantity: 3, // bang dung reservedQuantity = 3
        reason: 'Giảm sát lượng đặt trước',
      });

      expect(result.quantityOnHand).toBe(3);
      expect(result.availableQuantity).toBe(0);
    });

    it('ADJUSTMENT: từ chối số lượng âm', async () => {
      const { service } = setup();

      await expect(
        service.adjust('v1', {
          type: 'ADJUSTMENT',
          quantity: -1,
          reason: 'Sai số',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('từ chối khi biến thể không tồn tại (404)', async () => {
      const { service, tx } = setup();
      tx.productVariant.findUnique.mockResolvedValue(null);

      await expect(
        service.adjust('missing-id', {
          type: 'RECEIPT',
          quantity: 10,
          reason: 'Test missing',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('idempotency: gửi lại cùng requestKey trả về kết quả hiện tại, không cộng trùng tồn kho hay tạo thêm StockMovement', async () => {
      const { service, tx, variant } = setup();
      const requestKey = '11111111-1111-4111-8111-111111111111';
      tx.productVariant.findUnique.mockResolvedValue({
        ...variant,
        inventory: { quantityOnHand: 25 },
      });
      tx.stockMovement.findUnique.mockResolvedValue({
        id: 'sm-existing',
        productVariantId: 'v1',
        movementType: 'RECEIPT',
        quantityDelta: 15,
        reason: 'Nhập lô hàng Yody tháng 11',
        requestKey,
        createdAt: new Date('2026-11-14T08:00:00Z'),
      });
      tx.stockMovement.findMany.mockResolvedValue([
        {
          id: 'sm-existing',
          movementType: 'RECEIPT',
          quantityDelta: 15,
          reason: 'Nhập lô hàng Yody tháng 11',
          createdAt: new Date('2026-11-14T08:00:00Z'),
        },
      ]);
      tx.stockMovement.count.mockResolvedValue(1);

      const result = await service.adjust(
        'v1',
        {
          type: 'RECEIPT',
          quantity: 15,
          reason: 'Nhập lô hàng Yody tháng 11',
          requestKey,
        },
        'admin-user-1',
      );

      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        id: 'v1',
        quantityOnHand: 25,
        reservedQuantity: 3,
        availableQuantity: 22,
      });
      expect(result.movements.total).toBe(1);
    });

    it('idempotency: từ chối 409 Conflict khi dùng lại requestKey cho số lượng hoặc nội dung khác', async () => {
      const { service, tx } = setup();
      const requestKey = '22222222-2222-4222-8222-222222222222';
      tx.stockMovement.findUnique.mockResolvedValue({
        id: 'sm-existing',
        productVariantId: 'v1',
        movementType: 'RECEIPT',
        quantityDelta: 15,
        reason: 'Nhập lô hàng Yody tháng 11',
        requestKey,
        createdAt: new Date('2026-11-14T08:00:00Z'),
      });

      await expect(
        service.adjust('v1', {
          type: 'RECEIPT',
          quantity: 30,
          reason: 'Nhập lô hàng Yody tháng 11',
          requestKey,
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(tx.stockMovement.create).not.toHaveBeenCalled();
    });

    it('BUG-026: lockStock chuẩn hóa UUID hoa/thường thành cùng một khóa advisory chữ thường', async () => {
      const executeRaw = vi.fn().mockResolvedValue(1);
      const upper = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
      const lower = upper.toLowerCase();

      await lockStock({ $executeRaw: executeRaw } as never, [
        { variantId: upper, quantity: 1 },
        { variantId: lower, quantity: 2 },
      ]);

      expect(executeRaw).toHaveBeenCalledTimes(1);
      const args = executeRaw.mock.calls[0]!;
      expect(args[1]).toBe(`inventory:${lower}`);
    });

    it('BUG-026: adjust chuẩn hóa UUID hoa/thường cho variantId và requestKey khi đối chiếu idempotency', async () => {
      const { service, tx } = setup();
      const lowerId = '11111111-2222-4333-8444-555555555555';
      const upperId = lowerId.toUpperCase();
      const lowerKey = 'aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';
      const upperKey = lowerKey.toUpperCase();

      tx.productVariant.findUnique.mockResolvedValue({
        id: lowerId,
        sku: 'SKU-01',
        product: { name: 'Áo sơ mi' },
        color: { name: 'Trắng' },
        size: { code: 'M' },
        inventory: { quantityOnHand: 25 },
      });
      tx.stockMovement.findUnique.mockResolvedValue({
        id: 'sm-existing',
        productVariantId: lowerId,
        movementType: 'RECEIPT',
        quantityDelta: 15,
        reason: 'Nhập lô hàng',
        requestKey: lowerKey,
        createdAt: new Date('2026-11-14T08:00:00Z'),
      });

      const result = await service.adjust(
        upperId,
        {
          type: 'RECEIPT',
          quantity: 15,
          reason: 'Nhập lô hàng',
          requestKey: upperKey,
        },
        'admin-user-1',
      );

      expect(tx.$executeRaw.mock.calls[0]?.[1]).toBe(`inventory:${lowerId}`);
      expect(tx.stockMovement.findUnique).toHaveBeenCalledWith({
        where: { requestKey: lowerKey },
      });
      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(result.quantityOnHand).toBe(25);
    });

    it('BUG-031: idempotency ADJUSTMENT đối chiếu theo afterQuantity bất biến thay vì currentQty sau đơn bán xen giữa', async () => {
      const { service, tx, variant } = setup();
      const requestKey = '33333333-3333-4333-8333-333333333333';
      // Trước đó kiểm kê về 10 (afterQuantity = 10), sau đó có đơn bán làm tồn hiện tại xuống 8.
      tx.productVariant.findUnique.mockResolvedValue({
        ...variant,
        inventory: { quantityOnHand: 8 },
      });
      tx.stockMovement.findUnique.mockResolvedValue({
        id: 'sm-adj',
        productVariantId: 'v1',
        movementType: 'ADJUSTMENT',
        quantityDelta: -2,
        afterQuantity: 10,
        reason: 'Kiểm kê cuối ca',
        requestKey,
        createdAt: new Date('2026-12-03T08:00:00Z'),
      });

      // Retry đúng payload gốc (quantity=10) phải thành công idempotent (không 409 giả)
      const replayed = await service.adjust('v1', {
        type: 'ADJUSTMENT',
        quantity: 10,
        reason: 'Kiểm kê cuối ca',
        requestKey,
      });
      expect(tx.inventory.upsert).not.toHaveBeenCalled();
      expect(replayed.quantityOnHand).toBe(8);

      // Ngược lại, dùng cùng requestKey nhưng quantity=8 (vô tình trùng tồn mới) phải bị 409
      await expect(
        service.adjust('v1', {
          type: 'ADJUSTMENT',
          quantity: 8,
          reason: 'Kiểm kê cuối ca',
          requestKey,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('BUG-039: cho phép khởi tạo tồn 0 cho biến thể chưa theo dõi tồn (null) qua ADJUSTMENT và vẫn ghi StockMovement kèm requestKey', async () => {
      const { service, tx, variant } = setup();
      const requestKey = '44444444-4444-4444-8444-444444444444';
      tx.productVariant.findUnique.mockResolvedValue({ ...variant, inventory: null });
      tx.inventoryReservation.groupBy.mockResolvedValue([]);

      const result = await service.adjust('v1', {
        type: 'ADJUSTMENT',
        quantity: 0,
        reason: 'Khởi tạo tồn bằng 0 cho biến thể mới',
        requestKey,
      });

      expect(tx.inventory.upsert).toHaveBeenCalledWith({
        where: { productVariantId: 'v1' },
        create: { productVariantId: 'v1', quantityOnHand: 0 },
        update: { quantityOnHand: 0 },
      });
      expect(tx.stockMovement.create).toHaveBeenCalledWith({
        data: {
          productVariantId: 'v1',
          movementType: 'ADJUSTMENT',
          quantityDelta: 0,
          afterQuantity: 0,
          reason: 'Khởi tạo tồn bằng 0 cho biến thể mới',
          actorUserId: null,
          requestKey,
        },
      });
      expect(result.quantityOnHand).toBe(0);
      expect(result.availableQuantity).toBe(0);
    });
  });
});
