import { describe, expect, it } from 'vitest';

import { ReturnReason, ReturnStatus } from '../../generated/prisma/enums.js';
import { RETURN_STATUSES } from './dto/return-input.dto.js';
import {
  photoRequired,
  refundBreakdown,
  RETURN_REASONS,
  returnDeadline,
  withinReturnWindow,
} from './return-policy.js';

const DAY = 86_400_000;
const order = {
  subtotalAmount: '500000.00',
  discountAmount: '0.00',
  shippingFeeAmount: '30000.00',
  items: [
    { id: 'a', quantity: 2, unitPrice: '200000.00' },
    { id: 'b', quantity: 1, unitPrice: '100000.00' },
  ],
};

describe('return-policy (ADR-067)', () => {
  it('enum trong DTO khop Prisma: them gia tri o mot noi thi bai nay do', () => {
    expect([...RETURN_REASONS].sort()).toEqual(Object.values(ReturnReason).sort());
    expect([...RETURN_STATUSES].sort()).toEqual(Object.values(ReturnStatus).sort());
  });

  it('UC-14.1/AC2 dung moc 15 ngay van tra duoc, qua 1 ms thi khong', () => {
    const delivered = new Date('2026-11-01T03:00:00Z');
    expect(returnDeadline(delivered).getTime() - delivered.getTime()).toBe(15 * DAY);
    expect(withinReturnWindow(delivered, new Date(delivered.getTime() + 15 * DAY))).toBe(true);
    expect(withinReturnWindow(delivered, new Date(delivered.getTime() + 15 * DAY + 1))).toBe(false);
  });

  it('UC-14.1/AC6 anh bat buoc khi loi/sai hang; kho anh tat thi khong bat', () => {
    expect(photoRequired('DEFECTIVE', true)).toBe(true);
    expect(photoRequired('WRONG_ITEM', true)).toBe(true);
    expect(photoRequired('SIZE_MISMATCH', true)).toBe(false);
    expect(photoRequired('DEFECTIVE', false)).toBe(false);
  });

  it('UC-14.2/BR1 tien hoan = don gia x so luong tra; tra mot phan khong hoan phi giao', () => {
    const result = refundBreakdown(order, [{ orderItemId: 'a', quantity: 1 }], 'DEFECTIVE');
    expect(result.items[0]!.amount.toFixed(2)).toBe('200000.00');
    expect(result.shipping.toFixed(2)).toBe('0.00');
    expect(result.total.toFixed(2)).toBe('200000.00');
  });

  it('UC-14.2/BR1 tra ca don vi loi shop thi hoan ca phi giao; vi ly do khac thi khong', () => {
    const all = [
      { orderItemId: 'a', quantity: 2 },
      { orderItemId: 'b', quantity: 1 },
    ];
    expect(refundBreakdown(order, all, 'WRONG_ITEM').total.toFixed(2)).toBe('530000.00');
    expect(refundBreakdown(order, all, 'CHANGED_MIND').total.toFixed(2)).toBe('500000.00');
  });

  it('giam gia chia theo ti le tien hang', () => {
    const discounted = { ...order, discountAmount: '50000.00' };
    const result = refundBreakdown(
      discounted,
      [{ orderItemId: 'b', quantity: 1 }],
      'SIZE_MISMATCH',
    );
    // 100000 - 50000 * 100000 / 500000 = 90000
    expect(result.total.toFixed(2)).toBe('90000.00');
  });

  describe('BUG-055 chia giam gia tron dong, tong luon khop so khach tra', () => {
    const priced = (discount: string, lines: [string, number, string][]) => ({
      subtotalAmount: String(lines.reduce((sum, [, q, price]) => sum + q * Number(price), 0)),
      discountAmount: discount,
      shippingFeeAmount: '30000',
      items: lines.map(([id, quantity, unitPrice]) => ({ id, quantity, unitPrice })),
    });
    const back = (source: ReturnType<typeof priced>, lines: [string, number][]) =>
      refundBreakdown(
        source,
        lines.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        'CHANGED_MIND',
      );
    const amounts = (result: ReturnType<typeof refundBreakdown>) =>
      result.items.map((item) => item.amount.toFixed(2));

    it('ba ao 100.000 giam 10.000: 96.667 + 96.667 + 96.666 = 290.000', () => {
      const shirts = priced('10000', [
        ['a', 1, '100000'],
        ['b', 1, '100000'],
        ['c', 1, '100000'],
      ]);
      const whole = back(shirts, [
        ['a', 1],
        ['b', 1],
        ['c', 1],
      ]);
      expect(amounts(whole)).toEqual(['96667.00', '96667.00', '96666.00']);
      expect(whole.total.toFixed(2)).toBe('290000.00');
    });

    it('ao 200.000, quan 400.000, non 100.000 giam 50.000: tra quan hoan 371.429', () => {
      const mixed = priced('50000', [
        ['ao', 1, '200000'],
        ['quan', 1, '400000'],
        ['non', 1, '100000'],
      ]);
      expect(amounts(back(mixed, [['quan', 1]]))).toEqual(['371429.00']);
      expect(
        amounts(
          back(mixed, [
            ['ao', 1],
            ['quan', 1],
            ['non', 1],
          ]),
        ),
      ).toEqual(['185714.00', '371429.00', '92857.00']);
    });

    it('thu tu dong doc tu DB khac nhau van ra cung so tien tung mon', () => {
      const shirts = priced('10000', [
        ['a', 1, '100000'],
        ['b', 1, '100000'],
        ['c', 1, '100000'],
      ]);
      const shuffled = { ...shirts, items: [...shirts.items].reverse() };
      for (const id of ['a', 'b', 'c'])
        expect(amounts(back(shuffled, [[id, 1]]))).toEqual(amounts(back(shirts, [[id, 1]])));
    });

    it('tra mot phan cua mot dong van tron dong; tra du dong thi khop so cua dong', () => {
      const line = priced('10000', [['a', 3, '100000']]);
      expect(amounts(back(line, [['a', 1]]))).toEqual(['96667.00']);
      expect(amounts(back(line, [['a', 3]]))).toEqual(['290000.00']);
    });

    it('review #220 giam 299.998 tren 300.000: mon thu ba ra 0 dong, tong khop 2 dong', () => {
      const shirts = priced('299998', [
        ['a', 1, '100000'],
        ['b', 1, '100000'],
        ['c', 1, '100000'],
      ]);
      const whole = back(shirts, [
        ['a', 1],
        ['b', 1],
        ['c', 1],
      ]);
      expect(amounts(whole)).toEqual(['1.00', '1.00', '0.00']);
      expect(whole.total.toFixed(2)).toBe('2.00');
    });

    it('review #220 tra 1 trong 3 cua dong chi con 1 dong: hoan 0, khong am', () => {
      const line = priced('299999', [['a', 3, '100000']]);
      expect(amounts(back(line, [['a', 1]]))).toEqual(['0.00']);
      expect(back(line, [['a', 1]]).total.toFixed(2)).toBe('0.00');
    });

    it('review #220 giam toan bo tien hang: chi hoan phi giao khi tra ca don vi loi shop', () => {
      const free = priced('300000', [
        ['a', 1, '100000'],
        ['b', 2, '100000'],
      ]);
      const all: [string, number][] = [
        ['a', 1],
        ['b', 2],
      ];
      expect(back(free, all).total.toFixed(2)).toBe('0.00');
      const shopFault = refundBreakdown(
        free,
        all.map(([orderItemId, quantity]) => ({ orderItemId, quantity })),
        'DEFECTIVE',
      );
      expect(amounts(shopFault)).toEqual(['0.00', '0.00']);
      expect(shopFault.total.toFixed(2)).toBe('30000.00');
    });

    it('review #220 giam vuot tien hang hoac gia co phan le: khong mon nao am hay vuot gia mua', () => {
      const over = priced('400000', [
        ['a', 1, '100000'],
        ['b', 1, '200000'],
      ]);
      expect(
        amounts(
          back(over, [
            ['a', 1],
            ['b', 1],
          ]),
        ),
      ).toEqual(['0.00', '0.00']);
      const cents = priced('1000.75', [
        ['a', 3, '99.50'],
        ['b', 1, '1000.25'],
        ['c', 2, '0.50'],
      ]);
      const result = back(cents, [
        ['a', 3],
        ['b', 1],
        ['c', 2],
      ]);
      const gross = { a: 298.5, b: 1000.25, c: 1 } as Record<string, number>;
      result.items.forEach((item) => {
        expect(item.amount.gte(0)).toBe(true);
        expect(item.amount.lte(gross[item.orderItemId]!)).toBe(true);
      });
      expect(result.total.toFixed(2)).toBe('299.00');
      expect(back(cents, [['a', 1]]).items[0]!.amount.lte(result.items[0]!.amount)).toBe(true);
    });

    it('nhieu mon re va giam gia nho: khong mon nao hoan qua gia mua hay am', () => {
      const lines = Array.from({ length: 10 }, (_, index): [string, number, string] => [
        `i${index}`,
        1,
        index === 9 ? '5000' : '555000',
      ]);
      for (const discount of ['0', '7', '1000', '4999998', '5000000']) {
        const many = priced(discount, lines);
        const whole = back(
          many,
          lines.map(([id]) => [id, 1]),
        );
        expect(whole.total.toNumber()).toBe(Number(many.subtotalAmount) - Number(discount));
        whole.items.forEach((item, index) => {
          expect(item.amount.isInteger()).toBe(true);
          expect(item.amount.gte(0)).toBe(true);
          expect(item.amount.lte(lines[index]![2])).toBe(true);
        });
      }
    });
  });
});
