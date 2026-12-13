import { useQuery } from '@tanstack/react-query';
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

import { formatPrice, requestErrorText } from '@/core';
import { useAddToCart } from '@/features/cart';
import { ErrorNote } from '@/ui';

import { getProductDetail, type Product, type ProductDetail, productKeys } from '../api/index.js';
import { formatStyleNumber } from '../lib/product-labels.js';
import {
  availableSizes,
  colorsWithImages,
  findVariant,
  isDefaultOnly,
  resolveColorCode,
} from '../lib/variants.js';
import { CheckIcon, CloseIcon } from './icons.js';
import styles from './QuickAdd.module.css';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]';
const MOBILE = '(max-width: 767px)';
const isMobile = () => typeof window.matchMedia === 'function' && window.matchMedia(MOBILE).matches;

export interface QuickAddPreference {
  color?: string | null;
  size?: string | null;
}

/**
 * Lop noi "Them nhanh" cua the san pham. Tren may tinh la o noi neo vao chan anh cua the; duoi
 * 768px la tam truot tu day co nen mo. Ca hai la hop thoai: bay Tab, Esc dong va tra focus ve nut
 * (+). Chi tiet san pham tai khi mo (dung chung cache voi trang chi tiet). Them vao gio di qua
 * useAddToCart cua features/cart, cung luong voi nut "Them vao gio" o trang chi tiet.
 */
export function QuickAdd({
  product,
  anchor,
  opener,
  preference,
  onClose,
}: {
  product: Product;
  /** Khung anh cua the: o noi neo vao chan khung nay. */
  anchor: HTMLElement | null;
  /** Nut (+) da mo lop noi; dong thi tra focus ve day. */
  opener: HTMLElement | null;
  /** Mau / co mo san (tu bo loc dang ap), neu co. */
  preference?: QuickAddPreference;
  /** `restoreFocus` false khi khach bam ra ngoai: focus theo cho khach vua bam. */
  onClose: (restoreFocus: boolean) => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const detail = useQuery({
    queryKey: productKeys.detail(product.slug),
    queryFn: () => getProductDetail(product.slug),
  });

  // Cha co the truyen ham moi moi lan ve lai: giu trong ref de effect duoi chi chay khi mo.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const close = useCallback(
    (restoreFocus: boolean) => {
      onCloseRef.current(restoreFocus);
      if (restoreFocus) opener?.focus({ preventScroll: true });
    },
    [opener],
  );

  // Mo: focus nut dong; dien thoai khoa cuon trang. Bam ra ngoai (khong phai nut +) thi dong; tren
  // dien thoai cham nen mo cung la bam ra ngoai.
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    if (isMobile()) root.style.overflow = 'hidden';
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target || panelRef.current?.contains(target) || opener?.contains(target)) return;
      close(isMobile());
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      root.style.overflow = previousOverflow;
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [close, opener]);

  // May tinh: dat o noi sat chan anh cua the, khong tran mep man hinh va khong chui duoi header.
  // Do lai khi doi co cua so hoac khi o noi doi chieu cao (tai xong, hien thong bao).
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !anchor) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 300), window.innerWidth - 16);
      const left = Math.min(Math.max(rect.left, 8), window.innerWidth - width - 8);
      const top = Math.max(rect.bottom - panel.offsetHeight, 72);
      panel.style.setProperty('--qa-left', `${left + window.scrollX}px`);
      panel.style.setProperty('--qa-top', `${top + window.scrollY}px`);
      panel.style.setProperty('--qa-width', `${width}px`);
    };
    place();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(panel);
    window.addEventListener('resize', place);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [anchor]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    const focusables = Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusables[0];
    const last = focusables.at(-1);
    if (!panel || !first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const number = formatStyleNumber(product.styleNumber);
  return createPortal(
    <>
      <div className={styles.scrim} aria-hidden="true" />
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div className={styles.head}>
          <div>
            {number && <p className={styles.no}>{number}</p>}
            <h2 id={titleId} className={styles.title}>
              {product.name}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label="Đóng thêm nhanh"
            onClick={() => close(true)}
          >
            <CloseIcon size={18} />
          </button>
        </div>
        {detail.isPending && (
          <p className={styles.loading} role="status">
            Đang tải màu và cỡ…
          </p>
        )}
        {detail.isError && (
          <ErrorNote label="Không tải được màu và cỡ." onRetry={() => void detail.refetch()} />
        )}
        {detail.data && (
          <QuickAddForm
            data={detail.data}
            preference={preference}
            onDone={() => close(true)}
            onNavigate={() => onCloseRef.current(false)}
          />
        )}
      </div>
    </>,
    document.body,
  );
}

