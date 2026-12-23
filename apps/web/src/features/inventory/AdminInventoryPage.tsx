import { type FormEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { formatDateTime } from '@/core';
import { AdminForbidden, useAuth } from '@/features/account';
import { ErrorNote, Loading, Pager } from '@/ui';

import {
  buildInventoryApiPath,
  buildInventoryUrlParams,
  INVENTORY_SORT_OPTIONS,
  INVENTORY_STOCK_FILTERS,
  inventoryKeys,
  type InventoryListQuery,
  type InventoryPage,
  type InventorySortOption,
  quantity,
  readInventorySort,
  readPage,
  readStockFilter,
  readThreshold,
} from './inventory.api.js';
import styles from './Inventory.module.css';
import { inventoryError, useInventory } from './use-inventory.js';

const THRESHOLD_OPTIONS = [5, 10, 20, 50] as const;

export function AdminInventoryPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = readPage(params.get('page'));
  const q = (params.get('q') ?? '').trim().slice(0, 100);
  const stockStatus = readStockFilter(params.get('stockStatus'));
  const threshold = readThreshold(params.get('threshold'));
  const sort = readInventorySort(params.get('sort'));

  const [draftQ, setDraftQ] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);
  if (syncedQ !== q) {
    setSyncedQ(q);
    setDraftQ(q);
  }

  const listQuery: InventoryListQuery = { page, q, stockStatus, threshold, sort };
  const thresholdOptions = (THRESHOLD_OPTIONS as readonly number[]).includes(threshold)
    ? [...THRESHOLD_OPTIONS]
    : [...THRESHOLD_OPTIONS, threshold].sort((a, b) => a - b);
  const apiPath = buildInventoryApiPath(listQuery);

  const { query, data, forbidden } = useInventory<InventoryPage>(
    inventoryKeys.list(user?.id ?? '', page, q, stockStatus, threshold, sort),
    apiPath,
  );

  const updateFilter = (patch: Partial<InventoryListQuery>) => {
    const next: InventoryListQuery = {
      ...listQuery,
      ...patch,
      page: patch.page ?? 1,
    };
    setParams(buildInventoryUrlParams(next));
  };

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    updateFilter({ q: draftQ.trim() });
  };

  const detailSearch = (rowPage: number) => {
    const detailParams = new URLSearchParams();
    detailParams.set('returnPage', String(rowPage));
    if (q) detailParams.set('q', q);
    if (stockStatus !== 'all') detailParams.set('stockStatus', stockStatus);
    if (threshold !== 5) detailParams.set('threshold', String(threshold));
    if (sort !== 'sku_asc') detailParams.set('sort', sort);
    return detailParams.toString();
  };

  if (forbidden) return <AdminForbidden />;
  const hasActiveFilters = Boolean(
    q || stockStatus !== 'all' || threshold !== 5 || sort !== 'sku_asc',
  );
  const effectiveThreshold = data?.threshold ?? threshold;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Quản lý tồn kho</h1>
        <p>
          Tồn theo biến thể, bao gồm sản phẩm ngừng bán. Tìm nhanh theo SKU, lọc danh sách sắp hết
          đầy đủ và theo dõi tồn khả dụng.
        </p>
      </header>

      <details className={styles.guide}>
        <summary className={styles.guideSummary}>Hướng dẫn kiểm kho và điều chỉnh tồn</summary>
        <ol className={styles.guideSteps}>
          <li>
            Chọn tab <strong>Sắp hết / Hết hàng</strong> để lọc nhanh các biến thể dưới ngưỡng.
          </li>
          <li>Bấm vào tên biến thể cần xử lý để xem lịch sử biến động tồn kho.</li>
          <li>
            Chọn <strong>Nhập thêm hàng (+)</strong> hoặc <strong>Điều chỉnh kiểm kê (=)</strong> để
            nhập số tồn thực tế kèm lý do; hệ thống tự ghi sổ cái và cập nhật tồn khả dụng.
          </li>
        </ol>
      </details>

      <nav className={styles.tabs} aria-label="Lọc trạng thái tồn kho">
        {INVENTORY_STOCK_FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={styles.tab}
            aria-pressed={stockStatus === item.key}
            onClick={() =>
              updateFilter({
                stockStatus: item.key,
                sort:
                  item.key === 'low_or_out' || item.key === 'low_stock' ? 'available_asc' : sort,
              })
            }
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className={styles.filterBar}>
        <form className={styles.searchForm} role="search" onSubmit={handleSearch}>
          <label className={styles.filterLabel} htmlFor="admin-inventory-q">
            Tìm SKU hoặc sản phẩm
          </label>
          <div className={styles.searchRow}>
            <input
              id="admin-inventory-q"
              className={styles.searchInput}
              value={draftQ}
              maxLength={100}
              onChange={(event) => setDraftQ(event.target.value)}
              placeholder="Nhập mã SKU, tên sản phẩm, màu, cỡ…"
            />
            <button type="submit" className={styles.refresh}>
              Tìm
            </button>
            {q && (
              <button
                type="button"
                className={styles.refresh}
                onClick={() => {
                  setDraftQ('');
                  updateFilter({ q: '' });
                }}
              >
                Xóa tìm
              </button>
            )}
          </div>
        </form>

        <div className={styles.selectGroup}>
          <label className={styles.filterLabel} htmlFor="admin-inventory-threshold">
            Ngưỡng sắp hết
            <select
              id="admin-inventory-threshold"
              className={styles.select}
              value={threshold}
              onChange={(event) => updateFilter({ threshold: Number(event.target.value) })}
            >
              {thresholdOptions.map((opt) => (
                <option key={opt} value={opt}>
                  ≤ {opt} sản phẩm
                </option>
              ))}
            </select>
          </label>

          <label className={styles.filterLabel} htmlFor="admin-inventory-sort">
            Sắp xếp
            <select
              id="admin-inventory-sort"
              className={styles.select}
              value={sort}
              onChange={(event) =>
                updateFilter({ sort: event.target.value as InventorySortOption })
              }
            >
              {INVENTORY_SORT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className={styles.refresh}
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            {query.isFetching ? 'Đang cập nhật…' : 'Cập nhật dữ liệu'}
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              className={styles.refresh}
              onClick={() => {
                setDraftQ('');
                updateFilter({
                  q: '',
                  stockStatus: 'all',
                  threshold: 5,
                  sort: 'sku_asc',
                });
              }}
            >
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      </div>

      {query.isPending && <Loading label="Đang tải tồn kho…" />}
      {query.isError && (
        <ErrorNote label={inventoryError(query.error)} onRetry={() => void query.refetch()} />
      )}
      {data && (
        <>
          <p className={styles.note}>
            Dữ liệu lúc {formatDateTime(data.asOf)} · {data.total.toLocaleString('vi-VN')} biến thể
            {stockStatus !== 'all'
              ? ` (${INVENTORY_STOCK_FILTERS.find((f) => f.key === stockStatus)?.label}, ngưỡng ≤ ${effectiveThreshold})`
              : ''}
            . Tự cập nhật mỗi 30 giây.
          </p>
          {data.items.length ? (
            <div className={styles.tableWrap} aria-busy={query.isFetching}>
              <table className={styles.table}>
                <caption className={styles.caption}>
                  Tồn vật lý, lượng đang giữ và lượng có thể bán
                </caption>
                <thead>
                  <tr>
                    {['Biến thể', 'SKU', 'Tồn vật lý', 'Đang giữ', 'Khả dụng'].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row) => {
                    const isOut = row.availableQuantity === 0;
                    const isLow =
                      row.availableQuantity !== null &&
                      row.availableQuantity > 0 &&
                      row.availableQuantity <= effectiveThreshold;
                    return (
                      <tr key={row.id}>
                        <td data-label="Biến thể">
                          <Link
                            className={styles.link}
                            to={`/admin/inventory/${row.id}?${detailSearch(page)}`}
                          >
                            {row.productName} · {row.colorName} / {row.sizeCode}
                          </Link>
                        </td>
                        <td data-label="SKU">
                          <code>{row.sku}</code>
                        </td>
                        <td data-label="Tồn vật lý">{quantity(row.quantityOnHand)}</td>
                        <td data-label="Đang giữ">{quantity(row.reservedQuantity)}</td>
                        <td data-label="Khả dụng">
                          <span>{quantity(row.availableQuantity)}</span>
                          {isOut && (
                            <span className={styles.stockBadge} data-tone="danger">
                              Hết hàng
                            </span>
                          )}
                          {isLow && (
                            <span className={styles.stockBadge} data-tone="warning">
                              Sắp hết
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p role="status">
              {data.total
                ? 'Trang này không có biến thể. Chọn trang trước để tiếp tục.'
                : hasActiveFilters
                  ? 'Không có biến thể nào khớp bộ lọc hiện tại.'
                  : 'Chưa có biến thể sản phẩm.'}
            </p>
          )}
          <Pager
            page={page}
            totalPages={data.totalPages}
            total={data.total}
            unit="biến thể"
            onChange={(next) => updateFilter({ page: next })}
          />
        </>
      )}
    </div>
  );
}
