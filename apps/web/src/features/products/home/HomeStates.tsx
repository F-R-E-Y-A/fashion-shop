import { Empty, ErrorNote } from '@/ui';

import styles from './HomeStates.module.css';
import { OccasionTilesSkeleton } from './OccasionTiles.js';
import { ProductBlockSkeleton } from './ProductBlock.js';

/** Khung xuong duoi hero khi GET /home dang tai: hang o dip va mot luoi san pham. */
export function HomeSkeleton() {
  return (
    <div role="status" aria-label="Đang tải trang chủ">
      <OccasionTilesSkeleton />
      <ProductBlockSkeleton />
    </div>
  );
}

/** GET /home loi (chua co du lieu cu): hero van dung, phan duoi bao loi kem nut thu lai. */
export function HomeError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={styles.state}>
      <ErrorNote label="Không tải được trang chủ." onRetry={onRetry} />
    </div>
  );
}

/** Cua hang chua co gi de ve ngoai hero. */
export function HomeEmpty() {
  return (
    <div className={styles.state}>
      <Empty label="Chưa có sản phẩm để khám phá." />
    </div>
  );
}
