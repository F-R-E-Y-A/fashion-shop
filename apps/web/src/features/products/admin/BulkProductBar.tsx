import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ApiError, classifyRequestError } from '@/core';
import { useAdminForbidden, useAuth } from '@/features/account';
import { ConfirmDialog } from '@/ui';

import {
  adminCatalogKeys,
  type BulkUpdateProductsPayload,
  type BulkUpdateProductsResult,
} from './admin-catalog.api.js';
import styles from './AdminCatalog.module.css';

export function BulkProductBar({
  selectedIds,
  onClear,
}: {
  selectedIds: string[];
  onClear: () => void;
}) {
  const { user, authenticatedRequest: request, getSessionEpoch } = useAuth();
  const queryClient = useQueryClient();
  const { markForbidden } = useAdminForbidden(user?.id ?? '', getSessionEpoch);

  const [statusChoice, setStatusChoice] = useState<'none' | 'active' | 'inactive'>('none');
  const [priceMode, setPriceMode] = useState<'none' | 'PERCENT' | 'FIXED'>('none');
  const [priceTarget, setPriceTarget] = useState<'LIST_PRICE' | 'SALE_PRICE'>('LIST_PRICE');
  const [priceValue, setPriceValue] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'ok' | 'error';
    text: string;
    errors?: Array<{ productId: string; reason: string }>;
  } | null>(null);

  const buildPayload = (): BulkUpdateProductsPayload | { error: string } => {
    const payload: BulkUpdateProductsPayload = { productIds: selectedIds };
    if (statusChoice === 'active') payload.isActive = true;
    if (statusChoice === 'inactive') payload.isActive = false;

    if (priceMode !== 'none') {
      const numeric = Number(priceValue);
      if (!Number.isFinite(numeric) || numeric === 0) {
        return { error: 'Vui lòng nhập mức điều chỉnh giá khác 0.' };
      }
      if (priceMode === 'PERCENT' && (numeric < -90 || numeric > 500)) {
        return { error: 'Phần trăm điều chỉnh phải nằm trong khoảng -90% đến 500%.' };
      }
      payload.priceAdjustment = { mode: priceMode, value: numeric, target: priceTarget };
    }

    if (payload.isActive === undefined && !payload.priceAdjustment) {
      return { error: 'Hãy chọn ít nhất một thay đổi (trạng thái hoặc điều chỉnh giá).' };
    }
    return payload;
  };

  const mutation = useMutation({
    mutationFn: (payload: BulkUpdateProductsPayload) =>
      request<BulkUpdateProductsResult>('/admin/products/bulk', {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (res) => {
      setConfirmOpen(false);
      void queryClient.invalidateQueries({ queryKey: adminCatalogKeys.all(user?.id ?? '') });
      setFeedback({
        tone: res.errors.length > 0 && res.updatedCount === 0 ? 'error' : 'ok',
        text: `Đã cập nhật ${res.updatedCount} sản phẩm (${res.variantsUpdated} biến thể đổi giá)${res.errors.length > 0 ? `, bỏ qua ${res.errors.length} sản phẩm lỗi` : ''}.`,
        errors: res.errors.length > 0 ? res.errors : undefined,
      });
      if (res.updatedCount > 0) {
        onClear();
      }
    },
    onError: (err) => {
      setConfirmOpen(false);
      if (classifyRequestError(err, 'mutation') === 'forbidden') {
        markForbidden();
        return;
      }
      const message =
        err instanceof ApiError && err.message
          ? err.message
          : 'Không thể cập nhật hàng loạt sản phẩm.';
      setFeedback({ tone: 'error', text: message });
    },
  });

  const onApplyClick = () => {
    const built = buildPayload();
    if ('error' in built) {
      setFeedback({ tone: 'error', text: built.error });
      return;
    }
    setFeedback(null);
    setConfirmOpen(true);
  };

  const onConfirm = () => {
    const built = buildPayload();
    if ('error' in built) {
      setConfirmOpen(false);
      setFeedback({ tone: 'error', text: built.error });
      return;
    }
    mutation.mutate(built);
  };

  if (selectedIds.length === 0 && !feedback) return null;

  return (
    <section className={styles.bulkBar} aria-label="Cập nhật hàng loạt sản phẩm">
      {selectedIds.length > 0 && (
        <div className={styles.bulkRow}>
          <div className={styles.bulkMeta}>
            <strong>Đã chọn {selectedIds.length} sản phẩm</strong>
            <button type="button" className={styles.linkBtn} onClick={onClear}>
              Bỏ chọn
            </button>
          </div>
          <div className={styles.bulkFields}>
            <label className={styles.bulkField}>
              <span>Trạng thái</span>
              <select
                aria-label="Trạng thái hàng loạt"
                value={statusChoice}
                onChange={(e) => setStatusChoice(e.target.value as typeof statusChoice)}
              >
                <option value="none">Giữ nguyên</option>
                <option value="active">Mở bán</option>
                <option value="inactive">Ngừng bán</option>
              </select>
            </label>
            <label className={styles.bulkField}>
              <span>Điều chỉnh giá</span>
              <select
                aria-label="Kiểu điều chỉnh giá"
                value={priceMode}
                onChange={(e) => setPriceMode(e.target.value as typeof priceMode)}
              >
                <option value="none">Không đổi giá</option>
                <option value="PERCENT">Theo phần trăm (%)</option>
                <option value="FIXED">Theo số tiền (VND)</option>
              </select>
            </label>
            {priceMode !== 'none' && (
              <>
                <label className={styles.bulkField}>
                  <span>Áp dụng vào</span>
                  <select
                    aria-label="Loại giá áp dụng"
                    value={priceTarget}
                    onChange={(e) => setPriceTarget(e.target.value as typeof priceTarget)}
                  >
                    <option value="LIST_PRICE">Giá niêm yết</option>
                    <option value="SALE_PRICE">Giá khuyến mãi</option>
                  </select>
                </label>
                <label className={styles.bulkField}>
                  <span>{priceMode === 'PERCENT' ? 'Mức (%)' : 'Mức (VND)'}</span>
                  <input
                    type="number"
                    aria-label="Mức điều chỉnh giá"
                    value={priceValue}
                    onChange={(e) => setPriceValue(e.target.value)}
                    placeholder={priceMode === 'PERCENT' ? 'VD: -10 hoặc 15' : 'VD: -20000'}
                  />
                </label>
              </>
            )}
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={mutation.isPending}
              onClick={onApplyClick}
            >
              {mutation.isPending ? 'Đang áp dụng…' : 'Áp dụng hàng loạt'}
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={styles.bulkNotice}
          data-tone={feedback.tone}
        >
          <p>{feedback.text}</p>
          {feedback.errors && feedback.errors.length > 0 && (
            <ul className={styles.bulkErrorList}>
              {feedback.errors.map((e) => (
                <li key={e.productId}>
                  <code>{e.productId}</code>: {e.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Cập nhật ${selectedIds.length} sản phẩm đã chọn?`}
        subject={`${selectedIds.length} sản phẩm`}
        impacts={[
          'Thay đổi hàng loạt sẽ được áp dụng ngay cho các sản phẩm hợp lệ.',
          'Mọi thay đổi giá và trạng thái đều được ghi vào nhật ký hệ thống.',
        ]}
        confirmLabel="Xác nhận cập nhật"
        pendingLabel="Đang áp dụng…"
        tone="primary"
        pending={mutation.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={onConfirm}
      />
    </section>
  );
}
