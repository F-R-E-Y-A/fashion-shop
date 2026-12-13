import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { useAdminForbidden, useAuth } from '@/features/account';

import {
  getNotifications,
  isForbiddenError,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
  notificationListKey,
  type NotificationListResponse,
} from '../api/notifications.api.js';
import { notifyReadChange, openNotificationChannel } from '../notification-updates.js';
import { useNotificationRealtime } from '../useNotificationRealtime.js';
import adminStyles from './NotificationBell.module.css';
import storeStyles from './NotificationBellStore.module.css';

interface NotificationBellProps {
  isAdmin?: boolean;
  autoFetch?: boolean;
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const ZERO_EPOCH = () => 0;

export function NotificationBell({ isAdmin = false, autoFetch = true }: NotificationBellProps) {
  // Cua hang theo chuan V2.1 (o cua header, lop noi); khu quan tri giu kieu cu cua minh.
  const styles = isAdmin ? adminStyles : storeStyles;
  const auth = useAuth();
  const user = auth?.user ?? null;
  const request =
    typeof auth?.authenticatedRequest === 'function' ? auth.authenticatedRequest : undefined;
  const getSessionEpoch =
    typeof auth?.getSessionEpoch === 'function' ? auth.getSessionEpoch : ZERO_EPOCH;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ scope: string; item: NotificationItem } | null>(null);
  const seen = useRef<{ scope: string; ready: boolean; ids: Set<string> } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const actorId = user?.id ?? '';
  // BUG-090: noi truc tiep useAdminForbidden de dong bo thu hoi quyen & accessGenerations voi trang admin.
  const { forbidden: adminRevoked, markForbidden } = useAdminForbidden(
    isAdmin ? actorId : '',
    getSessionEpoch,
  );
  const forbidden = isAdmin && Boolean(actorId) && adminRevoked;

  const handleForbidden = useCallback(() => {
    if (!isAdmin || !actorId) return;
    setOpen(false);
    markForbidden();
  }, [actorId, isAdmin, markForbidden]);

  const queryKey = useMemo(
    () => notificationListKey(isAdmin, actorId || 'guest'),
    [isAdmin, actorId],
  );
  const scope = `${isAdmin}:${actorId}`;
  const inboxPath = isAdmin ? '/admin/notifications' : '/thong-bao';

  const shouldFetch = open || autoFetch;
  const remember = useCallback(
    (items: readonly NotificationItem[], fromStream = false) => {
      if (seen.current?.scope !== scope) seen.current = { scope, ready: false, ids: new Set() };
      const { ready, ids } = seen.current;
      const newest = items.find((item) => !item.isRead && !ids.has(item.id));
      for (const item of items) ids.add(item.id);
      while (ids.size > 400) {
        const oldest = ids.values().next().value;
        if (oldest === undefined) break;
        ids.delete(oldest);
      }
      if (!fromStream) seen.current.ready = true;
      if (newest && (ready || fromStream)) {
        setToast({ scope, item: newest });
        return true;
      }
      return false;
    },
    [scope],
  );
  const refresh = useCallback(() => {
    void queryClient
      .cancelQueries({ queryKey })
      .then(() => queryClient.invalidateQueries({ queryKey }));
  }, [queryClient, queryKey]);
  const handleIncoming = useCallback(
    (item: NotificationItem) => {
      remember([item], true);
      refresh();
    },
    [remember, refresh],
  );
  const live = useNotificationRealtime(
    actorId,
    isAdmin,
    shouldFetch && !forbidden,
    refresh,
    handleIncoming,
    handleForbidden,
  );

  const { data, isLoading, isError, refetch } = useQuery<NotificationListResponse>({
    queryKey,
    queryFn: ({ signal }) =>
      getNotifications(isAdmin, signal, {
        request,
        onForbidden: handleForbidden,
      }),
    enabled: shouldFetch && Boolean(user) && !forbidden,
    retry: false,
    staleTime: 10_000,
    refetchInterval: live || forbidden ? false : 30_000,
  });

