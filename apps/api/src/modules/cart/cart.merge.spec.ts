import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infra/prisma/prisma.service.js';
import { CartService } from './cart.service.js';
import { cartReadStubs } from './test-support.js';

type GuestLine = {
  productVariantId: string;
  quantity: number;
  isSelected: boolean;
  acknowledgedPrice?: string;
};

function fixture(
  guestLines: GuestLine[] = [{ productVariantId: 'variant', quantity: 2, isSelected: false }],
) {
  const { products, inventory } = cartReadStubs();
  const transaction = {
    $executeRaw: vi.fn(async () => 1),
    cart: {
      findUnique: vi.fn(async () => ({ id: 'guest', userId: null as string | null })),
      findFirst: vi.fn(async () => ({ id: 'account' })),
      create: vi.fn(async () => ({ id: 'account' })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    cartItem: {
      findMany: vi.fn(async ({ where }: { where: { cartId: string } }) =>
        where.cartId === 'guest' ? guestLines : [],
      ),
      findUnique: vi.fn(async (_args: unknown) => null as { quantity: number } | null),
      upsert: vi.fn(async (_args: unknown) => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
    },
  };
  const prisma = {
    $transaction: vi.fn(async (run: (client: unknown) => Promise<unknown>) => run(transaction)),
  };
  return {
    transaction,
    prisma,
    inventory: inventory as unknown as {
      getAvailableQuantities: ReturnType<typeof vi.fn>;
    },
    service: new CartService(prisma as unknown as PrismaService, products, inventory),
  };
}

/** Dich co san so luong theo bien the; bien the khong co trong bang thi chua co dong. */
function accountHas(tx: ReturnType<typeof fixture>['transaction'], lines: Record<string, number>) {
  tx.cartItem.findUnique.mockImplementation(async (args: unknown) => {
    const variant = (args as { where: { cartId_productVariantId: { productVariantId: string } } })
      .where.cartId_productVariantId.productVariantId;
    return variant in lines ? { quantity: lines[variant]! } : null;
  });
}

/** Gio tai khoan sau khi gop, de readCart dem mon dang chon nhu that. */
function accountAfterMerge(
  tx: ReturnType<typeof fixture>['transaction'],
  guestLines: GuestLine[],
  lines: { productVariantId: string; quantity: number; isSelected: boolean }[],
) {
  tx.cartItem.findMany.mockImplementation((async ({ where }: { where: { cartId: string } }) =>
    where.cartId === 'guest'
      ? guestLines
      : lines.map((line) => ({
          ...line,
          id: `line-${line.productVariantId}`,
          cartId: 'account',
          acknowledgedPrice: '199000',
          createdAt: new Date(0),
        }))) as never);
}

const upsertOf = (tx: ReturnType<typeof fixture>['transaction'], variant: string) =>
  tx.cartItem.upsert.mock.calls
    .map(([args]) => args as { where: { cartId_productVariantId: { productVariantId: string } } })
    .find((args) => args.where.cartId_productVariantId.productVariantId === variant);

describe('PH-02 regression: atomic guest cart merge', () => {
  it('chi dung transaction client va khoa ca hai chu truoc khi doc nguon', async () => {
    const { service, transaction: tx, prisma } = fixture();
    await service.mergeCarts('guest-token', 'user-a');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.$executeRaw.mock.invocationCallOrder[1]).toBeLessThan(
      tx.cart.findUnique.mock.invocationCallOrder[0]!,
    );
    expect(tx.cartItem.upsert).toHaveBeenCalledWith({
      where: { cartId_productVariantId: { cartId: 'account', productVariantId: 'variant' } },
      create: { cartId: 'account', productVariantId: 'variant', quantity: 2, isSelected: false },
      update: { quantity: 2 },
    });
    expect(tx.cart.deleteMany).toHaveBeenCalledWith({ where: { id: 'guest', userId: null } });
    expect(tx.cartItem.upsert.mock.invocationCallOrder[0]).toBeLessThan(
      tx.cart.deleteMany.mock.invocationCallOrder[0]!,
    );
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    });
  });

  it.each(['user-a', 'user-b'])(
    'token legacy cua %s tra 409 truoc khi tao dich hoac ghi; khong tu xoa gio minh',
    async (owner) => {
      const { service, transaction: tx } = fixture();
      tx.cart.findUnique.mockResolvedValue({ id: 'legacy', userId: owner });
      await expect(service.mergeCarts('legacy-token', 'user-a')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.cart.findFirst).not.toHaveBeenCalled();
      expect(tx.cart.create).not.toHaveBeenCalled();
      expect(tx.cartItem.upsert).not.toHaveBeenCalled();
      expect(tx.cart.deleteMany).not.toHaveBeenCalled();
    },
  );

  it('nguon trung dich bi chan ngay ca khi persistence tra du lieu sai bat bien', async () => {
    const { service, transaction: tx } = fixture();
    tx.cart.findFirst.mockResolvedValue({ id: 'guest' });
    await expect(service.mergeCarts('guest-token', 'user-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.cartItem.upsert).not.toHaveBeenCalled();
    expect(tx.cart.deleteMany).not.toHaveBeenCalled();
  });

  it.each(['', 'invalid token', 'x'.repeat(65)])(
    'token %s sai bi chan truoc transaction',
    async (token) => {
      const { service, prisma } = fixture();
      await expect(service.mergeCarts(token, 'user-a')).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('khong co nguon chi doc gio account, khong tao lai guest', async () => {
    const { service, transaction: tx } = fixture();
    tx.cart.findUnique.mockResolvedValue(null as never);
    expect(await service.mergeCarts('consumed-token', 'user-a')).toMatchObject({
      cartId: 'account',
    });
    expect(tx.cart.create).not.toHaveBeenCalled();
    expect(tx.cartItem.upsert).not.toHaveBeenCalled();
    expect(tx.cart.deleteMany).not.toHaveBeenCalled();
  });

  it('khong co header merge chi doc gio account', async () => {
    const { service, transaction: tx } = fixture();
    await service.mergeCarts(undefined, 'user-a');
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.cart.findUnique).not.toHaveBeenCalled();
  });

  it('loi ghi khong bi nuot va khong xoa nguon; rollback that kiem tren PostgreSQL', async () => {
    const { service, transaction: tx } = fixture();
    const error = new Error('injected persistence failure');
    tx.cartItem.upsert.mockRejectedValue(error);
    await expect(service.mergeCarts('guest-token', 'user-a')).rejects.toBe(error);
    expect(tx.cart.deleteMany).not.toHaveBeenCalled();
  });

  it('ADR-237 lay so lon hon nen khong con tran Int: dich 2_147_483_646 giu nguyen', async () => {
    const { service, transaction: tx } = fixture();
    accountHas(tx, { variant: 2_147_483_646 });
    await service.mergeCarts('guest-token', 'user-a');
    expect(upsertOf(tx, 'variant')).toMatchObject({ update: { quantity: 2_147_483_646 } });
  });

  it('dong nguon sai bat bien (so luong 0) tra 409, khong ghi hay xoa nguon', async () => {
    const { service, transaction: tx } = fixture([
      { productVariantId: 'variant', quantity: 0, isSelected: true },
    ]);
    await expect(service.mergeCarts('guest-token', 'user-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(tx.cartItem.upsert).not.toHaveBeenCalled();
    expect(tx.cart.deleteMany).not.toHaveBeenCalled();
  });

  it.each(['P2002', 'P2034'])(
    'retry %s bat dau transaction moi, khong retry trong transaction hong',
    async (code) => {
      const { service, prisma } = fixture();
      prisma.$transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('conflict', { code, clientVersion: 'test' }),
      );
      await service.mergeCarts('guest-token', 'user-a');
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    },
  );

  it('het ba lan retry thi tra 409, khong lap vo han', async () => {
    const { service, prisma } = fixture();
    prisma.$transaction.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('conflict', {
        code: 'P2034',
        clientVersion: 'test',
      }),
    );
    await expect(service.mergeCarts('guest-token', 'user-a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
  });
});

describe('UC-05.5 ADR-237: gop gio theo y dinh', () => {
  it('UC-05.5/AC4 browse: mon trung lay so lon hon, khong cong don; mon moi giu lua chon cua khach', async () => {
    const { service, transaction: tx } = fixture([
      { productVariantId: 'a', quantity: 2, isSelected: true },
      { productVariantId: 'b', quantity: 5, isSelected: true },
      { productVariantId: 'c', quantity: 1, isSelected: false },
    ]);
    accountHas(tx, { a: 3, b: 1 });
    const result = await service.mergeCarts('guest-token', 'user-a');
    expect(upsertOf(tx, 'a')).toMatchObject({ update: { quantity: 3 } });
    expect(upsertOf(tx, 'b')).toMatchObject({ update: { quantity: 5 } });
    expect(upsertOf(tx, 'c')).toMatchObject({ create: { quantity: 1, isSelected: false } });
    expect(tx.cartItem.updateMany).not.toHaveBeenCalled();
    expect(result.merge).toEqual({
      intent: 'browse',
      mergedLines: 3,
      selectedLines: 0,
      reducedLines: [],
    });
  });

  it('UC-05.5/AC5 vuot ton bi kep va bao lai; het hang (0) hay chua co dong ton giu so cua nguon', async () => {
    const {
      service,
      transaction: tx,
      inventory,
    } = fixture([
      { productVariantId: 'low', quantity: 6, isSelected: true },
      { productVariantId: 'gone', quantity: 2, isSelected: true },
      { productVariantId: 'unknown', quantity: 3, isSelected: true },
    ]);
    inventory.getAvailableQuantities.mockResolvedValue(
      new Map<string, number | null>([
        ['low', 4],
        ['gone', 0],
        ['unknown', null],
      ]),
    );
    const result = await service.mergeCarts('guest-token', 'user-a');
    expect(upsertOf(tx, 'low')).toMatchObject({ create: { quantity: 4 } });
    expect(upsertOf(tx, 'gone')).toMatchObject({ create: { quantity: 2 } });
    expect(upsertOf(tx, 'unknown')).toMatchObject({ create: { quantity: 3 } });
    expect(result.merge.reducedLines).toEqual([{ variantId: 'low', requested: 6, quantity: 4 }]);
  });

  it('browse khong ha so luong tai khoan da co, ke ca khi vuot ton', async () => {
    const {
      service,
      transaction: tx,
      inventory,
    } = fixture([{ productVariantId: 'a', quantity: 3, isSelected: true }]);
    accountHas(tx, { a: 7 });
    inventory.getAvailableQuantities.mockResolvedValue(new Map([['a', 5]]));
    const result = await service.mergeCarts('guest-token', 'user-a');
    expect(upsertOf(tx, 'a')).toMatchObject({ update: { quantity: 7 } });
    expect(result.merge.reducedLines).toEqual([]);
  });

  it('UC-05.5/AC6 checkout (ca Mua ngay roi dang nhap): mon dang chon cua khach giu dung so luong va la mon duy nhat dang chon', async () => {
    const guest = [
      { productVariantId: 'buy-now', quantity: 1, isSelected: true },
      { productVariantId: 'later', quantity: 2, isSelected: false },
    ];
    const { service, transaction: tx } = fixture(guest);
    accountHas(tx, { 'buy-now': 3, later: 4 });
    accountAfterMerge(tx, guest, [
      { productVariantId: 'buy-now', quantity: 1, isSelected: true },
      { productVariantId: 'later', quantity: 4, isSelected: false },
    ]);
    const result = await service.mergeCarts('guest-token', 'user-a', 'checkout');
    expect(tx.cartItem.updateMany).toHaveBeenCalledWith({
      where: { cartId: 'account' },
      data: { isSelected: false },
    });
    expect(tx.cartItem.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.cartItem.upsert.mock.invocationCallOrder[0]!,
    );
    expect(upsertOf(tx, 'buy-now')).toMatchObject({ update: { quantity: 1, isSelected: true } });
    expect(upsertOf(tx, 'later')).toMatchObject({ update: { quantity: 4, isSelected: false } });
    expect(result.merge).toMatchObject({ intent: 'checkout', mergedLines: 2, selectedLines: 1 });
  });

  it('UC-05.5/AC6 so mon dang chon dem sau khi doc lai gio: mon khach vua het hang bi bo chon thi khong tinh', async () => {
    const guest = [
      { productVariantId: 'sold-out', quantity: 1, isSelected: true },
      { productVariantId: 'buy-now', quantity: 1, isSelected: true },
    ];
    const { service, transaction: tx, inventory } = fixture(guest);
    inventory.getAvailableQuantities.mockResolvedValue(
      new Map([
        ['sold-out', 0],
        ['buy-now', 5],
      ]),
    );
    accountAfterMerge(tx, guest, guest);
    const result = await service.mergeCarts('guest-token', 'user-a', 'checkout');
    expect(result.merge).toMatchObject({ intent: 'checkout', mergedLines: 2, selectedLines: 1 });
  });

  it('UC-05.5/AC6 mon khach dang mua gop vao dong cu thi mang theo gia khach da thay (ADR-225)', async () => {
    const guest = [
      { productVariantId: 'buy-now', quantity: 1, isSelected: true, acknowledgedPrice: '150000' },
    ];
    const { service, transaction: tx } = fixture(guest);
    accountHas(tx, { 'buy-now': 2 });
    await service.mergeCarts('guest-token', 'user-a', 'checkout');
    expect(upsertOf(tx, 'buy-now')).toMatchObject({
      update: { quantity: 1, isSelected: true, acknowledgedPrice: '150000' },
    });
  });

  it('checkout ma phien khach khong chon mon nao thi gop nhu browse, khong bo chon gio tai khoan', async () => {
    const { service, transaction: tx } = fixture([
      { productVariantId: 'a', quantity: 2, isSelected: false },
    ]);
    accountHas(tx, { a: 1 });
    const result = await service.mergeCarts('guest-token', 'user-a', 'checkout');
    expect(tx.cartItem.updateMany).not.toHaveBeenCalled();
    expect(upsertOf(tx, 'a')).toMatchObject({ update: { quantity: 2 } });
    expect(result.merge.intent).toBe('browse');
  });

  it('khong co nguon thi tra merge rong, intent browse', async () => {
    const { service, transaction: tx } = fixture();
    tx.cart.findUnique.mockResolvedValue(null as never);
    expect((await service.mergeCarts('consumed-token', 'user-a', 'checkout')).merge).toEqual({
      intent: 'browse',
      mergedLines: 0,
      selectedLines: 0,
      reducedLines: [],
    });
  });
});
