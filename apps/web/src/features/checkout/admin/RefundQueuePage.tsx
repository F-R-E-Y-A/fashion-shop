import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { formatPrice } from '@/core';
import {
  AdminForbidden,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { type AdminReturnPage, adminReturnPath, returnKeys } from '@/features/returns';
import { Empty, ErrorNote, Loading, Pager } from '@/ui';

import { adminOrderKeys, type AdminOrderPage, gatewayLabel, listPath } from './admin-orders.api.js';
import styles from './AdminOrders.module.css';

export function RefundQueuePage() {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actor = user!.id;
  const { forbidden, guardQuery } = useAdminForbidden(actor, getSessionEpoch);
  const [orderPage, setOrderPage] = useState(1);
  const [returnPage, setReturnPage] = useState(1);
  const filters = { status: 'RECEIVED' as const, page: returnPage };
  const orders = useQuery({
    queryKey: adminOrderKeys.list(actor, 'attention', '', orderPage),
    queryFn: ({ signal }) =>
      guardQuery(() => request<AdminOrderPage>(listPath('attention', '', orderPage), { signal })),
    enabled: !forbidden,
    retry: shouldRetryAdminQuery,
  });
  const returns = useQuery({
    queryKey: returnKeys.adminList(actor, filters),
    queryFn: ({ signal }) =>
      guardQuery(() => request<AdminReturnPage>(adminReturnPath(filters), { signal })),
    enabled: !forbidden,
    retry: shouldRetryAdminQuery,
  });
  if (forbidden) return <AdminForbidden />;
  const groups = [
    {
      title: 'Đơn cần đối soát',
      rows: orders.data?.items.map((row) => ({
        id: row.id,
        code: row.orderCode,
        amount: row.reviewAmount,
        channel:
          row.refundChannel === 'VOUCHER'
            ? 'Voucher'
            : row.refundChannel === 'BANK_TRANSFER'
              ? 'Chuyển khoản'
              : gatewayLabel(row.gateway),
        href: '/admin/orders/' + row.id,
      })),
      result: orders,
      page: orderPage,
      change: setOrderPage,
    },
    {
      title: 'Trả hàng chờ hoàn',
      rows: returns.data?.items.map((row) => ({
        id: row.id,
        code: row.orderCode,
        amount: row.refundAmount,
        channel:
          row.refundMethod === 'VOUCHER'
            ? 'Voucher'
            : row.refundMethod === 'BANK_TRANSFER'
              ? 'Chuyển khoản'
              : gatewayLabel(row.paymentGateway),
        href: '/admin/returns/' + row.id,
      })),
      result: returns,
      page: returnPage,
      change: setReturnPage,
    },
  ];
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Hàng đợi hoàn tiền</h1>
        <p className={styles.description}>
          Theo dõi các đơn cần đối soát thanh toán và yêu cầu trả hàng đã nhận kho đang chờ hoàn
          tiền.
        </p>
      </header>
      {groups.map(({ title, rows, result, page, change }) => (
        <section key={title}>
          <h2 className={styles.sectionTitle}>{title}</h2>
          {result.isPending && <Loading />}
          {result.isError && (
            <ErrorNote
              label="Không tải được danh sách hoàn tiền."
              onRetry={() => void result.refetch()}
            />
          )}
          {rows?.length === 0 && <Empty label="Không có khoản chờ xử lý." />}
          {!!rows?.length && (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Mã đơn</th>
                    <th scope="col">Số tiền</th>
                    <th scope="col">Kênh</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Mã đơn">{row.code}</td>
                      <td data-label="Số tiền" className={styles.numeric}>
                        {row.amount ? formatPrice(row.amount) : 'Chờ đối soát'}
                      </td>
                      <td data-label="Kênh">{row.channel}</td>
                      <td data-label="Thao tác">
                        <Link to={row.href}>Xử lý hoàn tiền</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.data && result.data.totalPages > 1 && (
            <Pager
              page={page}
              totalPages={result.data.totalPages}
              total={result.data.total}
              unit="khoản"
              onChange={change}
            />
          )}
        </section>
      ))}
    </div>
  );
}
