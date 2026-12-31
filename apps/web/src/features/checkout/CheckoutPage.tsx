import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
  ApiError,
  classifyRequestError,
  formatPrice,
  requestErrorCode,
  requestErrorText,
} from '@/core';
import {
  AddressForm,
  addressKeys,
  createAddress,
  type CreateAddressInput,
  listAddresses,
  updateAddress,
  useAuth,
} from '@/features/account';
import { type Cart, cartKeys } from '@/features/cart';
import { holdAppliedPromotion, useAppliedPromotion } from '@/features/promotions';
import { usePublicShopSettings } from '@/features/settings';

import styles from './Checkout.module.css';
import { TestCardNote } from './TestCardNote.js';
import {
  ADDRESS_REJECTED,
  checkoutKey,
  checkoutKeys,
  type GatewayCode,
  type OrderView,
  type Quote,
  rotateCheckoutKey,
} from './types.js';

const gatewayHints: Record<GatewayCode, string> = {
  VNPAY: 'Thẻ ATM nội địa, thẻ quốc tế hoặc quét mã VNPAY-QR.',
  MOMO: 'Thanh toán bằng ví MoMo.',
  MOMO_ATM: 'Thẻ ATM nội địa hoặc thẻ quốc tế qua trang MoMo, không cần ví.',
  COD: 'Nhân viên giao hàng thu tiền mặt khi bạn nhận hàng.',
};

const deliveryDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function formatEstimatedDeliveryDate(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : deliveryDateFormatter.format(parsed);
}

function shippingSummaryNote(quote: Quote, fallbackThreshold?: string): string {
  const parsedFallback = Number(fallbackThreshold);
  const threshold =
    quote.freeShippingThreshold ?? (Number.isFinite(parsedFallback) ? parsedFallback : 500_000);
  const freeClause =
    threshold <= 0
      ? '; miễn phí giao hàng nội địa cho mọi đơn hàng.'
      : `; miễn phí từ ${formatPrice(String(threshold))} tiền hàng sau giảm giá.`;
  return quote.shippingFeeSource === 'GHN'
    ? `Phí giao hàng tính theo GHN${freeClause}`
    : `Biểu phí giao hàng tiêu chuẩn${freeClause}`;
}

export function CheckoutSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ['Giỏ hàng', 'Xác nhận', 'Thanh toán'];
  return (
    <ol className={styles.steps} aria-label="Các bước đặt hàng">
      {steps.map((step, index) => (
        <li
          key={step}
          data-step={index + 1}
          aria-current={index + 1 === current ? 'step' : undefined}
          className={
            index + 1 === current ? styles.stepCurrent : index + 1 < current ? styles.stepDone : ''
          }
        >
          {step}
        </li>
      ))}
    </ol>
  );
}

