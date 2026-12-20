import { Link } from 'react-router-dom';

import type { RelatedProducts } from '../api/index.js';
import { ProductGrid } from '../components/ProductGrid.js';
import styles from './RelatedResults.module.css';

/**
 * Goi y gan nhat khi cau tim co cum khong khop va chi con danh muc hay doi tuong (UC-03.2/AC19).
 * Dat duoi loi bao "Khong tim thay ...", co nhan rieng, de khach khong nham voi ket qua tim kiem.
 */
export function RelatedResults({ related }: { related: RelatedProducts }) {
  const more = related.total > related.items.length && related.query !== '';
  return (
    <section className={styles.related} aria-labelledby="related-results-title">
      <h2 id="related-results-title" className={styles.kicker}>
        Gợi ý gần nhất
      </h2>
      <ProductGrid products={related.items} showBrand />
      {more && (
        <Link className={styles.all} to={`/tim-kiem?q=${encodeURIComponent(related.query)}`}>
          Xem tất cả {related.total} sản phẩm cho “{related.query}”
        </Link>
      )}
    </section>
  );
}
