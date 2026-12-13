import { addToCart } from './cart.api.js';
import { useCartMutation } from './useCartMutation.js';

export interface AddToCartInput {
  variantId: string;
  quantity?: number;
}

/**
 * Them mot bien the vao gio, cung luong voi AddToCartButton (huy GET cu, xep hang thao tac gio,
 * cap nhat gio theo phien). Danh cho noi tu ve nut rieng, vd nut them nhanh tren the san pham.
 */
export function useAddToCart() {
  return useCartMutation(({ variantId, quantity = 1 }: AddToCartInput) =>
    addToCart(variantId, quantity),
  );
}
