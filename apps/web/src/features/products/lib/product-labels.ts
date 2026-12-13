import type { ProductFit } from '../api/index.js';

/** So hieu kieu "No.059": dem ba chu so; null (chua danh so) thi khong hien gi. */
export function formatStyleNumber(value: number | null | undefined): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
  return `No.${String(value).padStart(3, '0')}`;
}

/** Nhan tieng Viet cua dang mac tren trang chi tiet. */
export const FIT_LABELS: Record<ProductFit, string> = {
  SLIM: 'Ôm',
  REGULAR: 'Vừa',
  RELAXED: 'Rộng vừa',
  OVERSIZE: 'Rộng',
};

/** Ma dip in hoa (CONG_SO) sang khoa bo loc tren duong dan (cong-so), cung dang voi facets.occasions. */
export const occasionParam = (code: string): string => code.trim().toLowerCase().replace(/_/g, '-');

/** Dong "chat lieu · dang" duoi gia; thieu phan nao bo phan do, thieu ca hai thi null. */
export function materialFitLine(
  material: string | null | undefined,
  fit: ProductFit | null | undefined,
): string | null {
  const parts = [material?.trim(), fit ? `Dáng ${FIT_LABELS[fit].toLowerCase()}` : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(' · ') : null;
}
