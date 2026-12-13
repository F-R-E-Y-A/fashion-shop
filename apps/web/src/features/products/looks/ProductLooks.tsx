import { useProductLooks } from '../api/index.js';
import { LookCard } from './LookCard.js';
import styles from './ProductLooks.module.css';

const LOOKS_ON_DETAIL = 2;

/**
 * Khoi "Goi y phoi do" cua trang chi tiet (ADR-217): bo phoi co chua mon dang xem, mon nay danh dau
 * "Dang xem". Khoi phu: dang tai, loi hay khong co bo nao thi an ca khoi (khong de tit tro), trang
 * chinh van dung.
 */
export function ProductLooks({ slug, productId }: { slug: string; productId: string }) {
  const looks = useProductLooks(slug, LOOKS_ON_DETAIL);
  const items = looks.data ?? [];
  if (!items.length) return null;
  return (
    <section className={styles.section} aria-labelledby="pdp-looks-title">
      <h2 id="pdp-looks-title" className={styles.title}>
        Gợi ý phối đồ
      </h2>
      <ul className={styles.list}>
        {items.map((look) => (
          <li key={look.id}>
            <LookCard look={look} currentProductId={productId} layout="row" />
          </li>
        ))}
      </ul>
    </section>
  );
}
