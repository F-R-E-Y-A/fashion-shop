import { useCallback, useEffect, useState } from 'react';

import { useOptionalAuth } from '@/features/account';

import type { EvaluatedPromotionItem, VoucherApplyResult } from '../api/promotions.api.js';

export interface AppliedPromotionState {
  kind: 'VOUCHER' | 'PROMOTION';
  id: string;
  code?: string;
  name: string;
  discountAmount: string;
  discountType: string;
  cartId?: string;
  userId?: string | null;
  automatic?: boolean;
}

const STORAGE_KEY = 'freya_applied_promotion';
const EVENT_NAME = 'freya:promotion-changed';

function loadFromStorage(): AppliedPromotionState | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AppliedPromotionState;
  } catch {
    return null;
  }
}

function saveToStorage(val: AppliedPromotionState | null): void {
  try {
    if (val) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(val));
    else sessionStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    // sessionStorage disabled or unavailable
  }
}

/** Xoa uu dai dang luu trong sessionStorage khi doi phien hoac dang xuat (BUG-070). */
export function clearAppliedPromotion(): void {
  saveToStorage(null);
}

const heldKey = (orderId: string) => `${STORAGE_KEY}:${orderId}`;

/** Dat don xong thi uu dai roi khoi gio; giu ban sao theo don de khach doi cach thanh toan khong mat ma. */
export function holdAppliedPromotion(orderId: string, applied: AppliedPromotionState): void {
  try {
    sessionStorage.setItem(heldKey(orderId), JSON.stringify(applied));
  } catch {
    // sessionStorage disabled or unavailable
  }
}

/** Don chua tra da huy de dat lai: dat uu dai cu ve gio. May chu van kiem lai ma khi tinh don moi. */
export function restoreHeldPromotion(orderId: string): void {
  try {
    const raw = sessionStorage.getItem(heldKey(orderId));
    if (!raw) return;
    sessionStorage.removeItem(heldKey(orderId));
    saveToStorage(JSON.parse(raw) as AppliedPromotionState);
  } catch {
    // sessionStorage disabled or unavailable
  }
}

/** Chi giu uu dai khi khop tai khoan hien tai; khac tai khoan (hoac khach sau khi da dang nhap) thi xoa. */
export function clearAppliedPromotionForOtherUser(userId: string | null): void {
  const current = loadFromStorage();
  if (!current?.userId) return;
  if (!userId || current.userId !== userId) {
    saveToStorage(null);
  }
}

export function useAppliedPromotion() {
  const auth = useOptionalAuth();
  const currentUserId = auth?.user?.id ?? null;
  const [rawApplied, setRawApplied] = useState<AppliedPromotionState | null>(loadFromStorage);

  useEffect(() => {
    const onSync = () => setRawApplied(loadFromStorage());
    window.addEventListener(EVENT_NAME, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(EVENT_NAME, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const mismatchUser = Boolean(
    rawApplied?.userId && auth && !auth.isLoading && rawApplied.userId !== currentUserId,
  );
  useEffect(() => {
    if (mismatchUser) {
      saveToStorage(null);
    }
  }, [mismatchUser]);

  const applied = mismatchUser ? null : rawApplied;

  const applyVoucherResult = useCallback(
    (result: VoucherApplyResult, cartId?: string, automatic?: boolean) => {
      const state: AppliedPromotionState = {
        kind: 'VOUCHER',
        id: result.voucherId,
        code: result.code,
        name: `Mã ưu đãi ${result.code}`,
        discountAmount: result.discountAmount,
        discountType: result.discountType,
        cartId,
        userId: currentUserId,
        automatic,
      };
      saveToStorage(state);
      setRawApplied(state);
    },
    [currentUserId],
  );

  const applyEvaluatedPromotion = useCallback(
    (item: EvaluatedPromotionItem, cartId?: string) => {
      const state: AppliedPromotionState = {
        kind: 'PROMOTION',
        id: item.promotionId,
        name: item.name,
        discountAmount: item.discountAmount,
        discountType: item.discountType,
        cartId,
        userId: currentUserId,
        automatic: true,
      };
      saveToStorage(state);
      setRawApplied(state);
    },
    [currentUserId],
  );

  const removePromotion = useCallback(() => {
    saveToStorage(null);
    setRawApplied(null);
  }, []);

  return {
    applied,
    applyVoucherResult,
    applyEvaluatedPromotion,
    removePromotion,
  };
}
