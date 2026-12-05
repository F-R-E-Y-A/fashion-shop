import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ANALYTICS_SCRIPT_ATTR } from './analytics.js';
import { ContactPage } from './ContactPage.js';
import {
  clearCookieConsent,
  hasAnalyticsConsent,
  openCookiePreferences,
} from './cookie-consent.js';
import { CookieConsentBanner } from './CookieConsentBanner.js';
import { FaqPage } from './FaqPage.js';
import { POLICY_LINKS } from './PolicyLayout.js';
import {
  PrivacyPolicyPage,
  ReturnPolicyPage,
  ShippingPolicyPage,
  TermsPage,
} from './PolicyPages.js';

const TEST_ANALYTICS_URL = 'https://analytics.example.test/pixel.js';

describe('HT-06 Trang chính sách, cookie và analytics gating', () => {
  beforeEach(() => {
    clearCookieConsent();
  });

  afterEach(() => {
    cleanup();
    clearCookieConsent();
  });

  it('HT-06/AC3 khách từ chối cookie thì không tải script analytics; chỉ nạp sau khi đồng ý và gỡ khi thu hồi', () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner analyticsUrl={TEST_ANALYTICS_URL} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('region', { name: 'Tùy chọn cookie' })).toBeVisible();
    expect(document.querySelector(`script[${ANALYTICS_SCRIPT_ATTR}]`)).toBeNull();
    expect(hasAnalyticsConsent()).toBe(false);

    // Từ chối analytics (chỉ dùng cookie thiết yếu)
    fireEvent.click(screen.getByRole('button', { name: 'Chỉ dùng cookie thiết yếu' }));
    expect(screen.queryByRole('region', { name: 'Tùy chọn cookie' })).not.toBeInTheDocument();
    expect(document.querySelector(`script[${ANALYTICS_SCRIPT_ATTR}]`)).toBeNull();
    expect(hasAnalyticsConsent()).toBe(false);

    // Mở lại từ footer và đồng ý tất cả -> nạp script analytics
    act(() => {
      openCookiePreferences();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Đồng ý tất cả' }));
    const script = document.querySelector(`script[${ANALYTICS_SCRIPT_ATTR}]`);
    expect(script).not.toBeNull();
    expect(script?.getAttribute('src')).toBe(TEST_ANALYTICS_URL);
    expect(hasAnalyticsConsent()).toBe(true);

    // Thu hồi đồng ý -> gỡ bỏ script analytics
    act(() => {
      openCookiePreferences();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Chỉ dùng cookie thiết yếu' }));
    expect(document.querySelector(`script[${ANALYTICS_SCRIPT_ATTR}]`)).toBeNull();
    expect(hasAnalyticsConsent()).toBe(false);
  });

  it('HT-06/AC1 & AC2 đủ 6 trang chính sách/liên hệ/FAQ hiển thị đúng và không chứa chữ đổi hàng hay đổi trả', () => {
    expect(POLICY_LINKS).toHaveLength(6);

    const pages = [
      {
        route: '/chinh-sach/tra-hang',
        el: <ReturnPolicyPage />,
        heading: /trả hàng và hoàn tiền/i,
      },
      {
        route: '/chinh-sach/giao-hang',
        el: <ShippingPolicyPage />,
        heading: /chính sách giao hàng/i,
      },
      { route: '/chinh-sach/bao-mat', el: <PrivacyPolicyPage />, heading: /bảo mật và cookie/i },
      { route: '/chinh-sach/dieu-khoan', el: <TermsPage />, heading: /điều khoản sử dụng/i },
      { route: '/lien-he', el: <ContactPage />, heading: /liên hệ/i },
      { route: '/hoi-dap', el: <FaqPage />, heading: /câu hỏi thường gặp/i },
    ];

    for (const item of pages) {
      const { container, unmount } = render(
        <MemoryRouter initialEntries={[item.route]}>{item.el}</MemoryRouter>,
      );
      expect(screen.getByRole('heading', { level: 1, name: item.heading })).toBeVisible();
      expect(container.textContent).not.toMatch(/đổi hàng|đổi\/trả|đổi trả/i);
      unmount();
    }
  });
});
