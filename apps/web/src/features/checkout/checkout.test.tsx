import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, formatDateTime } from '@/core';
import { cartKeys } from '@/features/cart';

import { CheckoutPage } from './CheckoutPage.js';
import { OrderPage, OrdersPage } from './OrderPage.js';
import { checkoutKey, type OrderView, type Quote } from './types.js';

const { request, addresses, createAddress, updateAddress, AddressFormStub, authState } = vi.hoisted(
  () => ({
    authState: { isMergingCart: false },
    request: vi.fn(),
    addresses: vi.fn(),
    createAddress: vi.fn(),
    updateAddress: vi.fn(),
    AddressFormStub: ({
      onSave,
      rejection,
    }: {
      onSave: (data: unknown) => Promise<void>;
      rejection?: unknown;
    }) =>
      createElement(
        'div',
        null,
        rejection instanceof Error
          ? createElement('p', { 'data-testid': 'form-rejection' }, rejection.message)
          : null,
        createElement('button', { type: 'button', onClick: () => void onSave({}) }, 'Lưu địa chỉ'),
      ),
  }),
);
vi.mock('@/features/account', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    isLoading: false,
    isMergingCart: authState.isMergingCart,
    authenticatedRequest: request,
    getSessionEpoch: () => 1,
  }),
  useOptionalAuth: () => ({
    user: { id: 'u1' },
    isLoading: false,
    authenticatedRequest: request,
    getSessionEpoch: () => 1,
  }),
  listAddresses: addresses,
  addressKeys: { list: (id: string) => ['addresses', id] },
  createAddress,
  updateAddress,
  AddressForm: AddressFormStub,
}));
/** jsdom chua co HTMLDialogElement.showModal: stub toi thieu cho ConfirmDialog cua trang don. */
beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & { showModal(): void };
  if (typeof proto.showModal === 'function') return;
  proto.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
});
const quote: Quote = {
  fingerprint: 'a'.repeat(64),
  address: {
    id: 'a1',
    recipientName: 'Bảo',
    phone: '0901234567',
    detailAddress: '123 đường thử',
    commune: 'Phường thử',
    province: 'Tỉnh thử',
  },
  items: [
    { variantId: 'v1', name: 'Áo thử', variantLabel: 'Đen / M', price: '200000', quantity: 1 },
  ],
  subtotalAmount: '200000.00',
  discountAmount: '0.00',
  appliedDiscount: null,
  shippingFeeAmount: '30000.00',
  totalAmount: '230000.00',
  paymentConfigured: true,
  holdMinutes: 15,
};
function order(status = 'PENDING_PAYMENT'): OrderView {
  return {
    id: 'o1',
    checkoutFingerprint: quote.fingerprint,
    orderCode: 'FRTEST',
    status,
    paymentDueAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    address: quote.address,
    subtotalAmount: quote.subtotalAmount,
    discountAmount: '0.00',
    shippingFeeAmount: '30000.00',
    totalAmount: quote.totalAmount,
    items: [],
    payments: [{ id: 'p1', reference: 'REF1', status: 'PENDING', checkoutUrl: null }],
  };
}
/** Mot trang danh sach don nhu GET /api/orders tra ve (UC-07.3/AC10). */
function pageOf(items: OrderView[], page = 1, total = items.length) {
  return { items, total, page, pageSize: 10, totalPages: Math.max(1, Math.ceil(total / 10)) };
}
const gatewayNote = 'Trạng thái đơn được cập nhật tự động từ cổng thanh toán.';
function CartDestination() {
  const location = useLocation();
  const notice = (location.state as { reorderNotice?: string } | null)?.reorderNotice;
  return <div data-testid="cart-destination">{notice ?? 'Giỏ hàng'}</div>;
}
function show(path = '/thanh-toan', seed?: (client: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  seed?.(client);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/thanh-toan" element={<CheckoutPage />} />
          <Route path="/thanh-toan/ket-qua" element={<OrderPage />} />
          <Route path="/don-hang/:id" element={<OrderPage />} />
          <Route path="/tai-khoan/don-hang" element={<OrdersPage />} />
          <Route path="/gio-hang" element={<CartDestination />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}
beforeEach(() => {
  authState.isMergingCart = false;
  request.mockReset();
  addresses.mockReset();
  sessionStorage.clear();
  addresses.mockResolvedValue([
    {
      id: 'a1',
      recipientName: 'Bảo',
      phone: '0901234567',
      detailAddress: '123 đường thử',
      isDefault: true,
      administrativeArea: { name: 'Phường thử', province: { name: 'Tỉnh thử' } },
    },
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('PH-11 checkout UI', () => {
  it('UC-07.1/AC14 chưa có địa chỉ thì mở sẵn form thêm ngay; lưu xong tự chọn địa chỉ mới', async () => {
    addresses.mockResolvedValue([]);
    createAddress.mockResolvedValue({ id: 'a9' });
    request.mockResolvedValue(quote);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu địa chỉ' }));
    expect(await screen.findByRole('radio', { name: 'VNPAY' })).toBeChecked();
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/checkout/preview', {
        method: 'POST',
        body: { addressId: 'a9' },
      }),
    );
    expect(createAddress).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Lưu địa chỉ' })).not.toBeInTheDocument();
    expect(screen.getByText('Đã thêm địa chỉ giao hàng.')).toBeInTheDocument();
  });
  it('UC-05.5/AC6 ADR-237 vừa đăng nhập còn đang gộp giỏ thì chưa gọi preview; gộp xong mới báo giá', async () => {
    authState.isMergingCart = true;
    request.mockResolvedValue(quote);
    const client = show();
    await waitFor(() => expect(addresses).toHaveBeenCalled());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(request).not.toHaveBeenCalledWith('/checkout/preview', expect.anything());
    authState.isMergingCart = false;
    // That ra AuthProvider tat co lam trang ve lai; o day ep ve lai bang so dia chi doi (them mot dia
    // chi phu, mac dinh van la a1) vi du lieu giong het thi React Query giu nguyen tham chieu.
    const [main] = await addresses.mock.results[0]!.value;
    addresses.mockResolvedValue([main, { ...main, id: 'a2', isDefault: false }]);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['addresses', 'u1'] });
    });
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/checkout/preview', {
        method: 'POST',
        body: { addressId: 'a1' },
      }),
    );
  });
  it('UC-08.1/AC2 chỉ hiện VNPAY khi MoMo chưa được cấu hình', async () => {
    request.mockResolvedValue({
      ...quote,
      gateways: [
        { code: 'VNPAY', label: 'VNPAY', configured: true },
        { code: 'MOMO', label: 'MoMo', configured: false },
      ],
    });
    show();
    expect(await screen.findByRole('radio', { name: 'VNPAY' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /MoMo/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
  });
  it('hiện cả MoMo ví và MoMo thẻ khi hai biến thể được cấu hình', async () => {
    request.mockResolvedValue({
      ...quote,
      gateways: [
        { code: 'VNPAY', label: 'VNPAY', configured: true },
        { code: 'MOMO', label: 'MoMo', configured: true },
        { code: 'MOMO_ATM', label: 'MoMo — thẻ ATM/thẻ quốc tế', configured: true },
      ],
    });
    show();
    expect(await screen.findByRole('radio', { name: /MoMo — thẻ/ })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'MoMo' })).toBeEnabled();
  });
  it('UC-07.1/AC7 chọn COD tạo đơn chờ xử lý, không có link cổng hay đếm ngược', async () => {
    const codOrder = {
      ...order('PENDING_CONFIRMATION'),
      paymentDueAt: null,
      payments: [
        {
          id: 'c1',
          gateway: 'COD',
          reference: 'CODREF1',
          status: 'PENDING',
          checkoutUrl: null,
          expiresAt: null,
        },
      ],
    };
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/orders' || path === '/orders/o1') return codOrder;
      return {
        ...quote,
        gateways: [
          { code: 'VNPAY', label: 'VNPAY', configured: true },
          { code: 'COD', label: 'COD — thanh toán khi nhận hàng', configured: true },
        ],
      };
    });
    show();
    fireEvent.click(await screen.findByRole('radio', { name: /COD/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt hàng (COD)' }));
    expect(
      await screen.findByRole('heading', { name: 'Chờ xử lý · thanh toán khi nhận hàng' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Thu khi nhận hàng')).toBeInTheDocument();
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hủy đơn' })).toBeInTheDocument();
  });
  it('UC-07.1/AC6 còn đơn chờ thì chỉ dẫn tới đơn đó, không cho tạo đơn thứ hai', async () => {
    request.mockResolvedValue({
      ...quote,
      payMinutes: 12,
      pendingOrder: { id: 'o1', orderCode: 'FRCU' },
    });
    show();
    expect(await screen.findByRole('link', { name: 'tiếp tục hoặc hủy đơn đó' })).toHaveAttribute(
      'href',
      '/don-hang/o1',
    );
    expect(screen.getByText(/trong 12\s+phút; hàng được giữ 15 phút/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeDisabled();
  });
  it('UC-07.3/AC4 UC-08.1/AC14 đếm ngược theo hạn giữ hàng', async () => {
    const pending = order();
    pending.payments = [
      {
        id: 'p1',
        reference: 'REF1',
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 12 * 60_000).toISOString(),
        checkoutUrl: 'https://sandbox.vnpayment.vn/pay',
      },
    ];
    request.mockResolvedValue(pending);
    show('/don-hang/o1');
    expect(await screen.findByRole('timer')).toHaveTextContent(/Thời gian giữ hàng còn 1[45]:/);
  });
  it('UC-08.1/AC3 attempt thất bại phải tạo attempt mới, không mở lại URL VNPAY đã thất bại', async () => {
    const failed = order();
    failed.payments = [
      {
        id: 'failed',
        reference: 'OLD',
        status: 'FAILED',
        checkoutUrl: 'https://sandbox.vnpayment.vn/old',
      },
    ];
    const retried = order();
    retried.payments = [
      {
        id: 'new',
        reference: 'NEW',
        status: 'PENDING',
        checkoutUrl: 'https://sandbox.vnpayment.vn/new',
      },
      ...failed.payments,
    ];
    request.mockImplementation(async (path: string) =>
      path.endsWith('/payments') ? retried : failed,
    );
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Thanh toán lại' }));
    expect(await screen.findByRole('link', { name: 'Tiếp tục thanh toán VNPAY' })).toHaveAttribute(
      'href',
      'https://sandbox.vnpayment.vn/new',
    );
    expect(request).toHaveBeenCalledWith(
      '/orders/o1/payments',
      expect.objectContaining({ method: 'POST', body: { idempotencyKey: expect.any(String) } }),
    );
  });
  it('UC-08.1/AC11 chọn MoMo gửi đúng gateway, không dùng lại idempotency key của VNPAY', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/orders') return order();
      return {
        ...quote,
        gateways: [
          { code: 'VNPAY', label: 'VNPAY', configured: true },
          { code: 'MOMO', label: 'MoMo', configured: true },
        ],
      };
    });
    show();
    fireEvent.click(await screen.findByRole('radio', { name: 'MoMo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và sang MoMo' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/checkout/orders',
        expect.objectContaining({ body: expect.objectContaining({ gateway: 'MOMO' }) }),
      ),
    );
    expect(checkoutKey('u1', quote.fingerprint, 'MOMO')).not.toBe(
      checkoutKey('u1', quote.fingerprint, 'VNPAY'),
    );
  });
  it('UC-08.1/AC5 return MoMo resultCode=0 chỉ dùng orderId để tìm đơn, không tự xác nhận tiền', async () => {
    request.mockResolvedValue(order());
    show('/thanh-toan/ket-qua?orderId=MOMOREF&resultCode=0');
    expect(await screen.findByRole('heading', { name: 'Chờ thanh toán' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders/by-payment/MOMOREF');
  });
  it('UC-08.1/AC2 khuyến mãi trống và không cho thanh toán khi chưa cấu hình gateway', async () => {
    request.mockResolvedValue({ ...quote, paymentConfigured: false });
    show();
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Khuyến mãi' })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: 'Khuyến mãi' })).toBeDisabled();
    expect(screen.getByText(/Cổng VNPAY chưa sẵn sàng/)).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/checkout/preview',
      expect.objectContaining({ body: { addressId: 'a1' } }),
    );
  });
  it('UC-07.2/AC3 gửi mã đã chọn ở giỏ lên preview và tạo đơn; số giảm lấy từ máy chủ', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v1',
        code: 'GIAM30K',
        name: 'Mã ưu đãi GIAM30K',
        discountAmount: '99999',
        discountType: 'FIXED_AMOUNT',
      }),
    );
    request.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/checkout/preview'
          ? {
              ...quote,
              discountAmount: '30000.00',
              appliedDiscount: {
                kind: 'VOUCHER',
                id: 'v1',
                code: 'GIAM30K',
                name: 'Mã GIAM30K',
                amount: '30000.00',
              },
            }
          : order(),
      ),
    );
    show();
    expect(await screen.findByRole('textbox', { name: 'Khuyến mãi' })).toHaveValue('GIAM30K');
    expect(screen.getByText('-30.000 ₫')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/checkout/preview', {
      method: 'POST',
      body: { addressId: 'a1', voucherCode: 'GIAM30K' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận và sang VNPAY' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/checkout/orders',
        expect.objectContaining({ body: expect.objectContaining({ voucherCode: 'GIAM30K' }) }),
      ),
    );
  });
  it('UC-07.2/AC3 khuyến mãi tự động gửi promotionId, không kèm voucherCode', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'PROMOTION',
        id: 'p1',
        name: 'Giảm 10% đơn từ 500k',
        discountAmount: '1',
        discountType: 'PERCENTAGE',
      }),
    );
    request.mockResolvedValue(quote);
    show();
    await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    expect(request).toHaveBeenCalledWith('/checkout/preview', {
      method: 'POST',
      body: { addressId: 'a1', promotionId: 'p1' },
    });
  });
  it('UC-07.2/E1 mã không còn dùng được: hiện lý do, bỏ ưu đãi thì preview lại không kèm mã', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v1',
        code: 'HETLUOT',
        name: 'Mã ưu đãi HETLUOT',
        discountAmount: '1',
        discountType: 'FIXED_AMOUNT',
      }),
    );
    request.mockImplementation((_path: string, init: { body: { voucherCode?: string } }) =>
      init.body.voucherCode
        ? Promise.reject(
            new ApiError({
              statusCode: 422,
              code: 'DISCOUNT_INVALID',
              message: 'Mã giảm giá đã hết số lượt sử dụng toàn hệ thống',
              path: '/api/checkout/preview',
              timestamp: '2026-11-09T00:00:00.000Z',
            }),
          )
        : Promise.resolve(quote),
    );
    show();
    expect(await screen.findByText(/đã hết số lượt/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ưu đãi và tính lại' }));
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
    expect(request).toHaveBeenLastCalledWith('/checkout/preview', {
      method: 'POST',
      body: { addressId: 'a1' },
    });
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });

  it('BUG-070: bỏ qua và xóa freya_applied_promotion nếu thuộc tài khoản khác hoặc giỏ khác', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v-other',
        code: 'OTHERUSER',
        name: 'Mã ưu đãi OTHERUSER',
        discountAmount: '30000',
        discountType: 'FIXED_AMOUNT',
        userId: 'someone-else',
        cartId: 'cart-other',
      }),
    );
    request.mockResolvedValue(quote);
    show();
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
    expect(request).toHaveBeenCalledWith('/checkout/preview', {
      method: 'POST',
      body: { addressId: 'a1' },
    });
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });

  it('BUG-070: đọc cache giỏ theo cartScope (userId:epoch) để phát hiện lệch cartId dù cùng userId', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v-same-user-old-cart',
        code: 'STALECART',
        name: 'Mã ưu đãi STALECART',
        discountAmount: '30000',
        discountType: 'FIXED_AMOUNT',
        userId: 'u1',
        cartId: 'cart-old',
      }),
    );
    request.mockResolvedValue(quote);
    show('/thanh-toan', (client) => {
      client.setQueryData(cartKeys.current('u1:1'), {
        cartId: 'cart-new',
        items: [],
        itemCount: 1,
      });
    });
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
    expect(request).toHaveBeenCalledWith('/checkout/preview', {
      method: 'POST',
      body: { addressId: 'a1' },
    });
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });

  it('BUG-033: preview trả INVALID_ORDER_TOTAL khi đang áp ưu đãi thì hiện nút Bỏ ưu đãi và tính lại', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({
        kind: 'VOUCHER',
        id: 'v-zero',
        code: 'FREEALL',
        name: 'Mã ưu đãi FREEALL',
        discountAmount: '250000',
        discountType: 'FIXED_AMOUNT',
        userId: 'u1',
      }),
    );
    request.mockImplementation((_path: string, opts?: { body?: { voucherCode?: string } }) =>
      opts?.body?.voucherCode === 'FREEALL'
        ? Promise.reject(
            new ApiError({
              statusCode: 422,
              code: 'INVALID_ORDER_TOTAL',
              message: 'Tổng thanh toán phải lớn hơn 0 đồng.',
              path: '/api/checkout/preview',
              timestamp: '2026-12-04T00:00:00.000Z',
            }),
          )
        : Promise.resolve(quote),
    );
    show();
    expect(await screen.findByText(/Tổng thanh toán phải lớn hơn 0 đồng/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ ưu đãi và tính lại' }));
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
  });
  it('UC-07.1 ADR-239 đơn vị vận chuyển từ chối địa chỉ: khoá nút đặt, sửa địa chỉ tại chỗ rồi tính lại', async () => {
    let rejectPhone = true;
    request.mockImplementation(() =>
      rejectPhone
        ? Promise.reject(
            new ApiError({
              statusCode: 422,
              code: 'ADDRESS_PHONE_REJECTED',
              message:
                'Đơn vị vận chuyển không nhận số điện thoại này. Nhập số di động 10 số của người nhận.',
              path: '/api/checkout/preview',
              timestamp: '2026-12-21T00:00:00.000Z',
            }),
          )
        : Promise.resolve(quote),
    );
    updateAddress.mockImplementation(async () => {
      rejectPhone = false;
      return { id: 'a1' };
    });
    show();

    const notice = await screen.findByTestId('address-rejected');
    expect(notice).toHaveTextContent('không nhận số điện thoại này');
    expect(screen.queryByRole('button', { name: /Xác nhận và sang/ })).not.toBeInTheDocument();
    // Không lặp thêm khối lỗi chung "Về giỏ hàng để kiểm tra".
    expect(screen.queryByRole('link', { name: 'Về giỏ hàng để kiểm tra' })).not.toBeInTheDocument();

    fireEvent.click(within(notice).getByRole('button', { name: 'Sửa địa chỉ' }));
    // Lỗi đi theo vào form sửa để hiện dưới đúng ô; form thêm (nếu đang mở) đóng lại.
    expect(await screen.findByTestId('form-rejection')).toHaveTextContent(
      'không nhận số điện thoại này',
    );
    expect(screen.getAllByRole('button', { name: 'Lưu địa chỉ' })).toHaveLength(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu địa chỉ' }));
    await waitFor(() => expect(updateAddress).toHaveBeenCalledWith(request, 'a1', {}));
    expect(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' })).toBeEnabled();
    expect(screen.queryByTestId('address-rejected')).not.toBeInTheDocument();
  });

  it('UC-07.1/AC14 chưa có địa chỉ thì mở sẵn form thêm tại chỗ, không gọi preview hay tạo đơn', async () => {
    addresses.mockResolvedValue([]);
    show();
    expect(
      await screen.findByText('Chưa có địa chỉ giao hàng. Thêm địa chỉ để tiếp tục.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu địa chỉ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sổ địa chỉ' })).toHaveAttribute(
      'href',
      '/tai-khoan/dia-chi',
    );
    expect(request).not.toHaveBeenCalled();
  });
  it('UC-07.1/AC3 quote409 tải lại thông tin mới và chờ khách xác nhận lại; không tự submit tiếp', async () => {
    let current = quote;
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/orders') {
        current = { ...quote, fingerprint: 'b'.repeat(64), totalAmount: '250000.00' };
        throw new Error('Giá đã đổi');
      }
      return current;
    });
    show();
    const button = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Giá đã đổi');
    await waitFor(() => expect(button).toBeEnabled());
    expect(request.mock.calls.filter(([path]) => path === '/checkout/orders')).toHaveLength(1);
    expect(
      request.mock.calls.find(([path]) => path === '/checkout/orders')?.[1].body,
    ).toMatchObject({ fingerprint: quote.fingerprint, idempotencyKey: expect.any(String) });
  });
  // Sau lan dat that bai web tai lai preview; may chu that tra mot trong ba ket qua duoi tuy gio.
  const other = {
    variantId: 'v2',
    name: 'Quần thử',
    variantLabel: 'Xanh / L',
    price: '150000',
    quantity: 1,
  };
  const failed = (statusCode: number, code: string, path: string, message: string) =>
    new ApiError({ statusCode, code, message, path, timestamp: '2026-11-22T00:00:00.000Z' });
  it.each([
    ['vẫn hết hàng', () => failed(409, 'OUT_OF_STOCK', '/api/checkout/preview', 'Áo thử hết')],
    [
      'giỏ đã bỏ chọn món duy nhất',
      () => failed(422, 'SELECTION_REQUIRED', '/api/checkout/preview', 'Chọn sản phẩm'),
    ],
    ['giỏ còn món khác', () => ({ ...quote, fingerprint: 'b'.repeat(64), items: [other] })],
  ])(
    'UC-07.1/AC17 món vừa hết, preview tải lại %s: vẫn hiện tên món và link về giỏ; gửi kèm dòng đã xác nhận',
    async (_case, after) => {
      const message =
        'Áo thun (Đen / M) vừa hết hàng do khách khác vừa đặt giữ trước. Bỏ chọn hoặc giảm số lượng trong giỏ rồi đặt lại.';
      const confirmed = { ...quote, items: [...quote.items, other] };
      let attempted = false;
      request.mockImplementation(async (path: string) => {
        if (path === '/checkout/orders') {
          attempted = true;
          throw failed(409, 'OUT_OF_STOCK', '/api/checkout/orders', message);
        }
        if (!attempted) return confirmed;
        const next = after();
        if (next instanceof ApiError) throw next;
        return next;
      });
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Áo thun (Đen / M) vừa hết hàng');
      expect(alert).not.toHaveTextContent('Kiểm tra lại thông tin');
      await waitFor(() =>
        expect(request.mock.calls.filter(([path]) => path === '/checkout/preview').length).toBe(2),
      );
      // Doi preview lan hai settle va render xong roi moi kiem.
      await act(async () => {});
      const link = await screen.findByRole('link', { name: 'Về giỏ hàng' });
      expect(link).toHaveAttribute('href', '/gio-hang');
      expect(link.closest('[role="alert"]')).toHaveTextContent('Áo thun (Đen / M) vừa hết hàng');
      expect(
        request.mock.calls.find(([path]) => path === '/checkout/orders')?.[1].body.items,
      ).toEqual(confirmed.items.map(({ variantId, quantity }) => ({ variantId, quantity })));
    },
  );
  it('UC-08.1/AC5 return URL báo00 vẫn hiện pending nếu database chưa xác nhận', async () => {
    request.mockResolvedValue(order());
    show('/thanh-toan/ket-qua?vnp_TxnRef=REF1&vnp_ResponseCode=00&vnp_TransactionStatus=00');
    expect(await screen.findByRole('heading', { name: 'Chờ thanh toán' })).toBeInTheDocument();
    expect(screen.queryByText('Đã thanh toán · chờ shop xử lý')).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders/by-payment/REF1');
  });
  it('UC-08.1/AC12 return tự đối soát qua backend, kết quả server quyết định dù query trình duyệt báo hủy', async () => {
    request.mockImplementation(async (path: string) =>
      path.endsWith('/reconcile') ? order('CONFIRMED') : order(),
    );
    show('/thanh-toan/ket-qua?vnp_TxnRef=REF1&vnp_ResponseCode=24');
    expect(
      await screen.findByRole('heading', { name: 'Đã thanh toán · chờ shop xử lý' }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders/o1/reconcile', {
      method: 'POST',
    });
    expect(request.mock.calls.filter(([path]) => path.endsWith('/reconcile'))).toHaveLength(1);
  });
  it('UC-08.1/AC12 quay về từ cổng: tự đối soát ngầm, đơn nhảy đã thanh toán, không cần thao tác tay', async () => {
    request.mockImplementation(async (path: string) =>
      path.endsWith('/reconcile') ? order('CONFIRMED') : order(),
    );
    const key = checkoutKey('u1', quote.fingerprint);
    expect(checkoutKey('u1', quote.fingerprint)).toBe(key);
    show('/thanh-toan/ket-qua?vnp_TxnRef=REF1');
    expect(
      await screen.findByRole('heading', { name: 'Đã thanh toán · chờ shop xử lý' }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders/by-payment/REF1');
    expect(request).toHaveBeenCalledWith('/orders/o1/reconcile', {
      method: 'POST',
    });
    expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(sessionStorage.getItem(`freya:checkout:u1:${quote.fingerprint}:VNPAY`)).toBeNull(),
    );
  });
  it('UC-07.3/AC5 tiền đến muộn hiện hướng xử lý, không cho thanh toán lại', async () => {
    request.mockResolvedValue(order('PAYMENT_REVIEW'));
    show('/don-hang/o1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thanh toán lại');
    expect(screen.queryByRole('button', { name: 'Thanh toán lại' })).not.toBeInTheDocument();
  });
  it('UC-07.1/AC6 đơn chờ giữ đơn vị cuối: preview chỉ sang đơn đang chờ, không bảo khách chọn lại giỏ', async () => {
    request.mockRejectedValue(
      new ApiError({
        statusCode: 409,
        code: 'PENDING_ORDER_EXISTS',
        message: 'Bạn còn đơn FR1 đang chờ thanh toán.',
        path: '/api/checkout/preview',
        timestamp: '',
      }),
    );
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn còn đơn FR1');
    expect(screen.getByRole('link', { name: 'Xem đơn đang chờ' })).toHaveAttribute(
      'href',
      '/tai-khoan/don-hang',
    );
  });
  it('UC-07.3/AC1 danh sách đơn: thẻ có mã, nhãn trạng thái ngắn, tổng tiền; rỗng thì mời mua sắm', async () => {
    // ADR-236: trang goi POST /orders/claim mot lan truoc khi doc danh sach.
    request
      .mockResolvedValueOnce({ claimed: 0 })
      .mockResolvedValueOnce(pageOf([order('CONFIRMED')]));
    show('/tai-khoan/don-hang');
    expect(await screen.findByRole('link', { name: 'FRTEST' })).toHaveAttribute(
      'href',
      '/don-hang/o1',
    );
    expect(screen.getByText('Đã thanh toán')).toBeInTheDocument();
    expect(screen.getByText('230.000 ₫')).toBeInTheDocument();
  });
  it('UC-07.3/AC1 danh sách đơn rỗng có lời mời mua sắm', async () => {
    request.mockResolvedValueOnce({ claimed: 0 }).mockResolvedValueOnce(pageOf([]));
    show('/tai-khoan/don-hang');
    expect(await screen.findByText('Bạn chưa có đơn hàng')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bắt đầu mua sắm' })).toHaveAttribute('href', '/');
  });
  it('UC-07.3/AC14 mở "Đơn hàng của tôi": gắn đơn mua không cần tài khoản trước, rồi mới đọc danh sách', async () => {
    request.mockResolvedValueOnce({ claimed: 1 }).mockResolvedValue(pageOf([order('CONFIRMED')]));
    show('/tai-khoan/don-hang');
    expect(await screen.findByRole('link', { name: 'FRTEST' })).toBeInTheDocument();
    expect(request.mock.calls[0]).toEqual(['/orders/claim', { method: 'POST' }]);
    expect(request.mock.calls[1]?.[0]).toBe('/orders?page=1&pageSize=10');
  });
  it('UC-07.3/AC10 danh sách đơn phân trang theo ?trang=: 10 đơn một trang, nút chuyển trang gọi đúng trang', async () => {
    request.mockImplementation(async (path: string) => {
      const page = path.includes('page=2') ? 2 : 1;
      return pageOf([{ ...order('CONFIRMED'), id: `o${page}`, orderCode: `FRP${page}` }], page, 11);
    });
    show('/tai-khoan/don-hang?trang=2');
    expect(await screen.findByRole('link', { name: 'FRP2' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders?page=2&pageSize=10', expect.anything());
    expect(screen.getByText('Trang 2 trên 2 · 11 đơn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }));
    expect(await screen.findByRole('link', { name: 'FRP1' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders?page=1&pageSize=10', expect.anything());
  });
  it('UC-07.3/AC10 (biên) trang vượt số trang: không báo chưa có đơn, lùi trang về trang cuối còn đơn', async () => {
    request.mockImplementation(async (path: string) =>
      path.includes('page=5')
        ? pageOf([], 5, 11)
        : pageOf([{ ...order('CONFIRMED'), orderCode: 'FRLAST' }], 2, 11),
    );
    show('/tai-khoan/don-hang?trang=5');
    const back = await screen.findByRole('button', { name: 'Trang trước' });
    expect(screen.queryByText('Bạn chưa có đơn hàng')).not.toBeInTheDocument();
    fireEvent.click(back);
    expect(await screen.findByRole('link', { name: 'FRLAST' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders?page=2&pageSize=10', expect.anything());
  });
  it('UC-07.3/AC10 (âm) ?trang= không phải số nguyên dương thì đọc trang 1, không gửi page lẻ', async () => {
    request.mockResolvedValue(pageOf([order('CONFIRMED')]));
    show('/tai-khoan/don-hang?trang=1.5');
    expect(await screen.findByRole('link', { name: 'FRTEST' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/orders?page=1&pageSize=10', expect.anything());
    expect(screen.queryByRole('button', { name: 'Trang sau' })).not.toBeInTheDocument();
  });
  it('UC-07.3/AC11 đơn COD không hiện câu cập nhật tự động từ cổng thanh toán', async () => {
    request.mockResolvedValue({
      ...order('PENDING_CONFIRMATION'),
      paymentDueAt: null,
      payments: [
        { id: 'c1', gateway: 'COD', reference: 'C1', status: 'PENDING', checkoutUrl: null },
      ],
    });
    show('/don-hang/o1');
    expect(
      await screen.findByRole('heading', { name: 'Chờ xử lý · thanh toán khi nhận hàng' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(gatewayNote)).not.toBeInTheDocument();
  });
  it('UC-07.3/AC11 đơn qua cổng vẫn hiện câu cập nhật tự động từ cổng thanh toán', async () => {
    request.mockResolvedValue({
      ...order('CONFIRMED'),
      payments: [
        { id: 'p1', gateway: 'VNPAY', reference: 'REF1', status: 'SUCCEEDED', checkoutUrl: null },
      ],
    });
    show('/don-hang/o1');
    expect(await screen.findByText(gatewayNote)).toBeInTheDocument();
  });
  it('UC-07.3/AC3 không có nút kiểm tra thanh toán thủ công ở mọi trạng thái; đối soát do hệ thống tự làm', async () => {
    request.mockResolvedValue(order('CANCELLED'));
    show('/don-hang/o1');
    await screen.findByText('Đã hủy / hết hạn');
    expect(
      screen.queryByRole('button', { name: 'Kiểm tra lại thanh toán' }),
    ).not.toBeInTheDocument();
  });
  it('UC-07.3/AC3 đơn chờ thanh toán chỉ còn nút tiếp tục/thử lại và hủy đơn', async () => {
    request.mockResolvedValue(order());
    show('/don-hang/o1');
    expect(await screen.findByRole('button', { name: 'Hủy đơn' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Kiểm tra lại thanh toán' }),
    ).not.toBeInTheDocument();
  });
  it('UC-07.4/AC7 hủy đơn phải qua hộp xác nhận; bấm "Giữ đơn" trong hộp thì không gửi request hủy', async () => {
    request.mockResolvedValue(order('PENDING_PAYMENT'));
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Hàng đang giữ cho đơn được nhả/)).toBeInTheDocument();
    // Nut dong khong mang chu Huy nua, tranh hai nut cung nghia "Huy" trong mot hop.
    expect(within(dialog).queryByRole('button', { name: 'Hủy' })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Giữ đơn' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(request).not.toHaveBeenCalledWith('/orders/o1/cancel', expect.anything());
  });
  it('UC-07.1/AC15 giỏ chưa chọn món thì dẫn về giỏ hàng chọn mua thay vì báo lỗi', async () => {
    request.mockRejectedValue(
      new ApiError({
        statusCode: 422,
        code: 'SELECTION_REQUIRED',
        message: 'Chọn sản phẩm đủ tồn kho trong giỏ trước khi thanh toán.',
        path: '/api/checkout/preview',
        timestamp: new Date().toISOString(),
      }),
    );
    show();
    expect(await screen.findByText('Chưa chọn sản phẩm để thanh toán')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Về giỏ hàng chọn mua' })).toHaveAttribute(
      'href',
      '/gio-hang',
    );
  });
  it('UC-07.4/AC4 ADR-038: đơn đã trả chưa xử lý có nút hủy và hoàn tiền; xong hiện số đã hoàn', async () => {
    const paid = {
      ...order('CONFIRMED'),
      payments: [
        { id: 'p1', gateway: 'VNPAY', reference: 'REF1', status: 'SUCCEEDED', checkoutUrl: null },
      ],
      canCancel: true,
      cancelRefunds: true,
      refundedAmount: '0.00',
    };
    request.mockImplementation(async (path: string) =>
      path === '/orders/o1/cancel'
        ? {
            ...paid,
            status: 'REFUNDED',
            canCancel: false,
            cancelRefunds: false,
            refundedAmount: '230000.00',
          }
        : paid,
    );
    show('/don-hang/o1');
    expect(await screen.findByText(/vẫn hủy được và nhận hoàn tiền tự động/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy đơn và hoàn tiền' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Hoàn 230\.000 ₫ về VNPAY/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy và hoàn tiền' }));
    expect(await screen.findByRole('heading', { name: 'Đã hoàn tiền' })).toBeInTheDocument();
    expect(screen.getByText('Đã hoàn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hủy đơn/ })).not.toBeInTheDocument();
  });
  it('UC-07.4/AC5 đơn đã trả bị hủy mà cổng chưa hoàn (lệnh chốt thất bại): báo còn nợ tiền, không mời đặt lại', async () => {
    request.mockResolvedValue({
      ...order('CANCELLED'),
      payments: [
        { id: 'p1', gateway: 'VNPAY', reference: 'REF1', status: 'SUCCEEDED', checkoutUrl: null },
      ],
      canCancel: false,
      cancelRefunds: false,
      refundPending: false,
      refundedAmount: '0.00',
    });
    show('/don-hang/o1');
    expect(await screen.findByText(/chưa được hoàn tự động/)).toBeInTheDocument();
    expect(screen.queryByText(/Hàng đã được nhả/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đặt lại từ giỏ hàng' })).not.toBeInTheDocument();
  });
  it('UC-07.4/AC5 ADR-038: lệnh hoàn chưa có kết quả thì báo đang xử lý, không mời đặt lại', async () => {
    request.mockResolvedValue({ ...order('CANCELLED'), refundPending: true, canCancel: false });
    show('/don-hang/o1');
    expect(await screen.findByText(/Đang xử lý hoàn tiền/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đặt lại từ giỏ hàng' })).not.toBeInTheDocument();
  });
  it('UC-07.4/AC6 ADR-038: shop đang giao thì không còn nút hủy; COD nhắc chuẩn bị tiền mặt', async () => {
    request.mockResolvedValue({
      ...order('PROCESSING'),
      payments: [
        { id: 'c1', gateway: 'COD', reference: 'C1', status: 'PENDING', checkoutUrl: null },
      ],
      canCancel: false,
    });
    show('/don-hang/o1');
    expect(await screen.findByText(/Chuẩn bị 230.000 ₫ tiền mặt/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hủy đơn/ })).not.toBeInTheDocument();
  });
  it('UC-07.1/AC10 ADR-038: COD bị tắt vẫn hiện kèm lý do, không chọn được', async () => {
    request.mockResolvedValue({
      ...quote,
      gateways: [
        { code: 'VNPAY', label: 'VNPAY', configured: true },
        {
          code: 'COD',
          label: 'COD — thanh toán khi nhận hàng',
          configured: false,
          unavailableReason: 'Đơn trên 2.000.000đ cần thanh toán trước.',
        },
      ],
    });
    show();
    expect(await screen.findByRole('radio', { name: /COD/ })).toBeDisabled();
    expect(screen.getByText('Đơn trên 2.000.000đ cần thanh toán trước.')).toBeInTheDocument();
  });
  it('UC-07.1/AC13 địa chỉ chưa có biểu phí: hiện đúng lý do của API, không báo chưa chọn sản phẩm', async () => {
    request.mockRejectedValue(
      new ApiError({
        statusCode: 422,
        code: 'UNPROCESSABLE_ENTITY',
        message: 'Địa chỉ này chưa có biểu phí giao hàng.',
        path: '/api/checkout/preview',
        timestamp: new Date().toISOString(),
      }),
    );
    show();
    expect(await screen.findByText(/Địa chỉ này chưa có biểu phí giao hàng./)).toBeInTheDocument();
    expect(screen.queryByText('Chưa chọn sản phẩm để thanh toán')).not.toBeInTheDocument();
  });

  it('UC-PH02 OrderPage hiển thị link tra cứu GHN thật (isMock=false) và ghi chú vận đơn', async () => {
    request.mockResolvedValue({
      ...order('SHIPPED'),
      shipment: {
        id: 'ship-real',
        carrierName: 'GHN',
        trackingNumber: 'L4GHN555',
        status: 'IN_TRANSIT',
        isMock: false,
        carrierStatus: 'delivering',
        statusNote: 'Shipper đang trên đường giao đến bạn',
        expectedDeliveryAt: '2026-11-18T10:00:00.000Z',
        createdAt: '2026-11-16T03:00:00.000Z',
        updatedAt: '2026-11-16T03:05:00.000Z',
      },
    });
    show('/don-hang/o1');
    expect(await screen.findByText(/\(Thử nghiệm GHN\)/)).toBeInTheDocument();
    expect(screen.getByText('Shipper đang trên đường giao đến bạn')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tra cứu vận đơn GHN/ })).toHaveAttribute(
      'href',
      'https://donhang.ghn.vn/?order_code=L4GHN555',
    );
  });

  it('UC-07.3/AC7 trang đơn hiện tiến trình trạng thái kèm giờ từ lịch sử; mốc chưa tới mờ, không giờ', async () => {
    request.mockResolvedValue({
      ...order('PROCESSING'),
      payments: [
        { id: 'c1', gateway: 'COD', reference: 'C1', status: 'PENDING', checkoutUrl: null },
      ],
      canCancel: false,
      history: [
        { status: 'PENDING_CONFIRMATION', at: '2026-11-21T01:00:00.000Z' },
        { status: 'PROCESSING', at: '2026-11-21T02:30:00.000Z' },
      ],
    });
    show('/don-hang/o1');
    const list = await screen.findByRole('list', { name: 'Tiến trình đơn hàng' });
    const steps = within(list).getAllByRole('listitem');
    expect(steps).toHaveLength(4);
    expect(within(steps[0]!).getByText('Đặt hàng · thanh toán khi nhận')).toBeInTheDocument();
    expect(
      within(steps[0]!).getByText(formatDateTime('2026-11-21T01:00:00.000Z')),
    ).toBeInTheDocument();
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(within(steps[1]!).getByText('Shop chuẩn bị hàng')).toBeInTheDocument();
    expect(
      within(steps[1]!).getByText(formatDateTime('2026-11-21T02:30:00.000Z')),
    ).toBeInTheDocument();
    expect(steps[2]).toHaveAttribute('data-status', 'pending');
    expect(steps[2]!.querySelector('time')).toBeNull();
    expect(within(steps[3]!).getByText('Giao hàng thành công')).toBeInTheDocument();
  });

  it('UC-07.3/AC7 đơn hết hạn bị hủy: mốc hủy là nhánh kết thúc, không dự báo bước giao', async () => {
    request.mockResolvedValue({
      ...order('CANCELLED'),
      canCancel: false,
      history: [
        { status: 'PENDING_PAYMENT', at: '2026-11-21T01:00:00.000Z' },
        { status: 'CANCELLED', at: '2026-11-21T01:15:00.000Z' },
      ],
    });
    show('/don-hang/o1');
    const list = await screen.findByRole('list', { name: 'Tiến trình đơn hàng' });
    const steps = within(list).getAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[1]).toHaveAttribute('data-status', 'failed');
    expect(within(steps[1]!).getByText('Đơn đã hủy')).toBeInTheDocument();
    expect(within(list).queryByText('Giao hàng thành công')).not.toBeInTheDocument();
  });

  it('UC-07.3/AC8 khối vận chuyển bỏ thanh 4 bước, hiện trạng thái vận chuyển và ghi chú máy chủ gửi', async () => {
    request.mockResolvedValue({
      ...order('CONFIRMED'),
      canCancel: false,
      // Lich su chua kip co moc CONFIRMED: moc hien tai van theo order.status.
      history: [{ status: 'PENDING_PAYMENT', at: '2026-11-21T01:00:00.000Z' }],
      shipment: {
        id: 'ship-1',
        carrierName: 'GHN',
        trackingNumber: null,
        status: 'PENDING',
        isMock: false,
        carrierStatus: null,
        statusNote: 'Shop đang tạo vận đơn với đơn vị vận chuyển; mã vận đơn sẽ sớm được cập nhật.',
        expectedDeliveryAt: null,
        createdAt: '2026-11-21T02:00:00.000Z',
        updatedAt: '2026-11-21T02:00:00.000Z',
      },
    });
    show('/don-hang/o1');
    const shipping = await screen.findByRole('region', { name: 'Theo dõi vận chuyển' });
    expect(within(shipping).getByText('Đang tạo vận đơn')).toBeInTheDocument();
    expect(within(shipping).getByText(/Shop đang tạo vận đơn với đơn vị/)).toBeInTheDocument();
    expect(within(shipping).queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText('Shop đã xác nhận')).not.toBeInTheDocument();
    const steps = within(screen.getByRole('list', { name: 'Tiến trình đơn hàng' })).getAllByRole(
      'listitem',
    );
    expect(steps[1]).toHaveAttribute('aria-current', 'step');
    expect(within(steps[1]!).getByText('Thanh toán thành công')).toBeInTheDocument();
  });

  it('UC-07.3/AC9 sản phẩm đã ngừng bán: dòng đơn hiện tên trong bản chụp, không gắn link 404', async () => {
    const line = (name: string, productSlug: string, productAvailable?: boolean) => ({
      variantId: productSlug,
      quantity: 1,
      price: '200000.00',
      snapshot: { name, variantLabel: 'Đen / M', imageUrl: null, productSlug },
      productAvailable,
    });
    request.mockResolvedValue({
      ...order('DELIVERED'),
      items: [line('Áo còn bán', 'ao-con-ban', true), line('Áo ngừng bán', 'ao-ngung-ban', false)],
    });
    show('/don-hang/o1');
    expect(await screen.findByRole('link', { name: 'Áo còn bán' })).toHaveAttribute(
      'href',
      '/san-pham/ao-con-ban',
    );
    expect(screen.getByText('Áo ngừng bán')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Áo ngừng bán/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Đã ngừng bán/)).toBeInTheDocument();
  });
});

describe('UC-14.1 trả hàng trên trang đơn', () => {
  const eligibility = {
    eligible: true,
    blocker: null,
    deadline: '2026-11-29T03:00:00.000Z',
    existingReturnId: null,
    refundMethod: 'GATEWAY',
    uploadsEnabled: false,
    windowDays: 15,
    mediaMax: 3,
    items: [],
  };
  const answer = (status: string, returns: object) =>
    request.mockImplementation(async (path: string) =>
      path.endsWith('/returns/eligibility')
        ? returns
        : path === '/reviews/eligible'
          ? []
          : order(status),
    );
  const eligibilityCalls = () =>
    request.mock.calls.filter(([path]) => String(path).endsWith('/returns/eligibility'));

  it('UC-14.1/AC9 đơn đã giao đủ điều kiện: hiện nút "Yêu cầu trả hàng" kèm hạn trả', async () => {
    answer('DELIVERED', eligibility);
    show('/don-hang/o1');
    expect(await screen.findByRole('button', { name: 'Yêu cầu trả hàng' })).toBeInTheDocument();
    expect(screen.getByText(/Hạn trả: /)).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/orders/o1/returns/eligibility',
      expect.objectContaining({}),
    );
  });
  it('UC-14.1/AC9 đơn đã có yêu cầu: không có nút, có liên kết tới yêu cầu đó', async () => {
    answer('DELIVERED', {
      ...eligibility,
      eligible: false,
      blocker: 'RETURN_EXISTS',
      existingReturnId: 'r9',
    });
    show('/don-hang/o1');
    const link = await screen.findByRole('link', { name: 'Xem yêu cầu trả hàng' });
    expect(link).toHaveAttribute('href', '/tai-khoan/tra-hang/r9');
    expect(screen.queryByRole('button', { name: 'Yêu cầu trả hàng' })).not.toBeInTheDocument();
  });
  it('UC-14.1/AC9 quá hạn: không có nút và báo đã quá hạn', async () => {
    answer('DELIVERED', { ...eligibility, eligible: false, blocker: 'WINDOW_CLOSED' });
    show('/don-hang/o1');
    expect(await screen.findByText(/quá hạn 15 ngày/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yêu cầu trả hàng' })).not.toBeInTheDocument();
  });
  it('UC-14.1/AC9 đơn đã hoàn tiền sau khi trả: vẫn có liên kết tới yêu cầu trả đã xong', async () => {
    answer('PARTIALLY_REFUNDED', {
      ...eligibility,
      eligible: false,
      blocker: 'NOT_DELIVERED',
      existingReturnId: 'r9',
    });
    show('/don-hang/o1');
    const link = await screen.findByRole('link', { name: 'Xem yêu cầu trả hàng' });
    expect(link).toHaveAttribute('href', '/tai-khoan/tra-hang/r9');
    expect(screen.queryByRole('button', { name: 'Yêu cầu trả hàng' })).not.toBeInTheDocument();
  });
  it('UC-14.1/AC3 đơn chưa giao: không hỏi điều kiện trả hàng ở máy chủ', async () => {
    answer('PROCESSING', eligibility);
    show('/don-hang/o1');
    expect(await screen.findByText('Mã đơn')).toBeInTheDocument();
    expect(eligibilityCalls()).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Yêu cầu trả hàng' })).not.toBeInTheDocument();
  });
});

describe('ADR-115 lỗi đường truyền ở trang thanh toán và trang đơn', () => {
  const unreachable = () => new TypeError('Failed to fetch');
  const timeout = () => new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError');
  const READ_TEXT = 'Không kết nối được tới máy chủ. Kiểm tra kết nối rồi thử lại.';
  const UNKNOWN_TEXT =
    'Máy chủ phản hồi quá lâu. Chưa rõ thao tác đã được ghi nhận hay chưa, hãy kiểm tra lại trước khi thử lại.';
  const callsTo = (target: string) => request.mock.calls.filter(([path]) => path === target);
  afterEach(() => onlineManager.setOnline(true));

  it('đơn dự kiến bị treo vì mất mạng (chưa có dữ liệu): vẫn báo đang cập nhật giá; có mạng lại thì hiện đơn', async () => {
    request.mockResolvedValue(quote);
    show();
    // So dia chi da goi truoc khi rot mang nen van ve; don du kien bat dau sau do nen bi treo.
    onlineManager.setOnline(false);
    expect(await screen.findByRole('radio', { name: /Bảo · 0901234567/ })).toBeInTheDocument();
    expect(screen.getByText('Đang cập nhật giá và phí vận chuyển…')).toBeInTheDocument();
    expect(callsTo('/checkout/preview')).toHaveLength(0);
    act(() => onlineManager.setOnline(true));
    const confirm = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    await waitFor(() => expect(confirm).toBeEnabled());
  });

  it('không đọc được đơn dự kiến: mời tính lại thay vì dẫn về giỏ, bấm thì hiện lại đơn', async () => {
    let failed = false;
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/preview' && !failed) {
        failed = true;
        throw unreachable();
      }
      return quote;
    });
    show();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(READ_TEXT);
    expect(alert).not.toHaveTextContent('Failed to fetch');
    expect(screen.queryByRole('link', { name: 'Về giỏ hàng để kiểm tra' })).not.toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Tính lại đơn' }));
    const confirm = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('máy chủ từ chối đơn dự kiến (422): giữ câu của máy chủ và đường về giỏ, không mời tính lại', async () => {
    request.mockRejectedValue(
      new ApiError({
        statusCode: 422,
        code: 'UNPROCESSABLE_ENTITY',
        message: 'Địa chỉ này chưa có biểu phí giao hàng.',
        path: '/api/checkout/preview',
        timestamp: new Date().toISOString(),
      }),
    );
    show();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Địa chỉ này chưa có biểu phí giao hàng.');
    expect(
      within(alert).getByRole('link', { name: 'Về giỏ hàng để kiểm tra' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tính lại đơn' })).not.toBeInTheDocument();
  });

  it('gửi đơn hết giờ chờ: báo chưa rõ kết quả, chỉ tới danh sách đơn; xác nhận lại dùng đúng khóa cũ', async () => {
    let attempts = 0;
    request.mockImplementation(async (path: string) => {
      if (path !== '/checkout/orders') return path.startsWith('/orders/') ? order() : quote;
      attempts += 1;
      if (attempts === 1) throw timeout();
      return order();
    });
    show();
    const confirm = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    fireEvent.click(confirm);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(UNKNOWN_TEXT);
    expect(alert).not.toHaveTextContent('Kiểm tra lại thông tin rồi xác nhận lại');
    expect(
      within(alert).getByRole('link', { name: 'Mở danh sách đơn để kiểm tra' }),
    ).toHaveAttribute('href', '/tai-khoan/don-hang');
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(await screen.findByRole('heading', { name: 'Chờ thanh toán' })).toBeInTheDocument();
    const keys = callsTo('/checkout/orders').map(([, options]) => options.body.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('không tải được sổ địa chỉ: có nút tải lại, bấm thì hiện địa chỉ', async () => {
    const saved = await addresses();
    addresses.mockReset();
    addresses.mockRejectedValueOnce(unreachable()).mockResolvedValue(saved);
    request.mockResolvedValue(quote);
    show();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(READ_TEXT);
    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại địa chỉ' }));
    expect(await screen.findByRole('radio', { name: /Bảo · 0901234567/ })).toBeInTheDocument();
    expect(screen.queryByText(READ_TEXT)).not.toBeInTheDocument();
  });

  it('không tải được chi tiết đơn: báo lỗi kèm nút thử lại, bấm thì hiện đơn', async () => {
    let failed = false;
    request.mockImplementation(async () => {
      if (!failed) {
        failed = true;
        throw unreachable();
      }
      return order('CANCELLED');
    });
    show('/don-hang/o1');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(READ_TEXT);
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Đã hủy / hết hạn')).toBeInTheDocument();
    expect(screen.queryByText(READ_TEXT)).not.toBeInTheDocument();
  });

  it('đơn không tồn tại (404): giữ câu của máy chủ, không mời thử lại', async () => {
    request.mockRejectedValue(
      new ApiError({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Không tìm thấy đơn hàng.',
        path: '/api/orders/o1',
        timestamp: new Date().toISOString(),
      }),
    );
    show('/don-hang/o1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy đơn hàng.');
    expect(screen.queryByRole('button', { name: 'Thử lại' })).not.toBeInTheDocument();
  });

  it('hủy đơn hết giờ chờ: báo chưa rõ kết quả, cho tải lại trạng thái đơn, không tự gửi lại lệnh hủy', async () => {
    let cancelled = false;
    request.mockImplementation(async (path: string) => {
      if (path === '/orders/o1/cancel') throw timeout();
      return order(cancelled ? 'CANCELLED' : 'PENDING_PAYMENT');
    });
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(UNKNOWN_TEXT);
    cancelled = true; // may chu thuc ra da huy: chi doc lai moi biet
    fireEvent.click(within(alert).getByRole('button', { name: 'Tải lại trạng thái đơn' }));
    expect(await screen.findByText('Đã hủy / hết hạn')).toBeInTheDocument();
    expect(callsTo('/orders/o1/cancel')).toHaveLength(1);
    expect(screen.queryByText(UNKNOWN_TEXT)).not.toBeInTheDocument();
  });

  it('shop đã xử lý đơn trước khi khách bấm hủy: báo lý do và màn hình chuyển ngay sang trạng thái mới', async () => {
    let confirmed = false;
    request.mockImplementation(async (path: string) => {
      if (path === '/orders/o1/cancel') {
        confirmed = true;
        throw new ApiError({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Shop đã xử lý đơn, không thể hủy tại đây. Liên hệ shop kèm mã đơn.',
          path: '/api/orders/o1/cancel',
          timestamp: '',
        });
      }
      return {
        ...order(confirmed ? 'PROCESSING' : 'PENDING_CONFIRMATION'),
        paymentDueAt: null,
        payments: [
          { id: 'c1', gateway: 'COD', reference: 'C1', status: 'PENDING', checkoutUrl: null },
        ],
      };
    });
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đơn' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Shop đã xử lý đơn');
    expect(await screen.findByText(/Đơn không còn hủy trực tuyến được/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hủy đơn' })).not.toBeInTheDocument();
  });

  it('đổi cách thanh toán: hỏi lại, hủy đơn chưa trả rồi về trang thanh toán', async () => {
    let cancelled = false;
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/preview') return quote;
      if (path === '/orders/o1/cancel') cancelled = true;
      return order(cancelled ? 'CANCELLED' : 'PENDING_PAYMENT');
    });
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi cách thanh toán' }));
    const dialog = await screen.findByRole('dialog');
    expect(callsTo('/orders/o1/cancel')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn và chọn lại' }));
    expect(await screen.findByRole('radio', { name: 'VNPAY' })).toBeInTheDocument();
    expect(callsTo('/orders/o1/cancel')).toHaveLength(1);
  });

  it('đổi cách thanh toán: mã giảm giá của đơn cũ được áp lại cho lần đặt mới', async () => {
    sessionStorage.setItem(
      'freya_applied_promotion',
      JSON.stringify({ kind: 'VOUCHER', id: 'v1', code: 'GIAM30K', name: 'Mã GIAM30K' }),
    );
    let cancelled = false;
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/preview') return quote;
      if (path === '/orders/o1/cancel') cancelled = true;
      return order(cancelled ? 'CANCELLED' : 'PENDING_PAYMENT');
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi cách thanh toán' }));
    // Dat don xong thi ma roi khoi gio; chi quay lai khi khach huy don de dat lai.
    expect(sessionStorage.getItem('freya_applied_promotion')).toBeNull();
    request.mockClear();
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn và chọn lại' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/checkout/preview', {
        method: 'POST',
        body: { addressId: 'a1', voucherCode: 'GIAM30K' },
      }),
    );
  });

  it('đổi cách thanh toán đúng lúc tiền đã về: ở lại trang đơn, không mời đặt lại', async () => {
    request.mockImplementation(async (path: string) =>
      order(path === '/orders/o1/cancel' ? 'PAYMENT_REVIEW' : 'PENDING_PAYMENT'),
    );
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi cách thanh toán' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đơn và chọn lại' }));
    expect(await screen.findByText(/Không thanh toán lại/)).toBeInTheDocument();
    expect(callsTo('/checkout/preview')).toHaveLength(0);
  });

  it('thẻ thử VNPAY chỉ hiện khi máy chủ báo cổng đang ở môi trường thử', async () => {
    const withMode = (testMode?: boolean) => ({
      ...quote,
      gateways: [
        { code: 'VNPAY', label: 'VNPAY', configured: true, ...(testMode && { testMode }) },
      ],
    });
    request.mockResolvedValue(withMode(true));
    show();
    expect(await screen.findByRole('note', { name: 'Thẻ thử VNPAY' })).toHaveTextContent(
      '9704198526191432198',
    );
    cleanup();
    request.mockResolvedValue(withMode());
    show();
    expect(await screen.findByRole('radio', { name: 'VNPAY' })).toBeChecked();
    expect(screen.queryByRole('note', { name: 'Thẻ thử VNPAY' })).not.toBeInTheDocument();
  });

  it('không tải được danh sách đơn: báo lỗi kèm nút thử lại, bấm thì hiện danh sách', async () => {
    request
      .mockResolvedValueOnce({ claimed: 0 })
      .mockRejectedValueOnce(unreachable())
      .mockResolvedValue(pageOf([order('CONFIRMED')]));
    show('/tai-khoan/don-hang');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(READ_TEXT);
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('link', { name: 'FRTEST' })).toBeInTheDocument();
    expect(screen.queryByText(READ_TEXT)).not.toBeInTheDocument();
  });

  it('PH-02 Issue #194: hiện phí tính theo GHN + ngày giao dự kiến và câu biểu phí tiêu chuẩn khi dự phòng', async () => {
    request.mockResolvedValueOnce({
      ...quote,
      shippingFeeAmount: '24000.00',
      shippingFeeSource: 'GHN',
      estimatedDeliveryAt: '2026-12-05T10:00:00.000Z',
      freeShippingThreshold: 500_000,
      totalAmount: '224000.00',
    });
    show();
    expect(await screen.findByText('24.000 ₫')).toBeInTheDocument();
    expect(screen.getByText('Dự kiến giao')).toBeInTheDocument();
    expect(screen.getByText('05/12/2026')).toBeInTheDocument();
    expect(
      screen.getByText(/Phí giao hàng tính theo GHN; miễn phí từ 500\.000 ₫/),
    ).toBeInTheDocument();

    request.mockResolvedValueOnce({
      ...quote,
      shippingFeeAmount: '30000.00',
      shippingFeeSource: 'RATE_TABLE',
      estimatedDeliveryAt: null,
      freeShippingThreshold: 500_000,
      totalAmount: '230000.00',
    });
    show();
    expect(
      await screen.findByText(/Biểu phí giao hàng tiêu chuẩn; miễn phí từ 500\.000 ₫/),
    ).toBeInTheDocument();
  });

  it('PH-02 + PH-03: hiện ngưỡng miễn phí ship động từ cài đặt shop và câu miễn phí mọi đơn khi ngưỡng = 0', async () => {
    request.mockResolvedValueOnce({
      ...quote,
      shippingFeeAmount: '24000.00',
      shippingFeeSource: 'GHN',
      estimatedDeliveryAt: null,
      freeShippingThreshold: 300_000,
      totalAmount: '224000.00',
    });
    show();
    expect(
      await screen.findByText(/Phí giao hàng tính theo GHN; miễn phí từ 300\.000 ₫/),
    ).toBeInTheDocument();

    request.mockResolvedValueOnce({
      ...quote,
      shippingFeeAmount: '0.00',
      shippingFeeSource: 'GHN',
      estimatedDeliveryAt: null,
      freeShippingThreshold: 0,
      totalAmount: '200000.00',
    });
    show();
    expect(
      await screen.findByText(
        /Phí giao hàng tính theo GHN; miễn phí giao hàng nội địa cho mọi đơn hàng\./,
      ),
    ).toBeInTheDocument();
  });

  it('UC-07.1 hiển thị rõ hộp Lưu ý đặt hàng & giao nhận trên trang xác nhận đơn', async () => {
    request.mockResolvedValueOnce(quote);
    show();
    const note = await screen.findByRole('note', { name: 'Lưu ý đặt hàng' });
    expect(note).toHaveTextContent('Lưu ý đặt hàng & giao nhận');
  });
});

describe('Issue #202 cụm checkout: khoá yêu cầu, lỗi khi đổi địa chỉ/cổng, đối soát ngầm', () => {
  const apiError = (statusCode: number, code: string, path: string, message: string) =>
    new ApiError({ statusCode, code, message, path, timestamp: '2026-12-18T00:00:00.000Z' });
  const orderCalls = () => request.mock.calls.filter(([path]) => path === '/checkout/orders');
  const gatewayConflict = () =>
    apiError(
      409,
      'CONFLICT',
      '/api/checkout/orders',
      'Đơn chờ đang dùng cổng khác. Tiếp tục đơn đó hoặc hủy trước khi đổi cổng.',
    );
  const withMomo: Quote = {
    ...quote,
    gateways: [
      { code: 'VNPAY', label: 'VNPAY', configured: true },
      { code: 'MOMO', label: 'MoMo', configured: true },
    ],
  };
  const secondAddress = {
    id: 'a2',
    recipientName: 'Khách hai',
    phone: '0907654321',
    detailAddress: '9 đường khác',
    isDefault: false,
    administrativeArea: { name: 'Xã chưa có phí', province: { name: 'Tỉnh khác' } },
  };
  beforeEach(async () => {
    addresses.mockResolvedValue([...(await addresses()), secondAddress]);
  });

  it('BUG-075: VNPAY, MoMo, MoMo thẻ và COD mỗi cổng giữ một khoá yêu cầu riêng', () => {
    const keys = (['VNPAY', 'MOMO', 'MOMO_ATM', 'COD'] as const).map((gateway) =>
      checkoutKey('u1', quote.fingerprint, gateway),
    );
    expect(new Set(keys).size).toBe(4);
  });

  it.each([
    ['khoá cũ trả lại đơn đã hủy ở tab khác', () => ({ ...order('CANCELLED'), id: 'old' })],
    [
      'máy chủ báo khoá đã dùng cho nội dung khác (409)',
      () => {
        throw apiError(
          409,
          'IDEMPOTENCY_PAYLOAD_MISMATCH',
          '/api/checkout/orders',
          'Mã yêu cầu đã sử dụng cho nội dung khác.',
        );
      },
    ],
  ])(
    'BUG-075: %s thì bỏ khoá cũ, gửi lại đúng một lần bằng khoá mới và sang đơn mới',
    async (_case, staleReply) => {
      const stale = checkoutKey('u1', quote.fingerprint, 'VNPAY');
      const fresh = { ...order(), id: 'o2' };
      request.mockImplementation(
        async (path: string, options?: { body?: { idempotencyKey?: string } }) => {
          if (path === '/checkout/orders')
            return options?.body?.idempotencyKey === stale ? staleReply() : fresh;
          if (path === '/orders/o2') return fresh;
          if (path === '/orders/old') return { ...order('CANCELLED'), id: 'old' };
          return quote;
        },
      );
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
      expect(await screen.findByRole('heading', { name: 'Chờ thanh toán' })).toBeInTheDocument();
      const keys = orderCalls().map(([, options]) => options.body.idempotencyKey);
      expect(keys).toHaveLength(2);
      expect(keys[0]).toBe(stale);
      expect(keys[1]).not.toBe(stale);
      expect(checkoutKey('u1', quote.fingerprint, 'VNPAY')).toBe(keys[1]);
    },
  );

  it('BUG-075: khoá trả về đơn đã thanh toán thì sang đơn đó, không gửi lại để tạo đơn thứ hai', async () => {
    const paid = { ...order('CONFIRMED'), id: 'paid' };
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/orders') return paid;
      if (path === '/orders/paid') return paid;
      return quote;
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
    await waitFor(() =>
      expect(request.mock.calls.some(([path]) => path === '/orders/paid')).toBe(true),
    );
    expect(orderCalls()).toHaveLength(1);
  });

  it('BUG-076: đổi địa chỉ sau lần đặt lỗi thì bỏ lỗi cũ và hiện lỗi của địa chỉ mới', async () => {
    request.mockImplementation(
      async (path: string, options?: { body?: { addressId?: string } }) => {
        if (path === '/checkout/orders') throw gatewayConflict();
        if (options?.body?.addressId === 'a2')
          throw apiError(
            422,
            'UNPROCESSABLE_ENTITY',
            '/api/checkout/preview',
            'Địa chỉ này chưa có biểu phí giao hàng.',
          );
        return quote;
      },
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Đơn chờ đang dùng cổng khác');
    fireEvent.click(screen.getByRole('radio', { name: /Khách hai/ }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Địa chỉ này chưa có biểu phí giao hàng.',
      ),
    );
    expect(screen.queryByText(/Đơn chờ đang dùng cổng khác/)).not.toBeInTheDocument();
  });

  it('BUG-076: đổi cổng sau lần đặt lỗi thì bỏ lỗi của cổng cũ', async () => {
    request.mockImplementation(async (path: string) => {
      if (path === '/checkout/orders') throw gatewayConflict();
      return withMomo;
    });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Đơn chờ đang dùng cổng khác');
    fireEvent.click(screen.getByRole('radio', { name: 'MoMo' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('BUG-076: cổng đã chọn không còn trong preview mới thì chọn lại cổng dùng được, không hiện "undefined"', async () => {
    const withoutMomo: Quote = {
      ...quote,
      fingerprint: 'c'.repeat(64),
      gateways: [
        { code: 'VNPAY', label: 'VNPAY', configured: true },
        { code: 'MOMO', label: 'MoMo', configured: false },
      ],
    };
    request.mockImplementation(
      async (_path: string, options?: { body?: { addressId?: string } }) =>
        options?.body?.addressId === 'a2' ? withoutMomo : withMomo,
    );
    show();
    fireEvent.click(await screen.findByRole('radio', { name: 'MoMo' }));
    expect(screen.getByRole('button', { name: 'Xác nhận và sang MoMo' })).toBeEnabled();
    fireEvent.click(screen.getByRole('radio', { name: /Khách hai/ }));
    const confirm = await screen.findByRole('button', { name: 'Xác nhận và sang VNPAY' });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(screen.getByRole('radio', { name: 'VNPAY' })).toBeChecked();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it('BUG-078: lỗi đối soát ngầm hiện khi đơn còn chờ, tự ẩn khi đơn đã sang CONFIRMED', async () => {
    let paid = false;
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/reconcile'))
        throw new DOMException('Hết giờ chờ phản hồi từ máy chủ', 'TimeoutError');
      return order(paid ? 'CONFIRMED' : 'PENDING_PAYMENT');
    });
    const client = show('/thanh-toan/ket-qua?vnp_TxnRef=REF1');
    expect(await screen.findByRole('alert')).toHaveTextContent(/Chưa rõ thao tác/);
    paid = true; // IPN hoac worker chot don trong luc trang van mo
    await act(() => client.invalidateQueries());
    expect(
      await screen.findByRole('heading', { name: 'Đã thanh toán · chờ shop xử lý' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(request.mock.calls.filter(([path]) => path.endsWith('/reconcile'))).toHaveLength(1);
  });
});

describe('PH-02 (#246) Mua lại trên trang đơn và lọc trạng thái ở danh sách đơn', () => {
  const orderLine = (
    variantId: string,
    name: string,
    quantity: number,
    productAvailable = true,
  ) => ({
    variantId,
    quantity,
    price: '200000.00',
    snapshot: { name, variantLabel: 'Đen / M', imageUrl: null, productSlug: variantId },
    productAvailable,
  });

  it('đơn DELIVERED bấm Mua lại thêm các món còn bán vào giỏ, bỏ qua món ngừng bán/hết hàng và báo rõ ở /gio-hang', async () => {
    const delivered: OrderView = {
      ...order('DELIVERED'),
      items: [
        orderLine('v1', 'Áo còn hàng', 2, true),
        orderLine('v2', 'Áo hết hàng', 1, true),
        orderLine('v3', 'Áo ngừng bán', 1, false),
      ],
    };
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/returns/eligibility')) {
        return {
          eligible: false,
          blocker: 'WINDOW_CLOSED',
          deadline: null,
          existingReturnId: null,
          refundMethod: 'GATEWAY',
          uploadsEnabled: false,
          windowDays: 15,
          mediaMax: 3,
          items: [],
        };
      }
      if (path === '/reviews/eligible') return [];
      return delivered;
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { variantId?: string };
      if (body.variantId === 'v2') {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            statusCode: 409,
            code: 'CONFLICT',
            message: 'Sản phẩm hiện đã hết hàng.',
            path: '/api/cart/items',
            timestamp: '2026-12-20T00:00:00Z',
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cartId: 'c1',
          items: [],
          total: '400000.00',
          itemCount: 2,
          selectedItemCount: 2,
          discountAmount: '0.00',
        }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    show('/don-hang/o1');
    const btn = await screen.findByRole('button', { name: 'Mua lại' });
    fireEvent.click(btn);
    const dest = await screen.findByTestId('cart-destination');
    expect(dest).toHaveTextContent(
      'Đã thêm 1/3 sản phẩm từ đơn FRTEST vào giỏ. Không thêm được: Áo hết hàng, Áo ngừng bán.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      variantId: 'v1',
      quantity: 2,
    });
  });

  it('đơn DELIVERED không còn món nào thêm được thì ở lại trang đơn và báo lỗi tại chỗ', async () => {
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/returns/eligibility')) {
        return {
          eligible: false,
          blocker: 'WINDOW_CLOSED',
          deadline: null,
          existingReturnId: null,
          refundMethod: 'GATEWAY',
          uploadsEnabled: false,
          windowDays: 15,
          mediaMax: 3,
          items: [],
        };
      }
      if (path === '/reviews/eligible') return [];
      return { ...order('DELIVERED'), items: [orderLine('v2', 'Áo hết hàng', 1, true)] };
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 409,
        json: async () => ({
          statusCode: 409,
          code: 'CONFLICT',
          message: 'Sản phẩm hiện đã hết hàng.',
          path: '/api/cart/items',
          timestamp: '2026-12-20T00:00:00Z',
        }),
      })),
    );
    show('/don-hang/o1');
    fireEvent.click(await screen.findByRole('button', { name: 'Mua lại' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sản phẩm hiện đã hết hàng.');
    expect(screen.queryByTestId('cart-destination')).not.toBeInTheDocument();
  });

  it('lỗi 500 ở món 2 khi Mua lại vẫn làm mới giỏ hàng cho món 1 đã thêm và báo lỗi tại chỗ', async () => {
    const delivered: OrderView = {
      ...order('DELIVERED'),
      items: [
        orderLine('v1', 'Áo thành công', 1, true),
        orderLine('v2', 'Áo lỗi máy chủ', 1, true),
      ],
    };
    request.mockImplementation(async (path: string) => {
      if (path.endsWith('/returns/eligibility')) {
        return {
          eligible: false,
          blocker: 'WINDOW_CLOSED',
          deadline: null,
          existingReturnId: null,
          refundMethod: 'GATEWAY',
          uploadsEnabled: false,
          windowDays: 15,
          mediaMax: 3,
          items: [],
        };
      }
      if (path === '/reviews/eligible') return [];
      return delivered;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { variantId?: string };
        if (body.variantId === 'v2') {
          return {
            ok: false,
            status: 500,
            json: async () => ({
              statusCode: 500,
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Lỗi hệ thống tạm thời.',
              path: '/api/cart/items',
              timestamp: '2026-12-21T00:00:00Z',
            }),
          } as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            cartId: 'c1',
            items: [],
            total: '200000.00',
            itemCount: 1,
            selectedItemCount: 1,
            discountAmount: '0.00',
          }),
        } as Response;
      }),
    );
    const client = show('/don-hang/o1');
    const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
    fireEvent.click(await screen.findByRole('button', { name: 'Mua lại' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi hệ thống tạm thời.');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: cartKeys.all });
    expect(screen.queryByTestId('cart-destination')).not.toBeInTheDocument();
  });

  it('đơn CANCELLED sau bước xác nhận hiện nút Mua lại thay vì Đặt lại từ giỏ hàng', async () => {
    request.mockResolvedValue({
      ...order('CANCELLED'),
      canCancel: false,
      payments: [
        { id: 'c1', gateway: 'COD', reference: 'C1', status: 'FAILED', checkoutUrl: null },
      ],
      items: [orderLine('v1', 'Áo COD giao lỗi', 1, true)],
      history: [
        { status: 'PENDING_CONFIRMATION', at: '2026-12-19T01:00:00.000Z' },
        { status: 'PROCESSING', at: '2026-12-19T02:00:00.000Z' },
        { status: 'CANCELLED', at: '2026-12-19T03:00:00.000Z' },
      ],
    });
    show('/don-hang/o1');
    expect(await screen.findByRole('button', { name: 'Mua lại' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Đặt lại từ giỏ hàng' })).not.toBeInTheDocument();
  });

  it('OrdersPage lọc theo tab trạng thái qua API, đổi tab đặt lại về trang 1 và có trạng thái rỗng theo tab', async () => {
    request.mockImplementation(async (path: string) => {
      if (path.includes('tab=shipping')) return pageOf([], 1, 0);
      if (path.includes('tab=delivered')) {
        return pageOf([{ ...order('DELIVERED'), id: 'o2', orderCode: 'FRDELIV' }], 1, 1);
      }
      return pageOf([{ ...order('CONFIRMED'), id: 'o1', orderCode: 'FRALL' }], 1, 1);
    });
    show('/tai-khoan/don-hang?trang=2');
    expect(await screen.findByRole('link', { name: 'FRALL' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tất cả' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Đã giao' }));
    expect(await screen.findByRole('link', { name: 'FRDELIV' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/orders?page=1&pageSize=10&tab=delivered',
      expect.anything(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đang giao' }));
    expect(await screen.findByText('Không có đơn hàng nào ở mục này')).toBeInTheDocument();
    expect(screen.queryByText('Bạn chưa có đơn hàng')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem tất cả đơn' }));
    expect(await screen.findByRole('link', { name: 'FRALL' })).toBeInTheDocument();
  });
});
