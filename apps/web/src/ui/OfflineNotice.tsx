import { useSyncExternalStore } from 'react';

import styles from './OfflineNotice.module.css';

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * Bang bao mat mang (LOG#adr-115). Khi trinh duyet bao offline, react-query tam dung moi query va
 * mutation (networkMode mac dinh la 'online'): trang dung o "Dang tai…" ma khong co loi nao de
 * hien, nen can mot cho noi ly do. Chi dua vao navigator.onLine === false: trinh duyet bao "online"
 * khong co nghia la toi duoc may chu, truong hop do da co cau bao loi cua tung trang.
 */
export function OfflineNotice() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <p className={styles.notice} role="status">
      Bạn đang mất kết nối mạng. Nội dung và thao tác đang chờ sẽ tiếp tục khi có mạng trở lại.
    </p>
  );
}