export function CheckoutPage() {
  const { user, authenticatedRequest: request, getSessionEpoch, isMergingCart } = useAuth();
  const settings = usePublicShopSettings();
  // ADR-238 quyen loi 1: trang nay chi cho thanh vien (CheckoutEntry), nen dung nguong thanh vien.
  const freeShipNumber = Number(settings.memberFreeShipThreshold);
  const freeShipNote =
    Number.isFinite(freeShipNumber) && freeShipNumber <= 0
      ? 'Miễn phí giao hàng nội địa cho mọi đơn hàng.'
      : `Phí giao hàng tính theo địa chỉ giao hàng; thành viên được miễn phí từ ${formatPrice(settings.memberFreeShipThreshold)} tiền hàng sau giảm giá.`;
  const navigate = useNavigate();
  const client = useQueryClient();
  const [selected, setSelected] = useState('');
  const [preferredGateway, setGateway] = useState<GatewayCode | ''>('');
  const [addingAddress, setAddingAddress] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addressNotice, setAddressNotice] = useState<string | null>(null);
  const autoOpenedAddressForm = useRef(false);
  const addresses = useQuery({
    queryKey: addressKeys.list(user!.id),
    queryFn: () => listAddresses(request),
  });
  const addressId =
    selected || addresses.data?.find((a) => a.isDefault)?.id || addresses.data?.[0]?.id || '';
  // Chua co dia chi thi mo san form them ngay tai cho; chi tu dong mo mot lan.
  useEffect(() => {
    if (!autoOpenedAddressForm.current && addresses.data?.length === 0) {
      autoOpenedAddressForm.current = true;
      setAddingAddress(true);
    }
  }, [addresses.data]);
  const addAddress = useMutation({
    mutationFn: (data: CreateAddressInput) => createAddress(request, data),
    onSuccess: async (created) => {
      chooseAddress(created.id);
      setAddingAddress(false);
      setAddressNotice('Đã thêm địa chỉ giao hàng.');
      await client.invalidateQueries({ queryKey: addressKeys.list(user!.id) });
    },
  });
  // Uu dai khach chon o gio (sessionStorage). Chi gui ma/id; so tien do may chu tinh lai (UC-07.2).
  // BUG-070: kiem tra khop userId va cartId (neu gio da co trong cache) de khong mang uu dai tu gio/tai khoan khac.
  const { applied, removePromotion } = useAppliedPromotion();
  const cartScope =
    typeof getSessionEpoch === 'function'
      ? `${user?.id ?? 'guest'}:${getSessionEpoch()}`
      : undefined;
  const cachedCart = client.getQueryData<Cart>(cartKeys.current(cartScope));
  const appliedMatchesSession =
    Boolean(applied) &&
    (!applied?.userId || applied.userId === user?.id) &&
    (!applied?.cartId || !cachedCart?.cartId || applied.cartId === cachedCart.cartId);
  const activeApplied = appliedMatchesSession ? applied : null;
  useEffect(() => {
    if (applied && !appliedMatchesSession) {
      removePromotion();
    }
  }, [applied, appliedMatchesSession, removePromotion]);
  const discountBody =
    activeApplied?.kind === 'VOUCHER'
      ? { voucherCode: activeApplied.code }
      : activeApplied
        ? { promotionId: activeApplied.id }
        : {};
  const key = checkoutKeys.preview(
    user!.id,
    addressId,
    activeApplied ? `${activeApplied.kind}:${activeApplied.id}` : '',
  );
  const preview = useQuery({
    queryKey: key,
    queryFn: () =>
      request<Quote>('/checkout/preview', {
        method: 'POST',
        body: { addressId, ...discountBody },
      }),
    // ADR-237: vua dang nhap tu trang thanh toan thi cho gop gio xong moi bao gia, de khong bao
    // "chua chon san pham" hay bao gia gio cu roi dinh QUOTE_CHANGED khi dat.
    enabled: !!addressId && !isMergingCart,
    refetchOnWindowFocus: true,
    staleTime: 0,
    gcTime: 0,
  });
  const submit = useMutation({
    mutationKey: checkoutKeys.all,
    mutationFn: async () => {
      const { fingerprint, items } = preview.data!;
      const send = () =>
        request<OrderView>('/checkout/orders', {
          method: 'POST',
          body: {
            addressId,
            ...discountBody,
            gateway,
            fingerprint,
            idempotencyKey: checkoutKey(user!.id, fingerprint, gateway),
            // Chi de may chu neu ten mon vua het neu gio da doi; gia van tinh lai o may chu.
            // Truong chi de chan doan: gio qua tran DTO thi bo, khong de don hop le bi tu choi.
            items:
              items.length <= 100
                ? items.map(({ variantId, quantity }) => ({ variantId, quantity }))
                : undefined,
          },
        });
      try {
        const order = await send();
        // Chi don da huy moi xoay khoa: don da thanh toan/dang xu ly la don that cua khoa nay, dan
        // khach toi do thay vi gui lai (gui lai co the tao don thu hai cho cung gio).
        if (order.status !== 'CANCELLED') return order;
      } catch (error) {
        if (!(error instanceof ApiError && error.body.code === 'IDEMPOTENCY_PAYLOAD_MISMATCH'))
          throw error;
      }
      // BUG-075: khoa cu tra lai don da huy (o tab khac) hoac da gan noi dung khac. Khoa moi khong
      // tao don trung: may chu tra lai don dang cho cung gio neu co. Chi gui lai mot lan.
      rotateCheckoutKey(user!.id, fingerprint, gateway);
      return send();
    },
    onSuccess: (order) => {
      if (activeApplied) holdAppliedPromotion(order.id, activeApplied);
      removePromotion(); // uu dai da dung cho don nay, khong mang sang don sau
      navigate(`/don-hang/${order.id}`, { replace: true });
      const url = order.payments.find((p) => p.checkoutUrl)?.checkoutUrl;
      if (url) window.location.assign(url);
    },
    onError: (error) => {
      void client.invalidateQueries({ queryKey: key });
      // Khach khac vua giu het mon: tai lai gio de trang gio hien dung ton con lai (ADR-120).
      if (error instanceof ApiError && error.body.code === 'OUT_OF_STOCK')
        void client.invalidateQueries({ queryKey: cartKeys.all });
    },
  });
  // ADR-239: sua dia chi bi don vi van chuyen tu choi ngay tai trang thanh toan, roi tinh lai don.
  const editAddress = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CreateAddressInput }) =>
      updateAddress(request, id, data),
    onSuccess: async () => {
      setEditingAddressId(null);
      submit.reset();
      setAddressNotice('Đã cập nhật địa chỉ giao hàng.');
      await client.invalidateQueries({ queryKey: addressKeys.list(user!.id) });
      await client.invalidateQueries({ queryKey: key });
    },
  });
  // BUG-076: loi lan dat truoc thuoc dia chi/cong cu; giu lai thi che mat loi preview cua lua chon moi.
  function chooseAddress(id: string) {
    submit.reset();
    setEditingAddressId(null);
    setSelected(id);
  }
  function chooseGateway(code: GatewayCode) {
    submit.reset();
    setGateway(code);
  }
  // Don vi van chuyen tu choi dia chi (ADR-239): an don du kien cu de nut dat bi khoa, chi o can sua.
  const addressRejection: Error | null = ADDRESS_REJECTED.has(requestErrorCode(preview.error) ?? '')
    ? preview.error
    : ADDRESS_REJECTED.has(requestErrorCode(submit.error) ?? '')
      ? submit.error
      : null;
  const quote: Quote | undefined = addressRejection ? undefined : preview.data;
  const editingAddress = addresses.data?.find((item) => item.id === editingAddressId);
  // Giỏ chưa có món được tick "Chọn mua" hoặc món hết hàng — dẫn về giỏ thay vì báo lỗi khô.
  // Xét theo code, không theo 422: địa chỉ chưa có biểu phí cũng là 422 và phải hiện đúng lý do (Issue #66).
  const selectionMissing =
    preview.error instanceof ApiError && preview.error.body.code === 'SELECTION_REQUIRED';
  // Mon vua het: loi da ghi ten mon, chi can dan ve gio de bo chon/giam so luong.
  const soldOut = submit.error instanceof ApiError && submit.error.body.code === 'OUT_OF_STOCK';
  const previewSoldOut =
    preview.error instanceof ApiError && preview.error.body.code === 'OUT_OF_STOCK';
  // Gio giu cache 30 giay: tai lai de trang gio hien dung ton con lai khi khach quay ve.
  useEffect(() => {
    if (previewSoldOut) void client.invalidateQueries({ queryKey: cartKeys.all });
  }, [previewSoldOut, client]);
  // Ma het luot/het han, gio khong con du dieu kien, hoac uu dai giam tong thanh toan ve <= 0: cho khach bo uu dai va tinh lai.
  const isDiscountDropError = (error: unknown) =>
    error instanceof ApiError &&
    (error.body.code === 'DISCOUNT_INVALID' ||
      (error.body.code === 'INVALID_ORDER_TOTAL' && Boolean(activeApplied)));
  const discountInvalid = isDiscountDropError(preview.error) || isDiscountDropError(submit.error);
  const dropDiscount = () => {
    submit.reset();
    removePromotion();
  };
  // Khong doc duoc don du kien (mat mang, het gio, 5xx): gio hang khong sai, chi can tinh lai.
  const previewUnavailable =
    !!preview.error && classifyRequestError(preview.error, 'detail') === 'unavailable';
  // Gui don ma khong biet ket qua (mat mang, het gio, 5xx): don co the da duoc tao. Khoa yeu cau
  // giu trong sessionStorage theo fingerprint (checkoutKey) va may chu tra lai don cu cho cung
  // khoa, nen xac nhan lai khong tao don thu hai; van chi khach xem danh sach don truoc.
  const submitUnknown =
    !!submit.error && classifyRequestError(submit.error, 'mutation') === 'unknown';
  const offeredGateways = quote?.gateways ?? [
    { code: 'VNPAY' as const, label: 'VNPAY', configured: quote?.paymentConfigured ?? false },
  ];
  // COD bi tat vi chong bom (ADR-038) van hien kem ly do, khong bien mat khong loi giai thich.
  const gateways = offeredGateways.filter(
    (item) => item.configured || item.code === 'VNPAY' || !!item.unavailableReason,
  );
  // BUG-076: preview moi co the bo hoac tat cong khach da chon; khi do quay ve cong dung duoc.
  const preferredUsable = gateways.some(
    (item) => item.code === preferredGateway && item.configured,
  );
  const gateway: GatewayCode =
    (preferredUsable && preferredGateway) ||
    gateways.find((item) => item.configured)?.code ||
    'VNPAY';
  const selectedGateway = gateways.find((item) => item.code === gateway);
  const count = quote?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  return (
    <div className={styles.page}>
      <Link className={styles.back} to="/gio-hang">
        ← Quay lại giỏ hàng
      </Link>
      <p className={styles.eyebrow}>Thanh toán</p>
      <h1 className={styles.title}>Xác nhận đơn hàng</h1>
      <p className={styles.lead}>
        Giá và tồn được kiểm tra lại trước khi đặt. Hàng chỉ được giữ khi xác nhận sang thanh toán.
      </p>
      <CheckoutSteps current={2} />
      <div className={styles.grid}>
        <div className={styles.main}>
          <section className={styles.section}>
            <div className={styles.sectionHead}>
              <h2 className={styles.sectionTitle}>
                <span className={styles.stepIndex} aria-hidden="true">
                  01
                </span>
                Địa chỉ giao hàng
              </h2>
              <div className={styles.sectionActions}>
                {!addingAddress && (
                  <button
                    type="button"
                    className={styles.sectionLink}
                    onClick={() => {
                      setEditingAddressId(null);
                      setAddingAddress(true);
                    }}
                  >
                    + Thêm địa chỉ
                  </button>
                )}
                <Link className={styles.sectionLink} to="/tai-khoan/dia-chi">
                  Sổ địa chỉ
                </Link>
              </div>
            </div>
            {addresses.isPending && (
              <p className={styles.muted} role="status">
                Đang tải địa chỉ…
              </p>
            )}
            {addresses.error && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                {requestErrorText(addresses.error, 'list')}{' '}
                <button
                  type="button"
                  className={styles.sectionLink}
                  onClick={() => void addresses.refetch()}
                >
                  Tải lại địa chỉ
                </button>
              </p>
            )}
            {addresses.data?.length === 0 && (
              <p className={styles.notice}>Chưa có địa chỉ giao hàng. Thêm địa chỉ để tiếp tục.</p>
            )}
            {addressNotice && (
              <p className={`${styles.notice} ${styles.noticeSuccess}`} role="status">
                {addressNotice}
              </p>
            )}
            {addingAddress && (
              <AddressForm
                isSaving={addAddress.isPending}
                onCancel={() => setAddingAddress(false)}
                onSave={(data) => addAddress.mutateAsync(data).then(() => undefined)}
              />
            )}
            {addressRejection && !editingAddress && (
              <p
                className={`${styles.notice} ${styles.noticeDanger}`}
                role="alert"
                data-testid="address-rejected"
              >
                {addressRejection.message}{' '}
                <button
                  type="button"
                  className={styles.sectionLink}
                  onClick={() => {
                    setAddingAddress(false);
                    setEditingAddressId(addressId);
                  }}
                >
                  Sửa địa chỉ
                </button>
              </p>
            )}
            {editingAddress && (
              <AddressForm
                key={editingAddress.id}
                address={editingAddress}
                rejection={addressRejection}
                isSaving={editAddress.isPending}
                onCancel={() => setEditingAddressId(null)}
                onSave={(data) =>
                  editAddress.mutateAsync({ id: editingAddress.id, data }).then(() => undefined)
                }
              />
            )}
            <div className={styles.options}>
              {addresses.data?.map((address) => (
                <label className={styles.option} key={address.id}>
                  <input
                    type="radio"
                    name="address"
                    checked={addressId === address.id}
                    onChange={() => chooseAddress(address.id)}
                    disabled={submit.isPending}
                  />
                  <span>
                    <span className={styles.optionTitle}>
                      {address.recipientName} · {address.phone}
                      {address.isDefault && <span className={styles.tag}>Mặc định</span>}
                    </span>
                    <span className={styles.optionText}>
                      {address.detailAddress}, {address.administrativeArea.name},{' '}
                      {address.administrativeArea.province?.name}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>

          {/* isPending: ca luc dang goi lan luc bi treo vi mat mang ma chua co don du kien (ADR-115). */}
          {preview.isPending && !!addressId && (
            <p className={styles.muted} role="status">
              Đang cập nhật giá và phí vận chuyển…
            </p>
          )}
          {/* Loi gui don chi hien trong khung tom tat (can quote); khong co quote thi loi preview
              phai hien, neu khong trang khong con loi nao (BUG-076). */}
          {preview.error && (!submit.error || !quote) && selectionMissing && (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>Chưa chọn sản phẩm để thanh toán</p>
              <p className={styles.muted}>
                Vào giỏ hàng tick ô "Chọn mua" cho sản phẩm còn hàng, rồi quay lại đây để đặt.
              </p>
              <Link className={styles.emptyCta} to="/gio-hang">
                Về giỏ hàng chọn mua
              </Link>
            </div>
          )}
          {discountInvalid && (
            <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
              {(preview.error ?? submit.error)?.message}{' '}
              <button type="button" className={styles.sectionLink} onClick={dropDiscount}>
                Bỏ ưu đãi và tính lại
              </button>
            </p>
          )}
          {/* Don du kien khong doc duoc thi nut dat bi khoa: luon hien cach tinh lai, ke ca khi
              lan gui don truoc do cung loi (mat mang lam hong ca hai). */}
          {preview.error &&
            (!submit.error || previewUnavailable || !quote) &&
            !selectionMissing &&
            !discountInvalid &&
            !addressRejection && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                {requestErrorText(preview.error, 'detail')}{' '}
                {previewUnavailable ? (
                  <button
                    type="button"
                    className={styles.sectionLink}
                    onClick={() => void preview.refetch()}
                  >
                    Tính lại đơn
                  </button>
                ) : preview.error instanceof ApiError &&
                  preview.error.body.code === 'PENDING_ORDER_EXISTS' ? (
                  <Link to="/tai-khoan/don-hang">Xem đơn đang chờ</Link>
                ) : (
                  <Link to="/gio-hang">Về giỏ hàng để kiểm tra</Link>
                )}
              </p>
            )}

          {quote && (
            <section className={styles.section}>
              <div className={styles.sectionHead}>
                <h2 className={styles.sectionTitle}>
                  <span className={styles.stepIndex} aria-hidden="true">
                    02
                  </span>
                  Sản phẩm đã chọn
                </h2>
                <span className={styles.muted}>{count} món</span>
              </div>
              <ul className={styles.items}>
                {quote.items.map((item) => (
                  <li className={styles.item} key={item.variantId}>
                    {item.imageUrl ? (
                      <img className={styles.thumb} src={item.imageUrl} alt="" loading="lazy" />
                    ) : (
                      <span className={styles.thumb} aria-hidden="true" />
                    )}
                    <div>
                      <p className={styles.itemName}>
                        {item.productSlug ? (
                          <Link to={`/san-pham/${item.productSlug}`}>{item.name}</Link>
                        ) : (
                          item.name
                        )}
                      </p>
                      <p className={styles.itemMeta}>
                        {item.variantLabel} · {formatPrice(item.price)} × {item.quantity}
                      </p>
                      {item.previousPrice !== undefined && (
                        <p
                          className={
                            item.priceChange === 'DOWN' ? styles.priceDown : styles.priceUp
                          }
                        >
                          {item.priceChange === 'DOWN'
                            ? `Vừa giảm từ ${formatPrice(item.previousPrice)}`
                            : `Giá tăng từ ${formatPrice(item.previousPrice)}`}
                        </p>
                      )}
                    </div>
                    <p className={styles.itemTotal}>
                      {formatPrice(item.subtotal ?? String(Number(item.price) * item.quantity))}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {quote && (
            <section className={styles.section}>
              <fieldset className={`${styles.options} ${styles.fieldset}`}>
                <legend className={`${styles.sectionTitle} ${styles.legend}`}>
                  <span className={styles.stepIndex} aria-hidden="true">
                    03
                  </span>
                  Phương thức thanh toán
                </legend>
                {gateways.map((item) => (
                  <label className={styles.option} key={item.code}>
                    <input
                      type="radio"
                      name="payment-gateway"
                      aria-label={item.label}
                      value={item.code}
                      checked={gateway === item.code}
                      disabled={submit.isPending || !item.configured}
                      onChange={() => chooseGateway(item.code)}
                    />
                    <span>
                      <span className={styles.optionTitle}>
                        {item.label}
                        {!item.configured &&
                          (item.unavailableReason
                            ? ' — không áp dụng cho đơn này'
                            : ' — chưa sẵn sàng')}
                      </span>
                      <span className={styles.optionText}>
                        {item.unavailableReason ?? gatewayHints[item.code]}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <TestCardNote gateway={selectedGateway} />
              <div className={styles.orderNote} role="note" aria-label="Lưu ý đặt hàng">
                <p className={styles.orderNoteTitle}>Lưu ý đặt hàng &amp; giao nhận</p>
                <p className={styles.orderNoteBody}>
                  {gateway === 'COD'
                    ? 'Shop sẽ gọi xác nhận trong 3 ngày rồi giao hàng; thanh toán tiền mặt khi nhận hàng.'
                    : `Thanh toán qua ${selectedGateway?.label} trong ${quote.payMinutes ?? quote.holdMinutes} phút; hàng được giữ ${quote.holdMinutes} phút để chờ cổng xác nhận. Tải lại trang hoặc thử lại không gia hạn.`}
                </p>
              </div>
            </section>
          )}
          {!quote && !selectionMissing && !preview.isError && addresses.data?.length === 0 && (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>
                <span className={styles.stepIndex} aria-hidden="true">
                  02
                </span>
                Phương thức thanh toán
              </h2>
              <div className={styles.orderNote} role="note" aria-label="Lưu ý đặt hàng">
                <p className={styles.orderNoteTitle}>Lưu ý đặt hàng &amp; giao nhận</p>
                <p className={styles.orderNoteBody}>
                  Hỗ trợ thanh toán khi nhận hàng (COD) và thanh toán trực tuyến (VNPAY, MoMo). Lưu
                  địa chỉ giao hàng để xem lựa chọn khả dụng và tính phí vận chuyển.
                </p>
              </div>
            </section>
          )}
        </div>

        {!quote && !selectionMissing && !preview.isError && addresses.data?.length === 0 && (
          <aside className={styles.summary} aria-label="Tóm tắt đơn hàng">
            <h2 className={styles.summaryTitle}>Tóm tắt đơn hàng</h2>
            <p className={styles.row}>
              <span>Phí vận chuyển</span>
              <span>Tính sau khi thêm địa chỉ</span>
            </p>
            <p className={styles.summaryNote}>{freeShipNote}</p>
            <p className={styles.total}>
              <span>Tổng thanh toán</span>
              <strong className={styles.totalPending}>Chờ địa chỉ</strong>
            </p>
            <button type="button" className={styles.cta} disabled>
              Thêm địa chỉ để đặt hàng
            </button>
            <div className={styles.linkRow}>
              <Link to="/tai-khoan/don-hang">Xem đơn hàng của tôi</Link>
            </div>
          </aside>
        )}

        {quote && (
          <aside className={styles.summary} aria-label="Tóm tắt đơn hàng">
            <h2 className={styles.summaryTitle}>Tóm tắt đơn hàng</h2>
            <p className={styles.row}>
              <span>Tiền hàng ({count} món)</span>
              <span>{formatPrice(quote.subtotalAmount)}</span>
            </p>
            <label className={styles.promotion}>
              Khuyến mãi
              <input
                className={styles.promotionInput}
                aria-label="Khuyến mãi"
                value={quote.appliedDiscount?.code ?? quote.appliedDiscount?.name ?? ''}
                readOnly
                disabled={!quote.appliedDiscount}
                placeholder="Chưa áp dụng"
              />
            </label>
            {applied && (
              <button
                type="button"
                className={styles.sectionLink}
                onClick={dropDiscount}
                disabled={submit.isPending}
              >
                Gỡ ưu đãi
              </button>
            )}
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
            {quote.estimatedDeliveryAt && (
              <p className={styles.row}>
                <span>Dự kiến giao</span>
                <span>{formatEstimatedDeliveryDate(quote.estimatedDeliveryAt)}</span>
              </p>
            )}
            <p className={styles.summaryNote}>
              {shippingSummaryNote(quote, settings.memberFreeShipThreshold)}
            </p>
            <p className={styles.total}>
              <span>Tổng thanh toán</span>
              <strong>{formatPrice(quote.totalAmount)}</strong>
            </p>
            {quote.pendingOrder && (
              <p className={styles.notice} role="alert">
                Bạn còn đơn {quote.pendingOrder.orderCode} đang chờ thanh toán. Mỗi lần chỉ giữ hàng
                cho một đơn:{' '}
                <Link to={`/don-hang/${quote.pendingOrder.id}`}>tiếp tục hoặc hủy đơn đó</Link>{' '}
                trước khi đặt đơn mới.
              </p>
            )}
            {!selectedGateway?.configured && (
              <p className={styles.notice} role="status">
                Cổng {selectedGateway?.label} chưa sẵn sàng. Bạn có thể xem đơn dự kiến và quay lại
                thanh toán sau.
              </p>
            )}
            {submit.error && !discountInvalid && (
              <p className={`${styles.notice} ${styles.noticeDanger}`} role="alert">
                {submitUnknown ? (
                  <>
                    {requestErrorText(submit.error, 'mutation')}{' '}
                    <Link to="/tai-khoan/don-hang">Mở danh sách đơn để kiểm tra</Link>
                  </>
                ) : (
                  <>
                    {submit.error.message}{' '}
                    {soldOut ? (
                      <Link to="/gio-hang">Về giỏ hàng</Link>
                    ) : (
                      'Kiểm tra lại thông tin rồi xác nhận lại.'
                    )}
                  </>
                )}
              </p>
            )}
            <button
              className={styles.cta}
              disabled={
                !selectedGateway?.configured ||
                !!quote.pendingOrder ||
                preview.isFetching ||
                preview.isError ||
                submit.isPending
              }
              onClick={() => submit.mutate()}
            >
              {submit.isPending
                ? 'Đang tạo đơn…'
                : gateway === 'COD'
                  ? 'Xác nhận đặt hàng (COD)'
                  : `Xác nhận và sang ${selectedGateway?.label}`}
            </button>
            {preview.isFetching && (
              <p className={styles.summaryNote} role="status">
                Đang cập nhật giá và phí vận chuyển…
              </p>
            )}
            <div className={styles.linkRow}>
              <Link to="/tai-khoan/don-hang">Xem đơn hàng của tôi</Link>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
