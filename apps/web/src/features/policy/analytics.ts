export const ANALYTICS_SCRIPT_ATTR = 'data-freya-analytics';

declare global {
  interface Window {
    __FREYA_ANALYTICS_ENABLED__?: boolean;
  }
}

function configuredAnalyticsUrl(overrideUrl?: string): string {
  const raw =
    overrideUrl !== undefined
      ? overrideUrl
      : ((import.meta.env.VITE_ANALYTICS_SCRIPT_URL as string | undefined) ?? '');
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

/**
 * Chi nap script analytics khi khach da dong y cookie phan tich (HT-06, viec 123).
 * Khi khach tu choi hoac chua quyet dinh, khong tao the <script> va go bo script cu neu co.
 */
export function syncAnalyticsScript(allowed: boolean, overrideUrl?: string): boolean {
  if (typeof document === 'undefined') return false;
  const existing = document.querySelector(`script[${ANALYTICS_SCRIPT_ATTR}]`);

  if (!allowed) {
    existing?.remove();
    if (typeof window !== 'undefined') {
      window.__FREYA_ANALYTICS_ENABLED__ = false;
    }
    return false;
  }

  const url = configuredAnalyticsUrl(overrideUrl);
  if (typeof window !== 'undefined') {
    window.__FREYA_ANALYTICS_ENABLED__ = Boolean(url);
  }
  if (!url) return false;
  if (existing && existing.getAttribute('src') === url) return true;
  existing?.remove();

  const script = document.createElement('script');
  script.async = true;
  script.defer = true;
  script.src = url;
  script.setAttribute(ANALYTICS_SCRIPT_ATTR, 'true');
  document.head.appendChild(script);
  return true;
}
