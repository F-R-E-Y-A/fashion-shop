import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ApiError, type Page } from '@/core';
import { AdminForbidden } from '@/features/account';
import { ActionFeedback, Empty, ErrorNote, Loading, Pager } from '@/ui';

import {
  type AdminChart,
  chartFitLabels,
  type ChartInput,
  type ChartOptions,
  type ChartSummary,
} from './admin-sizing.types.js';
import { AdminChartEditor } from './AdminChartEditor.js';
import styles from './AdminSizing.module.css';
import { ChartAssignments } from './ChartAssignments.js';
import { path, resource, useChartAccess, useChartQuery } from './useAdminChartAccess.js';

function ChartsPage({ access }: { access: ReturnType<typeof useChartAccess> }) {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
    id: number;
  } | null>(null);
  const list = useChartQuery<Page<ChartSummary>>(access, `${path}?page=${page}`);
  const options = useChartQuery<ChartOptions>(access, `${path}/options`, selection !== null);
  const detail = useChartQuery<AdminChart>(
    access,
    `${path}/${selection}`,
    Boolean(selection && selection !== 'new'),
  );
  const chart = detail.data;

  async function mutate<T>(
    url: string,
    method: 'POST' | 'PUT',
    text: string,
    body?: unknown,
    done?: (value: T) => void,
  ) {
    if (busy) return;
    const epoch = access.getSessionEpoch();
    setBusy(true);
    setNotice(null);
    try {
      const result = await access.authenticatedRequest<T>(url, { method, body });
      if (epoch !== access.getSessionEpoch()) return;
      done?.(result);
      await Promise.all([
        client.invalidateQueries({ queryKey: [...resource, access.actor, epoch] }),
        client.invalidateQueries({ queryKey: ['products'] }),
      ]);
      setNotice({ tone: 'success', text, id: Date.now() });
    } catch (error) {
      if (epoch !== access.getSessionEpoch()) return;
      if (error instanceof ApiError && error.body.statusCode === 403) {
        access.markForbidden();
        return;
      }
      const message =
        error instanceof ApiError && error.body.statusCode === 409
          ? 'Bảng hoặc danh mục đã thay đổi. Tải lại dữ liệu trước khi lưu.'
          : error instanceof ApiError &&
              error.body.statusCode === 400 &&
              typeof error.body.message === 'string'
            ? error.body.message
            : 'Chưa xác nhận được kết quả thao tác. Tải lại dữ liệu để kiểm tra.';
      setNotice({ tone: 'error', text: message, id: Date.now() });
    } finally {
      setBusy(false);
    }
  }
  function openSaved(saved: AdminChart) {
    client.setQueryData(
      [...resource, access.actor, access.getSessionEpoch(), `${path}/${saved.id}`],
      saved,
    );
    setSelection(saved.id);
  }

  if (access.forbidden) return <AdminForbidden />;
  return (
    <section className={styles.page}>
      <header className={styles.actions}>
        <h1 className={styles.title}>Bảng cỡ</h1>
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => setSelection('new')}
        >
          Tạo bảng cỡ
        </button>
      </header>
      {notice && (
        <ActionFeedback
          noticeKey={notice.id}
          sessionScope={`${access.actor}:${access.getSessionEpoch()}`}
          tone={notice.tone}
          message={notice.text}
          onDismiss={() => setNotice(null)}
          action={
            notice.tone === 'error'
              ? {
                  label: 'Tải lại dữ liệu',
                  onClick: () => void client.invalidateQueries({ queryKey: resource }),
                }
              : undefined
          }
        />
      )}
      {list.isPending && <Loading />}
      {list.isError && (
        <ErrorNote label="Chưa tải được danh sách bảng cỡ." onRetry={() => void list.refetch()} />
      )}
      {list.data && (
        <>
          {list.data.total === 0 ? (
            <Empty label="Chưa có bảng cỡ." />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Tên bảng</th>
                    <th scope="col">Phom</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((item) => (
                    <tr key={item.id}>
                      <td data-label="Tên bảng">
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={busy}
                          onClick={() => setSelection(item.id)}
                        >
                          {item.name}
                        </button>
                      </td>
                      <td data-label="Phom">{chartFitLabels[item.fit]}</td>
                      <td data-label="Trạng thái">{item.isActive ? 'Đang dùng' : 'Ngừng dùng'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.data.totalPages > 1 && (
            <Pager
              page={page}
              totalPages={list.data.totalPages}
              total={list.data.total}
              onChange={setPage}
              unit="bảng cỡ"
            />
          )}
        </>
      )}
      {selection && (options.isPending || (selection !== 'new' && detail.isPending)) && (
        <Loading label="Đang tải bảng cỡ…" />
      )}
      {selection && (options.isError || detail.isError) && (
        <ErrorNote
          label="Chưa mở được bảng cỡ."
          onRetry={() => {
            void options.refetch();
            if (selection !== 'new') void detail.refetch();
          }}
        />
      )}
      {selection && options.data && (selection === 'new' || chart) && (
        <>
          <AdminChartEditor
            key={chart ? `${chart.id}:${chart.version}` : 'new'}
            chart={chart}
            options={options.data}
            busy={busy}
            onSave={(input: ChartInput) =>
              void mutate<AdminChart>(
                chart ? `${path}/${chart.id}` : path,
                chart ? 'PUT' : 'POST',
                'Đã lưu bảng cỡ.',
                chart ? { ...input, version: chart.version } : input,
                openSaved,
              )
            }
          />
          {chart && (
            <>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy}
                  onClick={() =>
                    void mutate<AdminChart>(
                      `${path}/${chart.id}/duplicate`,
                      'POST',
                      'Đã tạo bản sao.',
                      undefined,
                      openSaved,
                    )
                  }
                >
                  Nhân bản bảng
                </button>
              </div>
              <ChartAssignments
                key={chart.id}
                chart={chart}
                access={access}
                busy={busy}
                onAssign={(id, chartId) =>
                  void mutate(
                    `/admin/products/${id}/size-chart`,
                    'PUT',
                    chartId ? 'Đã gán bảng cho sản phẩm.' : 'Đã trả sản phẩm về mặc định danh mục.',
                    { sizeChartId: chartId },
                  )
                }
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

export function AdminSizeChartsPage() {
  const access = useChartAccess();
  return <ChartsPage key={`${access.actor}:${access.getSessionEpoch()}`} access={access} />;
}
