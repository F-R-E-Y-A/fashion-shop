import { lazy } from 'react';

export * from './admin-reporting.api';
export * from './admin-reporting-query';
export * from './use-admin-reports';

export const AdminReportsPage = lazy(() =>
  import('./AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })),
);
