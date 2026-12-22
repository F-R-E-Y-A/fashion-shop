import { useId, useState } from 'react';
import { Link } from 'react-router-dom';

import { formatPrice, responsiveImageProps, retryOriginalImage } from '@/core';

import type { Look, LookItem } from '../api/index.js';
import { formatStyleNumber } from '../lib/product-labels.js';
import { lookItemHref, lookMetaLine, lookTotal } from './look-summary.js';
import styles from './LookCard.module.css';

const COVER_SIZES = {
  stack: '(min-width: 1024px) 25vw, (min-width: 768px) 46vw, 78vw',
  row: '(min-width: 768px) 20vw, 40vw',
} as const;
const THUMB_SIZES = '96px';

const priceText = (price: string, fromPrice: boolean | undefined) =>
  fromPrice ? `Từ ${formatPrice(price)}` : formatPrice(price);

/** Mot mon trong dai anh nho: anh, so hieu va gia; mon dang xem thi khong phai lien ket. */
function ItemThumb({ item, current }: { item: LookItem; current: boolean }) {
  const [failed, setFailed] = useState(false);
  const { product } = item;
  const number = formatStyleNumber(product.styleNumber);
  const className = [styles.item, !item.available && styles.out, current && styles.current]
    .filter(Boolean)
    .join(' ');
  const body = (
    <>
      <span className={styles.thumb}>
        {product.imageUrl && !failed && (
          <img
            {...responsiveImageProps(product.imageUrl, THUMB_SIZES, [160, 320])}
            alt=""
            width={120}
            height={160}
            loading="lazy"
            decoding="async"
            onError={(event) => {
              if (!retryOriginalImage(event.currentTarget)) setFailed(true);
            }}
          />
        )}
        {current ? (
          <span className={styles.tag}>Đang xem</span>
        ) : (
          number && <span className={styles.tag}>{number}</span>
        )}
      </span>
      <span className="sr-only">
        {product.name}
        {!item.available && ', hết hàng'}
      </span>
      <span className={styles.price}>{priceText(product.price, product.hasPriceRange)}</span>
    </>
  );
  return (
    <li className={className}>
      {current ? (
        <span className={styles.itemBody} aria-current="true">
          {body}
        </span>
      ) : (
        <Link className={styles.itemBody} to={lookItemHref(item)} title={product.name}>
          {body}
        </Link>
      )}
    </li>
  );
}

/**
 * The bo phoi dung chung cho trang chu va trang chi tiet (ADR-217): anh bia 4:5, tit mono nho, dong
 * dip · doi tuong, dai anh nho cac mon (bam toi trang mon, giu mau goi y) va tong gia cac mon con
 * hang. Mon het hang mo di kem chu an "het hang". `note` null thi khong hien gi thay vao.
 * `layout="row"` dat anh bia ben trai, dung o trang chi tiet cho gon.
 */
export function LookCard({
  look,
  currentProductId,
  layout = 'stack',
}: {
  look: Look;
  /** San pham dang xem (trang chi tiet): mon nay duoc danh dau "Dang xem". */
  currentProductId?: string;
  layout?: 'stack' | 'row';
}) {
  const titleId = useId();
  const [coverFailed, setCoverFailed] = useState(false);
  const meta = lookMetaLine(look);
  const note = look.note?.trim();
  const sum = lookTotal(look);
  return (
    <article
      className={layout === 'row' ? `${styles.card} ${styles.row}` : styles.card}
      aria-labelledby={titleId}
    >
      <div className={styles.cover}>
        {look.coverImageUrl && !coverFailed && (
          <img
            {...responsiveImageProps(look.coverImageUrl, COVER_SIZES[layout], [480, 960])}
            alt=""
            width={800}
            height={1000}
            loading="lazy"
            decoding="async"
            onError={(event) => {
              if (!retryOriginalImage(event.currentTarget)) setCoverFailed(true);
            }}
          />
        )}
      </div>
      <div className={styles.body}>
        <h3 id={titleId} className={styles.title}>
          {look.title}
        </h3>
        {meta && <p className={styles.meta}>{meta}</p>}
        {note && <p className={styles.note}>{note}</p>}
        <ul className={styles.items} aria-label={`Các món trong bộ ${look.title}`}>
          {look.items.map((item) => (
            <ItemThumb
              key={item.product.id}
              item={item}
              current={item.product.id === currentProductId}
            />
          ))}
        </ul>
        {sum.available > 0 ? (
          <p className={styles.sum}>
            <span>
              {sum.available === sum.count
                ? `Cả bộ ${sum.count} món`
                : `${sum.available}/${sum.count} món còn hàng`}
            </span>
            <b>{priceText(String(sum.total), sum.fromPrice)}</b>
          </p>
        ) : (
          <p className={styles.sum}>
            <span>Các món trong bộ đang hết hàng</span>
          </p>
        )}
      </div>
    </article>
  );
}
