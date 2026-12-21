import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';

import { ApiError, classifyRequestError, formatDateTime, formatPrice } from '@/core';
import {
  adminAccessGeneration,
  AdminForbidden,
  hasAdminRole,
  SessionChangedError,
  shouldRetryAdminQuery,
  useAdminForbidden,
  useAuth,
} from '@/features/account';
import { RefundOptions, useUploadReturnPhoto } from '@/features/returns';
import { ConfirmDialog, ErrorNote, Loading } from '@/ui';

import { orderBadges, orderStatuses } from '../types.js';
import {
  type AdminOrder,
  adminOrderErrorText,
  adminOrderKeys,
  adminShippingConfigKey,
  type CarrierConfig,
  formatPendingRefundError,
  gatewayLabel,
  orderTones,
  paymentLabels,
  type PaymentLedger,
} from './admin-orders.api.js';
import styles from './AdminOrders.module.css';
import { ErrorDetail } from './ErrorDetail.js';
import { orderListPath, parseOrderListSearch } from './order-list-query.js';

type Dialog =
  | {
      kind:
        | 'confirmCod'
        | 'startProcessing'
        | 'cancelRefund'
        | 'markDelivered'
        | 'deliveryFailed'
        | 'createShipment'
        | 'createMockShipment'
        | 'syncShipment'
        | 'shipmentInTransit'
        | 'shipmentDelivered'
        | 'shipmentFailed'
        | 'shipmentReturned'
        | 'cancelWithCarrier'
        | 'redeliverShipment'
        | 'returnShipment';
    }
  | { kind: 'refund' | 'resolve' | 'check'; ledger: PaymentLedger };

/** /admin/orders/:id — chi tiet don va cac thao tac shop (ADR-036, ADR-038). */
export function AdminOrderDetailPage() {
  const { user, getSessionEpoch } = useAuth();
  const { id = '' } = useParams();
  return <AdminOrderDetail key={`${user?.id}:${getSessionEpoch()}:${id}`} />;
}

