import { lazy } from 'react';

/** CUA DUY NHAT cua promotions feature tren web. */
export {
  type AdminPromotionDetail,
  type AdminPromotionItem,
  type AdminPromotionListResponse,
  adminPromotionsKeys,
  arePromotionFieldValuesEqual,
  type CreateAdminPromotionPayload,
  type DiscountType,
  doesPromotionMatchPayload,
  formatCurrencyVnd,
  formatDisplayDateTime,
  isComplexPromotion,
  promotionErrorText,
  type PromotionStatus,
  type UpdateAdminPromotionPayload,
} from './admin/admin-promotions.api.js';
export * from './admin/admin-vouchers.api.js';
export { useAdminPromotion, useAdminPromotions } from './admin/use-admin-promotions.js';
export * from './api/promotions.api.js';
export { BestPromotionBanner } from './components/BestPromotionBanner.js';
export { PromotionField } from './components/PromotionField.js';
export { VoucherModal } from './components/VoucherModal.js';
export {
  type AppliedPromotionState,
  clearAppliedPromotion,
  clearAppliedPromotionForOtherUser,
  holdAppliedPromotion,
  restoreHeldPromotion,
  useAppliedPromotion,
} from './hooks/useAppliedPromotion.js';
export { useWelcomeOffer } from './hooks/useWelcomeOffer.js';

export const AdminPromotionDetailPage = lazy(() =>
  import('./admin/AdminPromotionDetailPage.js').then((m) => ({
    default: m.AdminPromotionDetailPage,
  })),
);
export const AdminPromotionNewPage = lazy(() =>
  import('./admin/AdminPromotionNewPage.js').then((m) => ({ default: m.AdminPromotionNewPage })),
);
export const AdminPromotionsPage = lazy(() =>
  import('./admin/AdminPromotionsPage.js').then((m) => ({ default: m.AdminPromotionsPage })),
);

export const AdminVouchersPage = lazy(() =>
  import('./admin/AdminVouchersPage.js').then((m) => ({ default: m.AdminVouchersPage })),
);
export const AdminVoucherDetailPage = lazy(() =>
  import('./admin/AdminVoucherDetailPage.js').then((m) => ({ default: m.AdminVoucherDetailPage })),
);
export const AdminVoucherNewPage = lazy(() =>
  import('./admin/AdminVoucherNewPage.js').then((m) => ({ default: m.AdminVoucherNewPage })),
);
