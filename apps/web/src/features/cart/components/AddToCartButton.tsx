import type { ReactNode } from 'react';

import { announceCartAdded, requestErrorText } from '@/core';

import { addToCart } from '../api/cart.api.js';
import { useCartMutation } from '../api/useCartMutation.js';

export function AddToCartButton({
  variantId,
  availableQuantity,
  quantity = 1,
  className,
  secondaryAction,
}: {
  variantId?: string;
  availableQuantity?: number | null;
  /** So luong them mot lan (bo chon so luong o trang chi tiet); mac dinh 1 nhu truoc. */
  quantity?: number;
  className?: string;
  /** Nut phu (vd "Mua ngay") dat ngay duoi nut chinh, tren dong trang thai/loi. */
  secondaryAction?: ReactNode;
}) {
  const mutation = useCartMutation((id: string) => addToCart(id, quantity));
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!variantId || availableQuantity === 0 || mutation.isPending}
        onClick={() => {
          if (!variantId) return;
          mutation.mutate(variantId, {
            // Thong bao noi lay ten, phan loai, anh tu chinh dong gio vua ghi, khong tu dung lai o day.
            onSuccess: (cart) => {
              const item =
                'items' in cart ? cart.items.find((i) => i.variantId === variantId) : null;
              if (item)
                announceCartAdded({
                  name: item.name,
                  variantLabel: item.variantLabel,
                  imageUrl: item.imageUrl,
                  quantity,
                });
            },
          });
        }}
      >
        {availableQuantity === 0
          ? 'Hết hàng'
          : !variantId
            ? 'Chọn cỡ'
            : mutation.isPending
              ? 'Đang thêm…'
              : 'Thêm vào giỏ'}
      </button>
      {secondaryAction}
      <div style={{ minHeight: '2.4em' }}>
        {!variantId && <small>Chọn cỡ để thêm vào giỏ.</small>}
        {variantId && (availableQuantity === null || availableQuantity === undefined) && (
          <small>Chưa cập nhật tồn kho. Thêm vào giỏ chưa giữ hàng.</small>
        )}
        {mutation.isSuccess && mutation.variables === variantId && (
          <p role="status" style={{ margin: '4px 0 0' }}>
            Đã thêm vào giỏ.
          </p>
        )}
        {mutation.error && mutation.variables === variantId && (
          <p role="alert" style={{ margin: '4px 0 0' }}>
            {requestErrorText(mutation.error, 'mutation')}
          </p>
        )}
      </div>
    </>
  );
}
