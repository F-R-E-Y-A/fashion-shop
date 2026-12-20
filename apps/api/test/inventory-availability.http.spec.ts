import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Prisma } from '../src/generated/prisma/client.js';
import { InventoryService } from '../src/modules/inventory/index.js';
import { createCartTestApp } from './helpers/create-cart-test-app.js';
import { resetDatabase } from './helpers/db.js';
import { countSql } from './helpers/sql-spy.js';

/**
 * Ton kha dung doc tren Postgres that: ton vat ly tru hold chua nha, chua het han; khong co dong
 * inventory thi null. BUG-042: hai cau doc rieng (findMany roi groupBy) o ReadCommitted moi cau mot
 * snapshot, nen mot giao dich chot don commit giua hai cau lam ket qua ghep hai thoi diem lech nhau.
 */
describe('Inventory.getAvailableQuantities tren Postgres (BUG-042)', () => {
  let t: Awaited<ReturnType<typeof createCartTestApp>>;
  let inventory: InventoryService;
  let variants: string[];
  let orderSeq = 0;

  async function hold(variantId: string, quantity: number, change: { expiresInMs?: number } = {}) {
    orderSeq += 1;
    const order = await t.prisma.order.create({
      data: {
        orderCode: `BUG042-${orderSeq}`,
        customerEmail: 'hold@test.local',
        status: 'PENDING_CONFIRMATION',
        shippingAddressSnapshot: {},
        subtotalAmount: 0,
        discountAmount: 0,
        shippingFeeAmount: 0,
        totalAmount: 0,
      },
    });
    return t.prisma.inventoryReservation.create({
      data: {
        orderId: order.id,
        productVariantId: variantId,
        quantity,
        // CHECK cua bang: han giu phai sau luc tao, ke ca hold da het han.
        createdAt: new Date(Date.now() - 60 * 60_000),
        expiresAt: new Date(Date.now() + (change.expiresInMs ?? 10 * 60_000)),
      },
    });
  }

  /**
   * Client doc gia: chay that tren Postgres, nhung ngay sau cau doc ton dau tien thi cho mot giao
   * dich khac commit. `calls` ghi lai cac cau doc ham da goi.
   */
  function interleaved(afterFirstRead: () => Promise<unknown>) {
    const calls: string[] = [];
    let fired = false;
    const track =
      (name: string, run: (...args: unknown[]) => PromiseLike<unknown>) =>
      async (...args: unknown[]) => {
        calls.push(name);
        const result = await run(...args);
        if (!fired) {
          fired = true;
          await afterFirstRead();
        }
        return result;
      };
    const delegate = (model: 'inventory' | 'inventoryReservation') =>
      new Proxy(t.prisma[model], {
        get(target, method, receiver) {
          const value: unknown = Reflect.get(target, method, receiver);
          if (typeof value !== 'function') return value;
          return track(`${model}.${String(method)}`, (...args) =>
            (value as (...a: unknown[]) => PromiseLike<unknown>).apply(target, args),
          );
        },
      });
    const client = new Proxy(t.prisma, {
      get(target, prop, receiver) {
        if (prop === 'inventory' || prop === 'inventoryReservation') return delegate(prop);
        if (prop === '$queryRaw' || prop === '$queryRawUnsafe') {
          const value = Reflect.get(target, prop, receiver) as (
            ...a: unknown[]
          ) => PromiseLike<unknown>;
          return track(prop, (...args) => value.apply(target, args));
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    return { client: client as unknown as Prisma.TransactionClient, calls };
  }

  beforeAll(async () => {
    t = await createCartTestApp();
    inventory = t.app.get(InventoryService);
  });
  beforeEach(async () => {
    await resetDatabase(t.prisma);
    variants = (
      await t.prisma.productVariant.findMany({
        orderBy: { sku: 'asc' },
        take: 4,
        select: { id: true },
      })
    ).map(({ id }) => id);
  });
  afterAll(async () => {
    await t?.app.close();
  });

  it('BUG-042 ket qua giu nguyen: tru hold con han, bo qua hold da nha/het han, khong co ton la null, san 0', async () => {
    const [withHolds, noHold, noInventory, oversold] = variants as [string, string, string, string];
    await t.prisma.inventory.createMany({
      data: [
        { productVariantId: withHolds, quantityOnHand: 10 },
        { productVariantId: noHold, quantityOnHand: 6 },
        { productVariantId: oversold, quantityOnHand: 2 },
      ],
    });
    await hold(withHolds, 4);
    await hold(withHolds, 3);
    await hold(withHolds, 5, { expiresInMs: -1000 });
    const released = await hold(withHolds, 2);
    await t.prisma.inventoryReservation.update({
      where: { id: released.id },
      data: { releasedAt: new Date() },
    });
    await hold(noInventory, 1);
    await hold(oversold, 5);
    const unknown = randomUUID();

    const result = await inventory.getAvailableQuantities([
      withHolds,
      noHold,
      noInventory,
      oversold,
      withHolds,
      unknown,
    ]);

    expect([...result.entries()]).toEqual([
      [withHolds, 3],
      [noHold, 6],
      [noInventory, null],
      [oversold, 0],
      [unknown, null],
    ]);
    expect((await inventory.getAvailableQuantities([])).size).toBe(0);
  });

  it('BUG-042 doc ton va hold trong MOT cau SQL', async () => {
    const [variant] = variants as [string];
    await t.prisma.inventory.create({ data: { productVariantId: variant, quantityOnHand: 10 } });
    await hold(variant, 7);

    const reads = countSql(/inventory/i);
    try {
      expect((await inventory.getAvailableQuantities([variant])).get(variant)).toBe(3);
      expect(reads.count()).toBe(1);
    } finally {
      reads.restore();
    }
  });

  it('BUG-042 chot don commit giua luc doc: khong ghep ton cu voi hold da nha (khong tra 10 thay vi 3)', async () => {
    const [variant] = variants as [string];
    await t.prisma.inventory.create({ data: { productVariantId: variant, quantityOnHand: 10 } });
    const reservation = await hold(variant, 7);

    // Giong commitStock: tru ton 10 -> 3 va nha hold 7 trong cung mot giao dich. Truoc va sau
    // giao dich nay kha dung deu la 3.
    const { client, calls } = interleaved(() =>
      t.prisma.$transaction([
        t.prisma.inventory.update({
          where: { productVariantId: variant },
          data: { quantityOnHand: { decrement: 7 } },
        }),
        t.prisma.inventoryReservation.update({
          where: { id: reservation.id },
          data: { releasedAt: new Date() },
        }),
      ]),
    );

    const available = await inventory.getAvailableQuantities([variant], client);

    expect(available.get(variant)).toBe(3);
    expect(calls).toHaveLength(1);
    expect((await inventory.getAvailableQuantities([variant])).get(variant)).toBe(3);
  });
});
