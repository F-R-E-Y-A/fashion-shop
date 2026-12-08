import { lazy } from 'react';

/** CUA DUY NHAT cua feature policy (HT-06: trang chinh sach, FAQ, lien he, cookie & analytics). */
export { ANALYTICS_SCRIPT_ATTR, syncAnalyticsScript } from './analytics.js';
export {
  clearCookieConsent,
  COOKIE_CONSENT_EVENT,
  COOKIE_CONSENT_OPEN_EVENT,
  COOKIE_CONSENT_STORAGE_KEY,
  type CookieConsentRecord,
  hasAnalyticsConsent,
  openCookiePreferences,
  readCookieConsent,
  saveCookieConsent,
} from './cookie-consent.js';
export { CookieConsentBanner } from './CookieConsentBanner.js';
export { POLICY_LINKS } from './PolicyLayout.js';

export const ReturnPolicyPage = lazy(() =>
  import('./PolicyPages.js').then((m) => ({ default: m.ReturnPolicyPage })),
);
export const ShippingPolicyPage = lazy(() =>
  import('./PolicyPages.js').then((m) => ({ default: m.ShippingPolicyPage })),
);
export const PrivacyPolicyPage = lazy(() =>
  import('./PolicyPages.js').then((m) => ({ default: m.PrivacyPolicyPage })),
);
export const TermsPage = lazy(() =>
  import('./PolicyPages.js').then((m) => ({ default: m.TermsPage })),
);
export const ContactPage = lazy(() =>
  import('./ContactPage.js').then((m) => ({ default: m.ContactPage })),
);
export const FaqPage = lazy(() => import('./FaqPage.js').then((m) => ({ default: m.FaqPage })));
