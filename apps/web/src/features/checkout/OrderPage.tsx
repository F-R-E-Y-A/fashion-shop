import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import {
  ApiError,
  type ApiRequestOptions,
  classifyRequestError,
  formatDateTime,
  formatPrice,
  requestErrorText,
} from '@/core';
import { useAuth } from '@/features/account';
import { addToCart, cartKeys } from '@/features/cart';
import { restoreHeldPromotion } from '@/features/promotions';
import { RefundOptions, ReturnOrderPrompt } from '@/features/returns';
import { ReviewOrderPrompt } from '@/features/reviews';
import { ConfirmDialog, Pager } from '@/ui';

import styles from './Checkout.module.css';
import { CheckoutSteps } from './CheckoutPage.js';
import {
  guestOrderRequest,
  guestOrderToken,
  guestPrefill,
  guestScope,
  lastGuestOrder,
} from './guest-orders.js';
import { GuestSaveOrder } from './GuestSaveOrder.js';
import { OrderTimeline } from './OrderTimeline.js';
import { forgetCheckout, orderBadges, orderKeys, orderStatuses, type OrderView } from './types.js';
import {
  MY_ORDER_TABS,
  orderPageFrom,
  orderPageParams,
  orderTabFrom,
  useOrderHistory,
} from './use-order-history.js';

const paymentStatuses: Record<string, string> = {
  SUCCEEDED: 'Đã nhận tiền',
  FAILED: 'Giao dịch không thành công',
  EXPIRED: 'Hết hạn',
  CANCELLED: 'Đã hủy',
};
const shipmentStatuses: Record<string, string> = {
  PENDING: 'Chờ lấy hàng',
  IN_TRANSIT: 'Đang vận chuyển',
  DELIVERED: 'Đã giao',
  FAILED: 'Giao không thành công',
  RETURNED: 'Đã hoàn về shop',
};
const gatewayName = (code?: string | null) =>
  code === 'MOMO' ? 'MoMo' : code === 'MOMO_ATM' ? 'MoMo (thẻ)' : code === 'COD' ? 'COD' : 'VNPAY';

/**
 * Nguon du lieu trang don: thanh vien goi /orders kem JWT; khach vang lai goi /guest-orders kem ma
 * truy cap (ADR-236). Cung giao dien, khach khong co danh gia, doi tra va chon kenh hoan.
 */
export interface OrderSource {
  scope: string;
  base: '/orders' | '/guest-orders';
  request: <T>(path: string, options?: Omit<ApiRequestOptions, 'accessToken'>) => Promise<T>;
  guest?: boolean;
}

export function OrderPage() {
  const { id } = useParams();
  const { user, authenticatedRequest } = useAuth();
  const source = useMemo<OrderSource>(
    () => ({ scope: user!.id, base: '/orders', request: authenticatedRequest }),
    [user, authenticatedRequest],
  );
  // Dang dang nhap ma tra cuu don khach cua email khac: tai khoan khong co don nay (404) nhung the con
  // ma truy cap thi mo bang ma do. Hoi tai khoan truoc, vi don da luu vao tai khoan thi ma cu het dung.
  const guestToken = id ? guestOrderToken(id) : lastGuestOrder()?.token;
  return (
    <OrderDetail
      source={source}
      notFound={guestToken ? <GuestOrderPage saveOrder={false} /> : null}
    />
  );
}

/** Trang don cua khach vang lai: ma truy cap lay tu sessionStorage (luc dat hoac sau tra cuu OTP). */
export function GuestOrderPage({ saveOrder = true }: { saveOrder?: boolean }) {
  const { id } = useParams();
  const token = id ? guestOrderToken(id) : (lastGuestOrder()?.token ?? null);
  const source = useMemo<OrderSource | null>(
    () =>
      token
        ? {
            scope: guestScope(),
            base: '/guest-orders',
            request: guestOrderRequest(token),
            guest: true,
          }
        : null,
    [token],
  );
  if (!source)
    return (
      <div className={styles.page}>
        <p className={styles.eyebrow}>Đơn hàng</p>
        <h1 className={styles.title}>Không mở được đơn này trên trình duyệt này</h1>
        <p className={styles.lead}>
          Đơn mua không cần tài khoản chỉ mở được trong thẻ đã đặt. Tra cứu bằng mã đơn và email để
          xem lại, hoặc đăng nhập nếu đơn đã lưu vào tài khoản.
        </p>
        <div className={styles.linkRow}>
          <Link className={styles.cta} to="/tra-cuu-don">
            Tra cứu đơn hàng
          </Link>
          <Link to="/login">Đăng nhập</Link>
        </div>
      </div>
    );
  return <OrderDetail source={source} saveOrder={saveOrder} />;
}

