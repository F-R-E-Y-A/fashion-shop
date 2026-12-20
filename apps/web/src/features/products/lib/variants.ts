import type { ProductImage, ProductVariant } from '../api/index.js';

export function availableSizes(variants: ProductVariant[], colorCode: string | null): Set<string> {
  return new Set(
    variants.filter((v) => colorCode === null || v.colorCode === colorCode).map((v) => v.sizeCode),
  );
}
export function findVariant(
  variants: ProductVariant[],
  colorCode: string | null,
  sizeCode: string | null,
): ProductVariant | undefined {
  return variants.find((v) => v.colorCode === colorCode && v.sizeCode === sizeCode);
}
export function imagesForColor(images: ProductImage[], colorCode: string | null): ProductImage[] {
  const matching = images.filter(
    (image) => image.colorCode === null || image.colorCode === colorCode,
  );
  const seen = new Set<string>();
  return matching.filter((image) => {
    if (seen.has(image.url)) return false;
    seen.add(image.url);
    return true;
  });
}
export function colorsWithImages<T extends { code: string }>(
  colors: T[],
  images: ProductImage[],
): T[] {
  return colors.filter((color) => imagesForColor(images, color.code).length > 0);
}
export function isDefaultOnly(values: string[], defaultCode: string): boolean {
  return new Set(values).size === 1 && values[0] === defaultCode;
}
/**
 * Mau mo san: gia tri tu URL hay bo loc co the la ma chinh xac (den-than) hoac ca ho mau (xanh-duong,
 * vi bo loc dung ho mau). Khop ma chinh xac truoc; khong thi lay mau dau tien co `family` do may chu
 * tra (ho phan theo ten mau, khong doan tu ma: yody-xanh-coban van la xanh-duong); khong nua thi ve
 * mau dau tien.
 */
export function resolveColorCode(
  choices: ReadonlyArray<{ code: string; family?: string }>,
  wanted: string | null | undefined,
): string | null {
  const first = choices[0]?.code ?? null;
  if (!wanted) return first;
  if (choices.some((choice) => choice.code === wanted)) return wanted;
  return choices.find((choice) => choice.family === wanted)?.code ?? first;
}
