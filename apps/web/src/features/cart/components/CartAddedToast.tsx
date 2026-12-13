import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { CART_ADDED_EVENT, type CartAddedDetail } from '@/core';

import styles from './CartAddedToast.module.css';

/** Thoi gian hien truoc khi tu an; re chuot hay dat tieu diem vao thi dung dem. */
export const CART_TOAST_MS = 4_500;

/**
 * Thong bao noi "Da them vao gio" dat mot lan o khung cua hang: nghe su kien `CART_ADDED_EVENT`
 * (nut mua o trang san pham phat), hien anh, ten, phan loai, so luong va loi vao gio. Lop "Them nhanh"
 * da co xac nhan rieng trong lop nen khong phat su kien nay.
 *
 * Dong chu cho trinh doc man hinh van la dong `role="status"` canh nut mua; thong bao nay chi la ban
 * nhin thay nen khong doc lai lan nua.
 */
export function CartAddedToast() {
  const [item, setItem] = useState<(CartAddedDetail & { key: number }) | null>(null);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);

  useEffect(() => {
    const onAdded = (event: Event) => {
      const detail = (event as CustomEvent<CartAddedDetail>).detail;
      if (!detail) return;
      counter.current += 1;
      setPaused(false);
      setItem({ ...detail, key: counter.current });
    };
    window.addEventListener(CART_ADDED_EVENT, onAdded);
    return () => window.removeEventListener(CART_ADDED_EVENT, onAdded);
  }, []);

  useEffect(() => {
    if (!item || paused) return;
    const timer = window.setTimeout(() => setItem(null), CART_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [item, paused]);

  const close = useCallback(() => setItem(null), []);

  if (!item) return null;

  return (
    <div
      key={item.key}
      className={styles.toast}
      data-testid="cart-added-toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <div className={styles.thumb}>
        {item.imageUrl && <img src={item.imageUrl} alt="" width={56} height={70} />}
      </div>
      <div className={styles.body}>
        <p className={styles.eyebrow}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2" />
          </svg>
          Đã thêm vào giỏ
        </p>
        <p className={styles.name}>{item.name}</p>
        <p className={styles.meta}>
          {item.variantLabel}
          {item.quantity > 1 && ` · SL ${item.quantity}`}
        </p>
        <Link className={styles.cta} to="/gio-hang" onClick={close}>
          Xem giỏ hàng
        </Link>
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label="Đóng thông báo giỏ hàng"
        onClick={close}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </div>
  );
}
