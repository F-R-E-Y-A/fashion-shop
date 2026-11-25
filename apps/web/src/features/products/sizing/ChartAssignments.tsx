import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Page } from '@/core';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import type { AdminChart, ChartProduct } from './admin-sizing.types.js';
import styles from './AdminSizing.module.css';
import { path, type useChartAccess, useChartQuery } from './useAdminChartAccess.js';

export function ChartAssignments({
  chart,
  access,
  busy,
  onAssign,
}: {
  chart: AdminChart;
  access: ReturnType<typeof useChartAccess>;
  busy: boolean;
  onAssign(id: string, chartId: string | null): void;
}) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState({ q: '', page: 1 });
  const linked = useChartQuery<Page<ChartProduct>>(
    access,
    `${path}/${chart.id}/products?page=${page}`,
  );
  const candidates = useChartQuery<Page<Pick<ChartProduct, 'id' | 'name'>>>(
    access,
    `/admin/products?q=${encodeURIComponent(filter.q)}&page=${filter.page}`,
    Boolean(filter.q),
  );
  const jump = (next: number) => setFilter({ ...filter, page: next });
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilter({ q: draft.trim(), page: 1 });
  }

  return (
    <section className={styles.panel} aria-label="Sản phẩm dùng bảng">
      <h2>Sản phẩm dùng bảng</h2>
      {linked.isPending && <Loading />}
      {linked.isError && (
        <ErrorNote
          label="Chưa tải được sản phẩm dùng bảng."
          onRetry={() => void linked.refetch()}
        />
      )}
      {linked.data && (
        <>
          {linked.data.total === 0 && <Empty label="Chưa có sản phẩm dùng bảng này." />}
          <ul className={styles.items}>
            {linked.data.items.map((product) => (
              <li key={product.id}>
                <Link to={`/admin/products/${product.id}`}>{product.name}</Link>
                {product.inherited ? (
                  <span>Mặc định danh mục</span>
                ) : (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => {
                      onAssign(product.id, null);
                      setPage(1);
                    }}
                  >
                    Về mặc định danh mục
                  </button>
                )}
              </li>
            ))}
          </ul>
          {linked.data.totalPages > 1 && (
            <Pager
              page={page}
              totalPages={linked.data.totalPages}
              total={linked.data.total}
              onChange={setPage}
              scrollToTop={false}
              unit="sản phẩm"
            />
          )}
        </>
      )}
      {chart.isActive && (
        <>
          <form onSubmit={search} className={styles.actions}>
            <label className={styles.field}>
              <span>Tìm sản phẩm để gán</span>
              <input
                value={draft}
                maxLength={120}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Tên hoặc SKU"
              />
            </label>
            <button className={styles.secondary} type="submit" disabled={!draft.trim()}>
              Tìm
            </button>
          </form>
          {filter.q && candidates.isPending && <Loading />}
          {candidates.isError && (
            <ErrorNote label="Chưa tìm được sản phẩm." onRetry={() => void candidates.refetch()} />
          )}
          {candidates.data && (
            <>
              {candidates.data.total === 0 && <Empty label="Không tìm thấy sản phẩm phù hợp." />}
              <ul className={styles.items}>
                {candidates.data.items.map((product) => (
                  <li key={product.id}>
                    <span>{product.name}</span>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={busy}
                      onClick={() => {
                        onAssign(product.id, chart.id);
                        setPage(1);
                      }}
                    >
                      Gán bảng
                    </button>
                  </li>
                ))}
              </ul>
              {candidates.data.totalPages > 1 && (
                <Pager
                  page={filter.page}
                  totalPages={candidates.data.totalPages}
                  total={candidates.data.total}
                  onChange={jump}
                  scrollToTop={false}
                  unit="sản phẩm"
                />
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
