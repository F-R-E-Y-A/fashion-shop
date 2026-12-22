import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import { ApiError, formatPrice, pageTitle } from '@/core';
import { AddToCartButton, BuyNowButton } from '@/features/cart';
import { BackInStockButton } from '@/features/notifications';
import { FitFeedbackBar, ProductReviews, RatingBadge } from '@/features/reviews';
import { usePublicShopSettings } from '@/features/settings';
import { ErrorNote, Lightbox, SkeletonDetail } from '@/ui';

import { getProductDetail, getRelatedProducts, productKeys } from '../api/index.js';
import { Breadcrumb } from '../components/Breadcrumb.js';
import { ProductGrid } from '../components/ProductGrid.js';
import { RecentlyViewed } from '../components/RecentlyViewed.js';
import { Accordion } from '../detail/Accordion.js';
import { BuyBar } from '../detail/BuyBar.js';
import { ProductGallery } from '../detail/ProductGallery.js';
import {
  FIT_LABELS,
  formatStyleNumber,
  materialFitLine,
  occasionParam,
} from '../lib/product-labels.js';
import {
  availableSizes,
  colorsWithImages,
  findVariant,
  imagesForColor,
  isDefaultOnly,
  resolveColorCode,
} from '../lib/variants.js';
import { ProductLooks } from '../looks/ProductLooks.js';
import { hasPendingSizingSave } from '../sizing/FindMySize.js';
import { ProductSizing } from '../sizing/ProductSizing.js';
import styles from './ProductDetailPage.module.css';

/** Tran so luong khi bien the chua theo doi ton kho (availableQuantity null): chi la gioi han UI. */
const QUANTITY_CAP = 99;

const scrollBehavior = (): ScrollBehavior =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'instant'
    : 'smooth';

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function Ruler() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="8.5" width="18" height="7" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 8.5v3M11 8.5v2M15 8.5v3M19 8.5v2" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function ProductDetailPage() {
  const { slug = '' } = useParams();
  // Cung mot route cho moi san pham: key={slug} dung lai trang tu dau khi sang san pham khac (lien
  // ket hay Back/Forward), khong mang so luong, anh dang xem, Lightbox cua san pham cu (BUG-069).
  return <ProductDetailContent key={slug} slug={slug} />;
}

