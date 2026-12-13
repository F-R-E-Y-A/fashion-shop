import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';

import { formatDateTime } from '@/core';
import { hasAdminRole, useAuth } from '@/features/account';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import {
  getNotificationPreferences,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationKeys,
  notificationListKey,
  type NotificationPreference,
  updateNotificationPreference,
} from '../api/notifications.api.js';
import { notifyReadChange } from '../notification-updates.js';
import adminStyles from './NotificationPage.module.css';
import storeStyles from './NotificationPageStore.module.css';

const TYPE_LABELS: Record<string, string> = {
  ORDER_CREATED: 'Đơn mới',
  ORDER_STATUS_CHANGED: 'Trạng thái đơn',
  PAYMENT_RECEIVED: 'Đã thanh toán',
  REFUND_PROCESSED: 'Hoàn tiền',
  SYSTEM: 'Hệ thống',
  RETURN_APPROVED: 'Trả hàng được duyệt',
  REVIEW_APPROVED: 'Đánh giá được duyệt',
  VOUCHER_EXPIRING: 'Mã giảm giá sắp hết hạn',
  BACK_IN_STOCK: 'Báo có hàng',
  CART_PRICE_DROP: 'Món trong giỏ giảm giá',
  CART_LOW_STOCK: 'Món trong giỏ sắp hết',
  RETURN_REQUESTED: 'Yêu cầu trả hàng',
  LOW_STOCK: 'Tồn kho thấp',
  PAYMENT_REVIEW: 'Đối soát thanh toán',
};

const CUSTOMER_TYPES = [
  'ORDER_CREATED',
  'ORDER_STATUS_CHANGED',
  'PAYMENT_RECEIVED',
  'REFUND_PROCESSED',
  'RETURN_APPROVED',
  'REVIEW_APPROVED',
  'VOUCHER_EXPIRING',
  'BACK_IN_STOCK',
  'CART_PRICE_DROP',
  'CART_LOW_STOCK',
  'SYSTEM',
];
const ADMIN_TYPES = [
  'ORDER_CREATED',
  'RETURN_REQUESTED',
  'LOW_STOCK',
  'PAYMENT_REVIEW',
  'PAYMENT_RECEIVED',
  'ORDER_STATUS_CHANGED',
  'REFUND_PROCESSED',
  'SYSTEM',
];
const STAFF_TYPES = [
  'ORDER_CREATED',
  'LOW_STOCK',
  'PAYMENT_RECEIVED',
  'ORDER_STATUS_CHANGED',
  'SYSTEM',
];
const PAGE_SIZE = 20;

