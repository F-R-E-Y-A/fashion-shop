import { Link, useSearchParams } from 'react-router-dom';

import { AdminForbidden, useAuth } from '@/features/account';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import {
  adminCatalogKeys,
  type AdminCreateOptionsResponse,
  styleNumberLabel,
} from './admin-catalog.api.js';
import {
  type AdminLook,
  type AdminLookPage,
  adminLooksKeys,
  adminLooksListPath,
  LOOK_AUDIENCE_OPTIONS,
  type LookAudience,
  lookAudienceLabel,
  lookCoverUrl,
  lookReadErrorText,
  lookSourceLabel,
  type LookStatusFilter,
} from './admin-looks.api.js';
import styles from './AdminLooks.module.css';
import { LookStatusDialog, LookStatusFeedback, useLookStatusAction } from './look-status-action.js';
import { useAdminCatalog } from './use-admin-catalog.js';

type AudienceFilter = '' | LookAudience | 'none';

interface LooksQuery {
  status: LookStatusFilter;
  audience: AudienceFilter;
  /** '' tat ca, 'none' chua gan dip, con lai la ma dip. */
  occasion: string;
  page: number;
}

function parseLooksQuery(params: URLSearchParams): LooksQuery {
  const status = params.get('status');
  const audience = params.get('audience') ?? '';
  const occasion = params.get('occasion') ?? '';
  const page = Number(params.get('page'));
  return {
    status: status === 'active' || status === 'inactive' ? status : 'all',
    audience: ['nam', 'nu', 'unisex', 'none'].includes(audience)
      ? (audience as AudienceFilter)
      : '',
    occasion: /^(none|[A-Z0-9]+(?:_[A-Z0-9]+)*)$/.test(occasion) ? occasion : '',
    page: Number.isSafeInteger(page) && page > 1 ? page : 1,
  };
}

function toSearchParams(query: LooksQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.status !== 'all') params.set('status', query.status);
  if (query.audience) params.set('audience', query.audience);
  if (query.occasion) params.set('occasion', query.occasion);
  if (query.page > 1) params.set('page', String(query.page));
  return params;
}

function matches(look: AdminLook, query: LooksQuery): boolean {
  if (
    query.audience === 'none'
      ? look.audience !== null
      : query.audience && look.audience !== query.audience
  )
    return false;
  if (query.occasion === 'none') return look.occasion === null;
  return !query.occasion || look.occasion?.code === query.occasion;
}

function StatusBadge({ look }: { look: AdminLook }) {
  if (!look.isActive) {
    return (
      <span className={styles.badge} data-tone="muted">
        Đang tắt
      </span>
    );
  }
  if (look.publiclyVisible) {
    return (
      <span className={styles.badge} data-tone="accent">
        Đang hiện
      </span>
    );
  }
  return (
    <span className={styles.statusCell}>
      <span className={styles.badge} data-tone="pending">
        Bật, chưa hiện
      </span>
      <span className={styles.sub}>Có món đang ẩn trên cửa hàng</span>
    </span>
  );
}

export function AdminLooksPage() {
  const { user, getSessionEpoch } = useAuth();
  return <LooksList key={`${user?.id}:${getSessionEpoch()}`} />;
}