function ProductDetailContent({ slug }: { slug: string }) {
  const settings = usePublicShopSettings();
  const freeShipNumber = Number(settings.freeShipThreshold);
  const memberShipNumber = Number(settings.memberFreeShipThreshold);
  // ADR-238 quyen loi 1: neu ca muc cua thanh vien khi thap hon muc chung.
  const freeShipCopy =
    Number.isFinite(freeShipNumber) && freeShipNumber <= 0
      ? 'Miễn phí vận chuyển cho mọi đơn hàng.'
      : Number.isFinite(memberShipNumber) && memberShipNumber < freeShipNumber
        ? `Miễn phí vận chuyển cho đơn từ ${formatPrice(settings.freeShipThreshold)}, ${memberShipNumber <= 0 ? 'thành viên được miễn phí mọi đơn' : `thành viên từ ${formatPrice(settings.memberFreeShipThreshold)}`}.`
        : `Miễn phí vận chuyển cho đơn từ ${formatPrice(settings.freeShipThreshold)}.`;
  /** Bien the nam tren URL (?color=&size=): mo tu ket qua loc se chon san mau do, refresh khong mat. */
  const [searchParams, setSearchParams] = useSearchParams();
  const product = useQuery({
    queryKey: productKeys.detail(slug),
    queryFn: () => getProductDetail(slug),
    enabled: Boolean(slug),
  });
  const related = useQuery({
    queryKey: productKeys.related(slug),
    queryFn: () => getRelatedProducts(slug, 4),
    enabled: Boolean(slug),
  });
  // Mau, co doc thang tu URL thay vi chep vao state: Back/Forward ve muc lich su nao thi hien dung
  // bien the da chon o muc do (RT-22). Moi lua chon deu ghi len URL (writeVariantUrl).
  const chosenColor = searchParams.get('color');
  const chosenSize = searchParams.get('size');
  const [activeImage, setActiveImage] = useState(0);
  const [failedImageUrls, setFailedImageUrls] = useState<Set<string>>(() => new Set());
  const [isLightboxOpen, setLightboxOpen] = useState(false);
  const [chosenQuantity, setChosenQuantity] = useState(1);
  const [sizingOpen, setSizingOpen] = useState(false);
  const [pendingSizingChecked, setPendingSizingChecked] = useState(false);
  const buyRef = useRef<HTMLDivElement>(null);
  const sizeRef = useRef<HTMLFieldSetElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  if (product.isPending)
    return (
      <div className={styles.container}>
        <SkeletonDetail />
      </div>
    );
  if (product.isError) {
    const missing = product.error instanceof ApiError && product.error.body.statusCode === 404;
    return (
      <div className={missing ? 'page-state' : styles.container}>
        {missing ? (
          <>
            <h1>Không tìm thấy sản phẩm.</h1>
            <div className="page-state-actions">
              <Link className="button-primary" to="/">
                Về trang chủ
              </Link>
            </div>
          </>
        ) : (
          <ErrorNote
            label="Không tải được chi tiết sản phẩm."
            onRetry={() => void product.refetch()}
          />
        )}
      </div>
    );
  }

  const data = product.data;
  // ADR-238 quyen loi 4: vua dang nhap de luu so do cho san pham nay thi mo san bang co, de bo tim co
  // luu so do vao ho so. Dieu chinh state luc render (khong effect), mot lan khi co du lieu.
  if (data && !pendingSizingChecked) {
    setPendingSizingChecked(true);
    if (hasPendingSizingSave(data.id)) setSizingOpen(true);
  }
  const colorChoices = colorsWithImages(data.colors, data.images);
  const variantsForAvailableColors = data.variants.filter((variant) =>
    colorChoices.some((choice) => choice.code === variant.colorCode),
  );
  // Mau tu URL co the la ma chinh xac (den-than) hoac ho mau (den) do bo loc dung ho mau.
  const color = resolveColorCode(colorChoices, chosenColor);
  const sizes = [...new Set(variantsForAvailableColors.map((v) => v.sizeCode))];
  const sizesForColor = availableSizes(variantsForAvailableColors, color);
  const hideColor =
    colorChoices.length === 0 ||
    isDefaultOnly(
      colorChoices.map((c) => c.code),
      'mac-dinh',
    );
  const hideSize = sizes.length === 0 || isDefaultOnly(sizes, 'FREE');
  const size = chosenSize && sizesForColor.has(chosenSize) ? chosenSize : hideSize ? 'FREE' : null;
  const variant = findVariant(variantsForAvailableColors, color, size);
  const gallery = colorChoices.length > 0 ? imagesForColor(data.images, color) : data.images;
  const currentImage = gallery[activeImage] ?? gallery[0];
  const currentImageFailed = currentImage ? failedImageUrls.has(currentImage.url) : false;
  const displayedListPrice = variant ? variant.listPrice : data.listPrice;
  const stock = variant?.availableQuantity;
  const maxQuantity = typeof stock === 'number' ? Math.max(1, stock) : QUANTITY_CAP;
  // Doi sang bien the ton it hon thi so luong da chon tu ha theo, khong gui so luong qua ton.
  const quantity = Math.min(chosenQuantity, maxQuantity);
  const atMin = quantity <= 1;
  const atMax = quantity >= maxQuantity || stock === 0;
  const colorName = hideColor
    ? null
    : (colorChoices.find((choice) => choice.code === color)?.name ?? null);
  const priceLabel = variant
    ? formatPrice(variant.price)
    : data.hasPriceRange
      ? `Từ ${formatPrice(data.price)}`
      : formatPrice(data.price);
  const listPriceLabel = displayedListPrice ? formatPrice(displayedListPrice) : null;
  const styleNumber = formatStyleNumber(data.styleNumber);
  const facts = materialFitLine(data.material, data.fit);
  const occasions = data.occasions ?? [];
  const colorThumb =
    data.images.find((image) => image.colorCode === color)?.url ?? gallery[0]?.url ?? null;
  // Thong so chi lay tu du lieu san pham; dong nao trong thi bo.
  const specs = [
    ['Số hiệu', styleNumber],
    ['Danh mục', data.breadcrumb.map((item) => item.name).join(' / ') || data.categoryName],
    ['Chất liệu', data.material],
    ['Dáng', data.fit ? FIT_LABELS[data.fit] : null],
    ['Bảo quản', data.careInstructions],
    ['Màu', hideColor ? null : colorChoices.map((choice) => choice.name).join(', ')],
    ['Cỡ', hideSize ? null : sizes.join(' / ')],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const breadcrumb = [
    { name: 'Trang chủ', to: '/' },
    ...data.breadcrumb.map((item) => ({ name: item.name, to: `/danh-muc/${item.slug}` })),
  ];
  /** Ghi bien the vua chon len URL (replace: khong doi duong dan cu trong lich su). */
  const writeVariantUrl = (nextColor: string | null, nextSize: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!hideColor && nextColor) next.set('color', nextColor);
    else next.delete('color');
    if (!hideSize && nextSize) next.set('size', nextSize);
    else next.delete('size');
    setSearchParams(next, { replace: true, state: { keepScroll: true } });
  };
  const chooseColor = (code: string) => {
    const nextSizes = availableSizes(data.variants, code);
    const keptSize = size && nextSizes.has(size) ? size : null;
    setActiveImage(0);
    writeVariantUrl(code, keptSize);
  };
  const chooseSize = (code: string) => writeVariantUrl(color, code);
  /** Thanh mua bao "Chon co": dua nguoi dung toi cho chon co o cot thong tin. */
  const goPickSize = () => {
    const target = sizeRef.current ?? buyRef.current;
    target?.scrollIntoView?.({ block: 'center', behavior: scrollBehavior() });
    // Focus chip co dau tien con hang (chip co aria-pressed), khong phai lien ket "Xem bang co".
    target
      ?.querySelector<HTMLButtonElement>('button[aria-pressed]:not(:disabled)')
      ?.focus({ preventScroll: true });
  };
  const openSizing = () => {
    setSizingOpen(true);
    window.requestAnimationFrame(() =>
      document
        .getElementById('bang-co')
        ?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() }),
    );
  };
  const galleryImages = gallery.map((image) => ({ url: image.url, alt: image.alt ?? data.name }));
  return (
    <div className={styles.page}>
      <title>{pageTitle(data.name)}</title>
      <article className={styles.detail}>
        <div className={styles.gallery}>
          <ProductGallery
            images={galleryImages}
            active={activeImage}
            onActiveChange={setActiveImage}
            failedUrls={failedImageUrls}
            onImageError={(url) => setFailedImageUrls((failed) => new Set(failed).add(url))}
            onOpen={() => setLightboxOpen(true)}
            resetKey={color ?? ''}
            colorName={colorName}
            emptyLabel="Sản phẩm chưa có ảnh phù hợp với màu này."
          />
        </div>
        <div className={styles.info}>
          <div className={styles.crumbs}>
            <Breadcrumb items={breadcrumb} />
          </div>
          {styleNumber && (
            <p className={styles.eyebrow}>
              <span className={styles.styleNo}>{styleNumber}</span>
              <span aria-hidden="true"> / </span>
              <span>{data.categoryName}</span>
            </p>
          )}
          {data.brandName && <p className={styles.eyebrow}>{data.brandName}</p>}
          <h1 className={styles.name}>{data.name}</h1>
          <a
            className={styles.rating}
            href="#danh-gia"
            onClick={(event) => {
              // Cuon tai cho, khong day muc lich su: ScrollManager keo trang ve dau khi URL doi.
              event.preventDefault();
              document.getElementById('danh-gia')?.scrollIntoView({ behavior: 'smooth' });
            }}
          >
            {data.ratingCount ? (
              <>
                <RatingBadge average={data.ratingAverage} count={data.ratingCount} />
                <span>Xem đánh giá</span>
              </>
            ) : (
              <span>Xem đánh giá khách hàng</span>
            )}
          </a>
          <p className={styles.price}>
            {priceLabel}
            {listPriceLabel && <s>{listPriceLabel}</s>}
          </p>
          {facts && <p className={styles.facts}>{facts}</p>}
          <div className={styles.order}>
            {!hideColor && (
              <fieldset className={styles.choice} aria-label="Màu">
                <p className={styles.choiceHead}>
                  <span>
                    Màu <b>{colorName}</b>
                  </span>
                  <span className={styles.choiceNote}>{colorChoices.length} màu</span>
                </p>
                <div className={styles.colors}>
                  {colorChoices.map((item) => {
                    const colorImage = data.images.find((image) => image.colorCode === item.code);
                    return (
                      <button
                        type="button"
                        key={item.code}
                        className={styles.color}
                        aria-label={item.name}
                        aria-pressed={color === item.code}
                        title={item.name}
                        onClick={() => chooseColor(item.code)}
                      >
                        {colorImage && <img src={colorImage.url} alt="" />}
                        {item.hex && (
                          <i
                            className={colorImage ? styles.dot : styles.swatch}
                            style={{ '--swatch': item.hex } as CSSProperties}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            {!hideSize && (
              <fieldset ref={sizeRef} className={styles.choice} aria-label="Chọn cỡ">
                <p className={styles.choiceHead}>
                  <span>
                    Cỡ <b>{size ?? 'chưa chọn'}</b>
                  </span>
                  {data.sizeChart && (
                    <button type="button" className={styles.chartLink} onClick={openSizing}>
                      <Ruler />
                      Xem bảng cỡ
                    </button>
                  )}
                </p>
                <div className={styles.sizes}>
                  {sizes.map((code) => (
                    <button
                      type="button"
                      key={code}
                      className={styles.size}
                      disabled={!sizesForColor.has(code)}
                      aria-pressed={size === code}
                      onClick={() => chooseSize(code)}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <FitFeedbackBar slug={slug} />
            <div className={styles.quantityRow}>
              {/* aria-disabled thay disabled: bam toi gioi han bang ban phim thi focus o lai nut,
                  khong roi ve body. */}
              <div className={styles.quantity} role="group" aria-label="Số lượng">
                <button
                  type="button"
                  aria-label="Giảm số lượng"
                  aria-disabled={atMin}
                  onClick={() => {
                    if (!atMin) setChosenQuantity(quantity - 1);
                  }}
                >
                  −
                </button>
                <output aria-live="polite">{quantity}</output>
                <button
                  type="button"
                  aria-label="Tăng số lượng"
                  aria-disabled={atMax}
                  onClick={() => {
                    if (!atMax) setChosenQuantity(quantity + 1);
                  }}
                >
                  +
                </button>
              </div>
              {/* Giu cho san cho dong ton kho va ma hang: chon bien the khong lam cot thong tin nhay. */}
              <div className={styles.stockSlot}>
                {variant && stock !== null && stock !== undefined && (
                  <p role="status" className={styles.stock}>
                    {stock === 0 ? 'Hết hàng' : `Còn ${stock} sản phẩm`}
                  </p>
                )}
                {variant && <p className={styles.sku}>Mã hàng: {variant.sku}</p>}
              </div>
            </div>
            {/* Gia sau chu "Them vao gio" ve bang CSS (::after doc bien --cart-suffix): nut thuoc
                features/cart, trang chi doi phan trinh bay. */}
            <div
              ref={buyRef}
              className={styles.buy}
              style={
                variant && stock !== 0
                  ? ({ '--cart-suffix': JSON.stringify(`· ${priceLabel}`) } as CSSProperties)
                  : undefined
              }
            >
              {/* Het hang thi doi nut mua sang dang ky bao co hang (UC-13.4). */}
              {variant && stock === 0 ? (
                <BackInStockButton
                  className={styles.cart}
                  variantId={variant.id}
                  onStale={() => void product.refetch()}
                />
              ) : (
                <AddToCartButton
                  className={styles.cart}
                  variantId={variant?.id}
                  availableQuantity={stock}
                  quantity={quantity}
                  secondaryAction={
                    <BuyNowButton
                      className={styles.buyNow}
                      variantId={variant?.id}
                      availableQuantity={stock}
                      quantity={quantity}
                    />
                  }
                />
              )}
            </div>
            <p className={styles.ship}>
              <Check />
              <span>{freeShipCopy} Trả hàng, hoàn tiền trong 15 ngày.</span>
            </p>
          </div>
          {occasions.length > 0 && (
            <div className={styles.occasions}>
              <span className={styles.occasionsLabel}>Hợp để mặc</span>
              {occasions.map((occasion) => (
                <Link
                  key={occasion.code}
                  className={styles.occasion}
                  to={`/tim-kiem?occasions=${occasionParam(occasion.code)}`}
                >
                  {occasion.name}
                </Link>
              ))}
            </div>
          )}
          <div className={styles.accordions}>
            {data.description && (
              <Accordion title="Mô tả" defaultOpen>
                <p className={styles.description}>{data.description}</p>
              </Accordion>
            )}
            {specs.length > 0 && (
              <Accordion title="Chất liệu và thông số">
                <dl className={styles.specs}>
                  {specs.map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </Accordion>
            )}
            {data.sizeChart && (
              <Accordion
                id="bang-co"
                title="Bảng cỡ và gợi ý cỡ"
                open={sizingOpen}
                onToggle={setSizingOpen}
              >
                <ProductSizing
                  productId={data.id}
                  chart={data.sizeChart}
                  colorCode={color}
                  selectedSize={hideSize ? null : size}
                  onChoose={(code) => {
                    if (!sizesForColor.has(code)) return;
                    chooseSize(code);
                  }}
                />
              </Accordion>
            )}
            <Accordion title="Giao hàng và đổi trả">
              <p>{freeShipCopy}</p>
              <p>
                Hỗ trợ trả hàng và hoàn tiền trong vòng 15 ngày kể từ khi nhận nếu sản phẩm còn
                nguyên tem mác (không áp dụng hoán sản phẩm trực tiếp).{' '}
                <Link to="/chinh-sach/tra-hang">Xem chi tiết</Link>.
              </p>
            </Accordion>
          </div>
        </div>
      </article>
      <div className={styles.tail}>
        <div className={styles.reviews}>
          <ProductReviews slug={slug} />
        </div>
        {/* Bo phoi chua mon nay (GET /products/:slug/looks), dung truoc "Co the ban se thich";
            khong co bo nao thi khoi tu an. */}
        <ProductLooks slug={slug} productId={data.id} />
        {related.data && related.data.length > 0 && (
          <section className={styles.related}>
            <div className={styles.relatedHead}>
              <h2 className={styles.relatedTitle}>CÓ THỂ BẠN SẼ THÍCH</h2>
              <Link className={styles.relatedLink} to={`/danh-muc/${data.categorySlug}`}>
                Xem tất cả
              </Link>
            </div>
            <ProductGrid products={related.data} showBrand />
          </section>
        )}
        <RecentlyViewed slug={slug} className={styles.recent} />
      </div>
      <div ref={endRef} />
      <BuyBar
        buyRef={buyRef}
        endRef={endRef}
        name={data.name}
        colorName={colorName}
        thumbUrl={colorThumb && !failedImageUrls.has(colorThumb) ? colorThumb : null}
        onThumb={() => window.scrollTo?.({ left: 0, top: 0, behavior: scrollBehavior() })}
        colors={hideColor ? [] : colorChoices}
        color={color}
        onColor={chooseColor}
        priceLabel={priceLabel}
        listPriceLabel={listPriceLabel}
        hint={
          variant && stock === 0
            ? 'Hết hàng'
            : hideSize
              ? (colorName ?? '')
              : size
                ? [colorName, size].filter(Boolean).join(' · ')
                : 'Chưa chọn cỡ'
        }
        sizes={hideSize ? [] : sizes.map((code) => ({ code, disabled: !sizesForColor.has(code) }))}
        size={size}
        onSize={chooseSize}
        pickSize={variant ? undefined : goPickSize}
      >
        {/* Cung nut va logic them vao gio cua trang; chua chon co thi thanh dan toi cho chon co. */}
        {variant && (
          <AddToCartButton variantId={variant.id} availableQuantity={stock} quantity={quantity} />
        )}
      </BuyBar>
      {isLightboxOpen && currentImage && !currentImageFailed && (
        <Lightbox
          images={galleryImages}
          index={Math.min(activeImage, gallery.length - 1)}
          onClose={() => setLightboxOpen(false)}
          onNavigate={setActiveImage}
        />
      )}
    </div>
  );
}