export function NotificationPage({ isAdmin = false }: { isAdmin?: boolean }) {
  const { user, authenticatedRequest } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const types = isAdmin ? (hasAdminRole(user) ? ADMIN_TYPES : STAFF_TYPES) : CUSTOMER_TYPES;
  const selected = search.get('loai');
  const type = selected && types.includes(selected) ? selected : undefined;
  const requestedPage = Number(search.get('trang'));
  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000
      ? requestedPage
      : 1;
  const userId = user?.id ?? '';
  const queryKey = notificationListKey(isAdmin, userId);
  const list = useQuery({
    queryKey: [...queryKey, 'page', type ?? 'all', page],
    queryFn: ({ signal }) =>
      getNotifications(isAdmin, signal, {
        request: authenticatedRequest,
        filters: { page, pageSize: PAGE_SIZE, type },
      }),
    enabled: Boolean(userId),
    retry: false,
  });
  const afterRead = () => {
    void queryClient.invalidateQueries({ queryKey });
    notifyReadChange(userId, isAdmin);
  };
  const markRead = useMutation({
    mutationFn: (id: string) => markNotificationRead(id, isAdmin, authenticatedRequest),
    onSuccess: afterRead,
  });
  const markAll = useMutation({
    mutationFn: () => markAllNotificationsRead(isAdmin, authenticatedRequest),
    onSuccess: afterRead,
  });
  const setFilters = (nextType?: string, nextPage = 1) => {
    const params = new URLSearchParams();
    if (nextType) params.set('loai', nextType);
    if (nextPage > 1) params.set('trang', String(nextPage));
    setSearch(params);
  };
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));
  // Trang cua khach theo chuan V2.1; trang quan tri giu kieu cu cua minh.
  const styles = isAdmin ? adminStyles : storeStyles;

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        {isAdmin ? (
          <h1>Thông báo</h1>
        ) : (
          <div className={styles.headText}>
            <h1 className={styles.title}>Thông báo</h1>
            {list.data && <span className={styles.count}>{list.data.unreadCount} chưa đọc</span>}
          </div>
        )}
        <button
          type="button"
          className={isAdmin ? 'button-secondary' : styles.markAll}
          disabled={markAll.isPending || !list.data?.unreadCount}
          onClick={() => markAll.mutate()}
        >
          Đánh dấu tất cả đã đọc
        </button>
      </header>
      <div className={styles.filters} role="group" aria-label="Loại thông báo">
        {[undefined, ...types].map((candidate) => (
          <button
            key={candidate ?? 'all'}
            type="button"
            className={styles.filter}
            aria-pressed={type === candidate}
            onClick={() => setFilters(candidate)}
          >
            {candidate ? TYPE_LABELS[candidate] : 'Tất cả'}
          </button>
        ))}
      </div>
      {(markAll.isError || markRead.isError) && (
        <ErrorNote label="Chưa đánh dấu được thông báo đã đọc." />
      )}
      {list.isLoading ? (
        <Loading label="Đang tải thông báo…" />
      ) : list.isError ? (
        <ErrorNote label="Không tải được thông báo." onRetry={() => void list.refetch()} />
      ) : list.data?.items.length ? (
        <ul className={styles.list}>
          {list.data.items.map((item) => (
            <li key={item.id} className={styles.row} data-unread={!item.isRead}>
              <div className={styles.details}>
                <div className={styles.meta}>
                  <span>{TYPE_LABELS[item.type] ?? 'Thông báo'}</span>
                  <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                </div>
                {item.link ? (
                  <Link
                    to={item.link}
                    onClick={() => {
                      if (!item.isRead) markRead.mutate(item.id);
                    }}
                  >
                    {item.title}
                  </Link>
                ) : (
                  <strong>{item.title}</strong>
                )}
                <p>{item.message}</p>
              </div>
              {!item.isRead && (
                <button
                  type="button"
                  className={styles.read}
                  aria-label={`Đánh dấu đã đọc: ${item.title}`}
                  disabled={markRead.isPending}
                  onClick={() => markRead.mutate(item.id)}
                >
                  Đánh dấu đã đọc
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty label="Chưa có thông báo trong mục này." />
      )}
      {list.data && !list.isError && (totalPages > 1 || page > 1) && (
        <Pager
          page={page}
          totalPages={totalPages}
          total={list.data.total}
          unit="thông báo"
          onChange={(next) => setFilters(type, Math.min(next, totalPages))}
        />
      )}
      {!isAdmin && userId && (
        <NotificationPreferences userId={userId} className={styles.preferences} />
      )}
    </section>
  );
}

function NotificationPreferences({ userId, className }: { userId: string; className?: string }) {
  const { authenticatedRequest } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = notificationKeys.preferences(userId);
  const preferences = useQuery({
    queryKey,
    queryFn: ({ signal }) => getNotificationPreferences(authenticatedRequest, signal),
  });
  const toggle = useMutation({
    mutationFn: (input: NotificationPreference) =>
      updateNotificationPreference(authenticatedRequest, input),
    onSuccess: (result) => {
      queryClient.setQueryData<NotificationPreference[]>(queryKey, (previous) =>
        previous?.map((item) => (item.type === result.type ? result : item)),
      );
    },
  });
  return (
    <details className={className}>
      <summary>Cài đặt thông báo trong ứng dụng</summary>
      {preferences.isLoading && <Loading />}
      {preferences.isError && (
        <ErrorNote label="Không tải được cài đặt." onRetry={() => void preferences.refetch()} />
      )}
      {toggle.isError && <ErrorNote label="Chưa lưu được cài đặt thông báo." />}
      {preferences.data?.map((item) => (
        <label key={item.type}>
          <input
            type="checkbox"
            checked={item.enabled}
            disabled={toggle.isPending}
            onChange={(event) => toggle.mutate({ type: item.type, enabled: event.target.checked })}
          />
          {TYPE_LABELS[item.type]}
        </label>
      ))}
    </details>
  );
}
