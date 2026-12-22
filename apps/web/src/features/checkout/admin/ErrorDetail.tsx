import { ApiError } from '@/core';

import styles from './AdminOrders.module.css';

/**
 * ADR-239: nguyen van loi doi tac (vd. GHN) cho admin, gap gon duoi cau chinh. Cau chinh da noi viec
 * can lam; khoi nay de gui ky thuat khi can, khong chen ma loi vao cau chinh.
 */
export function ErrorDetail({ error }: { error: unknown }) {
  const detail = error instanceof ApiError ? error.body.detail : undefined;
  if (typeof detail !== 'string' || !detail) return null;
  return (
    <details className={styles.errorDetail}>
      <summary>Chi tiết kỹ thuật</summary>
      <code>{detail}</code>
    </details>
  );
}
