import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { requestErrorText } from '@/core';
import { Empty, ErrorNote, Pager, SearchIcon, SkeletonGrid } from '@/ui';

import { listProducts, productKeys } from '../api/index.js';
import { ProductGrid } from '../components/ProductGrid.js';
import styles from './ProductListPage.module.css';

/**
 * Trang MAU: goi that vao module mau ben may chu.
 *
 * Khuon de hai ban chep theo. Ba trang thai deu phai co mat: dang tai, loi, khong co du lieu.
 */
export function ProductListPage() {
  const [search, setSearch] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState(1);

  const params = { page, pageSize: 12, search: submitted || undefined };
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params),
    placeholderData: keepPreviousData,
  });

  const visibleData = isError ? undefined : data;

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>Sản phẩm</h1>
        <p className={styles.count}>{visibleData ? `${visibleData.total} sản phẩm` : '\u00A0'}</p>
      </header>

      <form
        className={styles.tools}
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setSubmitted(search.trim());
        }}
      >
        <span className={styles.field}>
          <SearchIcon />
          <input
            type="search"
            value={search}
            placeholder="Tìm theo tên sản phẩm"
            aria-label="Tìm theo tên sản phẩm"
            onChange={(event) => setSearch(event.target.value)}
          />
        </span>
        <button type="submit" className={styles.submit}>
          Tìm
        </button>
      </form>

      {isPending && <SkeletonGrid count={12} />}
      {isError && (
        <ErrorNote label={requestErrorText(error, 'list')} onRetry={() => void refetch()} />
      )}
      {visibleData && visibleData.items.length === 0 && (
        <Empty label="Không có sản phẩm nào khớp." />
      )}

      {visibleData && visibleData.items.length > 0 && (
        <>
          <ProductGrid products={visibleData.items} showBrand />

          <Pager
            page={visibleData.page}
            totalPages={visibleData.totalPages}
            total={visibleData.total}
            onChange={setPage}
            unit="sản phẩm"
          />
        </>
      )}
    </div>
  );
}
