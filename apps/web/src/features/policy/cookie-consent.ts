import { syncAnalyticsScript } from './analytics.js';

export const COOKIE_CONSENT_STORAGE_KEY = 'freya_cookie_consent_v1';
export const COOKIE_CONSENT_EVENT = 'freya:cookie-consent-changed';
export const COOKIE_CONSENT_OPEN_EVENT = 'freya:cookie-consent-open';

export interface CookieConsentRecord {
  version: 1;
  essential: true;
  analytics: boolean;
  decidedAt: string;
}

export function readCookieConsent(): CookieConsentRecord | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (
      parsed &&
      parsed.version === 1 &&
      parsed.essential === true &&
      typeof parsed.analytics === 'boolean' &&
      typeof parsed.decidedAt === 'string'
    ) {
      return {
        version: 1,
        essential: true,
        analytics: parsed.analytics,
        decidedAt: parsed.decidedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasAnalyticsConsent(): boolean {
  return readCookieConsent()?.analytics === true;
}

export function saveCookieConsent(
  analytics: boolean,
  overrideAnalyticsUrl?: string,
): CookieConsentRecord {
  const record: CookieConsentRecord = {
    version: 1,
    essential: true,
    analytics,
    decidedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Bo qua neu trinh duyet chan storage.
  }
  syncAnalyticsScript(analytics, overrideAnalyticsUrl);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: record }));
  }
  return record;
}

export function clearCookieConsent(): void {
  try {
    localStorage.removeItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    // Bo qua.
  }
  syncAnalyticsScript(false);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: null }));
  }
}

export function openCookiePreferences(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(COOKIE_CONSENT_OPEN_EVENT));
  }
}
