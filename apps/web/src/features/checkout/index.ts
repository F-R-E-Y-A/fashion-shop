import { lazy } from 'react';

export type { AdminOrderSummary } from './admin/admin-orders.api.js';
export { checkoutKeys, orderBadges } from './types.js';

export const AdminOrderDetailPage = lazy(() =>
  import('./admin/AdminOrderDetailPage.js').then((m) => ({ default: m.AdminOrderDetailPage })),
);
export const AdminOrdersPage = lazy(() =>
  import('./admin/AdminOrdersPage.js').then((m) => ({ default: m.AdminOrdersPage })),
);
export const CodReconciliationPage = lazy(() =>
  import('./admin/CodReconciliationPage.js').then((m) => ({ default: m.CodReconciliationPage })),
);
export const RefundQueuePage = lazy(() =>
  import('./admin/RefundQueuePage.js').then((m) => ({ default: m.RefundQueuePage })),
);
export const CheckoutPage = lazy(() =>
  import('./CheckoutPage.js').then((m) => ({ default: m.CheckoutPage })),
);
export const OrderPage = lazy(() =>
  import('./OrderPage.js').then((m) => ({ default: m.OrderPage })),
);
// ADR-236: chon luong thanh vien hay khach vang lai theo phien; tra cuu don khach bang OTP.
export const CheckoutEntry = lazy(() =>
  import('./CheckoutEntry.js').then((m) => ({ default: m.CheckoutEntry })),
);
export const OrderEntry = lazy(() =>
  import('./CheckoutEntry.js').then((m) => ({ default: m.OrderEntry })),
);
export const OrderLookupPage = lazy(() =>
  import('./OrderLookupPage.js').then((m) => ({ default: m.OrderLookupPage })),
);
export const OrdersPage = lazy(() =>
  import('./OrderPage.js').then((m) => ({ default: m.OrdersPage })),
);
