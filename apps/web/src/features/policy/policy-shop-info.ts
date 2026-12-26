import { STORE_NAME } from '@/core';
import { usePublicShopSettings } from '@/features/settings';

/** Gia tri mac dinh cho trang chinh sach, lien he va FAQ khi cai dat cong khai chua tai xong. */
export const SHOP_POLICY_INFO = {
  shopName: STORE_NAME,
  hotline: '1900 636 888',
  supportEmail: 'cskh@freya.vn',
  address: '72 Lê Thánh Tôn, Phường Bến Nghé, TP. Hồ Chí Minh',
  workingHours: '08:30 – 21:00 (Thứ 2 – Chủ Nhật)',
  freeShipThreshold: '500000',
  memberFreeShipThreshold: '350000',
  returnWindowDays: 15,
} as const;

export interface ShopPolicyInfo {
  readonly shopName: string;
  readonly hotline: string;
  readonly supportEmail: string;
  readonly address: string;
  readonly workingHours: string;
  readonly freeShipThreshold: string;
  readonly memberFreeShipThreshold: string;
  readonly returnWindowDays: number;
}

/** Doc thong tin cua hang dong bo tu Cai dat quan tri (co fallback mac dinh an toan). */
export function useShopPolicyInfo(): ShopPolicyInfo {
  const settings = usePublicShopSettings();
  const freeShipThreshold = settings.freeShipThreshold || SHOP_POLICY_INFO.freeShipThreshold;
  const memberFreeShipThreshold =
    settings.memberFreeShipThreshold ||
    freeShipThreshold ||
    SHOP_POLICY_INFO.memberFreeShipThreshold;
  return {
    ...SHOP_POLICY_INFO,
    shopName: settings.shopName.trim() || SHOP_POLICY_INFO.shopName,
    hotline: settings.hotline.trim() || SHOP_POLICY_INFO.hotline,
    freeShipThreshold,
    memberFreeShipThreshold,
  };
}
