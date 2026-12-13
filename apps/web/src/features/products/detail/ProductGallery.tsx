import { type KeyboardEvent, useEffect, useRef } from 'react';

import styles from './ProductGallery.module.css';

export interface GalleryImage {
  url: string;
  alt: string;
}

const pad = (value: number) => String(value).padStart(2, '0');

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bang anh lien hoan: chon so cot nho nhat de moi anh nam tron trong chieu cao cot ben. */
function fitSheet(side: HTMLElement, sheet: HTMLElement, tag: HTMLElement | null) {
  const count = sheet.children.length;
  const width = side.clientWidth;
  const height = side.clientHeight - (tag?.offsetHeight ?? 0);
  if (!count || !width || height <= 0) return;
  const maxColumns = Math.max(1, Math.floor(width / 64));
  let columns = 1;
  for (; columns < maxColumns; columns += 1) {
    const thumb = (width - (columns - 1) * 2) / columns;
    const rows = Math.ceil(count / columns);
    if (rows * ((thumb * 4) / 3) + (rows - 1) * 2 <= height) break;
  }
  sheet.style.setProperty('--cols', String(columns));
}

/** Khoang cuon giua hai anh lien nhau (be rong anh cong khe 2px); 0 khi chua dan trang. */
const stepOf = (run: HTMLElement, count: number) =>
  count > 1 ? (run.scrollWidth - run.clientWidth) / (count - 1) : run.clientWidth;

function Arrow({ back }: { back?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d={back ? 'M19 12H5m0 0 6-6m-6 6 6 6' : 'M5 12h14m0 0-6-6m6 6-6 6'}
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  );
}

/**
 * Bo anh trang chi tiet theo chuan V2.1: mot day anh vuot ngang (scroll-snap) co dem "Anh 01 / 06";
 * tu 1280px them bang anh lien hoan ben trai de thay moi anh cua mau dang chon cung luc.
 * Trang giu anh dang xem (`active`): vuot, nut, phim, bang anh va Lightbox deu doi cung mot chi so.
 * Doi mau (`resetKey`) thi day ve anh dau ngay, khong truot.
 */
