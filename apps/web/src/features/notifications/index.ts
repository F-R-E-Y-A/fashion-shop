import { lazy } from 'react';

export {
  type NotificationItem,
  notificationKeys,
  type NotificationListResponse,
} from './api/notifications.api.js';
export { BackInStockButton } from './components/BackInStockButton.js';
export { NotificationBell } from './components/NotificationBell.js';

export const NotificationPage = lazy(() =>
  import('./pages/NotificationPage.js').then((module) => ({ default: module.NotificationPage })),
);