function AdminOrderDetail() {
  const { id = '' } = useParams();
  const listReturn = orderListPath(parseOrderListSearch(useLocation().search).query);
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const actorId = user?.id ?? '';
  const canRefund = hasAdminRole(user);
  const { forbidden, markForbidden, guardQuery } = useAdminForbidden(actorId, getSessionEpoch);
  const client = useQueryClient();
  const key = adminOrderKeys.detail(actorId, id);
  const result = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      guardQuery(() => request<AdminOrder>(`/admin/orders/${id}`, { signal })),
    enabled: Boolean(actorId) && !forbidden,
    retry: shouldRetryAdminQuery,
  });
  const shippingConfig = useQuery({
    queryKey: adminShippingConfigKey(actorId),
    queryFn: ({ signal }) =>
      guardQuery(() => request<CarrierConfig>('/admin/orders/shipping/config', { signal })),
    enabled: Boolean(actorId) && !forbidden,
    staleTime: 5 * 60_000,
    retry: shouldRetryAdminQuery,
  });
  const ghnConfigured = Boolean(shippingConfig.data?.ghnConfigured);
  const mockAllowed = shippingConfig.data?.mockAllowed !== false;
  const [labelPending, setLabelPending] = useState(false);
  // Viec 81: mo tab truoc khi cho API de trinh duyet khong chan popup, roi tro tab sang trang in A5.
  const printLabel = async () => {
    const tab = window.open('', '_blank');
    setLabelPending(true);
    try {
      const { url } = await request<{ url: string }>(`/admin/orders/${id}/shipment/label`);
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.open(url, '_blank', 'noopener');
      }
    } catch (error) {
      tab?.close();
      setNotice(`Không lấy được nhãn in: ${adminOrderErrorText(error, 'mutation')}`);
    } finally {
      setLabelPending(false);
    }
  };
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [amount, setAmount] = useState('');
  const uploadReceipt = useUploadReturnPhoto();
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [reference, setReference] = useState('');
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<'SUCCEEDED' | 'FAILED'>('FAILED');
  const [notice, setNotice] = useState('');
  const [needsRecheck, setNeedsRecheck] = useState(false);
  const [noteDraft, setNoteDraft] = useState<string | null>(null);
  const [noteStatus, setNoteStatus] = useState('');
  const [noteError, setNoteError] = useState('');
  const submitting = useRef(false);
  const noteMutation = useMutation({
    mutationFn: async (vars: { internalNote: string | null; epoch: number; access: number }) => {
      if (
        getSessionEpoch() !== vars.epoch ||
        adminAccessGeneration(client, actorId) !== vars.access
      )
        throw new SessionChangedError();
      return request<AdminOrder>(`/admin/orders/${id}/internal-note`, {
        method: 'PATCH',
        body: { internalNote: vars.internalNote },
      });
    },
    retry: 0,
    onSuccess: (updated, vars) => {
      if (
        getSessionEpoch() !== vars.epoch ||
        adminAccessGeneration(client, actorId) !== vars.access
      )
        return;
      client.setQueryData<AdminOrder>(key, updated);
      setNoteDraft(null);
      setNoteError('');
      setNoteStatus(updated.internalNote ? 'Đã lưu ghi chú nội bộ.' : 'Đã xóa ghi chú nội bộ.');
    },
    onError: (error, vars) => {
      if (
        error instanceof SessionChangedError ||
        getSessionEpoch() !== vars.epoch ||
        adminAccessGeneration(client, actorId) !== vars.access
      ) {
        return;
      }
      if (classifyRequestError(error, 'mutation') === 'forbidden') {
        markForbidden();
        return;
      }
      setNoteStatus('');
      setNoteError(adminOrderErrorText(error, 'mutation'));
    },
  });
  type Variables = { current: Dialog; epoch: number; access: number };
  const stillCurrent = (variables: Variables) =>
    getSessionEpoch() === variables.epoch &&
    adminAccessGeneration(client, actorId) === variables.access;
  const refresh = async (variables: Variables) => {
    if (!stillCurrent(variables)) return;
    await client.cancelQueries({ queryKey: adminOrderKeys.all(actorId) });
    if (stillCurrent(variables))
      await client.invalidateQueries({ queryKey: adminOrderKeys.all(actorId) });
  };
  const action = useMutation({
    mutationFn: async (variables: Variables) => {
      if (!stillCurrent(variables)) throw new SessionChangedError();
      const { current } = variables;
      const controller = new AbortController();
      // check: may chu cho MoMo toi 35 giay (momo.adapter), nen client phai cho lau hon.
      const timeoutMs =
        current.kind === 'check' ? 40_000 : GHN_CALLS.includes(current.kind) ? 35_000 : 15_000;
      const timer = setTimeout(
        () => controller.abort(new DOMException('Hết giờ chờ phản hồi', 'TimeoutError')),
        timeoutMs,
      );
      const post = (path: string, body?: object) =>
        request<unknown>(path, {
          method: 'POST',
          signal: controller.signal,
          ...(body ? { body } : {}),
        });
      const patch = (path: string, body?: object) =>
        request<unknown>(path, {
          method: 'PATCH',
          signal: controller.signal,
          ...(body ? { body } : {}),
        });
      try {
        switch (current.kind) {
          case 'confirmCod':
            return await post(`/admin/orders/${id}/confirm-cod`);
          case 'startProcessing':
            return await post(`/admin/orders/${id}/start-processing`);
          case 'createShipment':
            return await post(`/admin/orders/${id}/shipment`, {
              carrierName: 'GHN',
              mode: 'AUTO',
            });
          case 'createMockShipment':
            return await post(`/admin/orders/${id}/shipment`, {
              carrierName: 'GHN',
              mode: 'MOCK',
            });
          case 'syncShipment':
            return await post(`/admin/orders/${id}/shipment/sync`);
          case 'shipmentInTransit':
            return await patch(`/admin/orders/${id}/shipment/status`, {
              status: 'IN_TRANSIT',
              note: 'Shipper đã lấy hàng và đang giao (Mô phỏng Sandbox)',
            });
          case 'shipmentDelivered':
            return await patch(`/admin/orders/${id}/shipment/status`, {
              status: 'DELIVERED',
              note: 'Đã giao thành công đến khách (Mô phỏng Sandbox)',
            });
          case 'shipmentFailed':
            return await patch(`/admin/orders/${id}/shipment/status`, {
              status: 'FAILED',
              note: text.trim() || 'Giao hàng thất bại (Mô phỏng Sandbox)',
            });
          case 'shipmentReturned':
            return await patch(`/admin/orders/${id}/shipment/status`, {
              status: 'RETURNED',
              note: 'Hàng đã hoàn về kho (Mô phỏng Sandbox)',
            });
          case 'cancelRefund':
            return await post(`/admin/orders/${id}/cancel-refund`, { reason: text.trim() });
          case 'cancelWithCarrier':
            return await post(`/admin/orders/${id}/cancel-with-carrier`, {
              reason: text.trim(),
            });
          case 'redeliverShipment':
            return await post(`/admin/orders/${id}/shipment/redeliver`);
          case 'returnShipment':
            return await post(`/admin/orders/${id}/shipment/return`);
          case 'markDelivered':
            return await post(`/admin/orders/${id}/delivered`);
          case 'deliveryFailed':
            return await post(`/admin/orders/${id}/delivery-failed`, { reason: text.trim() });
          case 'refund':
            return await post(`/admin/payments/${current.ledger.paymentId}/refund`, {
              ...(amount.trim() ? { amount: amount.trim() } : {}),
              ...(text.trim() ? { reason: text.trim() } : {}),
              ...(current.ledger.refundMode === 'MANUAL'
                ? {
                    transferReference: reference.trim(),
                    receiptKey: await uploadReceipt(receiptFile!),
                  }
                : {}),
            });
          case 'resolve':
            return await post(`/admin/payments/${current.ledger.paymentId}/refund/resolve`, {
              outcome,
              note: text.trim(),
            });
          case 'check':
            return await post(`/admin/payments/${current.ledger.paymentId}/refund/check`);
        }
      } finally {
        clearTimeout(timer);
      }
    },
    retry: 0,
    onSuccess: async (data, variables) => {
      await refresh(variables);
      if (!stillCurrent(variables)) return;
      setNeedsRecheck(client.getQueryState(key)?.status !== 'success');
      const shipRes = data as
        | {
            fallbackUsed?: boolean;
            fallbackReason?: string | null;
            isMock?: boolean;
            trackingNumber?: string | null;
            carrierStatus?: string | null;
            settled?: boolean;
            detail?: string | null;
          }
        | undefined;
      if (variables.current.kind === 'createShipment' && shipRes?.fallbackUsed) {
        setNotice(
          `GHN Sandbox không tạo được (${shipRes.fallbackReason ?? 'lỗi kết nối'}), hệ thống đã tự động dự phòng sang vận đơn mô phỏng ${shipRes.trackingNumber ?? ''}.`,
        );
      } else if (variables.current.kind === 'createShipment' && shipRes?.isMock === false) {
        setNotice(`Đã tạo vận đơn thật trên GHN Sandbox: ${shipRes.trackingNumber ?? ''}.`);
      } else if (variables.current.kind === 'syncShipment' && shipRes?.carrierStatus) {
        setNotice(`Đã đồng bộ trạng thái từ GHN Sandbox (${shipRes.carrierStatus}).`);
      } else if (variables.current.kind === 'check' && !shipRes?.settled) {
        setNotice(`Chưa ghi sổ hoàn: ${shipRes?.detail ?? 'cổng chưa xác nhận.'}`);
      } else if (
        variables.current.kind === 'refund' &&
        variables.current.ledger.refundMode === 'MANUAL'
      ) {
        setNotice('Đã ghi hoàn tay theo mã chuyển khoản.');
      } else {
        setNotice(DONE[variables.current.kind]);
      }
      setDialog(null);
    },
    onError: async (error, variables) => {
      if (!stillCurrent(variables) || error instanceof SessionChangedError) return;
      if (classifyRequestError(error, 'mutation') === 'forbidden') {
        markForbidden();
        setDialog(null);
        return;
      }
      await refresh(variables);
      if (!stillCurrent(variables)) return;
      setNeedsRecheck(client.getQueryState(key)?.status !== 'success');
      // Không giữ ảnh chụp ledger trong hộp cũ khi chưa biết POST đã ghi gì trên máy chủ.
      if (
        classifyRequestError(error, 'mutation') === 'unknown' ||
        client.getQueryState(key)?.status !== 'success'
      )
        setDialog(null);
    },
    onSettled: () => {
      submitting.current = false;
    },
  });
  const open = (next: Dialog) => {
    if (submitting.current || forbidden || needsRecheck) return;
    action.reset();
    setNotice('');
    setText('');
    setOutcome('FAILED');
    setReference('');
    setReceiptFile(null);
    setAmount(next.kind === 'refund' ? (next.ledger.refundableAmount ?? '') : '');
    setDialog(next);
  };
  const order = result.data;
  const needsText =
    dialog?.kind === 'deliveryFailed' ||
    dialog?.kind === 'resolve' ||
    dialog?.kind === 'cancelRefund' ||
    dialog?.kind === 'cancelWithCarrier'
      ? !text.trim()
      : dialog?.kind === 'refund' && dialog.ledger.refundMode === 'MANUAL'
        ? !TRANSFER_REFERENCE.test(reference.trim()) || !receiptFile
        : false;

  if (forbidden) return <AdminForbidden />;

  const recheck = needsRecheck && (
    <div className={styles.notice} data-tone="warning" role="alert">
      <p>Chưa đọc lại được trạng thái đơn. Kiểm tra lại trước khi thao tác tiếp.</p>
      <button
        type="button"
        className={styles.secondary}
        disabled={result.isFetching}
        onClick={async () => {
          const variables = action.variables;
          if (!variables) return;
          await refresh(variables);
          if (stillCurrent(variables) && client.getQueryState(key)?.status === 'success')
            setNeedsRecheck(false);
        }}
      >
        Kiểm tra lại trạng thái
      </button>
    </div>
  );

  return (
    <div className={styles.page}>
      <Link className={styles.back} to={listReturn}>
        ← Danh sách đơn
      </Link>
      {result.isPending && <Loading label="Đang tải đơn…" />}
      {result.isError && !order && (
        <ErrorNote
          label={adminOrderErrorText(result.error, 'detail')}
          onRetry={() => void result.refetch()}
        />
      )}
      {order && (
        <>
          <div className={styles.printOnly}>
            <strong>F.R.E.Y.A. — PHIẾU GIAO HÀNG</strong>
            <div>
              Mã đơn: {order.orderCode} · Ngày đặt: {formatDateTime(order.createdAt)}
            </div>
          </div>
          <header className={styles.header}>
            <div className={styles.headerRow}>
              <div>
                <p className={styles.eyebrow}>Đơn hàng</p>
                <div className={styles.headingRow}>
                  <h1 className={styles.title}>{order.orderCode}</h1>
                  <span className={styles.badge} data-tone={orderTones[order.status]}>
                    <span className={styles.badgeDot} aria-hidden="true" />
                    {orderBadges[order.status] ?? order.status}
                  </span>
                </div>
                <p className={styles.muted}>
                  {orderStatuses[order.status] ?? order.status} · đặt lúc{' '}
                  {formatDateTime(order.createdAt)}
                </p>
              </div>
              <div className={`${styles.headerActions} ${styles.noPrint}`}>
                <button type="button" className={styles.secondary} onClick={() => window.print()}>
                  In phiếu giao hàng
                </button>
              </div>
            </div>
          </header>
          {canRefund &&
            (['PAYMENT_REVIEW', 'PARTIALLY_REFUNDED', 'CANCELLED'].includes(order.status) ||
              Number(order.refundedAmount) > 0) && (
              <div className={styles.noPrint}>
                <RefundOptions
                  admin
                  key={order.id}
                  orderId={order.id}
                  onChange={() => void result.refetch()}
                />
              </div>
            )}
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          {action.error && !dialog && (
            <>
              <p className={styles.notice} data-tone="error" role="alert">
                {adminOrderErrorText(action.error, 'mutation')}
              </p>
              <ErrorDetail error={action.error} />
            </>
          )}
          {!dialog && recheck}

          <div className={styles.detailGrid}>
            <div className={styles.column}>
              <section className={styles.panel} aria-labelledby="items">
                <h2 id="items" className={styles.panelTitle}>
                  Sản phẩm
                </h2>
                <ul className={styles.items}>
                  {order.items.map((item) => (
                    <li key={item.variantId}>
                      <span>
                        {item.snapshot.name}
                        <span className={styles.sub}>
                          {item.sku ? `SKU: ${item.sku} · ` : ''}
                          {item.snapshot.variantLabel} · {formatPrice(item.price)} × {item.quantity}
                        </span>
                      </span>
                      <span className={styles.numeric}>
                        {formatPrice(String(Number(item.price) * item.quantity))}
                      </span>
                    </li>
                  ))}
                </ul>
                <dl className={styles.facts}>
                  <div>
                    <dt>Tiền hàng</dt>
                    <dd>{formatPrice(order.subtotalAmount)}</dd>
                  </div>
                  {Number(order.discountAmount) > 0 && (
                    <div>
                      <dt>Giảm giá</dt>
                      <dd>-{formatPrice(order.discountAmount)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Vận chuyển</dt>
                    <dd>{formatPrice(order.shippingFeeAmount)}</dd>
                  </div>
                  {order.carrierShippingFee && (
                    <div className={styles.noPrint}>
                      <dt>
                        Cước hãng ({order.shippingFeeSource === 'GHN' ? 'GHN' : 'Biểu phí dự phòng'}
                        )
                      </dt>
                      <dd>{formatPrice(order.carrierShippingFee)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Tổng</dt>
                    <dd>
                      <strong>{formatPrice(order.totalAmount)}</strong>
                    </dd>
                  </div>
                </dl>
              </section>

              {order.surplusAmount && (
                <p
                  className={`${styles.notice} ${styles.noPrint}`}
                  data-tone="warning"
                  role="status"
                >
                  Đơn đang giữ thừa {formatPrice(order.surplusAmount)} vì khách trả hai lượt. Hoàn
                  đúng số này thì đơn trở lại trạng thái trước khi đối soát và xử lý tiếp được.
                </p>
              )}

              {order.ledgers.map((ledger) => (
                <section
                  key={ledger.paymentId}
                  className={`${styles.panel} ${styles.noPrint}`}
                  aria-label={`Thanh toán ${gatewayLabel(ledger.gateway)}`}
                >
                  <h2 className={styles.panelTitle}>Thanh toán {gatewayLabel(ledger.gateway)}</h2>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Trạng thái</dt>
                      <dd>{paymentLabels[ledger.status] ?? ledger.status}</dd>
                    </div>
                    <div>
                      <dt>Số tiền</dt>
                      <dd>{formatPrice(ledger.amount)}</dd>
                    </div>
                    <div>
                      <dt>Đã hoàn</dt>
                      <dd>{formatPrice(ledger.refundedAmount)}</dd>
                    </div>
                  </dl>
                  {ledger.refunds.length > 0 && (
                    <ul className={styles.items} aria-label="Các lần hoàn">
                      {ledger.refunds.map((refund) => (
                        <li key={refund.id}>
                          <span>
                            Hoàn {formatPrice(refund.amount)}
                            <span className={styles.sub}>
                              {formatDateTime(refund.at)}
                              {refund.reason ? ` · ${refund.reason}` : ''}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {ledger.pendingRefund &&
                    (() => {
                      const lastError = formatPendingRefundError(ledger.pendingRefund.lastError);
                      return (
                        <p className={styles.notice} data-tone="warning" role="status">
                          Lệnh hoàn{' '}
                          {ledger.pendingRefund.amount
                            ? formatPrice(ledger.pendingRefund.amount)
                            : ''}{' '}
                          gửi lúc {formatDateTime(ledger.pendingRefund.createdAt)} chưa có kết quả
                          {lastError ? `: ${lastError}` : '.'}{' '}
                          {ledger.pendingRefund.resolvable
                            ? 'Đối chiếu trên trang quản trị của cổng rồi chốt kết quả.'
                            : 'Cổng có thể vẫn đang xử lý; chờ ít phút trước khi chốt tay.'}
                        </p>
                      );
                    })()}
                </section>
              ))}

              <section className={`${styles.panel} ${styles.noPrint}`} aria-labelledby="history">
                <h2 id="history" className={styles.panelTitle}>
                  Lịch sử trạng thái
                </h2>
                <ol className={styles.timeline}>
                  {order.history.map((row, index) => (
                    <li key={`${row.status}-${index}`}>
                      <span>{orderStatuses[row.status] ?? row.status}</span>
                      <span className={styles.sub}>
                        {formatDateTime(row.at)}
                        {row.actorUserId === order.userId
                          ? ' · khách'
                          : row.actorUserId
                            ? ' · quản trị'
                            : ' · hệ thống'}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            <div className={styles.column}>
              <section className={styles.panel} aria-labelledby="customer">
                <h2 id="customer" className={styles.panelTitle}>
                  Khách và giao hàng
                </h2>
                <dl className={styles.facts}>
                  <div>
                    <dt>Email</dt>
                    <dd className={styles.email}>{order.customerEmail}</dd>
                  </div>
                  <div>
                    <dt>Người nhận</dt>
                    <dd>
                      {order.address.recipientName} · {order.address.phone}
                    </dd>
                  </div>
                  <div>
                    <dt>Địa chỉ</dt>
                    <dd>
                      {order.address.detailAddress}, {order.address.commune},{' '}
                      {order.address.province}
                    </dd>
                  </div>
                  {!order.shipment?.expectedDeliveryAt && order.estimatedDeliveryAt && (
                    <div>
                      <dt>Dự kiến giao (lúc đặt)</dt>
                      <dd>{formatDateTime(order.estimatedDeliveryAt)}</dd>
                    </div>
                  )}
                  {order.shipment && (
                    <>
                      <div>
                        <dt>Đơn vị vận chuyển</dt>
                        <dd>
                          {order.shipment.carrierName || 'GHN'}{' '}
                          {order.shipment.isMock === false
                            ? '(GHN Thử nghiệm Sandbox)'
                            : '(Mô phỏng Sandbox)'}
                        </dd>
                      </div>
                      <div>
                        <dt>Mã vận đơn</dt>
                        <dd>
                          <code>{order.shipment.trackingNumber || 'Chưa tạo'}</code>
                        </dd>
                      </div>
                      <div>
                        <dt>Trạng thái vận chuyển</dt>
                        <dd>
                          {order.shipment.status === 'PENDING'
                            ? 'Chờ lấy hàng'
                            : order.shipment.status === 'IN_TRANSIT'
                              ? 'Đang giao'
                              : order.shipment.status === 'DELIVERED'
                                ? 'Đã giao'
                                : order.shipment.status === 'RETURNED'
                                  ? 'Đã hoàn về kho'
                                  : 'Giao thất bại'}
                        </dd>
                      </div>
                      {order.shipment.carrierStatus && (
                        <div className={styles.noPrint}>
                          <dt>Mã trạng thái GHN</dt>
                          <dd>
                            <code>{formatCarrierStatusLabel(order.shipment.carrierStatus)}</code>
                          </dd>
                        </div>
                      )}
                      {order.shipment.statusNote && (
                        <div className={styles.noPrint}>
                          <dt>Ghi chú vận chuyển</dt>
                          <dd>{order.shipment.statusNote}</dd>
                        </div>
                      )}
                      {order.shipment.expectedDeliveryAt && (
                        <div>
                          <dt>Dự kiến giao</dt>
                          <dd>{formatDateTime(order.shipment.expectedDeliveryAt)}</dd>
                        </div>
                      )}
                    </>
                  )}
                </dl>
              </section>

              <section
                className={`${styles.panel} ${styles.noPrint}`}
                aria-labelledby="internal-note-heading"
              >
                <h2 id="internal-note-heading" className={styles.panelTitle}>
                  Ghi chú nội bộ
                </h2>
                <label className={styles.searchLabel} htmlFor="order-internal-note">
                  Chỉ hiển thị với quản trị viên (không in trên phiếu giao và không lộ cho khách)
                </label>
                <textarea
                  id="order-internal-note"
                  className={styles.noteTextarea}
                  maxLength={2000}
                  value={noteDraft ?? order.internalNote ?? ''}
                  onChange={(event) => {
                    setNoteDraft(event.target.value);
                    setNoteStatus('');
                    setNoteError('');
                  }}
                  placeholder="Ví dụ: Khách hẹn giao sau 18h, cần gọi trước khi gửi hàng…"
                  disabled={noteMutation.isPending}
                />
                {noteStatus && (
                  <p className={styles.notice} role="status">
                    {noteStatus}
                  </p>
                )}
                {noteError && (
                  <p className={styles.notice} data-tone="error" role="alert">
                    {noteError}
                  </p>
                )}
                <div className={styles.noteActions}>
                  <button
                    type="button"
                    className={styles.primaryButton}
                    disabled={
                      noteMutation.isPending ||
                      (noteDraft ?? order.internalNote ?? '').trim() ===
                        (order.internalNote ?? '').trim()
                    }
                    onClick={() => {
                      const trimmed = (noteDraft ?? order.internalNote ?? '').trim();
                      noteMutation.mutate({
                        internalNote: trimmed === '' ? null : trimmed,
                        epoch: getSessionEpoch(),
                        access: adminAccessGeneration(client, actorId),
                      });
                    }}
                  >
                    {noteMutation.isPending ? 'Đang lưu…' : 'Lưu ghi chú'}
                  </button>
                  {(order.internalNote || (noteDraft && noteDraft.trim())) && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={noteMutation.isPending}
                      onClick={() => {
                        if (!order.internalNote) {
                          setNoteDraft(null);
                          setNoteError('');
                          setNoteStatus('');
                          return;
                        }
                        noteMutation.mutate({
                          internalNote: null,
                          epoch: getSessionEpoch(),
                          access: adminAccessGeneration(client, actorId),
                        });
                      }}
                    >
                      Xóa ghi chú
                    </button>
                  )}
                  <span className={styles.noteCounter}>
                    {(noteDraft ?? order.internalNote ?? '').length}/2000
                  </span>
                </div>
              </section>

              <section className={`${styles.panel} ${styles.noPrint}`} aria-labelledby="ops">
                <h2 id="ops" className={styles.panelTitle}>
                  Thao tác
                </h2>
                {isPendingGhnIntent(order) && (
                  <p className={styles.notice} data-tone="warning" role="status">
                    {order.shipment?.carrierStatus?.startsWith('create_uncertain')
                      ? 'Chưa xác minh được kết quả tạo vận đơn trên GHN Sandbox. Bấm "Đối soát / tạo lại vận đơn GHN" để kiểm tra theo mã đơn trước khi tạo mới.'
                      : 'Đơn hàng đang khởi tạo vận đơn trên GHN Sandbox. Nếu quá lâu không nhận được mã vận đơn, bấm "Đối soát / tạo lại vận đơn GHN" để kiểm tra lại.'}
                  </p>
                )}
                {isCancelledGhnBeforePickup(order) && (
                  <p className={styles.notice} data-tone="warning" role="status">
                    Vận đơn GHN đã bị hủy trước khi lấy hàng (hàng vẫn còn tại kho). Sau khi kiểm
                    tra kho, bạn có thể tạo vận đơn thay thế hoặc bấm &quot;Huỷ đơn (huỷ vận đơn
                    GHN)&quot; để trả kho và hủy đơn.
                  </p>
                )}
                <div className={styles.actions}>
                  {order.actions.confirmCod && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'confirmCod' })}
                    >
                      Xác nhận và giao COD
                    </button>
                  )}
                  {isPendingGhnIntent(order) && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'createShipment' })}
                    >
                      Đối soát / tạo lại vận đơn GHN
                    </button>
                  )}
                  {((['CONFIRMED', 'PROCESSING'].includes(order.status) && !order.shipment) ||
                    isCancelledGhnBeforePickup(order)) && (
                    <>
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={action.isPending || needsRecheck}
                        onClick={() => open({ kind: 'createShipment' })}
                      >
                        {isCancelledGhnBeforePickup(order)
                          ? ghnConfigured
                            ? 'Tạo vận đơn GHN thay thế'
                            : 'Tạo vận đơn thay thế (Dự phòng mô phỏng)'
                          : ghnConfigured
                            ? 'Tạo vận đơn GHN (Sandbox)'
                            : 'Tạo vận đơn GHN (Dự phòng mô phỏng)'}
                      </button>
                      {ghnConfigured && mockAllowed && (
                        <button
                          type="button"
                          className={styles.primaryButton}
                          disabled={action.isPending || needsRecheck}
                          onClick={() => open({ kind: 'createMockShipment' })}
                        >
                          Tạo vận đơn mô phỏng (Dự phòng)
                        </button>
                      )}
                    </>
                  )}
                  {order.shipment &&
                    order.shipment.isMock === false &&
                    Boolean(order.shipment.trackingNumber) &&
                    !['DELIVERED', 'RETURNED'].includes(order.shipment.status) &&
                    !isCancelledGhnBeforePickup(order) && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={action.isPending || needsRecheck}
                        onClick={() => open({ kind: 'syncShipment' })}
                      >
                        Đồng bộ từ GHN
                      </button>
                    )}
                  {order.shipment &&
                    order.shipment.isMock === false &&
                    Boolean(order.shipment.trackingNumber) &&
                    !isCancelledGhnBeforePickup(order) && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={labelPending}
                        onClick={() => void printLabel()}
                      >
                        {labelPending ? 'Đang lấy nhãn…' : 'In nhãn A5'}
                      </button>
                    )}
                  {order.shipment &&
                    order.shipment.isMock !== false &&
                    order.shipment.status === 'PENDING' && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={action.isPending || needsRecheck}
                        onClick={() => open({ kind: 'shipmentInTransit' })}
                      >
                        Mô phỏng: Shipper lấy hàng
                      </button>
                    )}
                  {order.shipment &&
                    order.shipment.isMock !== false &&
                    order.shipment.status === 'IN_TRANSIT' && (
                      <>
                        <button
                          type="button"
                          className={styles.primaryButton}
                          disabled={action.isPending || needsRecheck}
                          onClick={() => open({ kind: 'shipmentDelivered' })}
                        >
                          Mô phỏng: Giao thành công
                        </button>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          disabled={action.isPending || needsRecheck}
                          onClick={() => open({ kind: 'shipmentFailed' })}
                        >
                          Mô phỏng: Giao thất bại
                        </button>
                      </>
                    )}
                  {order.shipment &&
                    order.shipment.isMock !== false &&
                    order.shipment.status === 'FAILED' && (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={action.isPending || needsRecheck}
                        onClick={() => open({ kind: 'shipmentReturned' })}
                      >
                        Mô phỏng: Hàng hoàn về kho
                      </button>
                    )}
                  {order.actions.startProcessing && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'startProcessing' })}
                    >
                      Bắt đầu xử lý
                    </button>
                  )}
                  {canRefund && order.actions.cancelRefund && (
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'cancelRefund' })}
                    >
                      Hủy và hoàn tiền
                    </button>
                  )}
                  {order.actions.markDelivered && order.shipment?.isMock !== false && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'markDelivered' })}
                    >
                      {titleOf({ kind: 'markDelivered' }, order)}
                    </button>
                  )}
                  {order.actions.cancelWithCarrier && (
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'cancelWithCarrier' })}
                    >
                      Huỷ đơn (huỷ vận đơn GHN)
                    </button>
                  )}
                  {canSwitchGhn(order, 'storing') && (
                    <button
                      type="button"
                      className={styles.primaryButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'redeliverShipment' })}
                    >
                      Yêu cầu GHN giao lại
                    </button>
                  )}
                  {canSwitchGhn(order, 'return') && (
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={action.isPending || needsRecheck}
                      onClick={() => open({ kind: 'returnShipment' })}
                    >
                      Yêu cầu GHN hoàn về shop
                    </button>
                  )}
                  {order.actions.deliveryFailed &&
                    (order.shipment?.isMock !== false || isCancelledGhnBeforePickup(order)) && (
                      <button
                        type="button"
                        className={styles.dangerButton}
                        disabled={action.isPending || needsRecheck}
                        onClick={() => open({ kind: 'deliveryFailed' })}
                      >
                        Giao thất bại
                      </button>
                    )}
                  {canRefund &&
                    order.ledgers.map((ledger) => (
                      <span key={ledger.paymentId} className={styles.actions}>
                        {ledger.refundableAmount && (
                          <button
                            type="button"
                            className={styles.dangerButton}
                            disabled={action.isPending || needsRecheck}
                            onClick={() => open({ kind: 'refund', ledger })}
                          >
                            Hoàn tiền {gatewayLabel(ledger.gateway)}
                          </button>
                        )}
                        {ledger.pendingRefund?.resolvable && ledger.pendingRefund.checkable && (
                          <button
                            type="button"
                            className={styles.secondary}
                            disabled={action.isPending || needsRecheck}
                            onClick={() => open({ kind: 'check', ledger })}
                          >
                            Kiểm tra trên cổng
                          </button>
                        )}
                        {ledger.pendingRefund?.resolvable && (
                          <button
                            type="button"
                            className={styles.secondary}
                            disabled={action.isPending || needsRecheck}
                            onClick={() => open({ kind: 'resolve', ledger })}
                          >
                            Chốt lệnh hoàn
                          </button>
                        )}
                      </span>
                    ))}
                </div>
                {!hasAction(order, canRefund) && (
                  <p className={styles.muted}>Không có thao tác nào cho trạng thái hiện tại.</p>
                )}
              </section>
            </div>
          </div>

          {dialog && (
            <ConfirmDialog
              open
              tone={TONE[dialog.kind]}
              title={titleOf(dialog, order)}
              subject={`Đơn ${order.orderCode} · ${formatPrice(order.totalAmount)}`}
              impacts={impacts(dialog, order)}
              confirmLabel={titleOf(dialog, order)}
              pendingLabel="Đang xử lý…"
              pending={action.isPending}
              onClose={() => setDialog(null)}
              onConfirm={() => {
                if (needsText || needsRecheck || submitting.current) return;
                submitting.current = true;
                action.mutate({
                  current: dialog,
                  epoch: getSessionEpoch(),
                  access: adminAccessGeneration(client, actorId),
                });
              }}
            >
              {dialog.kind === 'refund' && (
                <label className={styles.field}>
                  <span>Số tiền hoàn (tối đa {formatPrice(dialog.ledger.refundableAmount!)})</span>
                  <input
                    inputMode="decimal"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </label>
              )}
              {dialog.kind === 'refund' && dialog.ledger.refundMode === 'MANUAL' && (
                <label className={styles.field}>
                  Ảnh biên lai
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              )}
              {dialog.kind === 'refund' && dialog.ledger.refundMode === 'MANUAL' && (
                <label className={styles.field}>
                  <span>Mã giao dịch chuyển khoản cho khách (bắt buộc)</span>
                  <input
                    value={reference}
                    maxLength={64}
                    placeholder="VD FT26112001"
                    onChange={(event) => setReference(event.target.value)}
                  />
                </label>
              )}
              {dialog.kind === 'resolve' && (
                <fieldset className={styles.choices}>
                  <legend>Kết quả trên cổng</legend>
                  <label>
                    <input
                      type="radio"
                      name="outcome"
                      checked={outcome === 'FAILED'}
                      onChange={() => setOutcome('FAILED')}
                    />{' '}
                    Cổng chưa hoàn (đóng lệnh, được hoàn lại)
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="outcome"
                      checked={outcome === 'SUCCEEDED'}
                      onChange={() => setOutcome('SUCCEEDED')}
                    />{' '}
                    Cổng đã hoàn (ghi sổ hoàn)
                  </label>
                </fieldset>
              )}
              {(dialog.kind === 'refund' ||
                dialog.kind === 'resolve' ||
                dialog.kind === 'cancelRefund' ||
                dialog.kind === 'cancelWithCarrier' ||
                dialog.kind === 'deliveryFailed') && (
                <label className={styles.field}>
                  <span>
                    {dialog.kind === 'refund'
                      ? 'Lý do (không bắt buộc)'
                      : dialog.kind === 'resolve'
                        ? 'Ghi chú đối chiếu (bắt buộc)'
                        : dialog.kind === 'cancelRefund' || dialog.kind === 'cancelWithCarrier'
                          ? 'Lý do hủy (bắt buộc)'
                          : 'Lý do giao thất bại (bắt buộc)'}
                  </span>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                  />
                </label>
              )}
              {needsText && <p className={styles.muted}>Nhập nội dung trước khi xác nhận.</p>}
              {action.error && (
                <p className={styles.notice} data-tone="error" role="alert">
                  {adminOrderErrorText(action.error, 'mutation')}
                  {action.error instanceof ApiError && action.error.body.code === 'RETURN_OPEN' && (
                    <>
                      {' '}
                      <Link to="/admin/returns">Mở trang Trả hàng</Link>
                    </>
                  )}
                </p>
              )}
              {action.error && <ErrorDetail error={action.error} />}
            </ConfirmDialog>
          )}
        </>
      )}
    </div>
  );
}

