const CLOUDINARY_UPLOAD = '/image/upload/';
// Chi nhan doan bien doi hop le cua Cloudinary (tranh cat nham ten thu muc co dau `_`, vd fashion_shop/).
const CLOUDINARY_TRANSFORM_KEY =
  '(?:a|ac|af|ar|b|bo|c|co|cs|d|dl|dn|dpr|du|e|eo|f|fl|fn|fps|g|h|if|ki|l|o|pg|q|r|so|sp|t|u|vc|vs|w|x|y|z)';
const CLOUDINARY_TRANSFORM = new RegExp(
  `^${CLOUDINARY_TRANSFORM_KEY}_[^/,]+(?:,${CLOUDINARY_TRANSFORM_KEY}_[^/,]+)*$`,
  'u',
);

/**
 * Tao URL anh theo do rong cho kho anh ho tro bien doi (Cloudinary, Shopify/Sapo CDN).
 * URL tinh/noi bo hoac nguon khong ho tro tra null de khong tao link hong.
 */
function resizeUrl(url: string, width: number): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  if (parsed.hostname === 'res.cloudinary.com' && parsed.pathname.includes(CLOUDINARY_UPLOAD)) {
    const index = parsed.pathname.indexOf(CLOUDINARY_UPLOAD);
    const prefix = parsed.pathname.slice(0, index + CLOUDINARY_UPLOAD.length);
    const rest = parsed.pathname.slice(index + CLOUDINARY_UPLOAD.length);
    const [first, ...others] = rest.split('/');
    const transform = `c_limit,w_${width},f_auto,q_auto`;
    const nextRest =
      first && CLOUDINARY_TRANSFORM.test(first) && !/^v\d+$/u.test(first)
        ? [transform, ...others].join('/')
        : `${transform}/${rest}`;
    const next = new URL(parsed.toString());
    next.pathname = `${prefix}${nextRest}`;
    return next.toString();
  }

  if (
    parsed.hostname === 'cdn.shopify.com' ||
    parsed.hostname === 'm.yodycdn.com' ||
    parsed.hostname.endsWith('.yodycdn.com')
  ) {
    const next = new URL(parsed.toString());
    next.searchParams.set('width', String(width));
    return next.toString();
  }

  return null;
}

/**
 * Hai co anh (400w, 800w) kem `srcSet` va `sizes` cho the san pham (viec 74).
 * Nguon khong ho tro resize chi tra `src` goc.
 */
export function responsiveImageProps(
  url: string,
  sizes: string,
  widths: readonly [number, number] = [400, 800],
): { src: string; srcSet?: string; sizes?: string } {
  const [small, large] = widths;
  const smallUrl = resizeUrl(url, small);
  const largeUrl = resizeUrl(url, large);
  if (!smallUrl || !largeUrl) return { src: url };
  return {
    src: largeUrl,
    srcSet: `${smallUrl} ${small}w, ${largeUrl} ${large}w`,
    sizes,
  };
}
