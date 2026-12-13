import type { Look, LookAudience, LookItem } from '../api/index.js';

const AUDIENCE_LABELS: Record<LookAudience, string> = {
  nu: 'Nữ',
  nam: 'Nam',
  unisex: 'Nam và nữ',
};

/** Trang chi tiet cua mot mon trong bo; co mau goi y thi mo san mau do (`?color=`). */
export function lookItemHref(item: LookItem): string {
  const path = `/san-pham/${item.product.slug}`;
  return item.colorCode ? `${path}?color=${encodeURIComponent(item.colorCode)}` : path;
}

/** Dong "dip · doi tuong" duoi tit bo; thieu ca hai thi null. */
export function lookMetaLine(look: Pick<Look, 'occasion' | 'audience'>): string | null {
  const parts = [look.occasion?.name, look.audience ? AUDIENCE_LABELS[look.audience] : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(' · ') : null;
}

export interface LookTotal {
  /** So mon con hang. */
  available: number;
  /** So mon trong bo. */
  count: number;
  /** Tong gia ban cua cac mon con hang (dong). */
  total: number;
  /** Co mon con hang ban nhieu muc gia: tong la gia thap nhat, hien "Tu ...". */
  fromPrice: boolean;
}

/**
 * Tong gia cac mon CON HANG trong bo: cong gia ban may chu tra cho tung mon, khong lam tron, khong
 * tinh khuyen mai. Mon het hang khong tinh de con so khop voi thu khach mua duoc ngay.
 */
export function lookTotal(look: Pick<Look, 'items'>): LookTotal {
  const available = look.items.filter((item) => item.available);
  return {
    available: available.length,
    count: look.items.length,
    total: available.reduce((sum, item) => sum + Number(item.product.price), 0),
    fromPrice: available.some((item) => item.product.hasPriceRange === true),
  };
}
