import { useEffect, useRef } from 'react';

import type { CatalogFacets, SearchInterpretation } from '../api/index.js';
import { CloseIcon } from '../components/icons.js';
import type { CatalogParams } from '../lib/catalog-params.js';
import { FilterGroups } from './FilterGroups.js';
import styles from './FilterPanel.module.css';
import { toggleFacet } from './toggle-facet.js';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])';

/**
 * Bo loc dung chung cho trang tim kiem va trang danh muc, mo bang nut "Loc" tren thanh cong cu:
 * ngan keo ben trai tren may tinh, tam truot tu day tren dien thoai. Khi mo la hop thoai modal
 * (khoa cuon trang, bay tieu diem, Esc dong); khi dong thi an han. Lua chon ap ngay len duong dan.
 */
export function FilterPanel({
  id,
  facets,
  interpretation,
  params,
  total,
  activeCount,
  sheetOpen,
  onCloseSheet,
  onChange,
  onClear,
  showCategories = true,
}: {
  id: string;
  facets: CatalogFacets | undefined;
  interpretation: SearchInterpretation | undefined;
  params: CatalogParams;
  /** So san pham hien tai, ghi tren nut day tam. */
  total: number | undefined;
  /** So bo loc dang bat, ghi duoi tieu de; bo trong thi khong hien dong nay. */
  activeCount?: number;
  sheetOpen: boolean;
  onCloseSheet: () => void;
  onChange: (next: CatalogParams) => void;
  onClear: () => void;
  showCategories?: boolean;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Lop noi mo: khoa cuon trang, dua focus vao nut dong, Esc dong, Tab xoay vong trong lop noi.
  useEffect(() => {
    if (!sheetOpen) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        onCloseSheet();
        return;
      }
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      const focusables = Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      const first = focusables[0];
      const last = focusables.at(-1);
      if (!panel || !first || !last) return;
      const active = document.activeElement;
      if (!panel.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.documentElement.style.overflow = previous;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sheetOpen, onCloseSheet]);

  return (
    <>
      {sheetOpen && <div className={styles.scrim} onClick={onCloseSheet} />}
      <aside
        ref={panelRef}
        id={id}
        className={`${styles.panel} ${sheetOpen ? styles.open : ''}`}
        aria-label="Bộ lọc"
        role={sheetOpen ? 'dialog' : undefined}
        aria-modal={sheetOpen ? true : undefined}
      >
        <div className={styles.head}>
          <span className={styles.grab} aria-hidden="true" />
          <div className={styles.heading}>
            <h2 className={styles.title}>Bộ lọc</h2>
            {activeCount !== undefined && (
              <p>{activeCount > 0 ? `${activeCount} đang chọn` : 'Chưa chọn gì'}</p>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            aria-label="Đóng bộ lọc"
            onClick={onCloseSheet}
          >
            <CloseIcon />
          </button>
        </div>
        <div className={styles.scroll}>
          <FilterGroups
            facets={facets}
            params={params}
            interpretation={interpretation}
            showCategories={showCategories}
            onToggle={(dimension, value) =>
              onChange(toggleFacet(params, interpretation, dimension, value))
            }
          />
        </div>
        <div className={styles.foot}>
          <button type="button" className={styles.clear} onClick={onClear}>
            Xoá lọc
          </button>
          <button type="button" className={styles.apply} onClick={onCloseSheet}>
            Xem {total ?? ''} sản phẩm
          </button>
        </div>
      </aside>
    </>
  );
}
