import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';

import {
  classifyRequestError,
  downloadBlob,
  formatDateTime,
  formatPrice,
  samePaginatedQuery,
} from '@/core';
import {
  adminAccessGeneration,
  AdminForbidden,
  SessionChangedError,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import { orderBadges } from '../types.js';
import {
  adminOrderErrorText,
  adminOrderKeys,
  type AdminOrderPage,
  exportOrdersPath,
  gatewayLabel,
  listPath,
  ORDER_TABS,
  type OrderTab,
  orderTones,
  paymentLabels,
} from './admin-orders.api.js';
import styles from './AdminOrders.module.css';
import {
  isValidOrderDate,
  normalizeOrderSearch,
  ORDER_MAX_RANGE_DAYS,
  ORDER_QUERY_MAX,
  orderDateRangeDays,
  orderListPath,
  parseOrderListSearch,
} from './order-list-query.js';

/** /admin/orders: don moi khach theo tab trang thai, ngay dat, tim ma don/email, xuat CSV (ADR-038, #197). */
export function AdminOrdersPage() {
  const { user, getSessionEpoch } = useAuth();
  return <AdminOrders key={`${user?.id}:${getSessionEpoch()}`} />;
}

function AdminOrders() {
  const { user, authenticatedRequest: request, authenticatedBlob, getSessionEpoch } = useAuth();
  const actorId = user?.id ?? '';
  const client = useQueryClient();
  const { forbidden, markForbidden, guardQuery } = useAdminForbidden(actorId, getSessionEpoch);
  const location = useLocation();
  const navigate = useNavigate();
  const { query, canonical } = parseOrderListSearch(location.search);
  const { tab, q, from, to, page } = query;
  const needsCanonical = location.search !== canonical;
  const [draft, setDraft] = useState(q);
  const [fromDraft, setFromDraft] = useState(from);
  const [toDraft, setToDraft] = useState(to);
  const [dateError, setDateError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportAbortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
    };
  }, []);
  const [syncedNavigation, setSyncedNavigation] = useState(location.key);
  if (syncedNavigation !== location.key) {
    setSyncedNavigation(location.key);
    setDraft(q);
    setFromDraft(from);
    setToDraft(to);
    setDateError('');
  }
  const key = adminOrderKeys.list(actorId, tab, q, page, from, to);
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      guardQuery(() => request<AdminOrderPage>(listPath(tab, q, page, from, to), { signal })),
    enabled: Boolean(actorId) && !forbidden && !needsCanonical,
    placeholderData: (previous, previousQuery) =>
      previousQuery && samePaginatedQuery(previousQuery.queryKey, key) ? previous : undefined,
    retry: shouldRetryAdminQuery,
  });
  const update = (next: {
    tab?: OrderTab;
    q?: string;
    from?: string;
    to?: string;
    page?: number;
  }) => {
    navigate(
      orderListPath({
        ...query,
        ...next,
        q: normalizeOrderSearch(next.q ?? q),
        from: next.from !== undefined ? next.from : from,
        to: next.to !== undefined ? next.to : to,
        page: next.page ?? 1,
      }),
    );
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    update({ q: draft.trim() });
  };
  const applyDateChange = (nextFrom: string, nextTo: string) => {
    setFromDraft(nextFrom);
    setToDraft(nextTo);
    if (nextFrom && !isValidOrderDate(nextFrom)) {
      setDateError('Ngày bắt đầu không hợp lệ.');
      return;
    }
    if (nextTo && !isValidOrderDate(nextTo)) {
      setDateError('Ngày kết thúc không hợp lệ.');
      return;
    }
    if (nextFrom && nextTo && nextFrom > nextTo) {
      setDateError('Từ ngày không được lớn hơn đến ngày.');
      return;
    }
    if (nextFrom && nextTo && orderDateRangeDays(nextFrom, nextTo) > ORDER_MAX_RANGE_DAYS) {
      setDateError(`Khoảng ngày lọc tối đa là ${ORDER_MAX_RANGE_DAYS} ngày.`);
      return;
    }
    setDateError('');
    update({ from: nextFrom, to: nextTo });
  };
  const handleExportCsv = async () => {
    if (exporting || forbidden || dateError) return;
    const epoch = getSessionEpoch();
    const access = adminAccessGeneration(client, actorId);
    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExporting(true);
    setExportError('');
    try {
      const { blob, filename } = await authenticatedBlob(exportOrdersPath(tab, q, from, to), {
        signal: controller.signal,
      });
      if (
        controller.signal.aborted ||
        getSessionEpoch() !== epoch ||
        adminAccessGeneration(client, actorId) !== access
      )
        return;
      downloadBlob(blob, filename ?? 'don-hang.csv');
    } catch (error) {
      if (
        controller.signal.aborted ||
        error instanceof SessionChangedError ||
        getSessionEpoch() !== epoch ||
        adminAccessGeneration(client, actorId) !== access
      ) {
        return;
      }
      if (classifyRequestError(error, 'list') === 'forbidden') {
        markForbidden();
        return;
      }
      setExportError(`Không xuất được tệp CSV: ${adminOrderErrorText(error, 'list')}`);
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      if (!controller.signal.aborted) {
        setExporting(false);
      }
    }
  };
  const data = result.data;
  if (forbidden) return <AdminForbidden />;
  if (needsCanonical) return <Navigate to={orderListPath(query)} replace />;
  const outOfRange = Boolean(
    data && !result.isPlaceholderData && data.items.length === 0 && page > 1,
  );
  const hasFilters = Boolean(q || from || to);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerRow}>
          <div>
            <div className={styles.headingRow}>
              <h1 className={styles.title}>Đơn hàng</h1>
              {data && <p className={styles.count}>{data.total} đơn</p>}
            </div>
            <p className={styles.description}>
              Theo dõi đơn, lọc theo ngày/trạng thái, xuất CSV và xử lý các bước vận hành.
            </p>
          </div>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondary}
              disabled={exporting || Boolean(dateError)}
              onClick={() => void handleExportCsv()}
            >
              {exporting ? 'Đang xuất CSV…' : 'Xuất CSV'}
            </button>
          </div>
        </div>
      </header>

      <details className={styles.guide}>
        <summary className={styles.guideSummary}>Hướng dẫn xử lý đơn hàng cho người mới</summary>
        <ol className={styles.guideSteps}>
          <li>
            Chọn tab <strong>Chờ xác nhận COD</strong> để lọc các đơn COD mới, hoặc tab{' '}
            <strong>Cần xử lý</strong> để xem đơn cần đối soát thanh toán và hoàn tiền.
          </li>
          <li>
            Mở chi tiết đơn, kiểm tra địa chỉ giao hàng và bấm <strong>Xác nhận và giao COD</strong>{' '}
            (hoặc <strong>Bắt đầu xử lý</strong> với đơn đã thanh toán).
          </li>
          <li>
            Bấm <strong>Tạo vận đơn GHN</strong> để lấy mã vận đơn và in nhãn đóng gói A5.
          </li>
        </ol>
      </details>

      <nav className={styles.tabs} aria-label="Lọc theo trạng thái">
        {ORDER_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={styles.tab}
            aria-pressed={tab === item.key}
            onClick={() => update({ tab: item.key, q })}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className={styles.controls}>
        <form className={styles.searchForm} role="search" onSubmit={search}>
          <label className={styles.searchLabel} htmlFor="admin-order-q">
            Tìm mã đơn hoặc email khách
          </label>
          <div className={styles.searchRow}>
            <input
              id="admin-order-q"
              className={styles.searchInput}
              value={draft}
              maxLength={ORDER_QUERY_MAX}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Mã đơn hoặc email…"
            />
            <button type="submit" className={styles.searchButton}>
              Tìm
            </button>
            {q && (
              <button
                type="button"
                className={styles.clearButton}
                onClick={() => {
                  setDraft('');
                  update({ q: '' });
                }}
              >
                Xóa tìm
              </button>
            )}
          </div>
        </form>

        <div className={styles.dateFilters} aria-label="Lọc theo ngày đặt hàng">
          <label className={styles.dateField} htmlFor="admin-order-from">
            Từ ngày
            <input
              id="admin-order-from"
              type="date"
              className={styles.dateInput}
              value={fromDraft}
              onChange={(event) => applyDateChange(event.target.value, toDraft)}
            />
          </label>
          <label className={styles.dateField} htmlFor="admin-order-to">
            Đến ngày
            <input
              id="admin-order-to"
              type="date"
              className={styles.dateInput}
              value={toDraft}
              onChange={(event) => applyDateChange(fromDraft, event.target.value)}
            />
          </label>
          {(from || to || fromDraft || toDraft) && (
            <button
              type="button"
              className={styles.clearButton}
              onClick={() => applyDateChange('', '')}
            >
              Xóa ngày
            </button>
          )}
        </div>
      </div>

      {dateError && (
        <p className={styles.notice} data-tone="error" role="alert">
          {dateError}
        </p>
      )}
      {exportError && (
        <p className={styles.notice} data-tone="error" role="alert">
          {exportError}
        </p>
      )}

      {result.isPending && <Loading label="Đang tải đơn hàng…" />}
      {result.isError && (
        <ErrorNote
          label={adminOrderErrorText(result.error, 'list')}
          onRetry={() => void result.refetch()}
        />
      )}
      {data && data.items.length === 0 && (
        <Empty
          label={
            outOfRange
              ? `Trang ${page} không có dữ liệu.`
              : tab === 'attention' && !hasFilters
                ? 'Không có đơn nào cần xử lý. Đơn cần đối soát, lệnh hoàn chưa chốt hoặc đơn hủy đã thu tiền sẽ hiện ở đây.'
                : 'Không có đơn khớp bộ lọc.'
          }
        />
      )}
      {data && outOfRange && (
        <Link
          className={styles.secondary}
          to={orderListPath({ ...query, page: Math.max(1, data.totalPages) })}
        >
          {data.totalPages > 0 ? 'Về trang cuối có dữ liệu' : 'Về trang đầu'}
        </Link>
      )}
      {data && data.items.length > 0 && (
        <div className={styles.tableWrap} aria-busy={result.isFetching}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Mã đơn</th>
                <th scope="col">Khách</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thanh toán</th>
                <th scope="col" className={styles.right}>
                  Tổng
                </th>
                <th scope="col">Đặt lúc</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((order) => (
                <tr key={order.id}>
                  <td data-label="Mã đơn">
                    <div>
                      <Link
                        className={styles.code}
                        to={{
                          pathname: `/admin/orders/${encodeURIComponent(order.id)}`,
                          search: canonical,
                        }}
                      >
                        {order.orderCode}
                      </Link>
                      <span className={styles.sub}>{order.itemCount} món</span>
                    </div>
                  </td>
                  <td data-label="Khách" className={styles.email}>
                    {order.customerEmail}
                  </td>
                  <td data-label="Trạng thái">
                    <div>
                      <span className={styles.badge} data-tone={orderTones[order.status]}>
                        <span className={styles.badgeDot} aria-hidden="true" />
                        {orderBadges[order.status] ?? order.status}
                      </span>
                      {order.refundPending && (
                        <span className={styles.flag}>Lệnh hoàn chờ chốt</span>
                      )}
                    </div>
                  </td>
                  <td data-label="Thanh toán">
                    <div>
                      {gatewayLabel(order.gateway)}
                      <span className={styles.sub}>
                        {paymentLabels[order.paymentStatus ?? ''] ?? order.paymentStatus ?? '—'}
                      </span>
                    </div>
                  </td>
                  <td data-label="Tổng" className={`${styles.right} ${styles.numeric}`}>
                    <div>
                      {formatPrice(order.totalAmount)}
                      {Number(order.refundedAmount) > 0 && (
                        <span className={styles.sub}>Hoàn {formatPrice(order.refundedAmount)}</span>
                      )}
                    </div>
                  </td>
                  <td data-label="Đặt lúc" className={styles.numeric}>
                    {formatDateTime(order.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && !outOfRange && data.totalPages > 1 && (
        <Pager
          page={data.page}
          totalPages={data.totalPages}
          total={data.total}
          unit="đơn"
          onChange={(next) => update({ page: next })}
        />
      )}
    </div>
  );
}
