import { apiGet, apiOptionalAuthRequest, formatPrice } from '@/core';

export interface Voucher {
  id: string;
  code: string;
  status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'DEPLETED';
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderAmount: string | null;
  usageLimit: number | null;
  perUserLimit: number | null;
  usageCount: number;
  startsAt: string | null;
  endsAt: string | null;
}

export interface VoucherApplyResult {
  valid: boolean;
  code: string;
  voucherId: string;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: string;
  discountAmount: string;
  finalAmount: string;
  minOrderAmount: string | null;
  maxDiscountAmount: string | null;
  message?: string;
}

export interface EvaluatedPromotionItem {
  promotionId: string;
  name: string;
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'TIERED';
  discountAmount: string;
  finalAmount: string;
  breakdown?: Record<string, unknown>;
}

export interface EvaluatePromotionsResponse {
  subtotal: string;
  applicablePromotions: EvaluatedPromotionItem[];
  bestPromotion?: EvaluatedPromotionItem;
}

export interface VoucherEligibility {
  eligible: boolean;
  discountAmount: string;
  reasonCode: string | null;
  message: string;
  missingAmount: string | null;
  application: VoucherApplyResult | null;
}

export interface CartVoucherOffer extends VoucherEligibility {
  voucher: Voucher;
}

/** Goi y mua them gan nhat de giam nhieu hon uu dai dang co (viec 147). */
export interface CartNextOffer {
  code: string;
  missingAmount: string;
  discountAmount: string;
}

export interface CartOffers {
  cartId: string;
  selectionKey: string;
  subtotal: string;
  offers: CartVoucherOffer[];
  automaticPromotion: EvaluatedPromotionItem | null;
  nextOffer?: CartNextOffer | null;
  requestedVoucher: VoucherEligibility | null;
}

export const promotionKeys = {
  all: ['promotions'] as const,
  availableVouchers: () => [...promotionKeys.all, 'vouchers', 'available'] as const,
  evaluate: (subtotal: string, count: number, itemsSignature = '', actor = 'guest', epoch = 0) =>
    [...promotionKeys.all, 'evaluate', actor, epoch, subtotal, count, itemsSignature] as const,
  activePromotions: () => [...promotionKeys.all, 'active'] as const,
  welcomeOffer: () => [...promotionKeys.all, 'welcome-offer'] as const,
};

/** ADR-238 quyen loi 5: so tien cua ma chao mung dang chay; ma chi gui qua email sau xac minh. */
export interface WelcomeOffer {
  discountType: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderAmount: string | null;
}

export const getWelcomeOffer = async (): Promise<WelcomeOffer | null> =>
  (await apiGet<{ offer: WelcomeOffer | null }>('/promotions/welcome-offer')).offer;

/** "50.000 ₫" hoac "10%". */
export function welcomeOfferAmount(offer: WelcomeOffer): string {
  return offer.discountType === 'PERCENTAGE'
    ? `${Number(offer.discountValue)}%`
    : formatPrice(offer.discountValue);
}

export const getAvailableVouchers = ({ signal }: { signal?: AbortSignal } = {}): Promise<
  Voucher[]
> => apiOptionalAuthRequest<Voucher[]>('/promotions/vouchers/available', { signal });

export const applyVoucher = (
  code: string,
  subtotal: string,
  signal?: AbortSignal,
): Promise<VoucherApplyResult> =>
  apiOptionalAuthRequest<VoucherApplyResult>('/promotions/vouchers/apply', {
    method: 'POST',
    body: { code, subtotal },
    signal,
  });

export const evaluateCart = (
  subtotal: string,
  items?: { variantId: string; categorySlug?: string; price: string; quantity: number }[],
  signal?: AbortSignal,
): Promise<EvaluatePromotionsResponse> =>
  apiOptionalAuthRequest<EvaluatePromotionsResponse>('/promotions/evaluate', {
    method: 'POST',
    body: { subtotal, items },
    signal,
  });