function OrderDetail({
  source,
  saveOrder = false,
  notFound = null,
}: {
  source: OrderSource;
  /** Moi khach vang lai tao tai khoan de luu don; nguoi da dang nhap thi khong. */
  saveOrder?: boolean;
  /** Ve thay khi nguon nay khong co don (404). */
  notFound?: ReactNode;
}) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // The return query only locates an owned order; its response/status is never payment evidence.
  const reference = params.get('vnp_TxnRef') || params.get('orderId');
  const { scope, base, request, guest = false } = source;
  const client = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [confirmingRepay, setConfirmingRepay] = useState(false);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const repayButton = useRef<HTMLButtonElement>(null);
  const reconciledReturn = useRef('');
  const key = orderKeys.detail(scope, id || reference || '');
  const result = useQuery({
    queryKey: key,
    queryFn: () =>
      request<OrderView>(
        id ? `${base}/${id}` : `${base}/by-payment/${encodeURIComponent(reference!)}`,
      ),
    enabled: !!id || !!reference,
    // Don COD cho shop xac nhan cung phai tu cap nhat: de nguyen thi khach con thay nut "Hủy đơn" cua
    // don shop da xu ly, bam vao thi bi tu choi.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'PENDING_PAYMENT'
        ? 5000
        : status === 'PENDING_CONFIRMATION'
          ? 15_000
          : false;
    },
    gcTime: 0,
  });
  const order = result.data;
  useEffect(() => {
    if (order && order.status !== 'PENDING_PAYMENT' && order.checkoutFingerprint)
      forgetCheckout(scope, order.checkoutFingerprint);
  }, [order, scope]);
  const applyOrder = (data: OrderView) => {
    client.setQueryData(key, data);
    void client.invalidateQueries({ queryKey: cartKeys.all });
  };
  const action = useMutation({
    mutationFn: (input: { name: 'payments' | 'cancel' }) =>
      request<OrderView>(`${base}/${order!.id}/${input.name}`, {
        method: 'POST',
        ...(input.name === 'payments' ? { body: { idempotencyKey: crypto.randomUUID() } } : {}),
      }),
    onSuccess: applyOrder,
    // 409: don da doi trang thai o noi khac; doc lai de man hinh khop voi cau bao loi.
    onError: (error) => {
      if (error instanceof ApiError && error.body.statusCode === 409) void result.refetch();
    },
  });
  // BUG-078: doi soat ngam tach khoi thao tac cua khach; loi cua no chi con nghia khi don con cho.
  const reconcile = useMutation({
    mutationFn: (orderId: string) =>
      request<OrderView>(`${base}/${orderId}/reconcile`, { method: 'POST' }),
    onSuccess: applyOrder,
  });
  const reorder = useMutation({
    mutationFn: async (current: OrderView) => {
      let added = 0;
      const unavailableNames: string[] = [];
      let lastBusinessMessage: string | null = null;
      try {
        for (const item of current.items) {
          if (item.productAvailable === false) {
            unavailableNames.push(item.snapshot.name);
            continue;
          }
          try {
            await addToCart(item.variantId, item.quantity);
            added += 1;
          } catch (err) {
            if (err instanceof ApiError && [400, 404, 409, 422].includes(err.body.statusCode)) {
              unavailableNames.push(item.snapshot.name);
              lastBusinessMessage = [err.body.message].flat().join(' ');
              continue;
            }
            throw err;
          }
        }
      } finally {
        if (added > 0) {
          await client.invalidateQueries({ queryKey: cartKeys.all });
        }
      }
      return { added, total: current.items.length, unavailableNames, lastBusinessMessage };
    },
    onMutate: () => {
      setReorderError(null);
    },
    onSuccess: (outcome, current) => {
      if (outcome.added === 0) {
        setReorderError(
          outcome.total === 1 && outcome.lastBusinessMessage
            ? outcome.lastBusinessMessage
            : 'Không thể thêm sản phẩm vào giỏ vì các món trong đơn đã hết hàng hoặc ngừng bán.',
        );
        return;
      }
      const reorderNotice =
        outcome.unavailableNames.length > 0
          ? `Đã thêm ${outcome.added}/${outcome.total} sản phẩm từ đơn ${current.orderCode} vào giỏ. Không thêm được: ${outcome.unavailableNames.join(', ')}.`
          : `Đã thêm ${outcome.added} sản phẩm từ đơn ${current.orderCode} vào giỏ hàng.`;
      navigate('/gio-hang', { state: { reorderNotice } });
    },
    onError: (err) => {
      setReorderError(requestErrorText(err, 'mutation'));
    },
  });
  const startReconcile = reconcile.mutate;
  const returnOrderId = reference ? order?.id : undefined;
  useEffect(() => {
    if (returnOrderId && reconciledReturn.current !== reference) {
      reconciledReturn.current = reference!;
      startReconcile(returnOrderId);
    }
  }, [reference, returnOrderId, startReconcile]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (order?.status === 'CONFIRMED') void client.invalidateQueries({ queryKey: cartKeys.all });
  }, [order?.status, client]);
  const latestPayment = order?.payments[0];
  const deadline = order?.paymentDueAt;
  const linkActive = !latestPayment?.expiresAt || Date.parse(latestPayment.expiresAt) > now;
  const canRetry = deadline && Date.parse(deadline) - now >= 60_000;
  const seconds = deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)) : 0;
  const pending = order?.status === 'PENDING_PAYMENT';
  const codPending = order?.status === 'PENDING_CONFIRMATION';
  // Đối soát là việc của hệ thống: chạy ngầm khi khách quay về từ cổng, worker nền lo phần còn lại.
  // Khách không bao giờ phải tự bấm "kiểm tra thanh toán" — chuẩn Stripe/Shopee.
  const verifying = reconcile.isPending;
  const busy = action.isPending || verifying || reorder.isPending;
  const gatewayCancelled = pending && !verifying && latestPayment?.status === 'FAILED';
  // Don da roi PENDING_PAYMENT (IPN/worker chot) thi loi doi soat ngam het y nghia, khong giu alert do.
  const actionError = action.error ?? (pending ? reconcile.error : null);
  const paymentUrl =
    latestPayment && ['PENDING', 'PROCESSING'].includes(latestPayment.status)
      ? latestPayment.checkoutUrl
      : null;
  const gatewayLabel = gatewayName(latestPayment?.gateway);
  const isCod = latestPayment?.gateway === 'COD';
  const refunded = Number(order?.refundedAmount ?? 0);
  // May chu tinh canCancel (ke ca huy don da tra truoc khi shop xu ly, ADR-038); du lieu cu thi suy ra.
  const canCancel = order?.canCancel ?? (pending || codPending);
  const cancelImpacts = order?.cancelRefunds
    ? [
        `Hoàn ${formatPrice(order.totalAmount)} về ${gatewayLabel}; thời gian tiền về tài khoản tùy ngân hàng hoặc ví.`,
        'Không hoàn tác được: muốn mua lại phải đặt đơn mới.',
      ]
    : [
        'Hàng đang giữ cho đơn được nhả; sản phẩm vẫn ở giỏ để đặt lại sau.',
        'Không hoàn tác được.',
      ];
  // Khach tu huy don da tra nhung cong khong hoan va lenh hoan da chot that bai: tien da tru, chua
  // hoan, don van CANCELLED. Khong duoc bao "hang da nha, dat lai tu gio" nhu don chua tra.
  const refundOwed =
    order?.status === 'CANCELLED' &&
    !order.refundPending &&
    order.payments.some((payment) => payment.status === 'SUCCEEDED' && payment.gateway !== 'COD') &&
    refunded < Number(order.totalAmount);
  // Don da qua xac nhan/chot kho (consumePurchased) khong con mon trong gio: dung nut "Mua lai" them lai vao gio.
  const cartConsumed =
    ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(
      order?.status ?? '',
    ) ||
    Boolean(
      order?.history?.some((event) =>
        ['CONFIRMED', 'PROCESSING', 'SHIPPED', 'DELIVERED'].includes(event.status),
      ),
    ) ||
    Boolean(isCod && latestPayment?.status === 'FAILED');
  const canReorderFromCart =
    order?.status === 'CANCELLED' &&
    !cartConsumed &&
    refunded === 0 &&
    !order.refundPending &&
    !refundOwed;
  const canReorder =
    Boolean(order && order.items.length > 0) &&
    !order?.refundPending &&
    !refundOwed &&
    (order?.status === 'DELIVERED' ||
      order?.status === 'REFUNDED' ||
      order?.status === 'PARTIALLY_REFUNDED' ||
      (order?.status === 'CANCELLED' && cartConsumed));
  if (notFound && result.error && classifyRequestError(result.error, 'detail') === 'not-found')
    return notFound;
  return (
    <div className={styles.page}>
      {guest ? (
        <Link className={styles.back} to="/tra-cuu-don">
          ← Tra cứu đơn hàng
        </Link>
      ) : (
        <Link className={styles.back} to="/tai-khoan/don-hang">
          ← Đơn hàng của tôi
        </Link>
      )}
      <p className={styles.eyebrow}>Đơn hàng</p>
      <h1 className={styles.title}>Kết quả đặt hàng</h1>
      {latestPayment && !isCod && (
        <p className={styles.lead}>Trạng thái đơn được cập nhật tự động từ cổng thanh toán.</p>
      )}
      {pending && <CheckoutSteps current={3} />}
      {!id && !reference && (
        <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
          Thiếu mã tham chiếu thanh toán.
        </p>
      )}
      {result.isPending && (id || reference) && (
        <p className={styles.muted} role="status">
          Đang đọc kết quả từ hệ thống…
        </p>
      )}
      {result.error && (
        <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
          {requestErrorText(result.error, 'detail')}{' '}
          {classifyRequestError(result.error, 'detail') === 'unavailable' && (
            <button
              type="button"
              className={styles.sectionLink}
              onClick={() => void result.refetch()}
            >
              Thử lại
            </button>
          )}
        </p>
      )}
      {order && (
        <div className={styles.grid}>
          <div className={styles.main}>
            <section className={styles.statusCard} data-status={order.status}>
              <h2 className={styles.statusTitle}>{orderStatuses[order.status] || order.status}</h2>
              <p className={styles.meta}>
                <span>
                  Mã đơn <strong>{order.orderCode}</strong>
                </span>
                <span>Đặt lúc {formatDateTime(order.createdAt)}</span>
              </p>
              {pending &&
                (seconds ? (
                  <p className={styles.countdown} role="timer">
                    Thời gian giữ hàng còn{' '}
                    <strong>
                      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                    </strong>
                  </p>
                ) : null)}
              {pending && (
                <p className={styles.statusText} role="status">
                  {verifying
                    ? `Đang xác nhận thanh toán với ${gatewayLabel}… Trang sẽ tự cập nhật, bạn không cần làm gì thêm.`
                    : seconds
                      ? 'Hệ thống đang chờ xác nhận từ cổng thanh toán.'
                      : 'Đã hết hạn giữ hàng. Hệ thống đang đối soát kết quả.'}
                </p>
              )}
              {order.status === 'CONFIRMED' && (
                <p className={styles.statusText}>
                  Cảm ơn bạn! Shop đã nhận tiền và sẽ chuẩn bị hàng. Bạn có thể theo dõi đơn trong
                  mục Đơn hàng của tôi.
                  {order.cancelRefunds &&
                    ' Trước khi shop bắt đầu xử lý, bạn vẫn hủy được và nhận hoàn tiền tự động.'}
                </p>
              )}
              {(order.status === 'PROCESSING' || order.status === 'SHIPPED') && (
                <p className={styles.statusText}>
                  {isCod
                    ? `Shop đã xác nhận và đang giao. Chuẩn bị ${formatPrice(order.totalAmount)} tiền mặt khi nhận hàng. Đơn không còn hủy trực tuyến được; cần hủy thì liên hệ shop kèm mã đơn.`
                    : 'Shop đang đóng gói và giao hàng. Đơn không còn hủy trực tuyến được; cần hỗ trợ thì liên hệ shop kèm mã đơn.'}
                </p>
              )}
              {order.status === 'DELIVERED' && (
                <p className={styles.statusText}>
                  Đơn đã giao thành công. Cảm ơn bạn đã mua sắm tại cửa hàng!
                </p>
              )}
              {(order.status === 'REFUNDED' || order.status === 'PARTIALLY_REFUNDED') && (
                <p className={styles.statusText}>
                  Shop đã hoàn {formatPrice(String(refunded))}. Bạn có thể xem kênh nhận hoàn bên
                  dưới.
                </p>
              )}
              {!guest &&
                (order.status === 'DELIVERED' || order.status === 'PARTIALLY_REFUNDED') && (
                  <ReviewOrderPrompt orderId={order.id} />
                )}
              {!guest &&
                (order.status === 'DELIVERED' ||
                  order.status === 'PARTIALLY_REFUNDED' ||
                  order.status === 'REFUNDED') && (
                  <ReturnOrderPrompt orderId={order.id} orderCode={order.orderCode} />
                )}
              {guest && ['DELIVERED', 'PARTIALLY_REFUNDED'].includes(order.status) && (
                <p className={styles.notice} role="note">
                  <strong>Muốn trả hàng?</strong> Tạo tài khoản hoặc đăng nhập bằng đúng email đặt
                  đơn. Xác minh email xong, đơn tự vào{' '}
                  <Link to="/tai-khoan/don-hang">Đơn hàng của tôi</Link>; mở đơn và bấm “Yêu cầu trả
                  hàng”.
                </p>
              )}
              {guest && saveOrder && <GuestSaveOrder order={order} />}
              {order.refundPending && (
                <p className={styles.notice} role="status">
                  Đang xử lý hoàn tiền với {gatewayLabel}. Shop sẽ đối soát và cập nhật đơn; bạn
                  không cần làm gì thêm.
                </p>
              )}
              {order.status === 'PAYMENT_REVIEW' && (
                <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                  Cổng đã xác nhận nhận tiền nhưng đơn cần shop đối soát do hết hạn, hủy hoặc thanh
                  toán nhiều lần. Không thanh toán lại. Liên hệ shop kèm mã đơn để xử lý hoặc hoàn
                  tiền.
                </p>
              )}
              {codPending && (
                <p className={styles.statusText} role="status">
                  Cảm ơn bạn! Shop sẽ liên hệ xác nhận và giao hàng. Thanh toán tiền mặt cho nhân
                  viên khi nhận hàng.
                </p>
              )}
              {gatewayCancelled && (
                <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                  Bạn đã hủy thanh toán trên cổng. Đơn vẫn còn giữ đến hết hạn — bấm "Thanh toán
                  lại" khi còn đủ thời gian, hoặc "Hủy đơn".
                </p>
              )}
              {order.status === 'CANCELLED' && isCod && latestPayment?.status === 'FAILED' && (
                <p className={styles.statusText}>Đơn được hủy vì giao hàng không thành công.</p>
              )}
              {refundOwed && (
                <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                  Đơn đã hủy nhưng khoản {formatPrice(order.totalAmount)} đã thanh toán qua{' '}
                  {gatewayLabel} chưa được hoàn tự động. Shop sẽ hoàn thủ công; liên hệ shop kèm mã
                  đơn {order.orderCode} nếu cần hỗ trợ.
                </p>
              )}
              {order.status === 'CANCELLED' &&
                cartConsumed &&
                !order.refundPending &&
                !refundOwed &&
                refunded === 0 &&
                !(isCod && latestPayment?.status === 'FAILED') && (
                  <p className={styles.statusText}>
                    Đơn đã được hủy. Bạn có thể bấm Mua lại để thêm nhanh các sản phẩm còn hàng vào
                    giỏ.
                  </p>
                )}
              {canReorderFromCart && (
                <p className={styles.statusText}>
                  Hàng đã được nhả. Sản phẩm vẫn ở giỏ để bạn kiểm tra giá, tồn và đặt lại. Nếu đã
                  bị trừ tiền, hệ thống tự đối soát và chuyển đơn sang trạng thái cần shop xử lý;
                  liên hệ shop kèm mã đơn để được hỗ trợ sớm.
                </p>
              )}
            </section>

            {['PAYMENT_REVIEW', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(order.status) ||
            refundOwed ||
            refunded > 0 ? (
              guest ? (
                <p className={styles.notice} role="note">
                  Chọn kênh nhận hoàn cần đơn nằm trong tài khoản; hoặc liên hệ shop kèm mã đơn{' '}
                  {order.orderCode}.
                </p>
              ) : (
                <RefundOptions
                  key={order.id}
                  orderId={order.id}
                  onChange={() => void result.refetch()}
                />
              )
            ) : null}
            <OrderTimeline order={order} />

            {order.shipment && (
              <section className={styles.section} aria-labelledby="shipping-tracking-title">
                <h2 id="shipping-tracking-title" className={styles.sectionTitle}>
                  Theo dõi vận chuyển
                </h2>
                <div className={styles.shippingCard}>
                  <div className={styles.shippingHeader}>
                    <span className={styles.carrierBadge}>
                      Đơn vị vận chuyển: {order.shipment.carrierName || 'GHN'}{' '}
                      {order.shipment.isMock === false ? '(Thử nghiệm GHN)' : '(Mô phỏng Sandbox)'}
                    </span>
                    <span className={styles.trackingCode}>
                      Mã vận đơn:{' '}
                      <strong>{order.shipment.trackingNumber || 'Đang cập nhật'}</strong>
                    </span>
                  </div>
                  <p className={styles.shippingStatus}>
                    Trạng thái vận chuyển:{' '}
                    <strong>
                      {order.shipment.trackingNumber
                        ? shipmentStatuses[order.shipment.status]
                        : 'Đang tạo vận đơn'}
                    </strong>
                  </p>
                  {(order.shipment.statusNote || order.shipment.expectedDeliveryAt) && (
                    <p className={styles.muted}>
                      {/* Ghi chu da loc o may chu (ADR-122): hien nguyen van, khong doc carrierStatus. */}
                      {order.shipment.statusNote ? <span>{order.shipment.statusNote}</span> : null}
                      {order.shipment.statusNote && order.shipment.expectedDeliveryAt
                        ? ' · '
                        : null}
                      {order.shipment.expectedDeliveryAt ? (
                        <span>
                          Dự kiến giao: {formatDateTime(order.shipment.expectedDeliveryAt)}
                        </span>
                      ) : null}
                    </p>
                  )}
                  <div className={styles.shippingFooter}>
                    <span className={styles.muted}>
                      Cập nhật lần cuối: {formatDateTime(order.shipment.updatedAt)}
                    </span>
                    {(order.shipment.isMock ??
                    Boolean(order.shipment.trackingNumber?.includes('-SBX-'))) ? (
                      <span className={styles.sandboxNotice}>
                        (Vận đơn thử nghiệm sandbox nội bộ phục vụ đồ án Freya, không tra cứu trên
                        cổng thực tế)
                      </span>
                    ) : (
                      order.shipment.trackingNumber && (
                        <a
                          href={
                            order.shipment.carrierName?.toUpperCase() === 'GHTK'
                              ? `https://i.ghtk.vn/${order.shipment.trackingNumber}`
                              : `https://donhang.ghn.vn/?order_code=${order.shipment.trackingNumber}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className={styles.carrierLink}
                        >
                          Tra cứu vận đơn GHN ↗
                        </a>
                      )
                    )}
                  </div>
                </div>
              </section>
            )}

            {order.items.length > 0 && (
              <section className={styles.section}>
                <h2 className={styles.sectionTitle}>Sản phẩm</h2>
                <ul className={styles.items}>
                  {order.items.map((item) => (
                    <li className={styles.item} key={item.variantId}>
                      {item.snapshot.imageUrl ? (
                        <img
                          className={styles.thumb}
                          src={item.snapshot.imageUrl}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <span className={styles.thumb} aria-hidden="true" />
                      )}
                      <div>
                        <p className={styles.itemName}>
                          {item.productAvailable === false ? (
                            <>
                              {item.snapshot.name}
                              <span className={styles.itemMeta}> · Đã ngừng bán</span>
                            </>
                          ) : (
                            <Link to={`/san-pham/${item.snapshot.productSlug}`}>
                              {item.snapshot.name}
                            </Link>
                          )}
                        </p>
                        <p className={styles.itemMeta}>
                          {item.snapshot.variantLabel} · {formatPrice(item.price)} × {item.quantity}
                        </p>
                      </div>
                      <p className={styles.itemTotal}>
                        {formatPrice(String(Number(item.price) * item.quantity))}
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>Giao đến</h2>
              <p className={styles.address}>
                <strong>
                  {order.address.recipientName} · {order.address.phone}
                </strong>
                <br />
                {order.address.detailAddress}, {order.address.commune}, {order.address.province}
              </p>
            </section>
          </div>

          <aside className={styles.summary} aria-label="Thanh toán">
            <h2 className={styles.summaryTitle}>Thanh toán</h2>
            <p className={styles.row}>
              <span>Tiền hàng</span>
              <span>{formatPrice(order.subtotalAmount)}</span>
            </p>
            {Number(order.discountAmount) > 0 && (
              <p className={styles.row}>
                <span>Giảm giá</span>
                <span>−{formatPrice(order.discountAmount)}</span>
              </p>
            )}
            <p className={styles.row}>
              <span>Phí vận chuyển</span>
              <span>{formatPrice(order.shippingFeeAmount)}</span>
            </p>
            {!order.shipment?.expectedDeliveryAt && order.estimatedDeliveryAt && (
              <p className={styles.row}>
                <span>Dự kiến giao</span>
                <span>{formatDateTime(order.estimatedDeliveryAt)}</span>
              </p>
            )}
            <p className={styles.total}>
              <span>Tổng thanh toán</span>
              <strong>{formatPrice(order.totalAmount)}</strong>
            </p>
            {refunded > 0 && (
              <p className={styles.row}>
                <span>Đã hoàn</span>
                <span>−{formatPrice(order.refundedAmount!)}</span>
              </p>
            )}
            {order.payments.length > 0 && (
              <ul className={styles.payments} aria-label="Lần thanh toán">
                {order.payments.map((payment) => (
                  <li key={payment.id}>
                    <span>
                      {gatewayName(payment.gateway)} · <code>{payment.reference?.slice(-8)}</code>
                    </span>
                    <span className={styles.paymentStatus} data-status={payment.status}>
                      {payment.gateway === 'COD' && payment.status === 'PENDING'
                        ? 'Thu khi nhận hàng'
                        : payment.gateway === 'COD' && payment.status === 'FAILED'
                          ? 'Giao không thành công'
                          : (paymentStatuses[payment.status] ?? 'Chờ cổng xác nhận')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {/* Thanh toan lai/huy ma khong biet ket qua: KHONG moi bam lai (moi lan "thanh toan lai"
                mang khoa moi), chi cho doc lai trang thai don tu may chu. */}
            {actionError && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                {requestErrorText(actionError, 'mutation')}{' '}
                {classifyRequestError(actionError, 'mutation') === 'unknown' && (
                  <button
                    type="button"
                    className={styles.sectionLink}
                    onClick={() => {
                      action.reset();
                      reconcile.reset();
                      void result.refetch();
                    }}
                  >
                    Tải lại trạng thái đơn
                  </button>
                )}
              </p>
            )}
            {reorderError && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                {reorderError}
              </p>
            )}
            <div className={styles.actions}>
              {pending && seconds > 0 && linkActive && paymentUrl && (
                <a className={styles.cta} href={paymentUrl}>
                  Tiếp tục thanh toán {gatewayLabel}
                </a>
              )}
              {pending && canRetry && !paymentUrl && (
                <button
                  className={styles.cta}
                  disabled={busy}
                  onClick={() => action.mutate({ name: 'payments' })}
                >
                  Thanh toán lại
                </button>
              )}
              {canReorderFromCart && (
                <Link className={styles.cta} to="/gio-hang">
                  Đặt lại từ giỏ hàng
                </Link>
              )}
              {canReorder && (
                <button
                  type="button"
                  className={styles.cta}
                  disabled={busy}
                  onClick={() => reorder.mutate(order)}
                >
                  {reorder.isPending ? 'Đang thêm vào giỏ…' : 'Mua lại'}
                </button>
              )}
              {pending && canCancel && (
                <button
                  ref={repayButton}
                  type="button"
                  className={styles.textButton}
                  disabled={busy}
                  onClick={() => setConfirmingRepay(true)}
                >
                  Đổi cách thanh toán
                </button>
              )}
              {canCancel && (
                <button
                  ref={cancelButton}
                  className={styles.textButton}
                  disabled={busy}
                  onClick={() => setConfirmingCancel(true)}
                >
                  {action.isPending && action.variables?.name === 'cancel'
                    ? 'Đang hủy…'
                    : order.cancelRefunds
                      ? 'Hủy đơn và hoàn tiền'
                      : 'Hủy đơn'}
                </button>
              )}
            </div>
            {confirmingRepay && (
              <ConfirmDialog
                open
                title="Đổi cách thanh toán?"
                subject={`Đơn ${order.orderCode} chưa thanh toán`}
                impacts={[
                  'Đơn này được hủy. Sản phẩm vẫn ở giỏ để bạn chọn cách thanh toán khác rồi đặt lại.',
                  `Nếu đã trả tiền trên ${gatewayLabel} thì đừng đổi, hãy chờ hệ thống xác nhận.`,
                ]}
                confirmLabel="Hủy đơn và chọn lại"
                cancelLabel="Giữ đơn"
                pendingLabel="Đang hủy…"
                tone="danger"
                pending={action.isPending && action.variables?.name === 'cancel'}
                onConfirm={() =>
                  action.mutate(
                    { name: 'cancel' },
                    {
                      onSuccess: (data) => {
                        // Tien ve dung luc huy thi don sang can doi soat: o lai trang don de khach biet.
                        if (data.status !== 'CANCELLED') return;
                        if (data.checkoutFingerprint)
                          forgetCheckout(scope, data.checkoutFingerprint);
                        if (!guest) restoreHeldPromotion(data.id);
                        navigate('/thanh-toan', {
                          state: guest ? { guestPrefill: guestPrefill(data) } : null,
                        });
                      },
                      onSettled: () => setConfirmingRepay(false),
                    },
                  )
                }
                onClose={() => setConfirmingRepay(false)}
                returnFocusRef={repayButton}
              />
            )}
            {confirmingCancel && (
              <ConfirmDialog
                open
                title={order.cancelRefunds ? 'Hủy đơn và hoàn tiền?' : 'Hủy đơn này?'}
                subject={`Đơn ${order.orderCode}`}
                impacts={cancelImpacts}
                confirmLabel={order.cancelRefunds ? 'Hủy và hoàn tiền' : 'Hủy đơn'}
                cancelLabel="Giữ đơn"
                pendingLabel="Đang hủy…"
                tone="danger"
                pending={action.isPending && action.variables?.name === 'cancel'}
                onConfirm={() =>
                  action.mutate({ name: 'cancel' }, { onSettled: () => setConfirmingCancel(false) })
                }
                onClose={() => setConfirmingCancel(false)}
                returnFocusRef={cancelButton}
              />
            )}
            <div className={styles.linkRow}>
              {order.status !== 'CANCELLED' && <Link to="/gio-hang">Về giỏ hàng</Link>}
              <Link to="/">Tiếp tục mua sắm</Link>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export function OrdersPage() {
  const [params, setParams] = useSearchParams();
  const page = orderPageFrom(params.get('trang'));
  const tab = orderTabFrom(params.get('tab'));
  const result = useOrderHistory(page, tab);
  const data = result.data;
  return (
    <section aria-labelledby="orders-title">
      <h2 id="orders-title" className="sr-only">
        Đơn hàng của tôi
      </h2>
      <div className={styles.orderFilters} role="group" aria-label="Lọc đơn hàng theo trạng thái">
        {MY_ORDER_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={styles.orderFilter}
            aria-pressed={tab === item.key}
            onClick={() => setParams(orderPageParams(1, 1, item.key))}
          >
            {item.label}
          </button>
        ))}
      </div>
      {result.isPending && (
        <p className={styles.muted} role="status">
          Đang tải đơn hàng…
        </p>
      )}
      {result.error && (
        <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
          {requestErrorText(result.error, 'list')}{' '}
          {classifyRequestError(result.error, 'list') === 'unavailable' && (
            <button
              type="button"
              className={styles.sectionLink}
              onClick={() => void result.refetch()}
            >
              Thử lại
            </button>
          )}
        </p>
      )}
      {data?.total === 0 &&
        (tab === 'all' ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Bạn chưa có đơn hàng</p>
            <p className={styles.muted}>Đơn đã đặt và trạng thái thanh toán sẽ hiện ở đây.</p>
            <Link className={styles.emptyCta} to="/">
              Bắt đầu mua sắm
            </Link>
          </div>
        ) : (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>Không có đơn hàng nào ở mục này</p>
            <p className={styles.muted}>
              Thử chọn mục khác hoặc quay về xem toàn bộ lịch sử đơn hàng.
            </p>
            <button type="button" className={styles.emptyCta} onClick={() => setParams({})}>
              Xem tất cả đơn
            </button>
          </div>
        ))}
      {!!data?.items.length && (
        <ul className={styles.orders} aria-busy={result.isFetching}>
          {data.items.map((order) => {
            const count = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const thumbs = order.items.slice(0, 3);
            return (
              <li className={styles.orderCard} key={order.id}>
                <div className={styles.thumbs} aria-hidden="true">
                  {thumbs.map((item) =>
                    item.snapshot.imageUrl ? (
                      <img
                        key={item.variantId}
                        src={item.snapshot.imageUrl}
                        alt=""
                        loading="lazy"
                      />
                    ) : (
                      <span key={item.variantId} />
                    ),
                  )}
                  {order.items.length > 3 && <span>+{order.items.length - 3}</span>}
                </div>
                <div className={styles.orderInfo}>
                  <p className={styles.orderCode}>
                    <Link to={`/don-hang/${order.id}`}>{order.orderCode}</Link>
                  </p>
                  <p className={styles.muted}>
                    {formatDateTime(order.createdAt)} · {count} món
                  </p>
                  <span className={styles.badge} data-status={order.status}>
                    {orderBadges[order.status] || order.status}
                  </span>
                </div>
                <div className={styles.orderSide}>
                  <p className={styles.orderTotal}>{formatPrice(order.totalAmount)}</p>
                  <Link className={styles.orderLink} to={`/don-hang/${order.id}`}>
                    {order.status === 'PENDING_PAYMENT' ? 'Thanh toán' : 'Xem chi tiết'}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {data && (data.totalPages > 1 || page > 1) && (
        <Pager
          page={page}
          totalPages={data.totalPages}
          total={data.total}
          unit="đơn"
          onChange={(next) => setParams(orderPageParams(next, data.totalPages, tab))}
        />
      )}
    </section>
  );
}
