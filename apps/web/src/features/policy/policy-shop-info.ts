import { STORE_NAME } from '@/core';

/**
 * Thong tin cua hang dung cho cac trang chinh sach, lien he va FAQ (HT-06).
 * Khi PR #215 (#196 cai dat shop) gop vao develop, doi sang doc tu `usePublicShopSettings()`.
 */
export const SHOP_POLICY_INFO = {
  shopName: STORE_NAME,
  hotline: '1900 636 888',
  supportEmail: 'cskh@freya.vn',
  address: '72 Lê Thánh Tôn, Phường Bến Nghé, TP. Hồ Chí Minh',
  workingHours: '08:30 – 21:00 (Thứ 2 – Chủ Nhật)',
  freeShipThreshold: '500000',
  returnWindowDays: 15,
} as const;
