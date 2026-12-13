import { lazy } from 'react';

export const AdminOverviewPage = lazy(() =>
  import('./AdminOverviewPage.js').then((m) => ({ default: m.AdminOverviewPage })),
);