export function ProductGallery({
  images,
  active,
  onActiveChange,
  failedUrls,
  onImageError,
  onOpen,
  resetKey,
  colorName,
  emptyLabel,
}: {
  images: GalleryImage[];
  active: number;
  onActiveChange: (index: number) => void;
  failedUrls: ReadonlySet<string>;
  onImageError: (url: string) => void;
  onOpen: () => void;
  /** Doi khoa nay (doi mau) thi day ve anh dau khong hieu ung. */
  resetKey: string;
  /** Ten mau dang xem; null khi san pham chi co mot mau mac dinh. */
  colorName: string | null;
  emptyLabel: string;
}) {
  const count = images.length;
  const index = Math.min(active, Math.max(0, count - 1));
  const current = images[index];
  const canOpen = Boolean(current) && !failedUrls.has(current.url);
  const runRef = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLParagraphElement>(null);
  /** Trang thai cuon khong can ve lai: chi so trang dang giu, khoa mau lan truoc, hen gio cho cuon dung. */
  const sync = useRef({ index, resetKey, settle: 0 });

  // Trang doi anh (nut, phim, bang anh, Lightbox, doi mau): day cuon toi anh do.
  useEffect(() => {
    const state = sync.current;
    const swapped = state.resetKey !== resetKey;
    const jump = Math.abs(state.index - index) > 1;
    state.index = index;
    state.resetKey = resetKey;
    const run = runRef.current;
    const step = run ? stepOf(run, count) : 0;
    if (!run || !step) return;
    if (Math.round(run.scrollLeft / step) === index) return;
    run.scrollTo?.({
      left: index * step,
      behavior: swapped || jump || prefersReducedMotion() ? 'instant' : 'smooth',
    });
  }, [index, resetKey, count]);

  useEffect(() => {
    const state = sync.current;
    return () => window.clearTimeout(state.settle);
  }, []);

  useEffect(() => {
    const side = sideRef.current;
    const sheet = sheetRef.current;
    if (!side || !sheet) return;
    const fit = () => fitSheet(side, sheet, tagRef.current);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(side);
    return () => observer.disconnect();
  }, [count, resetKey]);

  // Nguoi dung vuot: cho day dung han roi moi bao chi so moi, de lan cuon do trang ra lenh khong
  // bi cac vi tri giua duong keo nguoc lai.
  const onScroll = () => {
    const state = sync.current;
    window.clearTimeout(state.settle);
    state.settle = window.setTimeout(() => {
      const run = runRef.current;
      const step = run ? stepOf(run, count) : 0;
      if (!run || !step) return;
      const at = Math.max(0, Math.min(count - 1, Math.round(run.scrollLeft / step)));
      if (at !== state.index) onActiveChange(at);
    }, 120);
  };

  const atStart = index <= 0;
  const atEnd = index >= count - 1;
  const go = (delta: number) => {
    const next = index + delta;
    if (next >= 0 && next < count) onActiveChange(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowRight' && count > 1) go(1);
    else if (event.key === 'ArrowLeft' && count > 1) go(-1);
    else if (event.key === 'Home' && count > 1) onActiveChange(0);
    else if (event.key === 'End' && count > 1) onActiveChange(count - 1);
    else if (event.key === 'Enter' && canOpen) onOpen();
    else return;
    event.preventDefault();
  };

  return (
    <section
      className={styles.gallery}
      aria-label={colorName ? `Ảnh sản phẩm, màu ${colorName}` : 'Ảnh sản phẩm'}
    >
      {count > 1 && (
        <div ref={sideRef} className={styles.side}>
          <div ref={sheetRef} className={styles.sheet} role="group" aria-label="Chọn ảnh">
            {images.map((image, thumbIndex) => (
              <button
                key={`${image.url}-${thumbIndex}`}
                type="button"
                className={styles.thumb}
                aria-label={`Xem ảnh ${thumbIndex + 1}`}
                aria-pressed={thumbIndex === index}
                onClick={() => onActiveChange(thumbIndex)}
              >
                {!failedUrls.has(image.url) && (
                  <img
                    src={image.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onError={() => onImageError(image.url)}
                  />
                )}
                <span>{pad(thumbIndex + 1)}</span>
              </button>
            ))}
          </div>
          <p ref={tagRef} className={styles.tag} aria-hidden="true">
            {colorName && <strong>{colorName}</strong>}
            <span>{count} ảnh</span>
          </p>
        </div>
      )}
      <div className={styles.main}>
        <div
          ref={runRef}
          className={styles.run}
          role="group"
          aria-roledescription="thư viện ảnh"
          aria-label={
            count > 1
              ? `${count} ảnh. Vuốt ngang hoặc dùng phím mũi tên trái, phải để đổi ảnh, Enter để phóng to.`
              : 'Ảnh sản phẩm'
          }
          tabIndex={count > 1 ? 0 : undefined}
          data-zoom={canOpen}
          onKeyDown={onKeyDown}
          onScroll={onScroll}
          onClick={() => {
            if (canOpen) onOpen();
          }}
        >
          {count === 0 && (
            <p role="status" className={styles.fallback}>
              {emptyLabel}
            </p>
          )}
          {images.map((image, imageIndex) => (
            <figure key={`${image.url}-${imageIndex}`} className={styles.item}>
              {failedUrls.has(image.url) ? (
                <p role="status" className={styles.fallback}>
                  Ảnh này hiện không tải được.
                </p>
              ) : (
                <img
                  src={image.url}
                  alt={image.alt}
                  loading={imageIndex === 0 ? 'eager' : 'lazy'}
                  fetchPriority={imageIndex === 0 ? 'high' : 'auto'}
                  decoding="async"
                  draggable={false}
                  onError={() => onImageError(image.url)}
                />
              )}
            </figure>
          ))}
        </div>
        {canOpen && (
          <button type="button" className={styles.zoom} aria-label="Phóng to ảnh" onClick={onOpen}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </button>
        )}
        {count > 1 && (
          <div className={styles.controls}>
            <p className={styles.counter} aria-live="polite">
              Ảnh {pad(index + 1)} / {pad(count)}
            </p>
            <span className={styles.bars} aria-hidden="true">
              {images.map((image, barIndex) => (
                <i key={`${image.url}-${barIndex}`} data-on={barIndex === index} />
              ))}
            </span>
            {/* aria-disabled thay disabled: toi anh dau/cuoi thi focus van o lai nut. */}
            <button
              type="button"
              aria-label="Ảnh trước"
              aria-disabled={atStart}
              onClick={() => go(-1)}
            >
              <Arrow back />
            </button>
            <button
              type="button"
              aria-label="Ảnh tiếp theo"
              aria-disabled={atEnd}
              onClick={() => go(1)}
            >
              <Arrow />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
