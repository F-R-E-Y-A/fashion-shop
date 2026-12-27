import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { ApiError } from '@/core';
import {
  AdminForbidden,
  formatAdminDateTime,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import styles from './AdminAuditLogs.module.css';
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ENTITY_LABELS,
  auditActionLabel,
  auditEntityLabel,
  auditLogApiPath,
  auditLogKeys,
  type AuditLogPage,
  type AuditLogQuery,
} from './audit.api.js';

const MAX_AUDIT_RANGE_DAYS = 366;

function auditDateRangeError(from: string, to: string): string | null {
  if (!from || !to) return null;
  if (from > to) {
    return 'Ngày bắt đầu không được lớn hơn ngày kết thúc.';
  }
  const diffDays = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (Number.isFinite(diffDays) && diffDays > MAX_AUDIT_RANGE_DAYS) {
    return `Khoảng ngày tra cứu nhật ký không được vượt quá ${MAX_AUDIT_RANGE_DAYS} ngày.`;
  }
  return null;
}

const DEFAULT_QUERY: AuditLogQuery = {
  action: '',
  entityType: '',
  q: '',
  from: '',
  to: '',
  page: 1,
  pageSize: 20,
};

export function AdminAuditLogsPage() {
  const { user, getSessionEpoch } = useAuth();
  return <AuditLogsView key={`${user?.id}:${getSessionEpoch()}`} />;
}

function AuditLogsView() {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actorId = user?.id ?? '';
  const { forbidden, guardQuery } = useAdminForbidden(actorId, getSessionEpoch);

  const [query, setQuery] = useState<AuditLogQuery>(DEFAULT_QUERY);
  const [searchDraft, setSearchDraft] = useState('');
  const dateRangeError = auditDateRangeError(query.from, query.to);

  const result = useQuery({
    queryKey: auditLogKeys.list(actorId, query),
    queryFn: ({ signal }) =>
      guardQuery(() => request<AuditLogPage>(auditLogApiPath(query), { signal })),
    enabled: Boolean(actorId) && !forbidden && !dateRangeError,
    retry: shouldRetryAdminQuery,
  });

  if (forbidden) return <AdminForbidden />;

  const data = dateRangeError ? undefined : result.data;
  const hasFilters = Boolean(query.action || query.entityType || query.q || query.from || query.to);

  const onSubmitSearch = (event: FormEvent) => {
    event.preventDefault();
    setQuery((prev) => ({ ...prev, q: searchDraft.trim(), page: 1 }));
  };

  const resetFilters = () => {
    setSearchDraft('');
    setQuery(DEFAULT_QUERY);
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Hệ thống</p>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Nhật ký hệ thống</h1>
          {data && <p className={styles.count}>{data.total} bản ghi</p>}
        </div>
        <p className={styles.intro}>
          Lịch sử các thao tác quan trọng của quản trị viên và nhân viên.
        </p>
      </header>

      <section className={styles.controls} aria-label="Bộ lọc nhật ký hệ thống">
        <form className={styles.filters} onSubmit={onSubmitSearch}>
          <label className={styles.field}>
            <span>Hành động</span>
            <select
              value={query.action}
              onChange={(event) =>
                setQuery((prev) => ({ ...prev, action: event.target.value, page: 1 }))
              }
            >
              <option value="">Tất cả hành động</option>
              {Object.entries(AUDIT_ACTION_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Đối tượng</span>
            <select
              value={query.entityType}
              onChange={(event) =>
                setQuery((prev) => ({ ...prev, entityType: event.target.value, page: 1 }))
              }
            >
              <option value="">Tất cả đối tượng</option>
              {Object.entries(AUDIT_ENTITY_LABELS).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Từ ngày</span>
            <input
              type="date"
              value={query.from}
              max={query.to || undefined}
              aria-invalid={Boolean(dateRangeError) || undefined}
              onChange={(event) =>
                setQuery((prev) => ({ ...prev, from: event.target.value, page: 1 }))
              }
            />
          </label>

          <label className={styles.field}>
            <span>Đến ngày</span>
            <input
              type="date"
              value={query.to}
              min={query.from || undefined}
              aria-invalid={Boolean(dateRangeError) || undefined}
              onChange={(event) =>
                setQuery((prev) => ({ ...prev, to: event.target.value, page: 1 }))
              }
            />
          </label>

          <label className={styles.field}>
            <span>Tìm email / mã hành động</span>
            <input
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Ví dụ: admin@..."
            />
          </label>

          <div className={styles.filterActions}>
            <button type="submit" className={styles.primaryBtn}>
              Tìm
            </button>
            {hasFilters && (
              <button type="button" className={styles.secondaryBtn} onClick={resetFilters}>
                Đặt lại
              </button>
            )}
          </div>
        </form>
      </section>

      {dateRangeError && <ErrorNote label={dateRangeError} />}
      {!dateRangeError && result.isPending && <Loading label="Đang tải nhật ký hệ thống…" />}
      {!dateRangeError && result.isError && (
        <ErrorNote
          label={
            result.error instanceof ApiError && result.error.body.statusCode === 400
              ? result.error.message
              : 'Không tải được nhật ký hệ thống. Vui lòng thử lại.'
          }
          onRetry={
            result.error instanceof ApiError && result.error.body.statusCode === 400
              ? undefined
              : () => void result.refetch()
          }
        />
      )}

      {data && data.items.length === 0 && (
        <Empty
          label={
            hasFilters
              ? 'Không có bản ghi nhật ký khớp điều kiện lọc.'
              : 'Chưa có bản ghi nhật ký nào.'
          }
        />
      )}

      {data && data.items.length > 0 && (
        <>
          <div className={styles.tableWrap} aria-busy={result.isFetching}>
            <table className={styles.table}>
              <caption className="sr-only">Danh sách nhật ký thao tác quản trị</caption>
              <thead>
                <tr>
                  <th scope="col">Thời điểm</th>
                  <th scope="col">Người thực hiện</th>
                  <th scope="col">Hành động</th>
                  <th scope="col">Đối tượng</th>
                  <th scope="col">Chi tiết</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td data-label="Thời điểm" className={styles.timeCell}>
                      {formatAdminDateTime(item.createdAt)}
                    </td>
                    <td data-label="Người thực hiện">
                      {item.actor ? (
                        <>
                          <strong>{item.actor.email}</strong>
                          {item.actor.fullName && (
                            <span className={styles.sub}>{item.actor.fullName}</span>
                          )}
                        </>
                      ) : (
                        <span className={styles.sub}>Tự động (Hệ thống)</span>
                      )}
                    </td>
                    <td data-label="Hành động">
                      <span
                        className={styles.badge}
                        data-sensitive={item.action === 'VIEW_REFUND_ACCOUNT' ? 'true' : 'false'}
                      >
                        {auditActionLabel(item.action)}
                      </span>
                    </td>
                    <td data-label="Đối tượng">
                      <div>{auditEntityLabel(item.entityType)}</div>
                    </td>
                    <td data-label="Chi tiết">
                      <details className={styles.details}>
                        <summary>Xem chi tiết</summary>
                        <div className={styles.mono}>
                          Mã thao tác: {item.action} · ID: {item.entityId}
                        </div>
                        {item.metadata && (
                          <pre className={styles.json}>
                            {JSON.stringify(item.metadata, null, 2)}
                          </pre>
                        )}
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pager
            page={query.page}
            totalPages={data.totalPages}
            total={data.total}
            unit="bản ghi"
            onChange={(page) => setQuery((prev) => ({ ...prev, page }))}
          />
        </>
      )}
    </div>
  );
}
