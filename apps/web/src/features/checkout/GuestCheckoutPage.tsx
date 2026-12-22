import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  ApiError,
  apiPost,
  classifyRequestError,
  formatPrice,
  rememberCartMergeIntent,
  requestErrorText,
} from '@/core';
import { AddressForm, type CreateAddressInput, MemberBenefits } from '@/features/account';
import { cartKeys } from '@/features/cart';
import { useAppliedPromotion } from '@/features/promotions';

import styles from './Checkout.module.css';
import { CheckoutSteps } from './CheckoutPage.js';
import { guestScope, rememberGuestOrder } from './guest-orders.js';
import {
  checkoutKey,
  checkoutKeys,
  type GatewayCode,
  type OrderView,
  type Quote,
  rotateCheckoutKey,
} from './types.js';

type GuestAddress = Omit<CreateAddressInput, 'isDefault'>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const gatewayHints: Record<GatewayCode, string> = {
  VNPAY: 'Thẻ ATM nội địa, thẻ quốc tế hoặc quét mã VNPAY-QR.',
  MOMO: 'Thanh toán bằng ví MoMo.',
  MOMO_ATM: 'Thẻ ATM nội địa hoặc thẻ quốc tế qua trang MoMo, không cần ví.',
  COD: 'Nhân viên giao hàng thu tiền mặt khi bạn nhận hàng.',
};

/**
 * Thanh toan khong can tai khoan (ADR-236): email + dia chi nhap tai cho, cung bao gia va dat don nhu
 * thanh vien. O dong y xu ly du lieu (Luat 91/2025/QH15) va o nhan khuyen mai tach rieng, khong tick
 * san. Ma truy cap don chi giu trong sessionStorage cua tab.
 */
