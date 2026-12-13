import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

import { classifyRequestError, formatDateTime } from '@/core';
import {
  adminAccessGeneration,
  AdminForbidden,
  SessionChangedError,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { ActionFeedback, ErrorNote, Loading } from '@/ui';

import { adminCatalogKeys, type AdminCreateOptionsResponse } from './admin-catalog.api.js';
import {
  type AdminLook,
  adminLooksKeys,
  lookAudienceLabel,
  lookMutationProblem,
  lookReadErrorText,
  lookSourceLabel,
} from './admin-looks.api.js';
import styles from './AdminLooks.module.css';
import {
  emptyLookForm,
  hasLookChanges,
  LookDetailsFields,
  type LookFormErrors,
  type LookFormState,
  LookItemsEditor,
  lookToForm,
  toCreatePayload,
  toUpdatePayload,
  validateLookForm,
} from './look-form.js';
import { LookStatusDialog, LookStatusFeedback, useLookStatusAction } from './look-status-action.js';
import { useAdminCatalog } from './use-admin-catalog.js';

interface Notice {
  key: number;
  tone: 'success' | 'error' | 'warning';
  message: string;
  action?: 'reload' | 'list';
}

interface CreatedState {
  lookCreated?: string;
}

export function AdminLookNewPage() {
  const { user, getSessionEpoch } = useAuth();
  return <LookEditor key={`${user?.id}:${getSessionEpoch()}:new`} />;
}

export function AdminLookDetailPage() {
  const { user, getSessionEpoch } = useAuth();
  const { id = '' } = useParams();
  return <LookDetail key={`${user?.id}:${getSessionEpoch()}:${id}`} id={id} />;
}

function LookDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const { result, data, forbidden } = useAdminCatalog<AdminLook>(
    adminLooksKeys.detail(user?.id ?? '', id),
    `/admin/looks/${encodeURIComponent(id)}`,
  );
  if (forbidden) return <AdminForbidden />;
  if (data) return <LookEditor look={data} reload={() => result.refetch()} />;
  return (
    <div className={styles.page}>
      <Link className={styles.back} to="/admin/looks">
        ← Về danh sách bộ phối
      </Link>
      {result.isPending && <Loading label="Đang tải bộ phối…" />}
      {result.isError && (
        <ErrorNote
          label={lookReadErrorText(result.error, 'detail')}
          onRetry={() => void result.refetch()}
        />
      )}
    </div>
  );
}

