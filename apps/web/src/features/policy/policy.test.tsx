import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_PUBLIC_SHOP_SETTINGS, settingsKeys } from '@/features/settings';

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

function renderWithQuery(
  ui: ReactNode,
  route = '/',
  settingsOverride?: Partial<typeof DEFAULT_PUBLIC_SHOP_SETTINGS>,
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  if (settingsOverride) {
    client.setQueryData(settingsKeys.public(), {
      ...DEFAULT_PUBLIC_SHOP_SETTINGS,
      ...settingsOverride,
    });
  }
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HT-06 Trang chính sách, cookie và analytics gating', () => {
  beforeEach(() => {
    clearCookieConsent();
  });

  afterEach(() => {
    cleanup();
    clearCookieConsent();
    vi.restoreAllMocks();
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
      const { container, unmount } = renderWithQuery(item.el, item.route);
      expect(screen.getByRole('heading', { level: 1, name: item.heading })).toBeVisible();
      expect(container.textContent).not.toMatch(/đổi hàng|đổi\/trả|đổi trả/i);
      unmount();
    }
  });

  it('đọc động tên cửa hàng, hotline và ngưỡng miễn phí giao hàng từ usePublicShopSettings', () => {
    const liveSettings = {
      shopName: 'FREYA Flagship',
      hotline: '1900 9999',
      freeShipThreshold: '600000',
      memberFreeShipThreshold: '300000',
    };

    const contact = renderWithQuery(<ContactPage />, '/lien-he', liveSettings);
    expect(screen.getByText(/FREYA Flagship/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1900 9999' })).toHaveAttribute('href', 'tel:19009999');
    contact.unmount();

    const shipping = renderWithQuery(<ShippingPolicyPage />, '/chinh-sach/giao-hang', liveSettings);
    expect(screen.getByText(/600\.000/)).toBeInTheDocument();
    expect(screen.getByText(/300\.000/)).toBeInTheDocument();
    shipping.unmount();

    const faq = renderWithQuery(<FaqPage />, '/hoi-dap', liveSettings);
    fireEvent.click(
      screen.getByRole('button', { name: /Đơn hàng bao nhiêu thì được miễn phí giao hàng/ }),
    );
    expect(screen.getByText(/600\.000/)).toBeInTheDocument();
    expect(screen.getByText(/300\.000/)).toBeInTheDocument();
    faq.unmount();

    const returns = renderWithQuery(<ReturnPolicyPage />, '/chinh-sach/tra-hang', liveSettings);
    expect(screen.getAllByText(/FREYA Flagship/).length).toBeGreaterThan(0);
    returns.unmount();

    const terms = renderWithQuery(<TermsPage />, '/chinh-sach/dieu-khoan', liveSettings);
    expect(screen.getByText(/FREYA Flagship/)).toBeInTheDocument();
    terms.unmount();
  });

  it('không lặp dấu chấm ở TermsPage khi tên shop kết thúc bằng dấu chấm và diễn đạt tự nhiên khi ngưỡng freeship bằng 0', () => {
    const terms = renderWithQuery(<TermsPage />, '/chinh-sach/dieu-khoan', {
      shopName: 'F.R.E.Y.A.',
    });
    expect(terms.container.textContent).not.toContain('F.R.E.Y.A..');
    terms.unmount();

    const memberZero = renderWithQuery(<ShippingPolicyPage />, '/chinh-sach/giao-hang', {
      freeShipThreshold: '500000',
      memberFreeShipThreshold: '0',
    });
    expect(screen.getByText(/thành viên đăng nhập được miễn phí mọi đơn/i)).toBeInTheDocument();
    expect(memberZero.container.textContent).not.toContain('từ 0 ₫');
    memberZero.unmount();

    const allFreeShipping = renderWithQuery(<ShippingPolicyPage />, '/chinh-sach/giao-hang', {
      freeShipThreshold: '0',
      memberFreeShipThreshold: '0',
    });
    expect(screen.getByText(/Miễn phí vận chuyển cho mọi đơn hàng/i)).toBeInTheDocument();
    expect(allFreeShipping.container.textContent).not.toContain('Với đơn dưới mức trên');
    expect(allFreeShipping.container.textContent).not.toContain('từ 0 ₫');
    allFreeShipping.unmount();

    const allFreeFaq = renderWithQuery(<FaqPage />, '/hoi-dap', {
      freeShipThreshold: '0',
      memberFreeShipThreshold: '0',
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Đơn hàng bao nhiêu thì được miễn phí giao hàng/ }),
    );
    expect(screen.getByText(/hiện miễn phí vận chuyển cho mọi đơn hàng/i)).toBeInTheDocument();
    allFreeFaq.unmount();
  });
});