const isPendingGhnIntent = (order: AdminOrder) =>
  Boolean(
    order.shipment &&
    order.shipment.isMock === false &&
    !order.shipment.trackingNumber &&
    (order.shipment.carrierStatus === 'creating' ||
      order.shipment.carrierStatus?.startsWith('creating:') ||
      order.shipment.carrierStatus?.startsWith('creating#') ||
      order.shipment.carrierStatus === 'create_uncertain' ||
      order.shipment.carrierStatus?.startsWith('create_uncertain:')),
  );

const isCancelledGhnBeforePickup = (order: AdminOrder) =>
  Boolean(
    order.shipment &&
    order.shipment.isMock === false &&
    order.shipment.status === 'FAILED' &&
    order.shipment.carrierStatus === 'cancel' &&
    order.status === 'PROCESSING',
  );

/** Lenh doi trang thai GHN (ADR-201); cung bang trang thai voi CARRIER_ACTION_RULES phia API. */
const GHN_SWITCH_FROM: Record<'storing' | 'return', string[]> = {
  storing: ['storing', 'waiting_to_return'],
  return: ['delivery_fail', 'storing', 'waiting_to_return'],
};

const canSwitchGhn = (order: AdminOrder, action: 'storing' | 'return') =>
  Boolean(
    order.shipment &&
    order.shipment.isMock === false &&
    order.shipment.trackingNumber &&
    ['PROCESSING', 'SHIPPED'].includes(order.status) &&
    GHN_SWITCH_FROM[action].includes(order.shipment.carrierStatus ?? ''),
  );

