/** Chu co dinh cua trang chu theo chuan V2.1 (docs/shared/design.md). */

export const HERO = {
  /** Tit mac dinh cua hero V2.1; quan tri dat tit rieng thi hien tit do. */
  titleLines: ['Hôm nay', 'bạn đi đâu?'],
  placeholder: 'polo nữ trắng dưới 100k',
  emblemAlt: 'Biểu tượng F.R.E.Y.A.: hai gương mặt nhìn về hai phía, nối bằng một dải vải',
} as const;

/** Anh hero mac dinh cu (da bo, ADR-218): cau hinh con giu gia tri nay thi coi nhu chua dat anh. */
export const LEGACY_HERO_IMAGE = '/images/home/hero.webp';

export const HERO_HINTS = [
  'Sơ mi trắng đi làm',
  'Polo nữ thoáng mát dưới 100k',
  'Quần tây nữ ống rộng',
  'Áo khoác nam',
] as const;

/**
 * Dong mo ta duoi ten dip tren o dip, theo ban mau V2.1. Chi la loi gioi thieu dip mac, khong noi gi
 * ve san pham; dip moi chua co dong o day thi o chi hien ten va so mon.
 */
export const OCCASION_LINES: Readonly<Record<string, string>> = {
  HANG_NGAY: 'Xuống phố, cà phê, gặp bạn',
  CONG_SO: 'Đi làm, họp, gặp khách',
  THE_THAO: 'Tập luyện, vận động',
  DU_LICH: 'Cuối tuần, chuyến đi xa',
};

/** Nhan doi tuong tren dong meta cua hero va lien ket cuoi khoi danh muc. */
export const AUDIENCE_LABELS = {
  nu: { short: 'Nữ', link: 'Đồ nữ' },
  nam: { short: 'Nam', link: 'Đồ nam' },
} as const;

/** Duong dan tim kiem cho mot cau. */
export const searchLink = (q: string) => `/tim-kiem?q=${encodeURIComponent(q)}`;

/** Duong dan noi bo an toan (bat dau bang mot dau `/`); con lai tra null de noi goi dung duong du phong. */
export const internalPath = (value: string): string | null =>
  value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : null;
