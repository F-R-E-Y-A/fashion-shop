import { useEffect, useState } from 'react';

import { useAuth } from '@/features/account';

import { readNotificationStream } from './api/notification-stream.js';
import { isForbiddenError, type NotificationItem } from './api/notifications.api.js';

const STALE_STREAM_MS = 40_000;
const MAX_BACKOFF_MS = 30_000;
const STABLE_STREAM_MS = 25_000;

export function useNotificationRealtime(
  userId: string,
  isAdmin: boolean,
  enabled: boolean,
  onRefresh: () => void,
  onNotification: (item: NotificationItem) => void,
  onForbidden: () => void,
): boolean {
  const { authenticatedStream, getSessionEpoch } = useAuth();
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!enabled || !userId || !authenticatedStream) return;
    const epoch = getSessionEpoch();
    const path = isAdmin ? '/admin/notifications/stream' : '/notifications/stream';
    let stopped = false;
    let cursor: string | undefined;
    let retryDelay = 1_000;
    let retryTimer: number | undefined;
    let deadline: number | undefined;
    let active: AbortController | undefined;

    const current = () => !stopped && getSessionEpoch() === epoch;
    const connect = async () => {
      if (!current()) return;
      const controller = new AbortController();
      active = controller;
      let availableSince: number | undefined;
      const renewDeadline = () => {
        window.clearTimeout(deadline);
        deadline = window.setTimeout(() => controller.abort(), STALE_STREAM_MS);
      };
      renewDeadline();
      try {
        await authenticatedStream(
          path,
          { signal: controller.signal, headers: cursor ? { 'Last-Event-ID': cursor } : undefined },
          (body) =>
            readNotificationStream(body, renewDeadline, ({ event, id, data }) => {
              if (!current()) return;
              if (event === 'checkpoint') {
                cursor = id ?? cursor;
                onRefresh();
              } else if (event === 'availability') {
                const available = (JSON.parse(data) as { available: boolean }).available;
                setLive(available);
                availableSince = available ? Date.now() : undefined;
              } else if (event === 'notification' && id) {
                onNotification(JSON.parse(data) as NotificationItem);
                cursor = id;
              }
            }),
        );
      } catch (error) {
        if (!current()) return;
        if (isAdmin && isForbiddenError(error)) {
          onForbidden();
          return;
        }
      } finally {
        window.clearTimeout(deadline);
        if (current()) setLive(false);
      }
      if (current()) {
        if (availableSince !== undefined && Date.now() - availableSince >= STABLE_STREAM_MS) {
          retryDelay = 1_000;
        }
        retryTimer = window.setTimeout(() => void connect(), retryDelay);
        retryDelay = Math.min(retryDelay * 2, MAX_BACKOFF_MS);
      }
    };

    void connect();
    return () => {
      stopped = true;
      active?.abort();
      window.clearTimeout(retryTimer);
      window.clearTimeout(deadline);
    };
  }, [
    userId,
    isAdmin,
    enabled,
    authenticatedStream,
    getSessionEpoch,
    onRefresh,
    onNotification,
    onForbidden,
  ]);

  return enabled && live;
}
