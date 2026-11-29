import { describe, expect, it, vi } from 'vitest';

import type { GhnPlace } from './ghn.carrier.js';
import {
  fetchGhnCatalog,
  type GhnCatalog,
  ghnNameKey,
  type ManualMapping,
  planGhnAreaMappings,
  type SyncCommune,
} from './ghn-area-sync.js';

// Tinh va phuong chep tu vi du tai lieu GHN v3 (prisma/data/ghn-areas.fixture.json).
const HCM: GhnPlace = {
  _id: 1000001,
  name: 'Hồ Chí Minh',
  extension_names: ['hồ chí minh', 'tp.hồ chí minh', 'thành phố hồ chí minh', 'hcm', 'ho chi minh'],
  status: 1,
};
const VUNG_TAU: GhnPlace = {
  _id: 1003646,
  name: 'Phường Vũng Tàu',
  extension_names: ['phường vũng tàu', 'p.vũng tàu', 'vũng tàu', 'vung tau', 'phuong vung tau'],
  parent_id: HCM._id,
  status: 1,
};
const ward = (id: number, name: string, extra: Partial<GhnPlace> = {}): GhnPlace => ({
  _id: id,
  name,
  parent_id: HCM._id,
  status: 1,
  ...extra,
});
const commune = (code: string, name: string, provinceName = 'Thành phố Hồ Chí Minh') => ({
  id: `area-${code}`,
  code,
  name,
  provinceName,
});
const catalog = (...wards: GhnPlace[]): GhnCatalog => ({ provinces: [HCM], wards });
const plan = (
  communes: SyncCommune[],
  cat: GhnCatalog,
  manual: ManualMapping[] = [],
  overrides?: Parameters<typeof planGhnAreaMappings>[0]['overrides'],
) => planGhnAreaMappings({ communes, catalog: cat, manual, overrides });

