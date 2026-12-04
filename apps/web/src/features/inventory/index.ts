import { lazy } from 'react';

export type { AdminLowStockItem, AdminLowStockResponse } from './inventory.api.js';

export const AdminInventoryDetailPage = lazy(() =>
  import('./AdminInventoryDetailPage.js').then((m) => ({ default: m.AdminInventoryDetailPage })),
);
export const AdminInventoryPage = lazy(() =>
  import('./AdminInventoryPage.js').then((m) => ({ default: m.AdminInventoryPage })),
);
