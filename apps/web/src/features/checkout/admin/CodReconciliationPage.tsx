import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { classifyRequestError, formatDateTime, formatPrice } from '@/core';
import {
  AdminForbidden,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { ConfirmDialog, Empty, ErrorNote, Loading, Pager } from '@/ui';

import styles from './AdminOrders.module.css';
import {
  COD_ISSUE_LABEL,
  COD_STATUS_LABEL,
  COD_TABS,
  codErrorText,
  codKeys,
  codListPath,
  type CodReconciliationPage as CodPage,
  type CodReconciliationRow,
  type CodStatus,
} from './cod-reconciliation.api.js';

/** Viec 146 (ADR-204): doi soat tien thu ho voi GHN. Chi ghi nhan cach xu ly, khong doi tien. */
export function CodReconciliationPage() {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user!.id;
  const client = useQueryClient();
  const { forbidden, guardQuery, markForbidden } = useAdminForbidden(actor, getSessionEpoch);
  const [tab, setTab] = useState<CodStatus | 'ALL'>('MISMATCH');
  const [page, setPage] = useState(1);
  const [resolving, setResolving] = useState<CodReconciliationRow | null>(null);
  const [note, setNote] = useState('');
  const openerRef = useRef<HTMLButtonElement | null>(null);

  const list = useQuery({
    queryKey: codKeys.list(actor, tab, page),
    queryFn: ({ signal }) => guardQuery(() => request<CodPage>(codListPath(tab, page), { signal })),
    enabled: !forbidden,
    retry: shouldRetryAdminQuery,
  });
  // Xu ly xong dong cuoi cua trang >= 2 lam so trang giam: keo ve trang cuoi con du lieu, khong ket o trang rong.
  // Chinh state ngay luc render (khong qua effect) theo cach React khuyen cho state suy tu du lieu moi.
  const lastPage = list.data ? Math.max(list.data.totalPages, 1) : undefined;
  if (lastPage !== undefined && page > lastPage) setPage(lastPage);
  const refresh = () => client.invalidateQueries({ queryKey: codKeys.all(actor) });
  // May chu tra 403 giua phien (vai ADMIN vua bi go): dong ca khu quan tri nhu cac man admin khac.
  const closeIfForbidden = (error: Error) => {
    if (classifyRequestError(error, 'mutation') !== 'forbidden') return;
    setResolving(null);
    markForbidden();
  };
  const recheck = useMutation({
    mutationFn: (orderId: string) =>
      request<CodReconciliationRow>(`/admin/cod-reconciliations/${orderId}/recheck`, {
        method: 'POST',
      }),
    onError: closeIfForbidden,
    onSettled: refresh,
  });
  const resolve = useMutation({
    mutationFn: (variables: { orderId: string; note: string }) =>
      request<CodReconciliationRow>(`/admin/cod-reconciliations/${variables.orderId}/resolve`, {
        method: 'POST',
        body: { note: variables.note },
      }),
    onError: closeIfForbidden,
    onSuccess: () => {
      setResolving(null);
      setNote('');
      void refresh();
    },
  });

  if (forbidden) return <AdminForbidden />;
  const counts = list.data?.counts;
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headingRow}>
          <h1 className={styles.title}>Đối soát thu hộ GHN</h1>
          {list.data && <p className={styles.count}>{list.data.total} vận đơn</p>}
        </div>
        <p className={styles.description}>
          So tiền thu hộ GHN báo với số shop cần thu cho vận đơn đã giao. Hệ thống tự hỏi lại GHN
          định kỳ; đánh dấu đã xử lý chỉ ghi lại cách xử lý, không đổi tiền hay đơn.
        </p>
      </header>

      <nav className={styles.tabs} aria-label="Lọc theo trạng thái đối soát">
        {COD_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            className={styles.tab}
            aria-pressed={tab === item.key}
            onClick={() => {
              setTab(item.key);
              setPage(1);
            }}
          >
            {item.label}
            {counts && item.key !== 'ALL' ? ` (${counts[item.key]})` : ''}
          </button>
        ))}
      </nav>

      {recheck.error && (
        <p className={styles.notice} data-tone="error" role="alert">
          {codErrorText(recheck.error)}
        </p>
      )}
      {list.isPending && <Loading />}
      {list.isError && (
        <ErrorNote label="Không tải được danh sách đối soát." onRetry={() => void list.refetch()} />
      )}
      {list.data?.items.length === 0 && <Empty label="Không có vận đơn nào ở mục này." />}
      {!!list.data?.items.length && (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.codTable}`}>
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Shop cần thu</th>
                <th>GHN thu hộ</th>
                <th>Trạng thái</th>
                <th>Kiểm lúc</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((row) => (
                <tr key={row.orderId}>
                  <td data-label="Mã đơn">
                    <Link to={`/admin/orders/${row.orderId}`}>{row.orderCode}</Link>
                    <div className={styles.muted}>Vận đơn {row.trackingNumber}</div>
                  </td>
                  <td data-label="Shop cần thu" className={styles.numeric}>
                    {formatPrice(row.expectedAmount)}
                  </td>
                  <td data-label="GHN thu hộ" className={styles.numeric}>
                    {formatPrice(row.carrierCodAmount)}
                    <div className={styles.muted}>
                      {row.carrierTransferred
                        ? 'Đã chuyển cho shop'
                        : row.carrierCollected
                          ? 'Đã thu, chưa chuyển'
                          : 'Chưa thu'}
                    </div>
                  </td>
                  <td data-label="Trạng thái">
                    {COD_STATUS_LABEL[row.status]}
                    {row.issue && <div className={styles.muted}>{COD_ISSUE_LABEL[row.issue]}</div>}
                    {row.resolutionNote && (
                      <div className={styles.muted}>Ghi chú: {row.resolutionNote}</div>
                    )}
                  </td>
                  <td data-label="Kiểm lúc">{formatDateTime(row.checkedAt)}</td>
                  <td data-label="Thao tác">
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={recheck.isPending}
                        onClick={() => recheck.mutate(row.orderId)}
                      >
                        {recheck.isPending && recheck.variables === row.orderId
                          ? 'Đang hỏi GHN…'
                          : 'Hỏi lại GHN'}
                      </button>
                      {row.status === 'MISMATCH' && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          onClick={(event) => {
                            openerRef.current = event.currentTarget;
                            resolve.reset();
                            setNote('');
                            setResolving(row);
                          }}
                        >
                          Đánh dấu đã xử lý
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && (list.data.totalPages > 1 || page > 1) && (
        <Pager
          page={page}
          totalPages={list.data.totalPages}
          total={list.data.total}
          unit="vận đơn"
          onChange={setPage}
        />
      )}

      {resolving && (
        <ConfirmDialog
          open
          tone="primary"
          title="Đánh dấu khoản lệch đã xử lý"
          subject={`Đơn ${resolving.orderCode} · vận đơn ${resolving.trackingNumber}`}
          impacts={[
            'Chỉ ghi lại cách xử lý; tiền, sổ thanh toán và trạng thái đơn giữ nguyên.',
            'Nếu sau này GHN báo khớp, dòng chuyển sang Đã khớp.',
          ]}
          confirmLabel="Đánh dấu đã xử lý"
          pendingLabel="Đang lưu…"
          pending={resolve.isPending}
          confirmDisabled={!note.trim()}
          returnFocusRef={openerRef}
          onClose={() => setResolving(null)}
          onConfirm={() => {
            if (!note.trim() || resolve.isPending) return;
            resolve.mutate({ orderId: resolving.orderId, note: note.trim() });
          }}
        >
          <label className={styles.field}>
            <span>Cách đã xử lý (bắt buộc)</span>
            <textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {resolve.error && (
            <p className={styles.notice} data-tone="error" role="alert">
              {codErrorText(resolve.error)}
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