const GHN_CALLS: Dialog['kind'][] = [
  'createShipment',
  'syncShipment',
  'cancelWithCarrier',
  'redeliverShipment',
  'returnShipment',
];

function formatCarrierStatusLabel(carrierStatus: string): string {
  if (
    carrierStatus === 'creating' ||
    carrierStatus.startsWith('creating:') ||
    carrierStatus.startsWith('creating#')
  ) {
    return 'creating (đang khởi tạo trên GHN)';
  }
  if (carrierStatus === 'create_uncertain' || carrierStatus.startsWith('create_uncertain:')) {
    return 'create_uncertain (chờ đối soát GHN)';
  }
  return carrierStatus;
}

const hasAction = (order: AdminOrder, canRefund = true) =>
  order.actions.confirmCod ||
  order.actions.startProcessing ||
  (canRefund && order.actions.cancelRefund) ||
  order.actions.cancelWithCarrier ||
  canSwitchGhn(order, 'storing') ||
  canSwitchGhn(order, 'return') ||
  (order.actions.markDelivered && order.shipment?.isMock !== false) ||
  (order.actions.deliveryFailed &&
    (order.shipment?.isMock !== false || isCancelledGhnBeforePickup(order))) ||
  isPendingGhnIntent(order) ||
  isCancelledGhnBeforePickup(order) ||
  (['CONFIRMED', 'PROCESSING'].includes(order.status) && !order.shipment) ||
  Boolean(
    order.shipment &&
    !['DELIVERED', 'RETURNED'].includes(order.shipment.status) &&
    (order.shipment.isMock !== false || Boolean(order.shipment.trackingNumber)),
  ) ||
  (canRefund &&
    order.ledgers.some((ledger) => ledger.refundableAmount || ledger.pendingRefund?.resolvable));