function LooksList() {
  const { user } = useAuth();
  const actor = user?.id ?? '';
  const [params, setParams] = useSearchParams();
  const query = parseLooksQuery(params);
  const action = useLookStatusAction();
  const { result, data, forbidden } = useAdminCatalog<AdminLookPage>(
    adminLooksKeys.list(actor, query.status, query.page),
    adminLooksListPath(query.status, query.page),
  );
  const options = useAdminCatalog<AdminCreateOptionsResponse>(
    adminCatalogKeys.createOptions(actor),
    '/admin/products/create-options',
  );
  if (forbidden) return <AdminForbidden />;

  const update = (changes: Partial<LooksQuery>) =>
    setParams(toSearchParams({ ...query, page: 1, ...changes }));
  const occasions = options.data?.occasions ?? [];
  const visible = data ? data.items.filter((look) => matches(look, query)) : [];
  const filtered = Boolean(query.audience || query.occasion);
  const anyFilter = filtered || query.status !== 'all';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Danh mục hàng hóa</p>
        <div className={styles.headingRow}>
          <h1 className={styles.title}>Bộ phối</h1>
          <div className={styles.headerActions}>
            {data && <p className={styles.count}>{data.total} bộ phối</p>}
            <Link className={styles.primaryLink} to="/admin/looks/new">
              + Tạo bộ phối
            </Link>
          </div>
        </div>
        <p className={styles.intro}>
          Bộ phối hiện ở khối “Phối đồ” trên trang chủ và “Gợi ý phối đồ” trong trang sản phẩm. Bộ
          “Tự động” do luật ghép từ catalog thật (cùng đối tượng, cùng dịp) và nên được soạn lại;
          sửa một bộ tự động sẽ chuyển nó sang “Quản trị”.
        </p>
      </header>

      <section className={styles.controls} aria-label="Lọc bộ phối">
        <div className={styles.filters}>
          <label className={styles.field}>
            <span>Trạng thái</span>
            <select
              value={query.status}
              onChange={(event) => update({ status: event.target.value as LookStatusFilter })}
            >
              <option value="all">Tất cả</option>
              <option value="active">Đang bật</option>
              <option value="inactive">Đang tắt</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Đối tượng</span>
            <select
              value={query.audience}
              onChange={(event) => update({ audience: event.target.value as AudienceFilter })}
            >
              <option value="">Tất cả</option>
              {LOOK_AUDIENCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
              <option value="none">Chưa gắn</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Dịp mặc</span>
            <select
              value={query.occasion}
              onChange={(event) => update({ occasion: event.target.value })}
            >
              <option value="">Tất cả</option>
              {occasions.map((occasion) => (
                <option key={occasion.code} value={occasion.code}>
                  {occasion.name}
                </option>
              ))}
              {query.occasion &&
                query.occasion !== 'none' &&
                !occasions.some((occasion) => occasion.code === query.occasion) && (
                  <option value={query.occasion}>{query.occasion}</option>
                )}
              <option value="none">Không gắn dịp</option>
            </select>
          </label>
        </div>
        {anyFilter && (
          <button
            type="button"
            className={styles.back}
            onClick={() => setParams(new URLSearchParams())}
          >
            Đặt lại bộ lọc
          </button>
        )}
      </section>

      <LookStatusFeedback action={action} />
      {result.isPending && <Loading label="Đang tải bộ phối…" />}
      {result.isError && (
        <ErrorNote
          label={lookReadErrorText(result.error, 'list')}
          onRetry={() => void result.refetch()}
        />
      )}
      {data && (
        <>
          {data.totalPages > 1 && filtered && (
            <p className={styles.hint}>Lọc theo đối tượng và dịp áp dụng trong trang đang xem.</p>
          )}
          {visible.length === 0 ? (
            <Empty
              label={
                data.items.length === 0 && !anyFilter
                  ? 'Chưa có bộ phối nào.'
                  : 'Không có bộ phối khớp bộ lọc.'
              }
            />
          ) : (
            <div className={styles.tableWrap} aria-busy={result.isFetching}>
              <table className={styles.table}>
                <caption className="sr-only">Danh sách bộ phối</caption>
                <thead>
                  <tr>
                    <th scope="col">Thứ tự</th>
                    <th scope="col">Bộ phối</th>
                    <th scope="col">Đối tượng</th>
                    <th scope="col">Dịp</th>
                    <th scope="col">Số món</th>
                    <th scope="col">Nguồn</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((look) => {
                    const cover = lookCoverUrl(look);
                    const numbers = look.items
                      .map((item) => styleNumberLabel(item.styleNumber))
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <tr key={look.id}>
                        <td data-label="Thứ tự">
                          <span className={styles.styleNo}>{look.sortOrder}</span>
                        </td>
                        <td data-label="Bộ phối">
                          <div className={styles.lookCell}>
                            {cover ? (
                              <img className={styles.thumb} src={cover} alt="" loading="lazy" />
                            ) : (
                              <span className={styles.noThumb}>Chưa có ảnh</span>
                            )}
                            <div className={styles.lookText}>
                              <Link
                                className={styles.lookName}
                                to={`/admin/looks/${encodeURIComponent(look.id)}`}
                              >
                                {look.title}
                              </Link>
                              <span className={styles.sub}>{look.slug}</span>
                            </div>
                          </div>
                        </td>
                        <td data-label="Đối tượng">{lookAudienceLabel(look.audience)}</td>
                        <td data-label="Dịp">{look.occasion?.name ?? 'Không gắn'}</td>
                        <td data-label="Số món">
                          <span title={numbers || undefined}>{look.items.length} món</span>
                        </td>
                        <td data-label="Nguồn">
                          <span
                            className={styles.badge}
                            data-tone={look.source === 'RULE' ? 'pending' : undefined}
                          >
                            {lookSourceLabel(look.source)}
                          </span>
                        </td>
                        <td data-label="Trạng thái">
                          <StatusBadge look={look} />
                        </td>
                        <td data-label="Thao tác">
                          <div className={styles.rowActions}>
                            <Link
                              className={styles.secondaryLink}
                              to={`/admin/looks/${encodeURIComponent(look.id)}`}
                              aria-label={`Sửa ${look.title}`}
                            >
                              Sửa
                            </Link>
                            <button
                              type="button"
                              className={styles.secondary}
                              disabled={action.pending}
                              aria-label={`${look.isActive ? 'Gỡ' : 'Bật'} ${look.title}`}
                              onClick={(event) => action.open(look, event.currentTarget)}
                            >
                              {look.isActive ? 'Gỡ' : 'Bật'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data.totalPages > 1 && (
            <Pager
              page={query.page}
              totalPages={data.totalPages}
              total={data.total}
              unit="bộ phối"
              onChange={(page) =>
                update({ page, audience: query.audience, occasion: query.occasion })
              }
            />
          )}
        </>
      )}
      <LookStatusDialog action={action} />
    </div>
  );
}
