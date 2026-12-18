import type { ProductSort } from '../api/index.js';
import { ChevronDownIcon } from './icons.js';
import styles from './SortSelect.module.css';

export function SortSelect({
  value,
  onChange,
  withRelevance = false,
}: {
  value: ProductSort;
  onChange: (value: ProductSort) => void;
  /** Them "Liên quan nhất"; chi co nghia khi dang co cau tim. */
  withRelevance?: boolean;
}) {
  return (
    <span className={styles.control}>
      <select
        aria-label="Sắp xếp"
        value={value}
        onChange={(event) => onChange(event.target.value as ProductSort)}
      >
        {withRelevance && <option value="relevance">Liên quan nhất</option>}
        <option value="featured">Đề xuất</option>
        <option value="newest">Mới nhất</option>
        <option value="bestselling">Bán chạy nhất</option>
        <option value="rating">Đánh giá cao nhất</option>
        <option value="price_asc">Giá tăng dần</option>
        <option value="price_desc">Giá giảm dần</option>
      </select>
      <ChevronDownIcon />
    </span>
  );
}