function QuickAddForm({
  data,
  preference,
  onDone,
  onNavigate,
}: {
  data: ProductDetail;
  preference?: QuickAddPreference;
  onDone: () => void;
  onNavigate: () => void;
}) {
  const mutation = useAddToCart();
  const { mutate } = mutation;
  const sizesRef = useRef<HTMLDivElement>(null);
  const [chosenColor, setChosenColor] = useState<string | null>(preference?.color ?? null);
  const [chosenSize, setChosenSize] = useState<string | null>(preference?.size ?? null);
  const [nudge, setNudge] = useState('');

  // Cung luat voi trang chi tiet: chi mau co anh, an o chon khi chi co mac-dinh / FREE.
  const colorChoices = colorsWithImages(data.colors, data.images);
  const variants = data.variants.filter((v) => colorChoices.some((c) => c.code === v.colorCode));
  const color = resolveColorCode(colorChoices, chosenColor);
  const sizes = [...new Set(variants.map((v) => v.sizeCode))];
  const sizesForColor = availableSizes(variants, color);
  const hideColor =
    colorChoices.length === 0 ||
    isDefaultOnly(
      colorChoices.map((c) => c.code),
      'mac-dinh',
    );
  const hideSize = sizes.length === 0 || isDefaultOnly(sizes, 'FREE');
  const size = chosenSize && sizesForColor.has(chosenSize) ? chosenSize : hideSize ? 'FREE' : null;
  const only = variants.length === 1 ? variants[0] : undefined;
  const variant = only ?? findVariant(variants, color, size);
  const soldOut = (code: string) => {
    const candidate = findVariant(variants, color, code);
    return !candidate || candidate.availableQuantity === 0;
  };
  const colorName = colorChoices.find((c) => c.code === color)?.name ?? null;
  const thumb = data.images.find((image) => image.colorCode === color) ?? data.images[0];
  const price = variant ? variant.price : data.price;
  const listPrice = variant ? variant.listPrice : data.listPrice;
  const added = mutation.isSuccess && mutation.variables?.variantId === variant?.id;
  const failed = mutation.error && mutation.variables?.variantId === variant?.id;

  // Mon chi mot bien the: them thang khi mo, khong bat chon gi. Ref giu cho chi them mot lan.
  const autoAdded = useRef(false);
  useEffect(() => {
    if (!only || autoAdded.current) return;
    autoAdded.current = true;
    if (only.availableQuantity !== 0) mutate({ variantId: only.id });
  }, [mutate, only]);

  // Them xong nut them bien mat: dua focus sang nut "Tiep tuc mua" de vong Tab khong roi ra ngoai.
  const doneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (added) doneRef.current?.focus({ preventScroll: true });
  }, [added]);
  const allSoldOut = !hideSize && sizes.every(soldOut);

  const add = () => {
    if (mutation.isPending) return;
    if (allSoldOut) {
      setNudge('Màu này tạm hết, chọn màu khác.');
      return;
    }
    if (!variant) {
      setNudge('Chọn một cỡ trước đã.');
      sizesRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      return;
    }
    if (variant.availableQuantity === 0) return;
    setNudge('');
    mutate({ variantId: variant.id });
  };
  const label = mutation.isPending
    ? 'Đang thêm…'
    : variant?.availableQuantity === 0 || allSoldOut
      ? 'Hết hàng'
      : variant
        ? 'Thêm vào giỏ'
        : 'Chọn cỡ để thêm';
  const ready = Boolean(variant) && variant?.availableQuantity !== 0 && !mutation.isPending;
  const meta = [hideColor ? null : colorName, hideSize ? null : size].filter(Boolean).join(' · ');
  const detailHref = `/san-pham/${data.slug}${color && !hideColor ? `?color=${encodeURIComponent(color)}` : ''}`;

  return (
    <div className={styles.body}>
      <div className={styles.summary}>
        {thumb && <img className={styles.thumb} src={thumb.url} alt="" />}
        <div>
          <p className={listPrice ? `${styles.price} ${styles.sale}` : styles.price}>
            {formatPrice(price)}
            {listPrice && <s>{formatPrice(listPrice)}</s>}
          </p>
          {meta && <p className={styles.meta}>{meta}</p>}
        </div>
      </div>
      {!hideColor && !only && (
        <fieldset className={styles.group}>
          <legend>
            Màu <b>{colorName}</b>
          </legend>
          <div className={styles.colors}>
            {colorChoices.map((item) => {
              const image = data.images.find((img) => img.colorCode === item.code);
              return (
                <button
                  key={item.code}
                  type="button"
                  className={styles.color}
                  aria-label={item.name}
                  aria-pressed={color === item.code}
                  title={item.name}
                  onClick={() => {
                    setChosenColor(item.code);
                    setNudge('');
                    mutation.reset();
                  }}
                >
                  {image ? (
                    <img src={image.url} alt="" />
                  ) : (
                    <i style={{ background: item.hex ?? undefined }} />
                  )}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {!hideSize && !only && (
        <fieldset className={styles.group}>
          <legend>
            Cỡ <b>{size ?? 'chưa chọn'}</b>
          </legend>
          <div ref={sizesRef} className={styles.sizes}>
            {sizes.map((code) => {
              const out = soldOut(code);
              return (
                <button
                  key={code}
                  type="button"
                  className={styles.size}
                  disabled={out}
                  aria-pressed={size === code}
                  onClick={() => {
                    setChosenSize(code);
                    setNudge('');
                    mutation.reset();
                  }}
                >
                  {code}
                  {out && <span className="sr-only">, hết hàng</span>}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      {added ? (
        <div className={styles.done}>
          <p role="status">
            <CheckIcon />
            Đã thêm vào giỏ.
          </p>
          <div className={styles.actions}>
            <Link className={styles.secondary} to="/gio-hang" onClick={onNavigate}>
              Xem giỏ hàng
            </Link>
            <button ref={doneRef} type="button" className={styles.primary} onClick={onDone}>
              Tiếp tục mua
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className={styles.add}
          aria-disabled={!ready}
          aria-busy={mutation.isPending || undefined}
          onClick={add}
        >
          {label}
        </button>
      )}
      {nudge && (
        <p className={styles.nudge} role="alert">
          {nudge}
        </p>
      )}
      {failed && (
        <p className={styles.nudge} role="alert">
          {requestErrorText(mutation.error, 'mutation')}
        </p>
      )}
      {variant &&
        (variant.availableQuantity === null || variant.availableQuantity === undefined) && (
          <p className={styles.note}>Chưa cập nhật tồn kho. Thêm vào giỏ chưa giữ hàng.</p>
        )}
      <Link className={styles.more} to={detailHref} onClick={onNavigate}>
        Xem chi tiết sản phẩm
      </Link>
    </div>
  );
}
