import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useOptionalAuth } from '@/features/account';
import {
  type CartOffers,
  useAppliedPromotion,
  type VoucherApplyResult,
} from '@/features/promotions';

import { type Cart, cartKeys, getCartOffers } from './cart.api.js';

function selectionKey(cart?: Cart) {
  return (cart?.items ?? [])
    .filter((item) => item.isSelected && item.canCheckout)
    .map((item) => `${item.variantId}:${item.quantity}:${item.price}`)
    .sort()
    .join('|');
}

function matchesCart(offers: CartOffers, cart?: Cart) {
  return offers.cartId === cart?.cartId && offers.selectionKey === selectionKey(cart);
}

export function useCartOffers(cart: Cart | undefined, busy: boolean) {
  const client = useQueryClient();
  const auth = useOptionalAuth();
  const cartKey = cartKeys.current(
    auth ? `${auth.user?.id ?? 'guest'}:${auth.getSessionEpoch()}` : undefined,
  );
  const { applied, applyVoucherResult, applyEvaluatedPromotion, removePromotion } =
    useAppliedPromotion();
  const manualCode =
    applied?.kind === 'VOUCHER' &&
    !applied.automatic &&
    (!applied.cartId || applied.cartId === cart?.cartId)
      ? applied.code
      : undefined;
  const query = useQuery({
    queryKey: cartKeys.offers(cart?.cartId, selectionKey(cart), manualCode),
    enabled: Boolean(cart?.items.length) && !busy,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const result = await getCartOffers(manualCode, signal);
      if (!matchesCart(result, client.getQueryData(cartKey))) {
        void client.invalidateQueries({ queryKey: cartKey });
        throw new Error('Giỏ hàng vừa thay đổi. Vui lòng thử lại.');
      }
      return result;
    },
  });
  const quote =
    !busy && !query.isError && query.data && matchesCart(query.data, cart) ? query.data : null;
  const automaticVoucher = quote?.offers.find(
    (offer) => Number(offer.discountAmount) > 0,
  )?.application;
  const automaticPromotion = quote?.automaticPromotion;
  const manualVoucher = quote?.requestedVoucher?.application;
  const voucher =
    manualVoucher ??
    (Number(automaticVoucher?.discountAmount ?? 0) >=
    Number(automaticPromotion?.discountAmount ?? 0)
      ? automaticVoucher
      : null);
  const promotion =
    !voucher && Number(automaticPromotion?.discountAmount ?? 0) > 0 ? automaticPromotion : null;
  const previous = useRef<{ cartId: string; code: string } | null>(null);
  const [notice, setNotice] = useState<{ cartId: string; code: string; text: string } | null>(null);

  useEffect(() => {
    if (!quote) {
      if (cart?.items.length === 0 && previous.current?.cartId === cart.cartId) {
        setNotice({
          cartId: cart.cartId,
          code: previous.current.code,
          text: `Đã gỡ mã ${previous.current.code} vì giỏ không còn món được chọn.`,
        });
        previous.current = null;
        if (manualCode) removePromotion();
      }
      return;
    }
    let invalid =
      manualCode && quote.requestedVoucher && !quote.requestedVoucher.eligible
        ? { code: manualCode, reason: quote.requestedVoucher.message }
        : null;
    const last = previous.current;
    if (!invalid && last?.cartId === quote.cartId && last.code !== voucher?.code) {
      const oldOffer = quote.offers.find((offer) => offer.voucher.code === last.code);
      if (!oldOffer?.eligible) {
        invalid = { code: last.code, reason: oldOffer?.message ?? 'Mã không còn khả dụng.' };
      }
    }
    if (invalid) {
      setNotice({
        cartId: quote.cartId,
        code: invalid.code,
        text: `Đã gỡ mã ${invalid.code}. ${invalid.reason}`,
      });
      if (manualCode === invalid.code) removePromotion();
    }
    previous.current = voucher ? { cartId: quote.cartId, code: voucher.code } : null;
  }, [cart, manualCode, quote, removePromotion, voucher]);

  async function checkCode(code: string, signal: AbortSignal) {
    const result = await getCartOffers(code, signal);
    if (!matchesCart(result, client.getQueryData(cartKey))) {
      void client.invalidateQueries({ queryKey: cartKey });
      throw new Error('Giỏ hàng vừa thay đổi. Vui lòng kiểm tra lại mã.');
    }
    return result.requestedVoucher;
  }

  function chooseVoucher(result: VoucherApplyResult) {
    setNotice(null);
    applyVoucherResult(result, cart?.cartId);
  }

  function resetVoucher() {
    setNotice(null);
    removePromotion();
  }

  function prepareCheckout() {
    if (voucher) applyVoucherResult(voucher, cart?.cartId, !manualVoucher);
    else if (promotion) applyEvaluatedPromotion(promotion, cart?.cartId);
    else removePromotion();
  }

  return {
    quote,
    voucher,
    promotion,
    manual: Boolean(manualVoucher),
    notice:
      !busy &&
      !query.isFetching &&
      notice?.cartId === cart?.cartId &&
      notice?.code !== voucher?.code
        ? notice?.text
        : undefined,
    pending: query.isFetching || busy,
    error: query.isError,
    retry: () => void query.refetch(),
    checkCode,
    chooseVoucher,
    resetVoucher,
    prepareCheckout,
  };
}
