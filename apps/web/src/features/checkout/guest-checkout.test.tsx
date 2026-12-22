import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement, useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { guestOrderToken, guestScope, rememberGuestOrder } from './guest-orders.js';
import { GuestCheckoutPage } from './GuestCheckoutPage.js';
import { OrderLookupPage } from './OrderLookupPage.js';
import { GuestOrderPage } from './OrderPage.js';
import type { OrderView, Quote } from './types.js';

const { apiPost, apiRequest, applied, removePromotion, welcome } = vi.hoisted(() => ({
  apiPost: vi.fn(),
  apiRequest: vi.fn(),
  applied: { current: null as null | { kind: 'VOUCHER' | 'PROMOTION'; id: string; code?: string } },
  removePromotion: vi.fn(),
  welcome: { current: null as null | { discountType: 'FIXED_AMOUNT'; discountValue: string } },
}));
vi.mock('@/core', async (original) => ({
  ...(await original<typeof import('@/core')>()),
  apiPost,
  apiRequest,
}));
vi.mock('@/features/account', () => ({
  useAuth: () => ({ user: null, isLoading: false, isAuthenticated: false }),
  MemberBenefits: () => createElement('p', { 'data-testid': 'member-benefits' }, 'benefits'),
  SaveOrderSignup: ({ submitLabel, defaultEmail }: { submitLabel: string; defaultEmail: string }) =>
    createElement('button', { type: 'submit', 'data-email': defaultEmail }, submitLabel),
  AddressForm: ({ onSave }: { onSave: (data: unknown) => Promise<void> }) =>
    createElement(
      'button',
      {
        type: 'button',
        onClick: () =>
          void onSave({
            recipientName: 'Khách',
            phone: '0901234567',
            administrativeAreaId: 'area-1',
            detailAddress: '12 Đường Thử',
            postalCode: null,
            isDefault: false,
          }),
      },
      'Dùng địa chỉ này',
    ),
}));
// Hook gia co state that: removePromotion() xoa uu dai va ve lai trang, dung nhu hook that
// (useAppliedPromotion.ts goi setRawApplied(null)). Gia chi ghi nhan loi goi thi khong bat duoc
// thong bao bien mat sau luot ve dau.
vi.mock('@/features/promotions', () => ({
  useAppliedPromotion: () => {
    const [value, setValue] = useState(applied.current);
    return {
      applied: value,
      removePromotion: () => {
        removePromotion();
        applied.current = null;
        setValue(null);
      },
    };
  },
  useWelcomeOffer: () => welcome.current,
  welcomeOfferAmount: (offer: { discountValue: string }) =>
    `${Number(offer.discountValue).toLocaleString('vi-VN')} ₫`,
}));
vi.mock('@/features/settings', () => ({
  usePublicShopSettings: () => ({
    freeShipThreshold: '500000.00',
    memberFreeShipThreshold: '350000.00',
  }),
}));
vi.mock('@/features/returns', () => ({
  RefundOptions: () => createElement('p', null, 'refund-options'),
  ReturnOrderPrompt: () => createElement('p', null, 'return-prompt'),
}));
vi.mock('@/features/reviews', () => ({
  ReviewOrderPrompt: () => createElement('p', null, 'review-prompt'),
}));

const quote = {
  fingerprint: 'f'.repeat(64),
  address: { commune: 'Phường thử', province: 'Tỉnh thử' },
  items: [
    {
      variantId: 'v1',
      name: 'Áo thử',
      variantLabel: 'M',
      price: '200000.00',
      quantity: 1,
      subtotal: '200000.00',
    },
  ],
  subtotalAmount: '200000.00',
  discountAmount: '0.00',
  shippingFeeAmount: '30000.00',
  totalAmount: '230000.00',
  gateways: [{ code: 'COD', label: 'COD', configured: true }],
  paymentConfigured: true,
  holdMinutes: 15,
} as unknown as Quote;

