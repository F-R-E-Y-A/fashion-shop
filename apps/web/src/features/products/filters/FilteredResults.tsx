import type { ReactNode, Ref } from 'react';

import { TuneIcon } from '../components/icons.js';
import styles from './FilteredResults.module.css';

/** Nut mo lop noi bo loc, o dau thanh cong cu; ghi so bo loc dang bat. */
export function FilterToggle({
  count,
  expanded,
  controls,
  onClick,
  ref,
}: {
  count: number;
  expanded: boolean;
  controls: string;
  onClick: () => void;
  ref: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={styles.toggle}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
    >
      <TuneIcon />
      <span>Lọc</span>
      {count > 0 && (
        <span className={styles.badge}>
          <span className="sr-only">, đang bật </span>
          {count}
        </span>
      )}
    </button>
  );
}

/**
 * Khung ket qua dung chung cho trang tim kiem va trang danh muc. Tim va loc la mot khoi: thanh cong
 * cu dinh duoi header gom nut Loc, o tim trong danh sach, loi tat doi tuong va o sap xep. Duoi 768px
 * hang o tim nam tren va cuon khuat, chi hang Loc/sap xep dinh lai. Bo loc (`panel`) la lop noi.
 */
export function FilteredResults({
  panel,
  toggle,
  search,
  shortcuts,
  sort,
  notes,
  children,
}: {
  panel: ReactNode;
  toggle: ReactNode;
  /** O tim trong danh sach dang xem. */
  search?: ReactNode;
  /** Loi tat bat tat nhanh mot bo loc (doi tuong). */
  shortcuts?: ReactNode;
  sort: ReactNode;
  /** Chip bo loc dang ap va ghi chu, nam giua thanh cong cu va luoi. */
  notes?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.body}>
      {panel}
      <section aria-label="Kết quả" className={styles.results}>
        <div className={styles.tools}>
          {toggle}
          {search}
          {shortcuts}
          <span className={styles.spacer} />
          {sort}
        </div>
        {notes}
        {children}
      </section>
    </div>
  );
}
