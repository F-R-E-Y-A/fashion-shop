import { type FormEvent, useEffect, useRef, useState } from 'react';

import { formatPrice } from '@/core';

import type {
  CartVoucherOffer,
  VoucherApplyResult,
  VoucherEligibility,
} from '../api/promotions.api.js';
import styles from './Promotion.module.css';

interface VoucherModalProps {
  open: boolean;
  onClose: () => void;
  offers: readonly CartVoucherOffer[];
  pending: boolean;
  unavailable: boolean;
  checkCode: (code: string, signal: AbortSignal) => Promise<VoucherEligibility | null>;
  currentAppliedCode?: string;
  onSelectVoucher: (result: VoucherApplyResult) => void;
}

export function VoucherModal({
  open,
  onClose,
  offers,
  pending,
  unavailable,
  checkCode,
  currentAppliedCode,
  onSelectVoucher,
}: VoucherModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [inputCode, setInputCode] = useState('');
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else {
      if (dialog.open) dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    request.current?.abort();
    setApplying(false);
    setErrorMsg(null);
    setInputCode('');
    onClose();
  };

  const handleApplyCode = async (codeToApply: string) => {
    const code = codeToApply.trim().toUpperCase();
    if (!code) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setApplying(true);
    setErrorMsg(null);
    try {
      const result = await checkCode(code, controller.signal);
      if (controller.signal.aborted) return;
      if (result?.application) {
        onSelectVoucher(result.application);
        handleClose();
      } else {
        setErrorMsg(result?.message || 'Mã giảm giá không hợp lệ');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Không thể áp dụng mã giảm giá này';
      if (!controller.signal.aborted) setErrorMsg(message);
    } finally {
      if (request.current === controller) setApplying(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    handleApplyCode(inputCode);
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      aria-label="Chọn hoặc nhập mã giảm giá"
    >
      <div className={styles.dialogHeader}>
        <h2 className={styles.dialogTitle}>Mã giảm giá & Ưu đãi</h2>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={handleClose}
          aria-label="Đóng hộp thoại"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>

      <div className={styles.dialogBody}>
        <form className={styles.inputForm} onSubmit={handleSubmit}>
          <input
            type="text"
            className={styles.codeInput}
            placeholder="Nhập mã ưu đãi (vd: FREYA10)"
            value={inputCode}
            maxLength={30}
            onChange={(e) => setInputCode(e.target.value)}
            disabled={applying}
            aria-label="Nhập mã giảm giá"
          />
          <button
            type="submit"
            className={styles.applyInputBtn}
            disabled={applying || pending || unavailable || !inputCode.trim()}
            aria-label="Áp dụng mã vừa nhập"
          >
            {applying ? 'Đang kiểm tra…' : 'Áp dụng'}
          </button>
        </form>

        {errorMsg && (
          <p className={styles.errorMessage} role="alert">
            {errorMsg}
          </p>
        )}

        <div>
          <p className={styles.sectionTitle}>Mã ưu đãi dành cho bạn</p>

          {pending ? (
            <p className={styles.voucherRequirement} role="status">
              Đang tải danh sách mã…
            </p>
          ) : unavailable ? (
            <p className={styles.voucherRequirement} role="alert">
              Không tải được mã ưu đãi.
            </p>
          ) : offers.length === 0 ? (
            <p className={styles.voucherRequirement}>Hiện chưa có mã ưu đãi khả dụng.</p>
          ) : (
            <div className={styles.voucherList}>
              {offers.map(({ voucher: v, eligible, message, missingAmount, discountAmount }) => {
                const isApplied = currentAppliedCode === v.code;

                return (
                  <div
                    key={v.id}
                    className={`${styles.voucherCard} ${isApplied ? styles.active : ''} ${
                      !eligible ? styles.ineligible : ''
                    }`}
                  >
                    <div className={styles.voucherMeta}>
                      <div className={styles.voucherCodeRow}>
                        <span className={styles.voucherCode}>{v.code}</span>
                        <span className={styles.voucherTypeBadge}>
                          {v.discountType === 'PERCENTAGE'
                            ? `Giảm ${v.discountValue}%`
                            : `Giảm ${formatPrice(v.discountValue)}`}
                        </span>
                      </div>

                      <div className={styles.voucherDiscount}>
                        {v.discountType === 'PERCENTAGE' && v.maxDiscountAmount
                          ? `Giảm ${v.discountValue}% (tối đa ${formatPrice(v.maxDiscountAmount)})`
                          : v.discountType === 'PERCENTAGE'
                            ? `Giảm ${v.discountValue}% giá trị đơn`
                            : `Giảm trực tiếp ${formatPrice(v.discountValue)}`}
                      </div>

                      <div className={styles.voucherRequirement}>
                        {eligible ? `Tiết kiệm ${formatPrice(discountAmount)}` : message}
                        {missingAmount && (
                          <span> · Mua thêm {formatPrice(missingAmount)} để dùng</span>
                        )}
                        {v.endsAt && (
                          <span> · HSD {new Date(v.endsAt).toLocaleDateString('vi-VN')}</span>
                        )}
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        className={`${styles.voucherActionBtn} ${isApplied ? styles.selected : ''}`}
                        disabled={!eligible || applying}
                        onClick={() => handleApplyCode(v.code)}
                        aria-label={`Áp dụng mã ${v.code}`}
                      >
                        {isApplied ? 'Đang dùng' : 'Áp dụng'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