  useEffect(() => {
    if (!data || forbidden) return;
    if (remember(data.items) && !live) {
      void queryClient.invalidateQueries({
        queryKey,
        predicate: (query) => query.queryKey.length > queryKey.length,
      });
    }
  }, [data, forbidden, remember, queryClient, queryKey, live]);

  useEffect(() => {
    const channel = openNotificationChannel(actorId, isAdmin);
    if (!channel) return;
    channel.onmessage = (event) => {
      if (event.data === 'read') refresh();
    };
    return () => channel.close();
  }, [actorId, isAdmin, refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const afterRead = () => {
    refresh();
    notifyReadChange(actorId, isAdmin);
  };

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      markNotificationRead(id, isAdmin, {
        request,
        onForbidden: handleForbidden,
      }),
    onSuccess: afterRead,
    onError: (err) => {
      if (isAdmin && isForbiddenError(err)) {
        handleForbidden();
      }
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () =>
      markAllNotificationsRead(isAdmin, {
        request,
        onForbidden: handleForbidden,
      }),
    onSuccess: afterRead,
    onError: (err) => {
      if (isAdmin && isForbiddenError(err)) {
        handleForbidden();
      }
    },
  });

  // Đưa focus vào hộp thông báo khi mở, giữ Tab trong hộp và đóng bằng click ngoài / Escape trả focus
  useEffect(() => {
    if (!open) return;

    const dialogEl = popoverRef.current;
    if (dialogEl) {
      const firstFocusable = dialogEl.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? dialogEl).focus();
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        bellButtonRef.current?.focus();
        return;
      }
      if (event.key === 'Tab' && popoverRef.current) {
        const focusables = Array.from(
          popoverRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) {
          event.preventDefault();
          popoverRef.current.focus();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        if (event.shiftKey) {
          if (active === first || !popoverRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !popoverRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const items = data?.items ?? [];
  const unreadCount = data?.unreadCount ?? 0;

  const handleItemClick = (item: NotificationItem) => {
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
    setOpen(false);
    navigate(item.link ?? inboxPath);
  };

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        ref={bellButtonRef}
        type="button"
        className={styles.bellButton}
        aria-label={`Thông báo (${unreadCount} chưa đọc)`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <div aria-live="polite">
        {!forbidden && toast?.scope === scope && (
          <button
            type="button"
            className={styles.toast}
            onClick={() => {
              handleItemClick(toast.item);
              setToast(null);
            }}
          >
            <span>Thông báo mới</span>
            <strong>{toast.item.title}</strong>
          </button>
        )}
      </div>

      {open && (
        <div
          ref={popoverRef}
          className={styles.popover}
          role="dialog"
          aria-label="Danh sách thông báo"
          tabIndex={-1}
        >
          <div className={styles.header}>
            <h3 className={styles.title}>Thông báo</h3>
            {unreadCount > 0 && (
              <button
                type="button"
                className={styles.markAllBtn}
                onClick={() => markAllMutation.mutate()}
                disabled={markAllMutation.isPending}
              >
                Đánh dấu tất cả đã đọc
              </button>
            )}
          </div>

          {isLoading ? (
            <div className={styles.empty} role="status">
              Đang tải thông báo…
            </div>
          ) : isError && items.length === 0 ? (
            <div className={styles.empty} role="alert">
              <p>Không tải được thông báo.</p>
              <button type="button" className={styles.markAllBtn} onClick={() => void refetch()}>
                Thử lại
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className={styles.empty}>Bạn chưa có thông báo nào</div>
          ) : (
            <ul className={styles.list}>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`${styles.item} ${!item.isRead ? styles.itemUnread : ''}`}
                    onClick={() => handleItemClick(item)}
                  >
                    <div className={styles.itemHeader}>
                      <span className={styles.itemTitle}>{item.title}</span>
                      <time className={styles.itemDate}>
                        {new Date(item.createdAt).toLocaleString('vi-VN', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </time>
                    </div>
                    <p className={styles.itemMessage}>{item.message}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to={inboxPath} className={styles.inboxLink} onClick={() => setOpen(false)}>
            Xem tất cả thông báo
          </Link>
        </div>
      )}
    </div>
  );
}