const order = (status = 'PENDING_CONFIRMATION') =>
  ({
    id: 'o1',
    orderCode: 'FR261221ABCDEFGH',
    status,
    createdAt: '2026-12-21T03:00:00.000Z',
    paymentDueAt: null,
    address: { recipientName: 'Khách', phone: '0901234567', detailAddress: '12 Đường Thử' },
    subtotalAmount: '200000.00',
    discountAmount: '0.00',
    shippingFeeAmount: '30000.00',
    totalAmount: '230000.00',
    items: [],
    payments: [{ id: 'p1', gateway: 'COD', reference: null, status: 'PENDING', expiresAt: null }],
    refundedAmount: '0.00',
    refundPending: false,
    canCancel: true,
    history: [],
    shipment: null,
  }) as unknown as OrderView;

function show(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/thanh-toan" element={<GuestCheckoutPage />} />
          <Route path="/tra-cuu-don" element={<OrderLookupPage />} />
          <Route path="/don-hang/:id" element={<GuestOrderPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  apiPost.mockReset();
  apiRequest.mockReset();
  removePromotion.mockReset();
  applied.current = null;
  welcome.current = null;
  sessionStorage.clear();
  localStorage.setItem('guestToken', 'guest-cart-1');
});

describe('ADR-236 thanh toán không cần tài khoản', () => {
  it('UC-07.1/AC23 báo mua không cần tài khoản; ô đồng ý dữ liệu và khuyến mãi không tick sẵn', async () => {
    apiPost.mockImplementation(async (path: string) =>
      path === '/checkout/guest/preview' ? quote : { ...order(), accessToken: 't'.repeat(43) },
    );
    show('/thanh-toan');
    expect(screen.getByTestId('guest-checkout-banner')).toHaveTextContent(
      'mua không cần tài khoản',
    );
    const email = screen.getByLabelText('Email nhận xác nhận đơn');
    fireEvent.change(email, { target: { value: ' Khach@Example.COM ' } });
    fireEvent.blur(email);
    fireEvent.click(screen.getByRole('button', { name: 'Dùng địa chỉ này' }));

    const submit = await screen.findByRole('button', { name: 'Xác nhận đặt hàng (COD)' });
    expect(apiPost).toHaveBeenCalledWith(
      '/checkout/guest/preview',
      expect.objectContaining({ email: 'khach@example.com' }),
      { 'x-guest-token': 'guest-cart-1' },
    );
    const consent = screen.getByRole('checkbox', { name: /Tôi đồng ý/ });
    const marketing = screen.getByRole('checkbox', { name: /Nhận email/ });
    expect(consent).not.toBeChecked();
    expect(marketing).not.toBeChecked();
    expect(submit).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Chính sách bảo mật' })).toHaveAttribute(
      'href',
      '/chinh-sach/bao-mat',
    );

    fireEvent.click(consent);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith(
        '/checkout/guest/orders',
        expect.objectContaining({ dataConsent: true, marketingOptIn: false, gateway: 'COD' }),
        { 'x-guest-token': 'guest-cart-1' },
      ),
    );
    await waitFor(() => expect(guestOrderToken('o1')).toBe('t'.repeat(43)));
  });

  it('UC-07.1/AC23 mã giảm giá là quyền lợi thành viên: gỡ khỏi đơn khách, lời mời đăng nhập còn nguyên sau khi mã đã gỡ', async () => {
    applied.current = { kind: 'VOUCHER', id: 'v1', code: 'GIAM10' };
    show('/thanh-toan');
    await waitFor(() => expect(removePromotion).toHaveBeenCalled());
    // Ma da go that (hook ve lai voi applied = null): thong bao phai con de khach doc.
    await waitFor(() => expect(applied.current).toBeNull());
    expect(screen.getByText(/Mã giảm giá dành cho thành viên/)).toBeInTheDocument();
    expect(removePromotion).toHaveBeenCalledTimes(1);
  });

  it('UC-07.1/AC23 storage đầy hoặc bị chặn: nhớ mã đơn không ném để đơn vừa tạo vẫn chuyển trang được', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('đầy', 'QuotaExceededError');
    });
    try {
      expect(() => rememberGuestOrder('o1', 'T'.repeat(43))).not.toThrow();
    } finally {
      setItem.mockRestore();
    }
    expect(guestOrderToken('o1')).toBeNull();

    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('chặn', 'SecurityError');
    });
    try {
      expect(guestScope()).toBe('guest:');
    } finally {
      getItem.mockRestore();
    }
  });

  it('UC-07.3/AC13 tra cứu: mã đơn + email -> mã xác minh -> mở đơn, mã truy cập giữ trong sessionStorage', async () => {
    apiPost.mockImplementation(async (path: string) =>
      path === '/order-lookup/request'
        ? { message: 'Nếu mã đơn và email khớp…' }
        : { orderId: 'o1', accessToken: 'L'.repeat(43), expiresAt: '2999-01-01T00:00:00.000Z' },
    );
    apiRequest.mockResolvedValue(order());
    show('/tra-cuu-don?don=FR261221ABCDEFGH');
    expect(screen.getByLabelText('Mã đơn')).toHaveValue('FR261221ABCDEFGH');
    fireEvent.change(screen.getByLabelText('Email đặt hàng'), {
      target: { value: 'khach@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi mã xác minh' }));
    fireEvent.change(await screen.findByLabelText('Mã xác minh'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xem đơn' }));

    expect(await screen.findByText('Kết quả đặt hàng')).toBeInTheDocument();
    expect(apiPost).toHaveBeenCalledWith('/order-lookup/verify', {
      orderCode: 'FR261221ABCDEFGH',
      email: 'khach@example.com',
      code: '123456',
    });
    expect(guestOrderToken('o1')).toBe('L'.repeat(43));
    expect(apiRequest).toHaveBeenCalledWith(
      '/guest-orders/o1',
      expect.objectContaining({ headers: { 'x-order-token': 'L'.repeat(43) } }),
    );
  });

  it('UC-07.3/AC12 trang đơn khách: không có mã trong thẻ thì mời tra cứu, không gọi API', () => {
    show('/don-hang/o1');
    expect(screen.getByText('Không mở được đơn này trên trình duyệt này')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tra cứu đơn hàng' })).toHaveAttribute(
      'href',
      '/tra-cuu-don',
    );
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('UC-07.3/AC14 đơn khách đã giao: không có đánh giá/đổi trả, mời lưu đơn vào tài khoản', async () => {
    rememberGuestOrder('o1', 'T'.repeat(43));
    apiRequest.mockResolvedValue(order('DELIVERED'));
    show('/don-hang/o1');
    expect(await screen.findByTestId('guest-save-order')).toBeInTheDocument();
    expect(screen.queryByText('review-prompt')).not.toBeInTheDocument();
    expect(screen.queryByText('return-prompt')).not.toBeInTheDocument();
  });

  it('UC-07.3/AC15 trang cảm ơn: đơn đủ ngưỡng thành viên thì tiêu đề nêu phí giao lẽ ra được miễn', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    rememberGuestOrder('o1', 'T'.repeat(43), null, 'khach@fixture.test');
    apiRequest.mockResolvedValue({ ...order(), subtotalAmount: '400000.00' });
    show('/don-hang/o1');
    expect(
      await screen.findByRole('heading', { level: 2, name: /Là thành viên/ }),
    ).toHaveTextContent('Là thành viên, đơn này đã được miễn 30.000 ₫ phí giao');
    expect(screen.getByTestId('member-benefits')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu đơn vào tài khoản' })).toHaveAttribute(
      'data-email',
      'khach@fixture.test',
    );
    vi.unstubAllGlobals();
  });

  it('UC-07.3/AC15 đơn dưới ngưỡng: mời mã chào mừng cho đơn sau; "Để sau" ẩn khối trong thẻ này', async () => {
    welcome.current = { discountType: 'FIXED_AMOUNT', discountValue: '50000.00' };
    rememberGuestOrder('o1', 'T'.repeat(43));
    apiRequest.mockResolvedValue(order());
    show('/don-hang/o1');
    expect(
      await screen.findByRole('heading', { level: 2, name: /Tạo tài khoản/ }),
    ).toHaveTextContent('Tạo tài khoản, nhận ngay mã 50.000 ₫ cho đơn sau');
    expect(screen.getByRole('button', { name: 'Lưu đơn và nhận 50.000 ₫' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(screen.queryByTestId('guest-save-order')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('freya:guest-order:dismissed:o1')).toBe('1');
  });
});
