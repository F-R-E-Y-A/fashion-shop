import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useOptionalAuth } from '@/features/account';

import { type Cart, cartSuggestionKeys, getCartSuggestions } from './cart.api.js';

/** Tap san pham trong gio (bo trung, sap xep): doi so luong hay doi co khong doi khoa goi y. */
export function cartProductsKey(cart: Pick<Cart, 'items'> | undefined): string {
  return [...new Set((cart?.items ?? []).map((item) => item.productId))].sort().join(',');
}

/**
 * Goi y mua them cho gio dang mo (ADR-219). Khoa theo phien va tap san pham trong gio nen gio them,
 * bot hay doi mon la tai lai; chon dong hay doi so luong thi khong. Gio trong thi khong goi. Trong
 * luc tai lai van giu goi y cu de khoi khong nhay (noi hien loai mon vua vao gio).
 */
export function useCartSuggestions(cart: Cart | undefined, limit: number) {
  const auth = useOptionalAuth();
  const scope = auth ? `${auth.user?.id ?? 'guest'}:${auth.getSessionEpoch()}` : undefined;
  const productsKey = cartProductsKey(cart);
  return useQuery({
    queryKey: cartSuggestionKeys.current(scope, productsKey, limit),
    queryFn: ({ signal }) => getCartSuggestions(limit, { signal }),
    enabled: productsKey.length > 0 && !auth?.isLoading,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}
