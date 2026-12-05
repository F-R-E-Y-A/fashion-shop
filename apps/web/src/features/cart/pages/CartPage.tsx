import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { formatPrice, requestErrorText } from '@/core';
import { useOptionalAuth } from '@/features/account';
import { getProductDetail, productKeys } from '@/features/products';
import { PromotionField } from '@/features/promotions';
import { ErrorNote, VariantPicker } from '@/ui';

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
import { useCartMutation } from '../api/useCartMutation.js';
import { useCartOffers } from '../api/useCartOffers.js';
import styles from './CartPage.module.css';

/** Tai bien the cua san pham chi khi khach mo bang doi phan loai. */
function VariantSwitch({
  item,
  pending,
  onConfirm,
  onCancel,
}: {
  item: Cart['items'][number];
  pending: boolean;
  onConfirm: (toVariantId: string) => void;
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
  onAcceptPrice: (variantId: string, price: string) => void;
  editing: boolean;
  onEdit: (variantId: string | null) => void;
  switching: boolean;
  busy: boolean;
}) {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    onEdit(null);
    toggleRef.current?.focus();
  };
  return (
    <article className={styles.item}>
      <input
        type="checkbox"
        aria-label={`Chọn ${item.name}`}
        checked={item.isSelected}
        disabled={busy || (!item.canCheckout && !item.isSelected)}
        onChange={(event) => onSelect(item.variantId, event.target.checked)}
      />
      {item.imageUrl ? (
        <img src={item.imageUrl} alt={item.name} className={styles.image} />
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
          onClick={() => (editing ? close() : onEdit(item.variantId))}
        >
          {item.variantLabel} <span aria-hidden="true">▾</span>
        </button>
        {editing && (
          <VariantSwitch
            item={item}
            pending={switching}
            onConfirm={(toVariantId) => onSwitch(item.variantId, toVariantId)}
            onCancel={close}
          />
        )}
        <p className={styles.unitPrice}>{formatPrice(item.price)} / sản phẩm</p>
        {item.previousPrice !== undefined && (
          <div className={styles.inactive}>
            <p>
              Giá đã đổi từ {formatPrice(item.previousPrice)} sang {formatPrice(item.price)}.
            </p>
            <button
              type="button"
              className={styles.linkButton}
              onClick={() => onAcceptPrice(item.variantId, item.price)}
              disabled={busy || !item.isActive}
            >
              Xác nhận giá mới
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
      </div>
      <div className={styles.metrics}>
        <div className={styles.stepper}>
          <button
            type="button"
            aria-label={`Giảm số lượng ${item.name}`}
            onClick={() => onUpdate(item.variantId, item.quantity - 1)}
            disabled={busy || item.quantity <= 1}
          >
            −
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
            +
          </button>
        </div>
        <p className={styles.lineTotal}>{formatPrice(item.subtotal)}</p>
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
  const auth = useOptionalAuth();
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
    selectAllMut,
    removeManyMut,
    acceptPriceMut,
  ];
  const busy = mutations.some((mutation) => mutation.isPending);
  const error = mutations.find((mutation) => mutation.error)?.error;
  // BUG-079: xoa loi cu cua cac mutation anh em ngay khi nguoi dung thuc hien thao tac gio moi.
  const clearMutationErrors = () => {
    for (const mutation of mutations) {
      if (mutation.error) mutation.reset();
    }
  };
  const offers = useCartOffers(cart, busy);

  // isPending, khong phai isLoading: mat mang thi truy van bi treo (paused) va chua co du lieu;
  // luc do isLoading la false va trang se roi xuong nhanh "gio trong" (ADR-115).
  if (isPending) return <p className="state">Đang tải giỏ hàng…</p>;
  if (isError && !cart)
    return (
      <div className={styles.page}>
        <ErrorNote label="Không tải được giỏ hàng." onRetry={() => void refetch()} />
      </div>
    );

  if (!cart || cart.items.length === 0) {
    return (
      <div className={styles.page}>
        {offers.notice && <p role="status">{offers.notice}</p>}
        <div className={styles.empty}>
          {/* Ky hieu thuong hieu lam diem nhan trang rong, cung bo nhan dien voi header. */}
          <img src="/images/brand/freya/symbol-espresso.png" alt="" width={64} height={64} />
          <h1 className={styles.emptyTitle}>Giỏ của bạn đang trống</h1>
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
      switching={switchMut.isPending}
      onSwitch={(from, to) => {
        clearMutationErrors();
        switchMut.mutate({ from, to }, { onSuccess: () => setEditing(null) });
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
      <p className={styles.eyebrow}>Giỏ hàng</p>
      <h1 className={styles.title}>
        Giỏ của bạn{cart.itemCount > 0 ? ` · ${cart.itemCount} sản phẩm` : ''}
      </h1>
      <p className={styles.subtotalNote}>
        Giá và tồn kho được cập nhật tự động. Thêm vào giỏ chưa giữ hàng.
      </p>
      {isError && (
        <p role="alert">Chưa cập nhật được giỏ. Giá và tồn kho đang hiển thị có thể đã thay đổi.</p>
      )}
      {error && <p role="alert">{requestErrorText(error, 'mutation')}</p>}
      {offers.notice && <p role="status">{offers.notice}</p>}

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
        </div>

        <aside className={styles.summary} aria-label="Tóm tắt giỏ hàng">
          <h2 className={styles.summaryTitle}>Tóm tắt</h2>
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
          </button>
          <Link className={styles.ordersLink} to="/tai-khoan/don-hang">
            Đơn hàng của tôi
          </Link>
          <button
            type="button"
            className={styles.clear}
            onClick={() => {
              clearMutationErrors();
              clearMut.mutate();
            }}
            disabled={busy}
          >
            Xóa toàn bộ giỏ
          </button>
        </aside>
      </div>
    </div>
  );
}
