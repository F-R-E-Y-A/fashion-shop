import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  clearCartMergeNotice,
  formatPrice,
  onCartMergeNotice,
  peekCartMergeNotice,
  requestErrorText,
} from '@/core';
import { useOptionalAuth } from '@/features/account';
import { getProductDetail, productKeys } from '@/features/products';
import { PromotionField } from '@/features/promotions';
import { getPublicShopSettings, settingsKeys } from '@/features/settings';
import { ConfirmDialog, ErrorNote, VariantPicker } from '@/ui';

import {
  acknowledgeCartPrice,
  Cart,
  cartKeys,
  clearCart,
  getCart,
  removeCartItem,
  removeCartItems,
  selectAllCartItems,
  selectCartItem,
  switchCartItemVariant,
  updateCartItem,
} from '../api/cart.api.js';
import { useAddToCart } from '../api/useAddToCart.js';
import { useCartMutation } from '../api/useCartMutation.js';
import { useCartOffers } from '../api/useCartOffers.js';
import { CartSuggestions } from '../components/CartSuggestions.js';
import { cartMergeNoticeText } from './cart-merge-notice.js';
import styles from './CartPage.module.css';

/** Bieu tuong net manh dung trong dong hang; trang tri nen an voi trinh doc man hinh. */
function LineIcon({ d }: { d: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}

function Crumb() {
  return (
    <nav className={styles.crumb} aria-label="Đường dẫn">
      <Link to="/">Trang chủ</Link>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Giỏ hàng</span>
    </nav>
  );
}

/**
 * Thanh tien do toi muc mien phi giao, chi de khach biet con thieu bao nhieu. Nguong lay tu cai dat
 * cua hang; may chu so voi tien hang sau giam gia (dung so dang hien o dong tong) va van tinh phi that
 * o buoc thanh toan. Nguong hoac so tien khong doc duoc thi an han, khong doan.
 */
function FreeShipProgress({
  amount,
  threshold,
  memberThreshold,
}: {
  amount: string;
  threshold: string;
  /** ADR-238: chi truyen cho khach khi nguong thanh vien thap hon; hien loi moi dang nhap. */
  memberThreshold?: string;
}) {
  const goal = Number(threshold);
  const value = Number(amount);
  if (!threshold || !Number.isFinite(goal) || !Number.isFinite(value)) return null;
  if (goal <= 0) {
    return (
      <div className={`${styles.ship} ${styles.shipFree}`}>
        <p className={styles.shipText}>
          <LineIcon d="M20 6 9 17l-5-5" />
          <b>Miễn phí giao hàng nội địa cho mọi đơn.</b>
        </p>
      </div>
    );
  }
  const reached = value >= goal;
  const percent = Math.min(100, Math.max(0, Math.round((value / goal) * 100)));
  return (
    <div className={reached ? `${styles.ship} ${styles.shipFree}` : styles.ship}>
      <p className={styles.shipText}>
        {reached ? (
          <>
            <LineIcon d="M20 6 9 17l-5-5" />
            <b>Đơn đã đủ mức miễn phí giao hàng.</b>
          </>
        ) : (
          <span>
            Thêm <b>{formatPrice((goal - value).toFixed(2))}</b> nữa để được miễn phí giao hàng.
          </span>
        )}
      </p>
      <span
        className={styles.shipBar}
        role="progressbar"
        aria-label={`Tiến độ tới mức miễn phí giao hàng ${formatPrice(threshold)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <i style={{ width: `${percent}%` }} />
      </span>
      {memberThreshold && !reached && (
        <p className={styles.shipMember}>
          <Link to="/login" state={{ from: '/gio-hang' }}>
            Đăng nhập
          </Link>{' '}
          {Number(memberThreshold) <= 0 ? (
            'để được miễn phí giao hàng mọi đơn.'
          ) : (
            <>
              để được miễn phí giao hàng từ <b>{formatPrice(memberThreshold)}</b>.
            </>
          )}
        </p>
      )}
    </div>
  );
}

/** Tai bien the cua san pham chi khi khach mo bang doi phan loai. */
function VariantSwitch({
  item,
  pending,
  onConfirm,
  onAdd,
  onPreview,
  onCancel,
}: {
  item: Cart['items'][number];
  pending: boolean;
  onConfirm: (toVariantId: string) => void;
  onAdd: (variantId: string) => void;
  onPreview: (imageUrl: string | null) => void;
  onCancel: () => void;
}) {
  const product = useQuery({
    queryKey: productKeys.detail(item.productSlug),
    queryFn: () => getProductDetail(item.productSlug),
    refetchOnMount: 'always',
  });
  // isPending: ca luc dang goi lan luc bi treo vi mat mang ma chua co du lieu (ADR-115).
  if (product.isPending) return <p className={styles.variantNote}>Đang tải phân loại…</p>;
  if (!product.data) {
    return (
      <p className={styles.variantNote} role="alert">
        Không tải được phân loại.{' '}
        <button type="button" className={styles.linkButton} onClick={onCancel}>
          Đóng
        </button>
      </p>
    );
  }
  return (
    <VariantPicker
      colors={product.data.colors}
      variants={product.data.variants.map((variant) => ({
        id: variant.id,
        colorCode: variant.colorCode,
        sizeCode: variant.sizeCode,
        priceLabel: formatPrice(variant.price),
        availableQuantity: variant.availableQuantity ?? null,
      }))}
      currentVariantId={item.variantId}
      pending={pending}
      showStockBySize
      onConfirm={onConfirm}
      onAdd={onAdd}
      onColorChange={(code) =>
        onPreview(product.data.images.find((image) => image.colorCode === code)?.url ?? null)
      }
      onCancel={onCancel}
    />
  );
}

function CartItemRow({
  item,
  onUpdate,
  onRemove,
  onSelect,
  onSwitch,
  onAddVariant,
  onAcceptPrice,
  editing,
  onEdit,
  switching,
  busy,
}: {
  item: Cart['items'][number];
  onUpdate: (variantId: string, qty: number) => void;
  onRemove: (variantId: string) => void;
  onSelect: (variantId: string, selected: boolean) => void;
  onSwitch: (variantId: string, toVariantId: string) => void;
  onAddVariant: (variantId: string) => void;
  onAcceptPrice: (variantId: string, price: string) => void;
  editing: boolean;
  onEdit: (variantId: string | null) => void;
  switching: boolean;
  busy: boolean;
}) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Anh cua mau khach dang xem trong bang doi phan loai; dong bang thi ve anh cua mon trong gio.
  const [preview, setPreview] = useState<string | null>(null);
  const imageUrl = (editing && preview) || item.imageUrl;
  const close = () => {
    setPreview(null);
    onEdit(null);
    toggleRef.current?.focus();
  };
  return (
    <article className={styles.item}>
      <label className={styles.check}>
        <input
          type="checkbox"
          aria-label={`Chọn ${item.name}`}
          checked={item.isSelected}
          disabled={busy || (!item.canCheckout && !item.isSelected)}
          onChange={(event) => onSelect(item.variantId, event.target.checked)}
        />
      </label>
      {imageUrl ? (
        <img src={imageUrl} alt={item.name} className={styles.image} />
      ) : (
        <span className={styles.image} aria-hidden="true" />
      )}
      <div className={styles.info}>
        <h3 className={styles.name}>
          {item.productAvailable === false ? (
            <span>{item.name}</span>
          ) : (
            <Link to={`/san-pham/${item.productSlug}`}>{item.name}</Link>
          )}
        </h3>
        <button
          ref={toggleRef}
          type="button"
          className={styles.variantToggle}
          aria-expanded={editing}
          aria-label={`Phân loại ${item.variantLabel}, bấm để đổi màu hoặc cỡ`}
          disabled={busy && !editing}
          onClick={() => {
            if (editing) return close();
            setPreview(null);
            onEdit(item.variantId);
          }}
        >
          {item.variantLabel} <LineIcon d="m6 9 6 6 6-6" />
        </button>
        {editing && (
          <VariantSwitch
            item={item}
            pending={switching}
            onConfirm={(toVariantId) => onSwitch(item.variantId, toVariantId)}
            onAdd={onAddVariant}
            onPreview={setPreview}
            onCancel={close}
          />
        )}
        <p className={styles.unitPrice}>{formatPrice(item.price)} / sản phẩm</p>
        {item.previousPrice !== undefined && (
          // ADR-225: giá đổi không bỏ chọn món. Giảm là tin tốt; tăng thì nói rõ, khách bấm "Đã hiểu" để ẩn.
          <div className={item.priceChange === 'DOWN' ? styles.priceDown : styles.priceUp}>
            <p>
              {item.priceChange === 'DOWN'
                ? `Vừa giảm từ ${formatPrice(item.previousPrice)} còn ${formatPrice(item.price)}.`
                : `Giá tăng từ ${formatPrice(item.previousPrice)} lên ${formatPrice(item.price)} kể từ lần bạn xem trước.`}
            </p>
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => onAcceptPrice(item.variantId, item.price)}
              disabled={busy || !item.isActive}
            >
              Đã hiểu
            </button>
          </div>
        )}
        {item.availability !== 'AVAILABLE' && (
          <p className={styles.inactive}>
            {item.availability === 'INACTIVE'
              ? 'Sản phẩm đã ngừng bán.'
              : item.availability === 'OUT_OF_STOCK'
                ? 'Hết hàng — sản phẩm được giữ lại trong giỏ.'
                : item.availability === 'UNKNOWN'
                  ? 'Chưa cập nhật tồn kho.'
                  : `Chỉ còn ${item.availableQuantity} sản phẩm. Vui lòng giảm số lượng trước khi mua.`}
          </p>
        )}
        <div className={styles.metrics}>
          <div className={styles.stepper}>
            <button
              type="button"
              aria-label={`Giảm số lượng ${item.name}`}
              onClick={() => onUpdate(item.variantId, item.quantity - 1)}
              disabled={busy || item.quantity <= 1}
            >
              <LineIcon d="M5 12h14" />
            </button>
            <span aria-label={`Số lượng ${item.name}`}>{item.quantity}</span>
            <button
              type="button"
              aria-label={`Tăng số lượng ${item.name}`}
              onClick={() => onUpdate(item.variantId, item.quantity + 1)}
              disabled={
                busy ||
                !item.isActive ||
                item.availableQuantity === 0 ||
                (item.availableQuantity !== null && item.quantity >= item.availableQuantity)
              }
            >
              <LineIcon d="M12 5v14M5 12h14" />
            </button>
          </div>
          <p className={styles.lineTotal}>{formatPrice(item.subtotal)}</p>
        </div>
        <button
          type="button"
          className={styles.remove}
          disabled={busy}
          onClick={() => onRemove(item.variantId)}
          aria-label={`Bỏ ${item.name} khỏi giỏ`}
        >
          Bỏ món
        </button>
      </div>
    </article>
  );
}

export function CartPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const auth = useOptionalAuth();
  // ADR-237: bao "Da gop N mon" mot lan sau khi dang nhap. Doc trong initializer, xoa trong effect:
  // StrictMode goi initializer hai lan, xoa ngay o do thi lan thu hai mat thong bao. Khach mo gio
  // truoc khi request gop tra ve thi nghe su kien luu ket qua de hien ngay.
  const [mergeNotice, setMergeNotice] = useState(peekCartMergeNotice);
  useEffect(() => onCartMergeNotice(() => setMergeNotice(peekCartMergeNotice())), []);
  useEffect(() => {
    if (mergeNotice) clearCartMergeNotice();
  }, [mergeNotice]);
  const initialReorderNotice =
    (location.state as { reorderNotice?: string } | null)?.reorderNotice ?? null;
  const [reorderNotice, setReorderNotice] = useState<string | null>(initialReorderNotice);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  // Chi DOC cai dat cua hang ma khung StoreLayout da nap (enabled: false): trang gio khong goi them
  // API nao. Chua co du lieu (dang nap, nap loi) thi khong ve thanh tien do, khong dung nguong mac dinh.
  const settings = useQuery({
    queryKey: settingsKeys.public(),
    queryFn: getPublicShopSettings,
    enabled: false,
  });
  // ADR-238 quyen loi 1: thanh vien dung nguong rieng (thap hon); khach thay loi moi dang nhap.
  const member = Boolean(auth?.user);
  const guestThreshold = settings.data?.freeShipThreshold ?? '';
  const memberThreshold = settings.data?.memberFreeShipThreshold ?? '';
  const freeShipThreshold = member ? memberThreshold : guestThreshold;
  const memberShipHint =
    !member && memberThreshold && Number(memberThreshold) < Number(guestThreshold)
      ? memberThreshold
      : undefined;
  const cartScope = auth ? `${auth.user?.id ?? 'guest'}:${auth.getSessionEpoch()}` : undefined;
  const {
    data: cart,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: cartKeys.current(cartScope),
    queryFn: getCart,
    enabled: !auth?.isLoading,
  });

  const updateMut = useCartMutation(
    ({ variantId, quantity }: { variantId: string; quantity: number }) =>
      updateCartItem(variantId, quantity),
  );
  const selectMut = useCartMutation(
    ({ variantId, selected }: { variantId: string; selected: boolean }) =>
      selectCartItem(variantId, selected),
  );
  const removeMut = useCartMutation(removeCartItem);
  const clearMut = useCartMutation(clearCart);
  const [editing, setEditing] = useState<string | null>(null);
  const switchMut = useCartMutation(({ from, to }: { from: string; to: string }) =>
    switchCartItemVariant(from, to),
  );
  const addVariantMut = useAddToCart();
  const selectAllMut = useCartMutation(selectAllCartItems);
  const removeManyMut = useCartMutation(removeCartItems);
  const acceptPriceMut = useCartMutation(
    ({ variantId, price }: { variantId: string; price: string }) =>
      acknowledgeCartPrice(variantId, price),
  );
  const mutations = [
    updateMut,
    selectMut,
    removeMut,
    clearMut,
    switchMut,
    addVariantMut,
    selectAllMut,
    removeManyMut,
    acceptPriceMut,
  ];
  const busy = mutations.some((mutation) => mutation.isPending);
  const error = mutations.find((mutation) => mutation.error)?.error;
  // BUG-079: xoa loi cu cua cac mutation anh em ngay khi nguoi dung thuc hien thao tac gio moi.
  const clearMutationErrors = () => {
    setReorderNotice(null);
    for (const mutation of mutations) {
      if (mutation.error) mutation.reset();
    }
  };
  const offers = useCartOffers(cart, busy);

  // isPending, khong phai isLoading: mat mang thi truy van bi treo (paused) va chua co du lieu;
  // luc do isLoading la false va trang se roi xuong nhanh "gio trong" (ADR-115).
  if (isPending)
    return (
      <div className={styles.page}>
        <p className={styles.state} role="status">
          Đang tải giỏ hàng…
        </p>
      </div>
    );
  if (isError && !cart)
    return (
      <div className={styles.page}>
        <Crumb />
        <ErrorNote label="Không tải được giỏ hàng." onRetry={() => void refetch()} />
      </div>
    );

  if (!cart || cart.items.length === 0) {
    return (
      <div className={styles.page}>
        <Crumb />
        <div className={styles.head}>
          <h1 className={styles.title}>Giỏ hàng</h1>
        </div>
        {offers.notice && (
          <div className={styles.notices}>
            <p className={styles.notice} role="status">
              {offers.notice}
            </p>
          </div>
        )}
        <div className={styles.empty}>
          <h2 className={styles.emptyTitle}>Giỏ của bạn đang trống</h2>
          <p className={styles.emptyText}>Khám phá bộ sưu tập mới và chọn vài món bạn yêu thích.</p>
          <Link to="/" className={styles.cta}>
            Tiếp tục mua sắm
          </Link>
        </div>
      </div>
    );
  }

  const ready = cart.items.filter((item) => item.canCheckout);
  const unavailable = cart.items.filter((item) => !item.canCheckout);
  const selectedIds = cart.items.filter((item) => item.isSelected).map((item) => item.variantId);
  const allSelected = ready.length > 0 && ready.every((item) => item.isSelected);
  const discount = offers.voucher ?? offers.promotion;
  const nextOffer = offers.pending ? null : offers.quote?.nextOffer;
  const renderRow = (item: Cart['items'][number]) => (
    <CartItemRow
      key={item.variantId}
      item={item}
      busy={busy}
      editing={editing === item.variantId}
      onEdit={setEditing}
      switching={switchMut.isPending || addVariantMut.isPending}
      onSwitch={(from, to) => {
        clearMutationErrors();
        switchMut.mutate({ from, to }, { onSuccess: () => setEditing(null) });
      }}
      onAddVariant={(variantId) => {
        clearMutationErrors();
        addVariantMut.mutate(
          { variantId },
          {
            onSuccess: () => {
              setEditing(null);
              setReorderNotice(`Đã thêm một phân loại khác của ${item.name} vào giỏ.`);
            },
          },
        );
      }}
      onSelect={(variantId, selected) => {
        clearMutationErrors();
        selectMut.mutate({ variantId, selected });
      }}
      onUpdate={(variantId, qty) => {
        clearMutationErrors();
        updateMut.mutate({ variantId, quantity: qty });
      }}
      onRemove={(variantId) => {
        clearMutationErrors();
        removeMut.mutate(variantId);
      }}
      onAcceptPrice={(variantId, price) => {
        clearMutationErrors();
        acceptPriceMut.mutate({ variantId, price });
      }}
    />
  );

  return (
    <div className={styles.page}>
      <Crumb />
      <div className={styles.head}>
        <h1 className={styles.title}>Giỏ hàng</h1>
        {cart.itemCount > 0 && <p className={styles.count}>{cart.itemCount} món</p>}
      </div>
      <p className={styles.subtotalNote}>
        Giá và tồn kho được cập nhật tự động. Thêm vào giỏ chưa giữ hàng.
      </p>
      <div className={styles.notices}>
        {isError && (
          <p className={styles.noticeDanger} role="alert">
            Chưa cập nhật được giỏ. Giá và tồn kho đang hiển thị có thể đã thay đổi.
          </p>
        )}
        {error && (
          <p className={styles.noticeDanger} role="alert">
            {requestErrorText(error, 'mutation')}
          </p>
        )}
        {mergeNotice && (
          <p className={styles.notice} role="status" data-testid="cart-merge-notice">
            {cartMergeNoticeText(mergeNotice)}
          </p>
        )}
        {offers.notice && (
          <p className={styles.notice} role="status">
            {offers.notice}
          </p>
        )}
        {reorderNotice && (
          <p className={styles.notice} role="status">
            {reorderNotice}
          </p>
        )}
      </div>

      <div className={styles.grid}>
        <div className={styles.list}>
          <div className={styles.bulkActions}>
            <button
              type="button"
              className={styles.linkButton}
              disabled={busy || ready.length === 0}
              onClick={() => {
                clearMutationErrors();
                selectAllMut.mutate(!allSelected);
              }}
            >
              {allSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
            </button>
            <button
              type="button"
              className={styles.linkButton}
              disabled={busy || selectedIds.length === 0}
              onClick={() => {
                clearMutationErrors();
                removeManyMut.mutate(selectedIds);
              }}
            >
              Xóa các món đã chọn
            </button>
          </div>
          {ready.map(renderRow)}
          {unavailable.length > 0 && <h2 className={styles.unavailableTitle}>Món chưa thể mua</h2>}
          {unavailable.map(renderRow)}
          <CartSuggestions cart={cart} />
        </div>

        <aside className={styles.summary} aria-label="Tóm tắt giỏ hàng">
          <h2 className={styles.summaryTitle}>Tóm tắt</h2>
          <FreeShipProgress
            amount={discount?.finalAmount ?? cart.total}
            threshold={freeShipThreshold}
            memberThreshold={memberShipHint}
          />
          <p className={styles.row}>
            <span>Tạm tính · {cart.selectedItemCount} sản phẩm đã chọn</span>
            <span>{formatPrice(cart.total)}</span>
          </p>
          <p className={styles.row}>
            <span>Phí vận chuyển</span>
            <span>Tính khi thanh toán</span>
          </p>
          <PromotionField
            offers={offers.quote?.offers ?? []}
            voucher={offers.voucher}
            promotion={offers.promotion}
            pending={offers.pending}
            unavailable={offers.error}
            manual={offers.manual}
            checkCode={offers.checkCode}
            onChoose={offers.chooseVoucher}
            onReset={offers.resetVoucher}
          />
          {!member && offers.voucher && (
            // Trang thanh toan cua khach vang lai go ma (chi thanh vien dung duoc): bao truoc o day,
            // khong de khach thay tong da giam roi sang buoc sau moi biet khong duoc giam.
            <p className={styles.nudge} role="note">
              Mã giảm giá cần{' '}
              <Link to="/login" state={{ from: '/gio-hang' }}>
                đăng nhập
              </Link>
              . Đặt không cần tài khoản thì tiền hàng là {formatPrice(cart.total)}.
            </p>
          )}
          {offers.error && (
            <p role="alert">
              Chưa tải được ưu đãi.{' '}
              <button type="button" className={styles.linkButton} onClick={offers.retry}>
                Thử lại
              </button>
            </p>
          )}
          {nextOffer && (
            <p className={styles.nudge}>
              Mua thêm {formatPrice(nextOffer.missingAmount)} để giảm{' '}
              {formatPrice(nextOffer.discountAmount)} với mã {nextOffer.code}.
            </p>
          )}
          <p className={styles.row}>
            <span>Giảm giá</span>
            <span>
              {discount
                ? `-${formatPrice(discount.discountAmount)}`
                : formatPrice(cart.discountAmount)}
            </span>
          </p>
          <p className={styles.total}>
            <span>{discount ? 'Tạm tính sau ưu đãi' : 'Tiền hàng đã chọn'}</span>
            <strong>{formatPrice(discount?.finalAmount ?? cart.total)}</strong>
          </p>
          <button
            type="button"
            className={styles.checkout}
            disabled={
              busy ||
              isError ||
              !offers.quote ||
              offers.pending ||
              cart.selectedItemCount === 0 ||
              cart.items.some((item) => item.isSelected && !item.canCheckout)
            }
            onClick={() => {
              offers.prepareCheckout();
              navigate('/thanh-toan');
            }}
          >
            Tiến hành đặt hàng
            <LineIcon d="M5 12h14M13 6l6 6-6 6" />
          </button>
          <div className={styles.summaryLinks}>
            <Link className={styles.ordersLink} to="/tai-khoan/don-hang">
              Đơn hàng của tôi
            </Link>
            <button
              ref={clearButtonRef}
              type="button"
              className={styles.clear}
              onClick={() => {
                clearMutationErrors();
                setConfirmingClear(true);
              }}
              disabled={busy}
            >
              Xóa toàn bộ giỏ
            </button>
          </div>
        </aside>
      </div>
      {confirmingClear && (
        <ConfirmDialog
          open
          title="Xóa toàn bộ giỏ hàng?"
          subject={`${cart.itemCount} sản phẩm trong giỏ hiện tại`}
          impacts={[
            'Tất cả sản phẩm đang có trong giỏ sẽ bị xóa khỏi danh sách.',
            'Không hoàn tác được: bạn sẽ cần chọn lại sản phẩm nếu muốn mua sau.',
          ]}
          confirmLabel="Xóa toàn bộ"
          cancelLabel="Giữ lại"
          pendingLabel="Đang xóa…"
          tone="danger"
          pending={clearMut.isPending}
          onConfirm={() =>
            clearMut.mutate(undefined, {
              onSettled: () => setConfirmingClear(false),
            })
          }
          onClose={() => setConfirmingClear(false)}
          returnFocusRef={clearButtonRef}
        />
      )}
    </div>
  );
}
