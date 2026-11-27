import { Link } from 'react-router-dom';

import styles from './SectionHeader.module.css';

/** `to` bo trong khi muc khong co trang "xem tat ca" (vd Da xem gan day). */
export function SectionHeader({ title, to }: { title: string; to?: string }) {
  return (
    <div className={styles.header}>
      <h2>{title}</h2>
      {to && <Link to={to}>XEM TẤT CẢ →</Link>}
    </div>
  );
}
