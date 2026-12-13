import type { ReactNode } from 'react';

import { Breadcrumb } from './Breadcrumb.js';
import styles from './ListHead.module.css';

/**
 * Dau trang danh sach V2.1: duong dan vun, tit kho lon voi so mon la nhan mono ben canh, roi hang
 * chip danh muc con (children). `size="page"` cho tit dai (cau tim), mac dinh la tit khu vuc.
 */
export function ListHead({
  breadcrumb,
  title,
  count,
  countLive = false,
  size = 'section',
  children,
}: {
  breadcrumb: Array<{ name: string; to?: string }>;
  title: string;
  /** So mon dang hien; chuoi rong khi chua co du lieu (van giu cho de trang khong nhay). */
  count: string;
  /** Doc lai so mon khi doi (trang tim kiem). */
  countLive?: boolean;
  size?: 'section' | 'page';
  children?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <Breadcrumb items={breadcrumb} />
      <header className={styles.title}>
        <h1 className={size === 'page' ? styles.page : styles.section}>{title}</h1>
        <p className={styles.count} aria-live={countLive ? 'polite' : undefined}>
          {count}
        </p>
      </header>
      {children}
    </div>
  );
}
