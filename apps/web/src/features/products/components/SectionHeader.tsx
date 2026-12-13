import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

import styles from './SectionHeader.module.css';

/**
 * `to` bo trong khi muc khong co trang "xem tat ca" (vd Da xem gan day). `action` la nut rieng cua
 * muc, ve cung co chu voi lien ket (vd Xoa lich su o Da xem gan day).
 */
export function SectionHeader({
  title,
  to,
  action,
}: {
  title: string;
  to?: string;
  action?: ReactNode;
}) {
  return (
    <div className={styles.header}>
      <h2>{title}</h2>
      {to && <Link to={to}>XEM TẤT CẢ →</Link>}
      {action}
    </div>
  );
}