/** Cung dang voi RefundDto.transferReference phia API. */
const TRANSFER_REFERENCE = /^[A-Za-z0-9._-]{4,64}$/u;
const TITLE: Record<Dialog['kind'], string> = {
  confirmCod: 'Xác nhận và giao COD',
  startProcessing: 'Bắt đầu xử lý',
  createShipment: 'Tạo vận đơn GHN (Sandbox)',
  createMockShipment: 'Tạo vận đơn mô phỏng (Dự phòng)',
  syncShipment: 'Đồng bộ trạng thái từ GHN Sandbox',
  shipmentInTransit: 'Cập nhật vận chuyển: Shipper lấy hàng (IN_TRANSIT)',
  shipmentDelivered: 'Cập nhật vận chuyển: Giao thành công (DELIVERED)',
  shipmentFailed: 'Cập nhật vận chuyển: Giao thất bại (FAILED)',
  shipmentReturned: 'Cập nhật vận chuyển: Hàng hoàn về kho (RETURNED)',
  cancelRefund: 'Hủy và hoàn tiền',
  cancelWithCarrier: 'Huỷ đơn (huỷ vận đơn GHN)',
  redeliverShipment: 'Yêu cầu GHN giao lại',
  returnShipment: 'Yêu cầu GHN hoàn về shop',
  markDelivered: 'Đánh dấu đã giao',
  deliveryFailed: 'Ghi giao thất bại',
  refund: 'Hoàn tiền',
  resolve: 'Chốt lệnh hoàn',
  check: 'Kiểm tra trên cổng',
};
const TONE: Record<Dialog['kind'], 'danger' | 'primary'> = {
  confirmCod: 'primary',
  startProcessing: 'primary',
  createShipment: 'primary',
  createMockShipment: 'primary',
  syncShipment: 'primary',
  shipmentInTransit: 'primary',
  shipmentDelivered: 'primary',
  shipmentFailed: 'danger',
  shipmentReturned: 'primary',
  cancelRefund: 'danger',
  cancelWithCarrier: 'danger',
  redeliverShipment: 'primary',
  returnShipment: 'danger',
  markDelivered: 'primary',
  deliveryFailed: 'danger',
  refund: 'danger',
  resolve: 'primary',
  check: 'primary',
};
const DONE: Record<Dialog['kind'], string> = {
  confirmCod: 'Đã xác nhận đơn COD và chốt kho.',
  startProcessing: 'Đơn chuyển sang đang xử lý.',
  createShipment: 'Đã tạo vận đơn GHN (Mô phỏng Sandbox).',
  createMockShipment: 'Đã tạo vận đơn mô phỏng dự phòng (GHN-SBX).',
  syncShipment: 'Đã đồng bộ trạng thái vận đơn từ GHN Sandbox.',
  shipmentInTransit: 'Hãng đã lấy hàng, đơn chuyển sang Đang giao.',
  shipmentDelivered: 'Giao hàng thành công, đơn chuyển sang Đã giao.',
  shipmentFailed: 'Đã ghi vận đơn giao thất bại. Chờ hàng hoàn về kho để trả kho và hủy đơn COD.',
  shipmentReturned:
    'Đã ghi nhận hàng hoàn về kho: đã trả kho và hủy đơn. Đơn trả trước nằm ở hàng đợi hoàn tiền.',
  cancelWithCarrier: 'GHN đã huỷ vận đơn; đơn đã hủy, hàng về kho.',
  redeliverShipment: 'GHN đã nhận yêu cầu giao lại. Trạng thái mới cập nhật qua đồng bộ.',
  returnShipment: 'GHN đã nhận yêu cầu hoàn hàng. Khi hàng về shop, đơn tự trả kho và hủy.',
  cancelRefund: 'Đã hủy đơn, hàng về kho. Kiểm tra kết quả hoàn bên dưới.',
  markDelivered: 'Đã ghi nhận giao hàng.',
  deliveryFailed: 'Đã ghi giao thất bại, hàng trả về kho.',
  refund: 'Cổng đã xác nhận hoàn tiền.',
  resolve: 'Đã chốt lệnh hoàn.',
  check: 'Cổng xác nhận đã hoàn; đã ghi sổ hoàn.',
};

