import { describe, expect, it } from 'vitest';

import {
  type CartAlertLine,
  type CartAlertMark,
  lowStockDue,
  lowStockNotice,
  lowStockRearm,
  priceDropDue,
  priceDropNotice,
  vnDay,
} from './cart-alerts.rules.js';

const line = (patch: Partial<CartAlertLine> = {}): CartAlertLine => ({
  variantId: 'v1',
  acknowledgedPrice: '250000',
  price: '250000',
  isActive: true,
  available: 10,
  heldByOwner: false,
  ...patch,
});

const mark = (patch: Partial<CartAlertMark> = {}): CartAlertMark => ({
  variantId: 'v1',
  baselinePrice: null,
  notifiedPrice: null,
  lowStockNotifiedAt: null,
  ...patch,
});

/** Moc sau khi da bao giam gia o dong nay, giong cach service ghi. */
const notified = (acknowledgedPrice: string, price: string) =>
  mark({ baselinePrice: acknowledgedPrice, notifiedPrice: price });

describe('cart alert rules', () => {
  it('UC-15.1/AC7 giá thấp hơn giá khách đã thêm thì báo, bằng hoặc cao hơn thì không', () => {
    expect(priceDropDue(line({ price: '199000' }))).toBe(true);
    expect(priceDropDue(line())).toBe(false);
    expect(priceDropDue(line({ price: '300000' }))).toBe(false);
    expect(priceDropDue(line({ price: '199000', isActive: false }))).toBe(false);
    expect(priceDropDue(line({ price: '199000', acknowledgedPrice: null }))).toBe(false);
  });

  it('UC-15.1/AC7 giảm, tăng lại rồi giảm về đúng mức cũ thì không báo lần hai', () => {
    const sent = notified('250000', '199000');
    expect(priceDropDue(line({ price: '250000' }), sent)).toBe(false);
    expect(priceDropDue(line({ price: '199000' }), sent)).toBe(false);
    expect(priceDropDue(line({ price: '199000.00' }), sent)).toBe(false);
  });

  it('UC-15.1/AC7 giảm sâu hơn mức đã báo thì báo tiếp', () => {
    expect(priceDropDue(line({ price: '180000' }), notified('250000', '199000'))).toBe(true);
  });

  it('UC-15.1/AC7 khách xác nhận giá mới thì lần giảm sau được báo', () => {
    const sent = notified('250000', '199000');
    // Khach bam xac nhan: acknowledgedPrice thanh 199000, gia sau do xuong 190000.
    expect(priceDropDue(line({ acknowledgedPrice: '199000', price: '199000' }), sent)).toBe(false);
    expect(priceDropDue(line({ acknowledgedPrice: '199000', price: '190000' }), sent)).toBe(true);
  });

  it('UC-15.1/AC7 mốc của biến thể cũ không chặn biến thể khách vừa đổi sang', () => {
    const sent = { ...notified('250000', '199000'), variantId: 'v0' };
    expect(priceDropDue(line({ price: '199000' }), sent)).toBe(true);
  });

  it('UC-15.1/AC8 còn từ 1 tới ngưỡng thì báo sắp hết, 0 hay chưa có tồn thì không', () => {
    expect(lowStockDue(line({ available: 3 }), undefined, 3)).toBe(true);
    expect(lowStockDue(line({ available: 1 }), undefined, 3)).toBe(true);
    expect(lowStockDue(line({ available: 4 }), undefined, 3)).toBe(false);
    expect(lowStockDue(line({ available: 0 }), undefined, 3)).toBe(false);
    expect(lowStockDue(line({ available: null }), undefined, 3)).toBe(false);
    expect(lowStockDue(line({ available: 2, isActive: false }), undefined, 3)).toBe(false);
  });

  it('UC-15.1/AC8 món chính khách đang giữ cho đơn chưa xong thì không báo sắp hết', () => {
    expect(lowStockDue(line({ available: 1, heldByOwner: true }), undefined, 3)).toBe(false);
  });

  it('UC-15.1/AC8 đã báo thì không báo lại tới khi tồn lên trên ngưỡng', () => {
    const sent = mark({ lowStockNotifiedAt: new Date('2026-11-27T03:00:00Z') });
    expect(lowStockDue(line({ available: 2 }), sent, 3)).toBe(false);
    expect(lowStockRearm(line({ available: 3 }), sent, 3)).toBe(false);
    expect(lowStockRearm(line({ available: 0 }), sent, 3)).toBe(false);
    expect(lowStockRearm(line({ available: null }), sent, 3)).toBe(false);
    expect(lowStockRearm(line({ available: 4 }), sent, 3)).toBe(true);
    expect(lowStockRearm(line({ available: 4 }), mark(), 3)).toBe(false);
  });

  it('UC-15.1/AC8 mốc sắp hết của biến thể cũ không tính cho biến thể mới', () => {
    const sent = mark({ variantId: 'v0', lowStockNotifiedAt: new Date('2026-11-27T03:00:00Z') });
    expect(lowStockDue(line({ available: 2 }), sent, 3)).toBe(true);
    expect(lowStockRearm(line({ available: 9 }), sent, 3)).toBe(false);
  });

  it('UC-15.1/AC9 ngày tính theo giờ Việt Nam, sang ngày lúc 17:00 UTC', () => {
    expect(vnDay(new Date('2026-11-27T16:59:59.999Z'))).toBe('2026-11-27');
    expect(vnDay(new Date('2026-11-27T17:00:00.000Z'))).toBe('2026-11-28');
  });

  it('UC-15.1/AC9 gom nhiều món vào một thông báo, nêu món đầu và đếm phần còn lại', () => {
    const one = priceDropNotice([
      { name: 'Áo thun', variantLabel: 'Đen / M', acknowledgedPrice: '250000', price: '199000' },
    ]);
    expect(one.title).toBe('Món trong giỏ đang giảm giá');
    expect(one.message).toBe(
      'Trong giỏ của bạn, Áo thun (Đen / M) giảm từ 250.000đ còn 199.000đ. Mở giỏ hàng để xác nhận giá mới.',
    );
    const many = lowStockNotice([
      { name: 'Áo thun', variantLabel: '', available: 2 },
      { name: 'Quần jean', variantLabel: 'Xanh / 30', available: 1 },
      { name: 'Váy', variantLabel: 'Đỏ / S', available: 3 },
    ]);
    expect(many.title).toBe('Món trong giỏ sắp hết hàng');
    expect(many.message).toBe(
      'Trong giỏ của bạn, Áo thun chỉ còn 2 sản phẩm và 2 món khác cũng sắp hết hàng. Mở giỏ hàng để đặt trước khi hết hàng.',
    );
  });
});