describe('planGhnAreaMappings', () => {
  it('UC-12.2/AC7 khớp duy nhất theo tên đầy đủ, rồi theo tên bỏ tiền tố, lấy tên chuẩn GHN', () => {
    const result = plan(
      [commune('26506', 'Phường Vũng Tàu'), commune('26734', 'Xã Bến Thành')],
      catalog(VUNG_TAU, ward(1003700, 'Phường Bến Thành')),
    );

    expect(result.unmatched).toEqual([]);
    expect(result.mappings).toEqual([
      expect.objectContaining({
        code: '26506',
        provinceId: 1000001,
        provinceName: 'Hồ Chí Minh',
        wardId: 1003646,
        wardName: 'Phường Vũng Tàu',
        matchedBy: 'name',
      }),
      expect.objectContaining({ code: '26734', wardId: 1003700, matchedBy: 'short_name' }),
    ]);
  });

  it('UC-12.2/AC7 coi "hoà" và "hòa", "thuỷ" và "thủy" là một tên', () => {
    expect(ghnNameKey('Phường  Hoà Bình')).toBe(ghnNameKey('phường hòa bình'));
    expect(ghnNameKey('Xã Thuỷ Xuân')).toBe(ghnNameKey('Xã Thủy Xuân'));
    expect(ghnNameKey('Phường Hoàng Mai')).not.toBe(ghnNameKey('Phường Hòang Mai'));

    const result = plan([commune('1', 'Phường Hoà Bình')], catalog(ward(10, 'Phường Hòa Bình')));
    expect(result.mappings.map((m) => m.wardId)).toEqual([10]);
  });

  it('UC-12.2/AC7 bỏ mục GHN ngừng (status 2, 10) và báo xã không khớp hay mơ hồ', () => {
    const result = plan(
      [
        commune('1', 'Phường Tạm Ngưng'),
        commune('2', 'Phường Trùng Tên'),
        commune('3', 'Phường Vũng Tàu', 'Tỉnh Không Có'),
        commune('4', 'Phường Chỉ Tỉnh Khác'),
        commune('5', 'Phường Còn Một'),
      ],
      {
        provinces: [HCM, { _id: 1000002, name: 'Đồng Nai', status: 1 }],
        wards: [
          ward(11, 'Phường Tạm Ngưng', { status: 2 }),
          ward(12, 'Phường Trùng Tên'),
          ward(13, 'Phường Khác', { extension_names: ['phường trùng tên'] }),
          ward(14, 'Phường Chỉ Tỉnh Khác', { parent_id: 1000002 }),
          ward(15, 'Phường Còn Một'),
          ward(16, 'Phường Còn Một', { status: 10 }),
        ],
      },
    );

    expect(result.mappings.map((m) => [m.code, m.wardId])).toEqual([['5', 15]]);
    expect(result.unmatched.map((u) => [u.code, u.reason])).toEqual([
      ['1', 'ward_not_found'],
      ['2', 'ward_ambiguous'],
      ['3', 'province_not_found'],
      ['4', 'ward_not_found'],
    ]);
    expect(result.total).toBe(5);
  });

  it('UC-12.2/AC7 hai xã cùng khớp một phường GHN thì báo cả hai, không đoán', () => {
    const result = plan(
      [commune('1', 'Phường Vũng Tàu'), commune('2', 'Xã Vũng Tàu')],
      catalog(VUNG_TAU),
    );

    expect(result.mappings).toEqual([]);
    expect(result.unmatched).toEqual([
      expect.objectContaining({ code: '1', reason: 'ward_duplicate', ghnWardId: 1003646 }),
      expect.objectContaining({ code: '2', reason: 'ward_duplicate', ghnWardId: 1003646 }),
    ]);
  });

  it('UC-12.2/AC7 hiệu chỉnh tay đã lưu sống qua lần đồng bộ sau và giữ mã cũ', () => {
    const manual: ManualMapping = {
      areaId: 'area-1',
      provinceId: HCM._id,
      wardId: 20,
      districtId: 1442,
      legacyWardCode: '20109',
    };
    const result = plan(
      [commune('1', 'Phường Vũng Tàu'), commune('2', 'Phường Đổi Tên')],
      catalog(VUNG_TAU, ward(20, 'Phường Tên Mới GHN', { extension_names: ['phường đổi tên'] })),
      [manual],
    );

    expect(result.mappings).toEqual([
      expect.objectContaining({
        code: '1',
        wardId: 20,
        wardName: 'Phường Tên Mới GHN',
        districtId: 1442,
        legacyWardCode: '20109',
        matchedBy: 'manual',
      }),
    ]);
    // Phuong 20 da thuoc hieu chinh tay cua xa 1, nen xa 2 khong duoc khop tu dong vao do.
    expect(result.unmatched).toEqual([
      expect.objectContaining({ code: '2', reason: 'ward_taken', ghnWardId: 20 }),
    ]);
  });

  it('UC-12.2/AC7 tệp hiệu chỉnh đè hàng tay, null trả xã về khớp tên, hàng tay hết hiệu lực bị báo', () => {
    const stale: ManualMapping = {
      areaId: 'area-3',
      provinceId: HCM._id,
      wardId: 99,
      districtId: null,
      legacyWardCode: null,
    };
    const old: ManualMapping = { ...stale, areaId: 'area-1', wardId: 30 };
    const result = plan(
      [commune('1', 'Phường Vũng Tàu'), commune('2', 'Phường Ba'), commune('3', 'Phường Bốn')],
      catalog(
        VUNG_TAU,
        ward(30, 'Phường Ba Mươi'),
        ward(31, 'Phường Ba Mốt'),
        ward(32, 'Phường Bốn'),
        ward(99, 'Cũ', { status: 10 }),
      ),
      [old, stale],
      { '1': null, '2': { provinceId: HCM._id, wardId: 31, districtId: 1, legacyWardCode: 'A' } },
    );

    expect(result.mappings.map((m) => [m.code, m.wardId, m.matchedBy, m.districtId])).toEqual([
      ['1', 1003646, 'name', null],
      ['2', 31, 'manual', 1],
      ['3', 32, 'name', null],
    ]);
    expect(result.unmatched).toEqual([]);
    expect(result.staleManual).toEqual([
      expect.objectContaining({ code: '3', reason: 'manual_stale', ghnWardId: 99 }),
    ]);
  });

  it('UC-12.2/AC7 hiệu chỉnh sai thì dừng, không trả kế hoạch nửa vời', () => {
    const communes = [commune('1', 'Phường Vũng Tàu'), commune('2', 'Phường Hai')];
    const cat = catalog(
      VUNG_TAU,
      ward(40, 'Phường Hai'),
      ward(41, 'Phường Khác', { parent_id: 7 }),
    );

    expect(() => plan(communes, cat, [], { '9': null })).toThrow('Ma xa noi bo khong ton tai');
    expect(() => plan(communes, cat, [], { '1': { provinceId: HCM._id, wardId: 41 } })).toThrow(
      'Hieu chinh cho xa 1',
    );
    expect(() =>
      plan(communes, cat, [], {
        '1': { provinceId: HCM._id, wardId: 40 },
        '2': { provinceId: HCM._id, wardId: 40 },
      }),
    ).toThrow('cung hieu chinh ve phuong GHN 40');
    expect(() =>
      plan(communes, { provinces: [HCM], wards: [ward(1, 'X', { status: 2 })] }),
    ).toThrow('Danh muc GHN khong co muc dang hoat dong');
  });
});

describe('fetchGhnCatalog', () => {
  it('UC-12.2/AC7 tải tỉnh rồi từng tỉnh một, bỏ phường không thuộc tỉnh đã hỏi', async () => {
    const listPlaces = vi.fn(async (provinceId?: number) =>
      provinceId ? [VUNG_TAU, ward(5, 'Lạc tỉnh', { parent_id: 1000002 })] : [HCM],
    );

    const result = await fetchGhnCatalog({ listPlaces });

    expect(listPlaces.mock.calls).toEqual([[], [HCM._id]]);
    expect(result).toEqual({ provinces: [HCM], wards: [VUNG_TAU] });
  });
});