/** Nut tren trang va nut trong hop cung mot nhan: COD chua thu thi "da giao" cung la "da thu tien". */
function titleOf(dialog: Pick<Dialog, 'kind'>, order: AdminOrder): string {
  if (dialog.kind === 'markDelivered')
    return order.actions.deliveryFailed ? 'Đã giao, đã thu tiền' : 'Đã giao';
  return TITLE[dialog.kind];
}

function impacts(dialog: Dialog, order: AdminOrder): string[] {
  switch (dialog.kind) {
    case 'confirmCod':
      return [
        'Đã gọi khách xác nhận đơn.',
        'Kho bị trừ, đơn không còn tự hủy sau 3 ngày; khách không tự hủy được nữa.',
      ];
    case 'createShipment':
      return [
        'Ưu tiên tạo vận đơn trên GHN Sandbox nếu đã cấu hình token/ShopID; tự động dự phòng mô phỏng GHN-SBX-... khi GHN lỗi.',
        'Đơn chuyển sang Đang xử lý nếu đang ở Đã thanh toán.',
      ];
    case 'createMockShipment':
      return [
        'Tạo trực tiếp vận đơn mô phỏng nội bộ (GHN-SBX-...) không gọi cổng GHN.',
        'Dùng để kiểm thử nhanh hoặc dự phòng khi mất kết nối GHN.',
      ];
    case 'syncShipment':
      return [
        'Truy vấn trực tiếp trạng thái mới nhất của mã vận đơn từ GHN Sandbox.',
        'Đồng bộ trạng thái đơn hàng và gửi thông báo khách hàng nếu có thay đổi.',
      ];
    case 'shipmentInTransit':
      return [
        'Cập nhật trạng thái vận đơn khi shipper đã lấy hàng từ kho.',
        'Đơn chuyển sang trạng thái Đang giao.',
      ];
    case 'shipmentDelivered':
      return [
        'Cập nhật trạng thái vận đơn sang giao hàng thành công.',
        'Đơn chuyển sang Đã giao và xác nhận thanh toán COD (nếu có).',
      ];
    case 'shipmentFailed':
      return [
        'Ghi nhận vận đơn giao thất bại. Hàng còn trên đường hoàn nên chưa cộng kho, chưa hủy đơn.',
        'Khi hãng báo hàng đã về kho, bấm "Mô phỏng: Hàng hoàn về kho" để xử lý tiếp.',
      ];
    case 'shipmentReturned':
      return [
        'Hàng về tới kho: cộng lại tồn kho một lần.',
        'Đơn COD chuyển Đã hủy và ghi giao thất bại. Đơn trả trước chuyển Đã hủy và vào hàng đợi hoàn tiền.',
      ];
    case 'cancelWithCarrier':
      return [
        'Gọi GHN huỷ vận đơn trước khi shipper lấy hàng; GHN từ chối thì đơn giữ nguyên.',
        'Hàng được cộng lại vào kho, đơn hủy. COD chưa thu không tính giao thất bại; đơn trả trước vào hàng đợi hoàn tiền.',
      ];
    case 'redeliverShipment':
      return [
        'Yêu cầu GHN giao lại cho khách vận đơn đang lưu kho hoặc chờ hoàn.',
        'Đơn và kho không đổi tới khi GHN báo trạng thái mới.',
      ];
    case 'returnShipment':
      return [
        'Yêu cầu GHN hoàn hàng về shop; không hoàn tác được.',
        'Khi GHN báo đã hoàn (returned): cộng kho, hủy đơn; đơn trả trước vào hàng đợi hoàn tiền.',
      ];
    case 'startProcessing':
      return ['Khách không còn tự hủy và nhận hoàn tiền tự động được nữa.'];
    case 'cancelRefund':
      return [
        'Hàng được cộng lại vào kho, đơn hủy.',
        `Hoàn toàn bộ ${formatPrice(order.totalAmount)} qua cổng; không hoàn tác được. Cổng không xác nhận thì lệnh chờ chốt ở tab Cần xử lý.`,
      ];
    case 'markDelivered':
      return order.actions.deliveryFailed
        ? [`Ghi nhận đã thu ${formatPrice(order.totalAmount)} tiền mặt.`, 'Đơn chuyển Đã giao.']
        : ['Đơn chuyển Đã giao.'];
    case 'deliveryFailed':
      return [
        'Hàng được cộng lại vào kho.',
        'Đơn hủy và tính một lần giao thất bại cho tài khoản (đủ 2 lần thì khách mất quyền COD).',
      ];
    case 'refund':
      if (dialog.ledger.refundMode === 'MANUAL')
        return [
          `Cổng ${gatewayLabel(dialog.ledger.gateway)} không hoàn tự động trên môi trường này: chuyển khoản cho khách trước, rồi nhập mã giao dịch.`,
          'Chỉ ghi sổ hoàn, không gọi cổng; mỗi mã chỉ dùng một lần, không hoàn tác được.',
        ];
      return [
        `Gọi cổng ${gatewayLabel(dialog.ledger.gateway)} hoàn tiền; không hoàn tác được.`,
        'Không tự trả kho — hàng đã giao trả lại nhập kho qua luồng trả hàng và hoàn tiền.',
      ];
    case 'resolve':
      return [
        'Chỉ chốt sau khi đã đối chiếu trên trang quản trị của cổng.',
        'Chốt sai có thể làm hoàn trùng hoặc ghi thiếu sổ hoàn.',
      ];
    case 'check':
      return [
        `Hỏi ${gatewayLabel(dialog.ledger.gateway)} kết quả lệnh hoàn; không gửi lệnh hoàn mới.`,
        'Cổng xác nhận đã hoàn thì ghi sổ hoàn ngay; chưa xác nhận thì lệnh vẫn chờ chốt tay.',
      ];
  }
}
