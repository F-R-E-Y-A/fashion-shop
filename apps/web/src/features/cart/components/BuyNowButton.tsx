import { useNavigate } from 'react-router-dom';

import { requestErrorText } from '@/core';
import { clearAppliedPromotion } from '@/features/promotions';

import { buyNowCartItem } from '../api/cart.api.js';
import { useCartMutation } from '../api/useCartMutation.js';

export function BuyNowButton({
  variantId,
  availableQuantity,
  quantity = 1,
  className,
}: {
  variantId?: string;
  availableQuantity?: number | null;
  quantity?: number;
  className?: string;
}) {
  const navigate = useNavigate();
  const mutation = useCartMutation((id: string) => buyNowCartItem(id, quantity));
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!variantId || availableQuantity === 0 || mutation.isPending}
        onClick={() => {
          if (!variantId) return;
          mutation.mutate(variantId, {
            onSuccess: () => {
              // Xoa uu dai da gan cho lua chon gio cu de trang thanh toan khong gui ma khong con khop.
              clearAppliedPromotion();
              navigate('/thanh-toan');
            },
          });
        }}
      >
        {mutation.isPending ? 'Đang chuyển…' : 'Mua ngay'}
      </button>
      {mutation.error && mutation.variables === variantId && (
        <p role="alert" style={{ margin: '4px 0 0' }}>
          {requestErrorText(mutation.error, 'mutation')}
        </p>
      )}
    </>
  );
}
