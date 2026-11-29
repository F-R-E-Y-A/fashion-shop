export function openNotificationChannel(
  userId: string,
  isAdmin: boolean,
): BroadcastChannel | undefined {
  if (!userId || typeof BroadcastChannel === 'undefined') return;
  try {
    return new BroadcastChannel(`freya-notifications:${isAdmin ? 'admin' : 'shop'}:${userId}`);
  } catch {
    // In private browsing the cache still updates within the current tab.
  }
}

export function notifyReadChange(userId: string, isAdmin: boolean): void {
  const channel = openNotificationChannel(userId, isAdmin);
  channel?.postMessage('read');
  channel?.close();
}
