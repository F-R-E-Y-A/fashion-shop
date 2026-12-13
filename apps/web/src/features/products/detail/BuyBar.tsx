import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import styles from './BuyBar.module.css';

export interface BuyBarColor {
  code: string;
  name: string;
  hex: string | null;
}

export interface BuyBarSize {
  code: string;
  disabled: boolean;
}

/** Tu 1024px thanh chi hien khi nut mua chinh da cuon khuat len tren; man hep hon thi ca khi con o duoi. */
const WIDE_QUERY = '(min-width: 1024px)';

/** Tu 768px nut cua thanh luon ghi "Them vao gio" (nhu ban mau); dien thoai chua chon co ghi "Chon co". */
const TABLET_QUERY = '(min-width: 768px)';

/** Phan man hinh bi header (tren) va thanh dieu huong day (duoi) che: nut nam trong do coi nhu da khuat. */
const EDGE = 60;

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener('change', notify);
      return () => list?.removeEventListener('change', notify);
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  );
}

/**
 * Thanh co nen hien khi nao: nut mua chinh (`buyRef`) ra khoi man hinh va nguoi xem chua cuon toi
 * het noi dung trang (`endRef`, de thanh khong de len chan trang). Ban phim ao mo thi an.
 * Do vi tri truc tiep moi lan cuon thay vi IntersectionObserver: nhay coc (phim End, ve dau trang)
 * khong di qua nguong nen observer khong bao. Nut chua duoc dan trang (jsdom trong kiem thu) thi
 * khong hien thanh.
 */
function useBuyBarVisible(
  buyRef: RefObject<HTMLElement | null>,
  endRef: RefObject<HTMLElement | null>,
) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let frame = 0;
    const viewport = window.visualViewport;
    const measure = () => {
      frame = 0;
      const buy = buyRef.current;
      if (!buy || buy.getClientRects().length === 0) {
        setVisible(false);
        return;
      }
      const height = window.innerHeight;
      const rect = buy.getBoundingClientRect();
      const wide = window.matchMedia?.(WIDE_QUERY).matches ?? true;
      const above = rect.bottom < EDGE;
      const below = rect.top > height - EDGE;
      const end = endRef.current;
      const pastEnd = end ? end.getBoundingClientRect().top < height - EDGE : false;
      const keyboard = viewport ? viewport.height < height * 0.72 : false;
      setVisible((above || (below && !wide)) && !pastEnd && !keyboard);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
    };
  }, [buyRef, endRef]);
  return visible;
}

/**
 * Thanh mua dinh day cua trang chi tiet (V2.1): anh thu nho theo mau dang chon, ten, cham mau, gia,
 * chip co (man rong) va nut mua. Thanh chi trinh bay: lua chon va nut mua do trang truyen vao nen
 * dung chung trang thai mau/co va dung logic them vao gio cua trang.
 */
export function BuyBar({
  buyRef,
  endRef,
  name,
  colorName,
  thumbUrl,
  onThumb,
  colors,
  color,
  onColor,
  priceLabel,
  listPriceLabel,
  hint,
  sizes,
  size,
  onSize,
  pickSize,
  children,
}: {
  buyRef: RefObject<HTMLElement | null>;
  endRef: RefObject<HTMLElement | null>;
  name: string;
  colorName: string | null;
  thumbUrl: string | null;
  onThumb: () => void;
  /** Rong khi san pham chi co mot mau mac dinh. */
  colors: BuyBarColor[];
  color: string | null;
  onColor: (code: string) => void;
  priceLabel: string;
  listPriceLabel: string | null;
  /** Dong nho duoi gia: "Den · M" hoac "Chua chon co". */
  hint: string;
  /** Rong khi san pham chi co mot co mac dinh. */
  sizes: BuyBarSize[];
  size: string | null;
  onSize: (code: string) => void;
  /**
   * Chua chon duoc bien the: thanh tu ve nut dua nguoi dung toi cho chon co cua trang thay cho
   * `children`. Dien thoai ghi "Chon co"; tu 768px ghi "Them vao gio" nhu ban mau, bam van dan toi
   * cho chon co (nut khong tu them hang).
   */
  pickSize?: () => void;
  /** Nut mua cua trang (AddToCartButton) khi da co bien the. */
  children?: ReactNode;
}) {
  const visible = useBuyBarVisible(buyRef, endRef);
  const tablet = useMediaQuery(TABLET_QUERY);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);

  // Nut ve dau trang ne thanh qua --float-offset; go bien khi thanh an hoac roi trang.
  useEffect(() => {
    if (!bar) return;
    const root = document.documentElement;
    const write = () => root.style.setProperty('--float-offset', `${bar.offsetHeight}px`);
    write();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(write);
    observer?.observe(bar);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--float-offset');
    };
  }, [bar]);

  if (!visible) return null;
  return (
    <div
      ref={setBar}
      className={styles.bar}
      role="region"
      aria-label="Mua nhanh"
      data-many={colors.length > 3}
    >
      <button
        type="button"
        className={styles.thumb}
        aria-label={`Lên xem ảnh ${name}${colorName ? `, màu ${colorName}` : ''}`}
        onClick={onThumb}
      >
        {thumbUrl && <img src={thumbUrl} alt="" />}
      </button>
      <div className={styles.name}>
        <strong>{name}</strong>
        {colorName && <span>{colorName}</span>}
      </div>
      {colors.length > 1 && (
        <div className={styles.colors} role="group" aria-label="Chọn màu">
          {colors.map((item) => (
            <button
              key={item.code}
              type="button"
              aria-label={`Màu ${item.name}`}
              aria-pressed={item.code === color}
              title={item.name}
              onClick={() => {
                if (item.code !== color) onColor(item.code);
              }}
            >
              <i style={{ '--dot': item.hex ?? 'var(--stone)' } as CSSProperties} />
            </button>
          ))}
        </div>
      )}
      <div className={styles.price}>
        <b>
          {priceLabel}
          {listPriceLabel && <s>{listPriceLabel}</s>}
        </b>
        <small>{hint}</small>
      </div>
      {sizes.length > 0 && (
        <div className={styles.sizes} role="group" aria-label="Chọn cỡ">
          {sizes.map((item) => (
            <button
              key={item.code}
              type="button"
              aria-label={`Cỡ ${item.code}`}
              aria-pressed={item.code === size}
              disabled={item.disabled}
              onClick={() => onSize(item.code)}
            >
              {item.code}
            </button>
          ))}
        </div>
      )}
      <div className={styles.action}>
        {pickSize ? (
          <button type="button" onClick={pickSize}>
            {tablet ? 'Thêm vào giỏ' : 'Chọn cỡ'}
          </button>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