function LookEditor({
  look,
  reload,
}: {
  look?: AdminLook;
  reload?: () => Promise<{ data?: AdminLook }>;
}) {
  const mode = look ? 'edit' : 'create';
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user?.id ?? '';
  const { forbidden, markForbidden } = useAdminForbidden(actor, getSessionEpoch);
  const statusAction = useLookStatusAction();
  const options = useAdminCatalog<AdminCreateOptionsResponse>(
    adminCatalogKeys.createOptions(actor),
    '/admin/products/create-options',
  );

  const [form, setForm] = useState<LookFormState>(() =>
    look ? lookToForm(look) : emptyLookForm(),
  );
  const [baseVersion, setBaseVersion] = useState(look?.updatedAt ?? '');
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<LookFormErrors>({});
  const created = (location.state as CreatedState | null)?.lookCreated;
  const [notice, setNotice] = useState<Notice | null>(() =>
    created && look && created === look.id
      ? { key: 0, tone: 'success', message: `Đã tạo bộ phối "${look.title}".` }
      : null,
  );
  const noticeSeq = useRef(0);

  // Ban moi tu may chu (tai lai, go bo) thi dong bo lai form khi chua co thay doi dang soan.
  if (look && look.updatedAt !== baseVersion && !dirty) {
    setBaseVersion(look.updatedAt);
    setForm(lookToForm(look));
  }

  const show = (next: Omit<Notice, 'key'>) => {
    noticeSeq.current += 1;
    setNotice({ ...next, key: noticeSeq.current });
  };

  const save = useMutation({
    retry: 0,
    mutationFn: async (draft: LookFormState) => {
      const stamp = { epoch: getSessionEpoch(), access: adminAccessGeneration(client, actor) };
      const saved = look
        ? await request<AdminLook>(`/admin/looks/${encodeURIComponent(look.id)}`, {
            method: 'PATCH',
            body: toUpdatePayload(draft, { ...look, updatedAt: baseVersion || look.updatedAt }),
          })
        : await request<AdminLook>('/admin/looks', {
            method: 'POST',
            body: toCreatePayload(draft),
          });
      if (
        stamp.epoch !== getSessionEpoch() ||
        stamp.access !== adminAccessGeneration(client, actor)
      )
        throw new SessionChangedError();
      return saved;
    },
    onSuccess: (saved) => {
      client.setQueryData(adminLooksKeys.detail(actor, saved.id), saved);
      void client.invalidateQueries({ queryKey: adminLooksKeys.lists(actor) });
      if (!look) {
        void navigate(`/admin/looks/${encodeURIComponent(saved.id)}`, {
          replace: true,
          state: { lookCreated: saved.id } satisfies CreatedState,
        });
        return;
      }
      setBaseVersion(saved.updatedAt);
      setForm(lookToForm(saved));
      setDirty(false);
      show({ tone: 'success', message: 'Đã lưu bộ phối.' });
    },
    onError: (error) => {
      if (error instanceof SessionChangedError) return;
      if (classifyRequestError(error, 'mutation') === 'forbidden') {
        markForbidden();
        return;
      }
      const problem = lookMutationProblem(error);
      if (problem.kind === 'slug-taken') {
        setErrors((prev) => ({ ...prev, slug: problem.text }));
        show({ tone: 'error', message: problem.text });
        return;
      }
      show({
        tone: problem.kind === 'unknown' ? 'warning' : 'error',
        message:
          problem.kind === 'unknown' && !look
            ? 'Chưa rõ bộ phối đã được tạo hay chưa. Mở danh sách để kiểm tra trước khi tạo lại.'
            : problem.text,
        action:
          problem.kind === 'conflict' || problem.kind === 'not-found'
            ? 'reload'
            : problem.kind === 'unknown'
              ? look
                ? 'reload'
                : 'list'
              : undefined,
      });
    },
  });

  if (forbidden) return <AdminForbidden />;

  const busy = save.isPending || statusAction.pending;
  const updateField = <K extends keyof LookFormState>(key: K, value: LookFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    if (key in errors) setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const reloadLatest = async () => {
    setNotice(null);
    if (!reload) return;
    const fresh = await reload();
    if (fresh.data) {
      setBaseVersion(fresh.data.updatedAt);
      setForm(lookToForm(fresh.data));
      setDirty(false);
      setErrors({});
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const nextErrors = validateLookForm(form, mode);
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      show({ tone: 'error', message: 'Kiểm tra lại các ô được đánh dấu bên dưới.' });
      return;
    }
    if (look && !hasLookChanges(toUpdatePayload(form, look))) {
      setDirty(false);
      show({ tone: 'success', message: 'Không có thay đổi nào cần lưu.' });
      return;
    }
    save.mutate(form);
  };

  const undo = () => {
    setForm(look ? lookToForm(look) : emptyLookForm());
    setDirty(false);
    setErrors({});
    setNotice(null);
  };

  return (
    <div className={styles.page}>
      <Link className={styles.back} to="/admin/looks">
        ← Về danh sách bộ phối
      </Link>
      <header className={styles.header}>
        <p className={styles.eyebrow}>
          {look ? `Bộ phối · ${lookSourceLabel(look.source)}` : 'Bộ phối mới'}
        </p>
        <div className={styles.headingRow}>
          <h1 className={styles.title}>{look ? look.title : 'Tạo bộ phối'}</h1>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.secondary}
              disabled={!dirty || busy}
              onClick={undo}
            >
              Hoàn tác
            </button>
            <button
              type="submit"
              form="look-form"
              className={styles.primaryButton}
              disabled={busy || (mode === 'edit' && !dirty)}
            >
              {save.isPending ? 'Đang lưu…' : look ? 'Lưu thay đổi' : 'Tạo bộ phối'}
            </button>
          </div>
        </div>
      </header>

      {notice && (
        <ActionFeedback
          noticeKey={notice.key}
          sessionScope={statusAction.sessionScope}
          tone={notice.tone}
          message={notice.message}
          onDismiss={() => setNotice(null)}
          action={
            notice.action === 'reload'
              ? { label: 'Tải lại bản mới nhất', onClick: () => void reloadLatest() }
              : notice.action === 'list'
                ? { label: 'Mở danh sách', onClick: () => void navigate('/admin/looks') }
                : undefined
          }
        />
      )}
      <LookStatusFeedback action={statusAction} />

      {look?.source === 'RULE' && (
        <div className={styles.notice} data-tone="warning">
          <p>
            Bộ này do luật ghép tự động từ catalog (cùng đối tượng, cùng dịp). Lưu bất kỳ thay đổi
            nào, kể cả bật/tắt hay gỡ, sẽ chuyển bộ sang nguồn Quản trị: script ghép không cập nhật,
            ghép lại hay xoá bộ này nữa.
          </p>
        </div>
      )}

      <div className={styles.detailGrid}>
        <div className={styles.sideStack}>
          <section className={styles.panel} aria-labelledby="look-info">
            <h2 id="look-info" className={styles.panelTitle}>
              Thông tin bộ
            </h2>
            <form id="look-form" onSubmit={submit} noValidate>
              <LookDetailsFields
                form={form}
                errors={errors}
                mode={mode}
                occasions={options.data?.occasions}
                occasionsFailed={options.result.isError}
                disabled={busy}
                onChange={updateField}
              />
            </form>
          </section>
          <section className={styles.panel} aria-labelledby="look-items">
            <h2 id="look-items" className={styles.panelTitle}>
              Các món trong bộ ({form.items.length})
            </h2>
            <LookItemsEditor
              items={form.items}
              error={errors.items}
              disabled={busy}
              onChange={(items) => updateField('items', items)}
            />
          </section>
        </div>

        {look && (
          <aside className={styles.sideStack} aria-label="Tóm tắt bộ phối">
            <section className={styles.panel} aria-labelledby="look-summary">
              <h2 id="look-summary" className={styles.panelTitle}>
                Tóm tắt
              </h2>
              <dl className={styles.facts}>
                <div>
                  <dt>Nguồn</dt>
                  <dd>{lookSourceLabel(look.source)}</dd>
                </div>
                <div>
                  <dt>Trên cửa hàng</dt>
                  <dd>
                    {!look.isActive
                      ? 'Đang tắt'
                      : look.publiclyVisible
                        ? 'Đang hiện'
                        : 'Đang bật nhưng chưa hiện: có món đang ẩn'}
                  </dd>
                </div>
                <div>
                  <dt>Đối tượng · Dịp</dt>
                  <dd>
                    {lookAudienceLabel(look.audience)} · {look.occasion?.name ?? 'Không gắn dịp'}
                  </dd>
                </div>
                <div>
                  <dt>Cập nhật</dt>
                  <dd>{formatDateTime(look.updatedAt)}</dd>
                </div>
              </dl>
            </section>
            <section className={styles.panel} aria-labelledby="look-remove">
              <h2 id="look-remove" className={styles.panelTitle}>
                Gỡ khỏi cửa hàng
              </h2>
              {look.isActive ? (
                <>
                  <p className={styles.panelText}>
                    Gỡ là tắt bộ: máy chủ không xoá hẳn dữ liệu, bộ vẫn ở danh sách và bật lại được.
                  </p>
                  {dirty && (
                    <p className={styles.hint}>
                      Lưu hoặc hoàn tác thay đổi đang soạn trước khi gỡ.
                    </p>
                  )}
                  <button
                    type="button"
                    className={styles.dangerButton}
                    disabled={busy || dirty}
                    onClick={(event) => statusAction.open(look, event.currentTarget)}
                  >
                    Gỡ bộ phối
                  </button>
                </>
              ) : (
                <p className={styles.panelText}>
                  Bộ đang tắt. Đánh dấu “Bật trên cửa hàng” rồi lưu để hiện lại.
                </p>
              )}
            </section>
          </aside>
        )}
      </div>

      <LookStatusDialog action={statusAction} />
    </div>
  );
}
