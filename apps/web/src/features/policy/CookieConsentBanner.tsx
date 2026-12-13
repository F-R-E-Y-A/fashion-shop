import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { syncAnalyticsScript } from './analytics.js';
import {
  COOKIE_CONSENT_EVENT,
  COOKIE_CONSENT_OPEN_EVENT,
  type CookieConsentRecord,
  readCookieConsent,
  saveCookieConsent,
} from './cookie-consent.js';
import styles from './CookieConsentBanner.module.css';

export function CookieConsentBanner({ analyticsUrl }: { analyticsUrl?: string } = {}) {
  const [consent, setConsent] = useState<CookieConsentRecord | null>(() => readCookieConsent());
  const [forceOpen, setForceOpen] = useState(false);

  useEffect(() => {
    syncAnalyticsScript(consent?.analytics === true, analyticsUrl);
  }, [consent, analyticsUrl]);

  useEffect(() => {
    const onChanged = () => setConsent(readCookieConsent());
    const onOpen = () => setForceOpen(true);
    window.addEventListener(COOKIE_CONSENT_EVENT, onChanged);
    window.addEventListener(COOKIE_CONSENT_OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_EVENT, onChanged);
      window.removeEventListener(COOKIE_CONSENT_OPEN_EVENT, onOpen);
    };
  }, []);

  const visible = consent === null || forceOpen;
  if (!visible) return null;

  const choose = (analytics: boolean) => {
    const next = saveCookieConsent(analytics, analyticsUrl);
    setConsent(next);
    setForceOpen(false);
  };

  return (
    <aside className={styles.banner} role="region" aria-label="Tùy chọn cookie">
      <div className={styles.copy}>
        <strong className={styles.title}>Tùy chọn cookie &amp; quyền riêng tư</strong>
        <p>
          Chúng tôi dùng cookie thiết yếu để giữ giỏ hàng và phiên đăng nhập. Cookie phân tích chỉ
          được bật khi bạn đồng ý. Xem thêm tại{' '}
          <Link to="/chinh-sach/bao-mat">Chính sách bảo mật</Link>.
        </p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.essentialBtn} onClick={() => choose(false)}>
          Chỉ dùng cookie thiết yếu
        </button>
        <button type="button" className={styles.acceptBtn} onClick={() => choose(true)}>
          Đồng ý tất cả
        </button>
        {consent !== null && (
          <button
            type="button"
            className={styles.closeBtn}
            onClick={() => setForceOpen(false)}
            aria-label="Đóng hộp tùy chọn cookie"
          >
            Đóng
          </button>
        )}
      </div>
    </aside>
  );
}
