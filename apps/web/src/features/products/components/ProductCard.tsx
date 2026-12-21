import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';

import { formatPrice, responsiveImageProps, retryOriginalImage } from '@/core';
import { RatingBadge } from '@/features/reviews';

import type { Product } from '../api/index.js';
import { formatStyleNumber } from '../lib/product-labels.js';
import { HighlightedText } from '../search/HighlightedText.js';
import { PlusIcon } from './icons.js';
import styles from './ProductCard.module.css';
import { QuickAdd, type QuickAddPreference } from './QuickAdd.js';

/** Mau / co mo san cho lop them nhanh, doc tu deep-link bien the ('?color=den&size=M'). */
function preferenceOf(variantQuery: string | undefined): QuickAddPreference | undefined {
  if (!variantQuery) return undefined;
  const query = new URLSearchParams(variantQuery);
  return { color: query.get('color'), size: query.get('size') };
}

/** Phan tram giam khi gia niem yet cao hon gia ban tu 5% tro len; nguoc lai la 0. */
export function discountPercent(product: Pick<Product, 'price' | 'listPrice'>): number {
  const price = Number(product.price);
  const list = Number(product.listPrice);
  if (!product.listPrice || !(list > price)) return 0;
  const percent = Math.round((1 - price / list) * 100);
  return percent >= 5 ? percent : 0;
}

export function ProductCard({
  product,
  showBrand = false,
  terms,
  variantQuery,
  imageLoading = 'lazy',
}: {
  product: Product;
  showBrand?: boolean;
  /** Cac tu cua cau tim de to sang trong ten. */
  terms?: readonly string[];
  /** Deep-link bien the: '?color=den' khi ket qua loc dang chon dung mot mau, de trang chi tiet mo san mau do. */
  variantQuery?: string;
  /** Chien luoc tai anh chinh: 'high' cho 2 the dau (LCP), 'eager' cho hang dau, 'lazy' cho cac hang sau. */
  imageLoading?: 'high' | 'eager' | 'lazy';
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [hoverFailed, setHoverFailed] = useState(false);
  const [hoverIntent, setHoverIntent] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  // Ref dang state: lop them nhanh can khung anh (neo vi tri) va nut (+) (tra focus) sau khi ve.
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [quickButton, setQuickButton] = useState<HTMLButtonElement | null>(null);
  const closeQuick = useCallback(() => setQuickOpen(false), []);
  const number = formatStyleNumber(product.styleNumber);
  // Het hang thi khong co gi de them nhanh; khach van mo trang chi tiet de dang ky bao co hang.
  const canQuickAdd = product.stockStatus !== 'OUT_OF_STOCK';
  const percent = discountPercent(product);
  const showHover = hoverIntent && product.hoverImageUrl && !hoverFailed && !imageFailed;
  const cardSizes = '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw';
  const primaryImg = product.imageUrl ? responsiveImageProps(product.imageUrl, cardSizes) : null;
  const hoverImg =
    showHover && product.hoverImageUrl
      ? responsiveImageProps(product.hoverImageUrl, cardSizes)
      : null;
  const enableHover = () => {
    if (!hoverIntent && product.hoverImageUrl) setHoverIntent(true);
  };
  return (
    <li className={styles.card} onMouseEnter={enableHover} onFocus={enableHover}>
      <Link to={`/san-pham/${product.slug}${variantQuery ?? ''}`}>
        <div className={styles.image}>
          {primaryImg && !imageFailed ? (
            <img
              {...primaryImg}
              alt={product.name}
              loading={imageLoading === 'lazy' ? 'lazy' : 'eager'}
              fetchPriority={imageLoading === 'high' ? 'high' : undefined}
              decoding="async"
              onError={(event) => {
                if (!retryOriginalImage(event.currentTarget)) setImageFailed(true);
              }}
            />
          ) : (
            <span className={styles.missing}>Ảnh không khả dụng</span>
          )}
          {showHover && hoverImg && (
            <img
              className={styles.hover}
              {...hoverImg}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(event) => {
                if (!retryOriginalImage(event.currentTarget)) setHoverFailed(true);
              }}
            />
          )}
          {percent > 0 && <span className={styles.badge}>−{percent}%</span>}
        </div>
        <div className={styles.info}>
          {number && <p className={styles.no}>{number}</p>}
          {showBrand && product.brandName && <p className={styles.brand}>{product.brandName}</p>}
          <h3 className={styles.name}>
            <HighlightedText text={product.name} terms={terms} />
          </h3>
          {product.stockStatus === 'OUT_OF_STOCK' && <p className={styles.stock}>Hết hàng</p>}
          <div className={styles.meta}>
            <p className={product.listPrice ? `${styles.price} ${styles.sale}` : styles.price}>
              {product.hasPriceRange
                ? `Từ ${formatPrice(product.price)}`
                : formatPrice(product.price)}
              {product.listPrice && <s>{formatPrice(product.listPrice)}</s>}
            </p>
            {product.colorSwatches.length > 0 && (
              <p className={styles.swatches}>
                {product.colorSwatches.map((hex) => (
                  <i key={hex} style={{ background: hex }} aria-hidden="true" />
                ))}
                {product.colorCount > 1 && <span>{product.colorCount} màu</span>}
              </p>
            )}
          </div>
          {/* Sao nam cuoi the: the chua co danh gia khong lech hang ten va gia voi the ben canh. */}
          {product.ratingCount ? (
            <p className={styles.rating}>
              <RatingBadge average={product.ratingAverage} count={product.ratingCount} />
            </p>
          ) : null}
        </div>
      </Link>
      {/* Nut (+) nam ngoai lien ket (khong long nut trong <a>), trong khung trung kich thuoc anh. */}
      {canQuickAdd && (
        <div ref={setFrame} className={styles.frame}>
          <button
            ref={setQuickButton}
            type="button"
            className={styles.quick}
            aria-label={`Thêm nhanh ${product.name}`}
            aria-haspopup="dialog"
            aria-expanded={quickOpen}
            onClick={() => setQuickOpen((open) => !open)}
          >
            <PlusIcon />
          </button>
        </div>
      )}
      {quickOpen && (
        <QuickAdd
          product={product}
          anchor={frame}
          opener={quickButton}
          preference={preferenceOf(variantQuery)}
          onClose={closeQuick}
        />
      )}
    </li>
  );
}
