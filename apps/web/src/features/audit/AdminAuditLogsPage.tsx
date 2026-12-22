import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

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

  const result = useQuery({
    queryKey: auditLogKeys.list(actorId, query),
    queryFn: ({ signal }) =>
      guardQuery(() => request<AuditLogPage>(auditLogApiPath(query), { signal })),
    enabled: Boolean(actorId) && !forbidden,
    retry: shouldRetryAdminQuery,
  });

  if (forbidden) return <AdminForbidden />;

  const data = result.data;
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
        <p className={styles.eyebrow}>Kiểm soát &amp; truy vết</p>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Nhật ký hệ thống</h1>
          {data && <p className={styles.count}>{data.total} bản ghi</p>}
        </div>
        <p className={styles.intro}>
          Ghi nhận đầy đủ thao tác nhạy cảm: xem tài khoản ngân hàng hoàn tiền, đổi giá biến thể,
          chuyển trạng thái đơn hàng, hoàn tiền và phân quyền nhân viên.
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
              Lọc
            </button>
            {hasFilters && (
              <button type="button" className={styles.secondaryBtn} onClick={resetFilters}>
                Đặt lại
              </button>
            )}
          </div>
        </form>
      </section>

      {result.isPending && <Loading label="Đang tải nhật ký hệ thống…" />}
      {result.isError && (
        <ErrorNote
          label="Không tải được nhật ký hệ thống. Vui lòng thử lại."
          onRetry={() => void result.refetch()}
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
                        <span className={styles.sub}>Hệ thống / Webhook</span>
                      )}
                    </td>
                    <td data-label="Hành động">
                      <span
                        className={styles.badge}
                        data-sensitive={item.action === 'VIEW_REFUND_ACCOUNT' ? 'true' : 'false'}
                      >
                        {auditActionLabel(item.action)}
                      </span>
                      <span className={`${styles.mono} ${styles.actionCode}`}>{item.action}</span>
                    </td>
                    <td data-label="Đối tượng">
                      <div>{auditEntityLabel(item.entityType)}</div>
                      <span className={styles.mono}>{item.entityId}</span>
                    </td>
                    <td data-label="Chi tiết">
                      {item.metadata ? (
                        <details className={styles.details}>
                          <summary>Xem dữ liệu</summary>
                          <pre className={styles.json}>
                            {JSON.stringify(item.metadata, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        <span className={styles.sub}>—</span>
                      )}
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
