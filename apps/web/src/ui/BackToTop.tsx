import { useEffect, useState } from 'react';

import styles from './BackToTop.module.css';

/** Cuon qua khoang mot man hinh thi hien nut; ngan hon thi nut chi la nhieu. */
const showAfter = () => Math.max(600, window.innerHeight * 0.8);

/**
 * Nut ve dau trang, dat mot lan o khung cua hang nen trang nao cung co. Nut tu ne thanh dieu huong day
 * (`--bottom-nav-h`) va thanh mua dinh cua trang san pham (`--float-offset`, trang do tu dat).
 */
export function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > showAfter());
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  const toTop = () => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo?.({ left: 0, top: 0, behavior: reduced ? 'instant' : 'smooth' });
  };

  return (
    <button type="button" className={styles.top} aria-label="Về đầu trang" onClick={toTop}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 19V5m0 0-6 6m6-6 6 6" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}
