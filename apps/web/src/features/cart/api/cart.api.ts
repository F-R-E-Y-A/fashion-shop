import {
  apiOptionalAuthRequest,
  type CartMergeIntent,
  type CartMergeSummary,
  hasAccessToken,
} from '@/core';
import type { Product } from '@/features/products';
import type { CartOffers } from '@/features/promotions';

export interface CartItem {
  variantId: string;
  productId: string;
  productSlug: string;
  name: string;
  variantLabel: string;
  price: string;
  previousPrice?: string;
  priceChange?: 'UP' | 'DOWN';
  imageUrl: string | null;
  quantity: number;
  isActive: boolean;
  productAvailable?: boolean;
  subtotal: string;
  availableQuantity: number | null;
  availability: 'AVAILABLE' | 'OUT_OF_STOCK' | 'INSUFFICIENT_STOCK' | 'INACTIVE' | 'UNKNOWN';
  isSelected: boolean;
  canCheckout: boolean;
}

export interface Cart {
  cartId: string;
  items: CartItem[];
  total: string;
  itemCount: number;
  selectedItemCount: number;
  discountAmount: string;
  /** Chi co trong ket qua `POST /cart/merge` (ADR-237). */
  merge?: CartMergeSummary;
}

/** Lay headers dinh danh gio hang cho khach vang lai tu localStorage (neu co). */
function cartHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const guestToken = localStorage.getItem('guestToken');
  if (guestToken) headers['x-guest-token'] = guestToken;
  return headers;
}

/** Dam bao luon co guestToken cho khach vang lai. */
function ensureGuestToken(): void {
  if (!hasAccessToken() && !localStorage.getItem('guestToken')) {
    localStorage.setItem('guestToken', crypto.randomUUID());
  }
}

export const cartKeys = {
  all: ['cart'] as const,
  current: (scope?: string) =>
    scope
      ? ([...cartKeys.all, 'current', scope] as const)
      : ([...cartKeys.all, 'current'] as const),
  offers: (cartId: string | undefined, selectionKey: string, code: string | undefined) =>
    [...cartKeys.all, 'offers', cartId, selectionKey, code] as const,
};

/**
 * Goi y mua them nam NGOAI `cartKeys.all`: thao tac gio (chon dong, doi so luong) khong huy hay tai
 * lai goi y, vi may chu chi xet tap san pham trong gio. Khoa theo phien va tap san pham: gio them
 * hay bot mon thi khoa doi va goi y tu tai lai.
 */
export const cartSuggestionKeys = {
  all: ['cart-suggestions'] as const,
  current: (scope: string | undefined, productsKey: string, limit: number) =>
    [...cartSuggestionKeys.all, scope, productsKey, limit] as const,
};

export const getCart = ({ signal }: { signal?: AbortSignal } = {}): Promise<Cart> => {
  ensureGuestToken();
  return apiOptionalAuthRequest<Cart>('/cart', { headers: cartHeaders(), signal });
};

/**
 * Goi y mua them theo gio (ADR-219): nhan dien chu gio nhu GET /cart (JWT hoac x-guest-token).
 * The cung hinh dang GET /products; gio trong thi may chu tra [].
 */
export const getCartSuggestions = (
  limit: number,
  { signal }: { signal?: AbortSignal } = {},
): Promise<Product[]> => {
  ensureGuestToken();
  return apiOptionalAuthRequest<Product[]>(`/cart/suggestions?limit=${limit}`, {
    headers: cartHeaders(),
    signal,
  });
};

export const addToCart = (variantId: string, quantity = 1): Promise<Cart> => {
  ensureGuestToken();
  return apiOptionalAuthRequest<Cart>('/cart/items', {
    method: 'POST',
    body: { variantId, quantity },
    headers: cartHeaders(),
  });
};

/** Mua ngay: chi chon rieng bien the nay voi so luong da chon, giu lai cac mon khac o trang thai bo chon. */
export const buyNowCartItem = (variantId: string, quantity = 1): Promise<Cart> => {
  ensureGuestToken();
  return apiOptionalAuthRequest<Cart>('/cart/items', {
    method: 'POST',
    body: { variantId, quantity, buyNow: true },
    headers: cartHeaders(),
  });
};

export const updateCartItem = (variantId: string, quantity: number): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>(`/cart/items/${variantId}`, {
    method: 'PATCH',
    body: { quantity },
    headers: cartHeaders(),
  });

export const selectCartItem = (variantId: string, isSelected: boolean): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>(`/cart/items/${variantId}`, {
    method: 'PATCH',
    body: { isSelected },
    headers: cartHeaders(),
  });

export const selectAllCartItems = (isSelected: boolean): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>('/cart/selection', {
    method: 'PATCH',
    body: { isSelected },
    headers: cartHeaders(),
  });

export const acknowledgeCartPrice = (variantId: string, acknowledgePrice: string): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>(`/cart/items/${variantId}`, {
    method: 'PATCH',
    body: { acknowledgePrice },
    headers: cartHeaders(),
  });

export const removeCartItems = (variantIds: string[]): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>('/cart/items/remove', {
    method: 'POST',
    body: { variantIds },
    headers: cartHeaders(),
  });

export const getCartOffers = (code?: string, signal?: AbortSignal): Promise<CartOffers> =>
  apiOptionalAuthRequest<CartOffers>('/promotions/vouchers/available', {
    method: 'POST',
    body: { code },
    headers: cartHeaders(),
    signal,
  });

/** Doi dong gio sang bien the khac cung san pham; may chu gop dong neu bien the moi da co. */
export const switchCartItemVariant = (variantId: string, toVariantId: string): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>(`/cart/items/${variantId}`, {
    method: 'PATCH',
    body: { toVariantId },
    headers: cartHeaders(),
  });

export const removeCartItem = (variantId: string): Promise<Cart> =>
  apiOptionalAuthRequest<Cart>(`/cart/items/${variantId}`, {
    method: 'DELETE',
    headers: cartHeaders(),
  });

export const clearCart = (): Promise<{ ok: boolean }> =>
  apiOptionalAuthRequest<{ ok: boolean }>('/cart', {
    method: 'DELETE',
    headers: cartHeaders(),
  });

/** ADR-237: `intent` quyet dinh mon trung lay so lon hon (`browse`) hay lay dung lua chon cua phien khach (`checkout`). */
export const mergeCart = (
  guestToken?: string,
  intent: CartMergeIntent = 'browse',
): Promise<Cart | null> => {
  const token = guestToken ?? localStorage.getItem('guestToken');
  if (!token) return Promise.resolve(null);
  return apiOptionalAuthRequest<Cart>('/cart/merge', {
    method: 'POST',
    headers: { 'x-guest-token': token },
    body: { intent },
  });
};