export function GuestCheckoutPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const ids = useId();
  const guestToken = localStorage.getItem('guestToken') ?? '';
  const [email, setEmail] = useState('');
  const [committedEmail, setCommittedEmail] = useState('');
  const [address, setAddress] = useState<GuestAddress | null>(null);
  const [consent, setConsent] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [preferredGateway, setGateway] = useState<GatewayCode | ''>('');
  // Ma giam gia la quyen loi thanh vien; khuyen mai tu dong van ap cho khach (ADR-236 diem 5).
  const { applied, removePromotion } = useAppliedPromotion();
  const promotion = applied?.kind === 'PROMOTION' ? applied : null;
  const hasVoucher = applied?.kind === 'VOUCHER';
  // Co rieng, bat len la giu: removePromotion() xoa `applied` ngay luot ve ke tiep, nen tinh thang tu
  // `applied` thi loi moi dang nhap bien mat truoc khi khach kip doc (UC-07.1/AC23).
  const [voucherDropped, setVoucherDropped] = useState(hasVoucher);
  if (hasVoucher && !voucherDropped) setVoucherDropped(true);
  const emailValid = EMAIL.test(committedEmail);
  const body = {
    email: committedEmail,
    address,
    ...(promotion ? { promotionId: promotion.id } : {}),
  };
  const scope = guestScope();
  const key = checkoutKeys.preview(
    scope,
    JSON.stringify([committedEmail, address]),
    promotion ? `PROMOTION:${promotion.id}` : '',
  );
  const headers = { 'x-guest-token': guestToken };
  const preview = useQuery({
    queryKey: key,
    queryFn: () => apiPost<Quote>('/checkout/guest/preview', body, headers),
    enabled: !!guestToken && emailValid && !!address,
    refetchOnWindowFocus: true,
    staleTime: 0,
    gcTime: 0,
  });
  const quote = preview.data;
  const gateways = (quote?.gateways ?? []).filter(
    (item) => item.configured || item.code === 'VNPAY' || !!item.unavailableReason,
  );
  const gateway: GatewayCode =
    (gateways.some((item) => item.code === preferredGateway && item.configured) &&
      preferredGateway) ||
    gateways.find((item) => item.configured)?.code ||
    'VNPAY';
  const selectedGateway = gateways.find((item) => item.code === gateway);
  const submit = useMutation({
    mutationKey: checkoutKeys.all,
    mutationFn: async () => {
      const { fingerprint, items } = quote!;
      const send = () =>
        apiPost<OrderView & { accessToken: string }>(
          '/checkout/guest/orders',
          {
            ...body,
            gateway,
            fingerprint,
            idempotencyKey: checkoutKey(scope, fingerprint, gateway),
            items:
              items.length <= 100
                ? items.map(({ variantId, quantity }) => ({ variantId, quantity }))
                : undefined,
            dataConsent: true,
            marketingOptIn: marketing,
          },
          headers,
        );
      try {
        const order = await send();
        if (order.status !== 'CANCELLED') return order;
      } catch (error) {
        if (!(error instanceof ApiError && error.body.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH'))
          throw error;
      }
      rotateCheckoutKey(scope, fingerprint, gateway);
      return send();
    },
    onSuccess: (order) => {
      rememberGuestOrder(order.id, order.accessToken, null, committedEmail.trim().toLowerCase());
      removePromotion();
      void client.invalidateQueries({ queryKey: cartKeys.all });
      navigate(`/don-hang/${order.id}`, { replace: true });
      const url = order.payments.find((payment) => payment.checkoutUrl)?.checkoutUrl;
      if (url) window.location.assign(url);
    },
    onError: (error) => {
      void client.invalidateQueries({ queryKey: key });
      if (error instanceof ApiError && error.body.code === 'OUT_OF_STOCK')
        void client.invalidateQueries({ queryKey: cartKeys.all });
    },
  });
  useEffect(() => {
    if (hasVoucher) removePromotion();
  }, [hasVoucher, removePromotion]);
  const code = preview.error instanceof ApiError ? preview.error.body.code : undefined;
  const selectionMissing = code === 'SELECTION_REQUIRED';
  const submitUnknown =
    !!submit.error && classifyRequestError(submit.error, 'mutation') === 'unknown';
  const count = quote?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  const loginLink = (
    <Link
      to="/login"
      state={{ from: '/thanh-toan' }}
      onClick={() => rememberCartMergeIntent('checkout')}
    >
      Đăng nhập
    </Link>
  );

  return (
    <div className={styles.page}>
      <Link className={styles.back} to="/gio-hang">
        ← Quay lại giỏ hàng
      </Link>
      <p className={styles.eyebrow}>Thanh toán</p>
      <h1 className={styles.title}>Xác nhận đơn hàng</h1>
      <p className={styles.notice} role="note" data-testid="guest-checkout-banner">
        Bạn có thể mua không cần tài khoản. Đã có tài khoản? {loginLink} để dùng địa chỉ đã lưu và
        mã giảm giá.
      </p>
      {/* ADR-238 quyen loi 3: noi ro thanh vien duoc gi, so lay tu cai dat; khong chan mua khach. */}
      <MemberBenefits context="first" title="Thành viên được thêm" className={styles.benefits} />
      <CheckoutSteps current={2} />
      <div className={styles.grid}>
        <div className={styles.main}>
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <span className={styles.stepIndex} aria-hidden="true">
                01
              </span>
              Liên hệ
            </h2>
            <label className={styles.promotion} htmlFor={`${ids}-email`}>
              Email nhận xác nhận đơn
            </label>
            <input
              id={`${ids}-email`}
              className={styles.promotionInput}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => setCommittedEmail(email.trim().toLowerCase())}
              aria-invalid={!!committedEmail && !emailValid}
              disabled={submit.isPending}
            />
            {!!committedEmail && !emailValid && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                Email không hợp lệ.
              </p>
            )}
          </section>

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>
              <span className={styles.stepIndex} aria-hidden="true">
                02
              </span>
              Địa chỉ giao hàng
            </h2>
            {address ? (
              <p className={styles.optionText} data-testid="guest-address">
                {address.recipientName} · {address.phone} · {address.detailAddress}
                {quote ? `, ${quote.address.commune}, ${quote.address.province}` : ''}{' '}
                <button
                  type="button"
                  className={styles.sectionLink}
                  onClick={() => setAddress(null)}
                  disabled={submit.isPending}
                >
                  Sửa
                </button>
              </p>
            ) : (
              <AddressForm
                title="Nhập địa chỉ giao hàng"
                submitLabel="Dùng địa chỉ này"
                allowDefault={false}
                isSaving={false}
                onSave={async (data) => {
                  const { isDefault: _ignored, ...rest } = data;
                  setCommittedEmail(email.trim().toLowerCase());
                  submit.reset();
                  setAddress(rest);
                }}
              />
            )}
          </section>

          {preview.isPending && emailValid && !!address && (
            <p className={styles.muted} role="status">
              Đang cập nhật giá và phí vận chuyển…
            </p>
          )}
          {selectionMissing && (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>Chưa chọn sản phẩm để thanh toán</p>
              <Link className={styles.emptyCta} to="/gio-hang">
                Về giỏ hàng chọn mua
              </Link>
            </div>
          )}
          {preview.error && !selectionMissing && (
            <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
              {requestErrorText(preview.error, 'detail')}{' '}
              {code === 'PENDING_ORDER_EXISTS' ? (
                <Link to="/tra-cuu-don">Tra cứu đơn đang chờ</Link>
              ) : (
                <Link to="/gio-hang">Về giỏ hàng để kiểm tra</Link>
              )}
            </p>
          )}

          {quote && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>
                <span className={styles.stepIndex} aria-hidden="true">
                  03
                </span>
                Sản phẩm đã chọn
              </h2>
              <ul className={styles.items}>
                {quote.items.map((item) => (
                  <li className={styles.item} key={item.variantId}>
                    {item.imageUrl ? (
                      <img className={styles.thumb} src={item.imageUrl} alt="" loading="lazy" />
                    ) : (
                      <span className={styles.thumb} aria-hidden="true" />
                    )}
                    <div>
                      <p className={styles.itemName}>{item.name}</p>
                      <p className={styles.itemMeta}>
                        {item.variantLabel} · {formatPrice(item.price)} × {item.quantity}
                      </p>
                    </div>
                    <p className={styles.itemTotal}>
                      {formatPrice(item.subtotal ?? String(Number(item.price) * item.quantity))}
                    </p>
                  </li>
                ))}
              </ul>
              <fieldset className={`${styles.options} ${styles.fieldset}`}>
                <legend className={`${styles.sectionTitle} ${styles.legend}`}>
                  Phương thức thanh toán
                </legend>
                {gateways.map((item) => (
                  <label className={styles.option} key={item.code}>
                    <input
                      type="radio"
                      name="payment-gateway"
                      aria-label={item.label}
                      checked={gateway === item.code}
                      disabled={submit.isPending || !item.configured}
                      onChange={() => {
                        submit.reset();
                        setGateway(item.code);
                      }}
                    />
                    <span>
                      <span className={styles.optionTitle}>{item.label}</span>
                      <span className={styles.optionText}>
                        {item.unavailableReason ?? gatewayHints[item.code]}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
            </section>
          )}
        </div>

        <aside className={styles.summary} aria-label="Tóm tắt đơn hàng">
          <h2 className={styles.summaryTitle}>Tóm tắt đơn hàng</h2>
          {quote ? (
            <>
              <p className={styles.row}>
                <span>Tiền hàng ({count} món)</span>
                <span>{formatPrice(quote.subtotalAmount)}</span>
              </p>
              <p className={styles.row}>
                <span>Giảm giá</span>
                <span>
                  {Number(quote.discountAmount) > 0 ? '-' : ''}
                  {formatPrice(quote.discountAmount)}
                </span>
              </p>
              <p className={styles.row}>
                <span>Phí vận chuyển</span>
                <span>{formatPrice(quote.shippingFeeAmount)}</span>
              </p>
              <p className={styles.total}>
                <span>Tổng thanh toán</span>
                <strong>{formatPrice(quote.totalAmount)}</strong>
              </p>
            </>
          ) : (
            <p className={styles.summaryNote}>Nhập email và địa chỉ để tính phí và tổng tiền.</p>
          )}
          {voucherDropped && (
            <p className={styles.notice} role="status">
              Mã giảm giá dành cho thành viên nên đã được gỡ. {loginLink} để dùng mã.
            </p>
          )}
          <label className={styles.option}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              disabled={submit.isPending}
            />
            <span className={styles.optionText}>
              Tôi đồng ý để F.R.E.Y.A. xử lý email, họ tên, số điện thoại và địa chỉ của tôi để giao
              và chăm sóc đơn hàng này, theo{' '}
              <Link to="/chinh-sach/bao-mat" target="_blank" rel="noopener">
                Chính sách bảo mật
              </Link>
              .
            </span>
          </label>
          <label className={styles.option}>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(event) => setMarketing(event.target.checked)}
              disabled={submit.isPending}
            />
            <span className={styles.optionText}>
              Nhận email về sản phẩm mới và khuyến mãi (không bắt buộc).
            </span>
          </label>
          {submit.error && (
            <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
              {submitUnknown ? (
                <>
                  {requestErrorText(submit.error, 'mutation')}{' '}
                  <Link to="/tra-cuu-don">Tra cứu đơn để kiểm tra</Link>
                </>
              ) : (
                submit.error.message
              )}
            </p>
          )}
          <button
            className={styles.cta}
            disabled={
              !quote ||
              !consent ||
              !selectedGateway?.configured ||
              !!quote.pendingOrder ||
              preview.isFetching ||
              submit.isPending
            }
            onClick={() => submit.mutate()}
          >
            {submit.isPending
              ? 'Đang tạo đơn…'
              : gateway === 'COD'
                ? 'Xác nhận đặt hàng (COD)'
                : `Xác nhận và sang ${selectedGateway?.label ?? 'thanh toán'}`}
          </button>
          {!consent && quote && (
            <p className={styles.summaryNote}>Tick ô đồng ý xử lý dữ liệu để đặt hàng.</p>
          )}
          <div className={styles.linkRow}>
            <Link to="/tra-cuu-don">Tra cứu đơn hàng</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
