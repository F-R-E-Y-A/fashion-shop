const CLOUDINARY_UPLOAD = '/image/upload/';
// Chi nhan doan bien doi hop le cua Cloudinary (tranh cat nham ten thu muc co dau `_`, vd fashion_shop/).
const CLOUDINARY_TRANSFORM_KEY =
  '(?:a|ac|af|ar|b|bo|c|co|cs|d|dl|dn|dpr|du|e|eo|f|fl|fn|fps|g|h|if|ki|l|o|pg|q|r|so|sp|t|u|vc|vs|w|x|y|z)';
const CLOUDINARY_TRANSFORM = new RegExp(
  `^${CLOUDINARY_TRANSFORM_KEY}_[^/,]+(?:,${CLOUDINARY_TRANSFORM_KEY}_[^/,]+)*$`,
  'u',
);

/**
 * Thu nho anh qua Vercel (ADR-241) bat bang VITE_IMAGE_PROXY=vercel trong buildCommand cua
 * vercel.json; may dev va Docker khong co /_vercel/image nen de trong. Host va do rong phai khop
 * `images` trong apps/web/vercel.json.
 */
const VERCEL_IMAGE_HOSTS = new Set(['buggy.yodycdn.com']);
/** Khop `pathname: "/images/**"` cua remotePatterns; ngoai mau nay Vercel tra 400. */
const VERCEL_IMAGE_PATH = '/images/';
const VERCEL_IMAGE_QUALITY = 75;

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

  if (parsed.hostname === 'cdn.shopify.com') {
    const next = new URL(parsed.toString());
    next.searchParams.set('width', String(width));
    return next.toString();
  }

  // yodycdn bo qua ?width= (do 20/12: 1138x1516, cung so byte), truoc day srcSet chi la hai ban goc.
  // Tren Vercel thi thu nho qua Image Optimization cua chinh trang (ADR-241).
  if (
    import.meta.env.VITE_IMAGE_PROXY === 'vercel' &&
    parsed.protocol === 'https:' &&
    VERCEL_IMAGE_HOSTS.has(parsed.hostname) &&
    parsed.pathname.startsWith(VERCEL_IMAGE_PATH)
  ) {
    return `/_vercel/image?url=${encodeURIComponent(parsed.toString())}&w=${width}&q=${VERCEL_IMAGE_QUALITY}`;
  }

  return null;
}

/**
 * Anh thu nho qua Vercel hong (vd vuot han muc goi Hobby thi Vercel tra 402): bo srcSet, nap ban goc
 * o `data-original`. Tra true neu da chuyen sang ban goc; false neu khong con gi de thu, luc do
 * component tu xu ly (an anh, hien chu thay the). Giu `sizes`: React dung lai the <img> khi doi anh
 * se dat srcset moi nhung khong dat lai sizes khong doi; khong co srcset thi sizes vo hai.
 */
export function retryOriginalImage(img: HTMLImageElement): boolean {
  const original = img.dataset.original;
  if (!original || img.getAttribute('src') === original) return false;
  img.removeAttribute('srcset');
  img.src = original;
  return true;
}

/**
 * Hai co anh (400w, 800w) kem `srcSet` va `sizes` cho the san pham (viec 74).
 * Nguon khong ho tro resize chi tra `src` goc.
 */
export function responsiveImageProps(
  url: string,
  sizes: string,
  widths: readonly [number, number] = [400, 800],
): { src: string; srcSet?: string; sizes?: string; 'data-original'?: string } {
  const [small, large] = widths;
  const smallUrl = resizeUrl(url, small);
  const largeUrl = resizeUrl(url, large);
  if (!smallUrl || !largeUrl) return { src: url };
  return {
    src: largeUrl,
    srcSet: `${smallUrl} ${small}w, ${largeUrl} ${large}w`,
    sizes,
    // Chi anh qua proxy cua trang moi can duong lui; Cloudinary/Shopify la CDN goc.
    ...(largeUrl.startsWith('/_vercel/image') ? { 'data-original': url } : {}),
  };
}
