import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement, useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/core';

import { CheckoutEntry, OrderEntry } from './CheckoutEntry.js';
import {
  dismissGuestSave,
  guestOrderToken,
  guestSaveDismissed,
  guestScope,
  rememberGuestOrder,
} from './guest-orders.js';
import { GuestCheckoutPage } from './GuestCheckoutPage.js';
import { OrderLookupPage } from './OrderLookupPage.js';
import { GuestOrderPage } from './OrderPage.js';
import type { OrderView, Quote } from './types.js';

const { apiPost, apiRequest, applied, member, removePromotion, welcome } = vi.hoisted(() => ({
  /** Phien dang nhap; null la khach vang lai. */
  member: { current: null as null | ReturnType<typeof vi.fn> },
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
  useAuth: () =>
    member.current
      ? {
          user: { id: 'u1' },
          isLoading: false,
          isAuthenticated: true,
          authenticatedRequest: member.current,
        }
      : { user: null, isLoading: false, isAuthenticated: false },
  MemberBenefits: () => createElement('p', { 'data-testid': 'member-benefits' }, 'benefits'),
  SaveOrderSignup: ({ submitLabel, defaultEmail }: { submitLabel: string; defaultEmail: string }) =>
    createElement('button', { type: 'submit', 'data-email': defaultEmail }, submitLabel),
  // Bieu mau gia: hien gia tri dau va ly do tu choi nhan duoc, de bai kiem thay form co mat du lieu khong.
  AddressForm: ({
    onSave,
    draft,
    rejection,
  }: {
    onSave: (data: unknown, draft: unknown) => Promise<void>;
    draft?: { recipientName: string; provinceId: string };
    rejection?: unknown;
  }) => {
    const input = {
      recipientName: 'Khách',
      phone: '0901234567',
      administrativeAreaId: 'area-1',
      detailAddress: '12 Đường Thử',
      postalCode: null,
    };
    return createElement(
      'div',
      null,
      createElement('p', { 'data-testid': 'form-draft' }, JSON.stringify(draft ?? null)),
      rejection instanceof Error
        ? createElement('p', { 'data-testid': 'form-rejection' }, rejection.message)
        : null,
      createElement(
        'button',
        {
          type: 'button',
          onClick: () =>
            void onSave({ ...input, isDefault: false }, { ...input, provinceId: 'province-1' }),
        },
        'Dùng địa chỉ này',
      ),
    );
  },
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
          <Route path="/vao/thanh-toan" element={<CheckoutEntry />} />
          <Route path="/vao/don-hang/:id" element={<OrderEntry />} />
          <Route path="/vao/ket-qua" element={<OrderEntry />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const apiError = (statusCode: number, code: string, message = code) =>
  new ApiError({ statusCode, code, message, path: '/', timestamp: '' });

/** Nhap email va dia chi: du de goi bao gia. */
function fillGuest() {
  const email = screen.getByLabelText('Email nhận xác nhận đơn');
  fireEvent.change(email, { target: { value: 'khach@example.com' } });
  fireEvent.blur(email);
  fireEvent.click(screen.getByRole('button', { name: 'Dùng địa chỉ này' }));
}

beforeEach(() => {
  member.current = null;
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

  it('UC-07.1/AC23 storage bị chặn: trang thanh toán khách và khối lưu đơn vẫn vẽ được, "Để sau" không ném', () => {
    const blocked = () => {
      throw new DOMException('chặn', 'SecurityError');
    };
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    try {
      expect(guestSaveDismissed('o1')).toBe(false);
      expect(() => dismissGuestSave('o1')).not.toThrow();
      show('/thanh-toan');
      expect(screen.getByRole('heading', { name: 'Xác nhận đơn hàng' })).toBeInTheDocument();
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });

  it('UC-07.1/AC23 mở thẳng trang thanh toán khi chưa có giỏ: báo chưa chọn sản phẩm, dẫn về giỏ', () => {
    localStorage.removeItem('guestToken');
    show('/thanh-toan');
    expect(screen.getByText('Chưa chọn sản phẩm để thanh toán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về giỏ hàng chọn mua' })).toHaveAttribute(
      'href',
      '/gio-hang',
    );
  });

  it('UC-07.1/AC6 còn đơn chờ thanh toán: nói rõ đơn nào đang giữ nút đặt và dẫn tới đơn đó', async () => {
    apiPost.mockResolvedValue({
      ...quote,
      pendingOrder: { id: 'o9', orderCode: 'FR261221PENDING9' },
    });
    // Con ma truy cap trong the: mo thang trang don.
    rememberGuestOrder('o9', 'P'.repeat(43));
    show('/thanh-toan');
    fillGuest();
    expect(await screen.findByText(/Bạn còn đơn FR261221PENDING9/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'tiếp tục hoặc hủy đơn đó' })).toHaveAttribute(
      'href',
      '/don-hang/o9',
    );
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đồng ý/ }));
    expect(screen.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' })).toBeDisabled();
  });

  it('UC-07.1/AC6 đơn chờ mở ở thẻ khác: dẫn sang tra cứu, điền sẵn mã đơn', async () => {
    apiPost.mockResolvedValue({
      ...quote,
      pendingOrder: { id: 'o9', orderCode: 'FR261221PENDING9' },
    });
    show('/thanh-toan');
    fillGuest();
    expect(await screen.findByRole('link', { name: 'tiếp tục hoặc hủy đơn đó' })).toHaveAttribute(
      'href',
      '/tra-cuu-don?don=FR261221PENDING9',
    );
  });

  it('UC-07.1/AC24 mất phản hồi khi đặt: nút gửi lại còn bấm được, dùng đúng khoá cũ để nhận lại đơn', async () => {
    const vnpay = {
      ...quote,
      gateways: [{ code: 'VNPAY', label: 'VNPAY', configured: true }],
    } as unknown as Quote;
    let created = false;
    const keys: string[] = [];
    apiPost.mockImplementation(async (path: string, body: { idempotencyKey: string }) => {
      if (path === '/checkout/guest/preview')
        return created
          ? { ...vnpay, pendingOrder: { id: 'o1', orderCode: 'FR261221ABCDEFGH' } }
          : vnpay;
      keys.push(body.idempotencyKey);
      if (!created) {
        created = true; // may chu da tao don nhung phan hoi rot giua duong
        throw new TypeError('Failed to fetch');
      }
      return { ...order(), accessToken: 't'.repeat(43) };
    });
    apiRequest.mockResolvedValue(order());
    show('/thanh-toan');
    fillGuest();
    const submit = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đồng ý/ }));
    fireEvent.click(submit);
    const again = await screen.findByRole('button', { name: 'Gửi lại để mở đơn vừa đặt' });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    await waitFor(() => expect(guestOrderToken('o1')).toBe('t'.repeat(43)));
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('UC-07.1/AC22 đơn vị vận chuyển từ chối địa chỉ: không dẫn về giỏ; sửa thì form còn nguyên dữ liệu kèm lý do', async () => {
    const message = 'Đơn vị vận chuyển không nhận số điện thoại này.';
    apiPost.mockRejectedValue(apiError(422, 'ADDRESS_PHONE_REJECTED', message));
    show('/thanh-toan');
    fillGuest();
    expect(await screen.findByTestId('address-rejected')).toHaveTextContent(message);
    expect(screen.queryByRole('link', { name: 'Về giỏ hàng để kiểm tra' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sửa địa chỉ' }));
    expect(JSON.parse(screen.getByTestId('form-draft').textContent!)).toMatchObject({
      recipientName: 'Khách',
      phone: '0901234567',
      provinceId: 'province-1',
      administrativeAreaId: 'area-1',
      detailAddress: '12 Đường Thử',
    });
    expect(screen.getByTestId('form-rejection')).toHaveTextContent(message);

    // Sua xong thi bao gia lai; khong gui tinh (provinceId) vi may chu tu choi truong la.
    apiPost.mockReset();
    apiPost.mockResolvedValue(quote);
    fireEvent.click(screen.getByRole('button', { name: 'Dùng địa chỉ này' }));
    expect(
      await screen.findByRole('button', { name: 'Xác nhận đặt hàng (COD)' }),
    ).toBeInTheDocument();
    expect(apiPost.mock.calls[0]![1].address).not.toHaveProperty('provinceId');
    expect(screen.queryByTestId('address-rejected')).not.toBeInTheDocument();
  });

  it('UC-07.3/AC13 đang đăng nhập: đơn khách của email khác vẫn mở được bằng mã vừa tra cứu', async () => {
    member.current = vi.fn().mockRejectedValue(apiError(404, 'NOT_FOUND'));
    rememberGuestOrder('o1', 'L'.repeat(43), '2999-01-01T00:00:00.000Z', 'khac@example.com');
    apiRequest.mockResolvedValue(order());
    show('/vao/don-hang/o1');
    expect(await screen.findByText(/FR261221ABCDEFGH/)).toBeInTheDocument();
    expect(member.current).toHaveBeenCalledWith('/orders/o1');
    expect(apiRequest).toHaveBeenCalledWith(
      '/guest-orders/o1',
      expect.objectContaining({ headers: { 'x-order-token': 'L'.repeat(43) } }),
    );
    // Da co tai khoan: khong moi tao tai khoan de luu don.
    expect(screen.queryByTestId('guest-save-order')).not.toBeInTheDocument();
  });

  it('UC-07.3/AC14 đơn đã lưu vào tài khoản: mở bằng tài khoản dù thẻ còn mã khách cũ', async () => {
    member.current = vi.fn().mockResolvedValue(order());
    rememberGuestOrder('o1', 'T'.repeat(43));
    show('/vao/don-hang/o1');
    expect(await screen.findByText(/FR261221ABCDEFGH/)).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalled();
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

  it('đơn khách đã giao: chỉ rõ cách trả hàng, còn nguyên sau khi bấm "Để sau"', async () => {
    rememberGuestOrder('o1', 'T'.repeat(43));
    dismissGuestSave('o1');
    apiRequest.mockResolvedValue(order('DELIVERED'));
    show('/don-hang/o1');
    expect(await screen.findByText('Muốn trả hàng?')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đơn hàng của tôi' })).toHaveAttribute(
      'href',
      '/tai-khoan/don-hang',
    );
    expect(screen.queryByTestId('guest-save-order')).not.toBeInTheDocument();
  });

  it('đổi cách thanh toán: hủy đơn chưa trả, trang thanh toán điền sẵn email và địa chỉ cũ', async () => {
    const proto = HTMLDialogElement.prototype;
    proto.showModal ??= function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close ??= function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    rememberGuestOrder('o1', 'T'.repeat(43), null, 'khach@example.com');
    const unpaid = (status: string) => ({
      ...order(status),
      checkoutFingerprint: quote.fingerprint,
      paymentDueAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      address: { ...order().address, administrativeAreaId: 'area-1' },
      payments: [
        { id: 'p1', gateway: 'VNPAY', reference: 'R1', status: 'PENDING', checkoutUrl: null },
      ],
    });
    apiRequest.mockImplementation(async (path: string) =>
      unpaid(path.endsWith('/cancel') ? 'CANCELLED' : 'PENDING_PAYMENT'),
    );
    apiPost.mockResolvedValue(quote);
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi cách thanh toán' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đơn và chọn lại' }));

    expect(await screen.findByTestId('guest-address')).toHaveTextContent('12 Đường Thử');
    expect(screen.getByLabelText('Email nhận xác nhận đơn')).toHaveValue('khach@example.com');
    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith(
        '/checkout/guest/preview',
        {
          email: 'khach@example.com',
          address: {
            recipientName: 'Khách',
            phone: '0901234567',
            detailAddress: '12 Đường Thử',
            administrativeAreaId: 'area-1',
          },
        },
        { 'x-guest-token': 'guest-cart-1' },
      ),
    );
    // Dong y xu ly du lieu la cua tung don: khong tick san ho khach.
    expect(screen.getByRole('checkbox', { name: /Tôi đồng ý/ })).not.toBeChecked();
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

  it('xem trước đơn khách lỗi ưu đãi (DISCOUNT_INVALID): xóa báo giá cũ, khóa nút đặt và hiện nút bỏ ưu đãi', async () => {
    applied.current = { kind: 'PROMOTION', id: 'p-expired' };
    apiPost.mockRejectedValueOnce(
      new ApiError({
        statusCode: 400,
        code: 'DISCOUNT_INVALID',
        message: 'Chương trình khuyến mãi đã hết hạn',
        path: '/api/checkout/guest/preview',
        timestamp: '2026-12-26T00:00:00.000Z',
      }),
    );

    show('/thanh-toan');
    fillGuest();

    expect(await screen.findByText('Chương trình khuyến mãi đã hết hạn')).toBeInTheDocument();
    const dropBtn = screen.getByRole('button', { name: 'Bỏ ưu đãi và tính lại' });
    expect(dropBtn).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đồng ý/ }));
    expect(screen.getByRole('button', { name: /Xác nhận/ })).toBeDisabled();

    apiPost.mockResolvedValue(quote);
    fireEvent.click(dropBtn);
    await waitFor(() => expect(removePromotion).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Áo thử')).toBeInTheDocument();
  });

  it('xem trước đơn khách lỗi tạm thời: hiện nút Tính lại đơn và khóa đặt hàng tới khi báo giá hợp lệ', async () => {
    apiPost.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(quote);

    show('/thanh-toan');
    fillGuest();

    const retryBtn = await screen.findByRole('button', { name: 'Tính lại đơn' });
    fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đồng ý/ }));
    expect(screen.getByRole('button', { name: /Xác nhận/ })).toBeDisabled();

    fireEvent.click(retryBtn);
    expect(await screen.findByText('Áo thử')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' })).toBeEnabled();
  });
});
