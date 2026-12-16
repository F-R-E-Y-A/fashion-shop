import { describe, expect, it } from 'vitest';

import { unavailableItems } from './unavailable-items.js';

const product = (name: string, catName = 'Áo thun', rootName = 'Áo') => ({
  name,
  catName,
  rootName,
});

const SHOP = [
  product('Jogger kaki nam với túi ốp', 'Quần dài', 'Quần'),
  product('Áo thun nữ cổ tròn', 'Áo thun', 'Áo'),
  product('Thắt lưng da bò', 'Thắt lưng', 'Phụ kiện'),
];

describe('unavailableItems (UC-03.2/AC15)', () => {
  it('cum dai nhat thang: "túi xách" chua ban du co san pham "túi ốp"', () => {
    expect(unavailableItems('túi xách nữ', SHOP)).toEqual(['túi xách']);
    expect(unavailableItems('túi', SHOP)).toEqual([]);
  });

  it('go khong dau so ban khong dau, tra theo cach khach go', () => {
    expect(unavailableItems('giay the thao nam', SHOP)).toEqual(['giay the thao']);
    expect(unavailableItems('Áo dài truyền thống', SHOP)).toEqual(['áo dài']);
  });

  it('"áo dài tay" la ao tay dai, khong phai ao dai', () => {
    expect(unavailableItems('áo dài tay nữ', SHOP)).toEqual([]);
  });

  it('cum mot tu de nham chi nhan khi go co dau: "ao dep" khong phai "dép"', () => {
    expect(unavailableItems('ao dep', SHOP)).toEqual([]);
    expect(unavailableItems('áo đẹp', SHOP)).toEqual([]);
    expect(unavailableItems('dép nam', SHOP)).toEqual(['dép']);
    expect(unavailableItems('ao so mi khong nhan', SHOP)).toEqual([]);
    expect(unavailableItems('vai nhan', SHOP)).toEqual([]);
    expect(unavailableItems('nhẫn bạc', SHOP)).toEqual(['nhẫn']);
  });

  it('khong xet mo ta: chi ten va danh muc noi san pham la gi', () => {
    const withBags = [...SHOP, product('Tote canvas', 'Túi xách', 'Phụ kiện')];
    expect(unavailableItems('túi xách nữ', withBags)).toEqual([]);
  });

  it('nhieu loai trong mot cau, khong lap', () => {
    expect(unavailableItems('váy và giày, váy', SHOP)).toEqual(['váy', 'giày']);
  });
});
