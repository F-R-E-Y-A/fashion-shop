import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';

import { categoryKeys, getCategories } from '../api/index.js';
import styles from './EmptyResults.module.css';
import { EXAMPLE_QUERIES } from './search-content.js';
import { useSearchHints } from './useSearchHints.js';

const ROOTS_SHOWN = 3;

const joinVi = (items: readonly string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} và ${items.at(-1)}` : (items[0] ?? '');

/**
 * Khong co san pham nao khop (UC-03.2/E1): goi y ba danh muc goc va ba cau mau. Cau hoi loai hang
 * cua hang chua ban (UC-03.2/AC15) thi noi thang la chua ban, thay vi bao khach bo bot y.
 */
export function EmptyResults({ unavailable = [] }: { unavailable?: readonly string[] }) {
  const tree = useQuery({ queryKey: categoryKeys.tree(), queryFn: getCategories });
  const hints = useSearchHints(EXAMPLE_QUERIES, 3);
  const roots = (tree.data ?? []).filter((root) => root.productCount > 0).slice(0, ROOTS_SHOWN);
  return (
    <div className={styles.empty}>
      {unavailable.length > 0 ? (
        <>
          <h2 className={styles.title}>Cửa hàng chưa bán {joinVi(unavailable)}.</h2>
          <p className={styles.lead}>
            F.R.E.Y.A. hiện có áo, quần và một số phụ kiện. Bắt đầu từ một danh mục bên dưới.
          </p>
        </>
      ) : (
        <>
          <h2 className={styles.title}>Không có sản phẩm nào khớp.</h2>
          <p className={styles.lead}>Thử bỏ bớt một ý trong câu, hoặc bắt đầu từ một danh mục.</p>
        </>
      )}
      {roots.length > 0 && (
        <div className={styles.actions}>
          {roots.map((root) => (
            <Link key={root.id} className={styles.pill} to={`/danh-muc/${root.slug}`}>
              {root.name}
            </Link>
          ))}
        </div>
      )}
      <p className={styles.kicker}>Hoặc thử hỏi kiểu khác</p>
      <div className={styles.row}>
        {hints.map((example) => (
          <Link
            key={example}
            className={styles.link}
            to={`/tim-kiem?q=${encodeURIComponent(example)}`}
          >
            {example}
          </Link>
        ))}
      </div>
    </div>
  );
}
