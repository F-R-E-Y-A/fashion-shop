import { Link } from 'react-router-dom';

import type { CategoryDetail } from '../api/index.js';
import styles from './CategoryChips.module.css';

/** Hang chip danh muc con, moi chip kem so mon (nhan mono) khi API tra so dem. */
export function CategoryChips({
  root,
  activeSlug,
  rootCount,
}: {
  root: CategoryDetail;
  activeSlug: string;
  /** Tong mon cua danh muc goc cho chip "Tat ca"; chua biet thi khong ghi so. */
  rootCount?: number;
}) {
  const chips = [{ name: 'Tất cả', slug: root.slug, productCount: rootCount }, ...root.children];
  return (
    <nav aria-label="Nhóm danh mục" className={styles.chips}>
      {chips.map((chip) => {
        const counted = typeof chip.productCount === 'number';
        return (
          <Link
            key={chip.slug}
            className={styles.chip}
            to={`/danh-muc/${chip.slug}`}
            state={{ keepScroll: true }}
            aria-current={chip.slug === activeSlug ? 'page' : undefined}
            aria-label={counted ? `${chip.name}, ${chip.productCount} sản phẩm` : undefined}
          >
            {chip.name}
            {counted && (
              <span className={styles.count} aria-hidden="true">
                {chip.productCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
