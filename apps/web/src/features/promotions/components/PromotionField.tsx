import { useState } from 'react';

import { formatPrice } from '@/core';

import type {
  CartVoucherOffer,
  EvaluatedPromotionItem,
  VoucherApplyResult,
  VoucherEligibility,
} from '../api/promotions.api.js';
import styles from './Promotion.module.css';
import { VoucherModal } from './VoucherModal.js';

interface PromotionFieldProps {
  offers: readonly CartVoucherOffer[];
  voucher?: VoucherApplyResult | null;
  promotion?: EvaluatedPromotionItem | null;
  pending: boolean;
  unavailable: boolean;
  manual: boolean;
  checkCode: (code: string, signal: AbortSignal) => Promise<VoucherEligibility | null>;
  onChoose: (voucher: VoucherApplyResult) => void;
  onReset: () => void;
}

export function PromotionField({
  offers,
  voucher,
  promotion,
  pending,
  unavailable,
  manual,
  checkCode,
  onChoose,
  onReset,
}: PromotionFieldProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const appliedName = voucher?.code ?? promotion?.name;

  return (
    <div className={styles.promotionControl}>
      <div className={styles.promotionLabel}>
        <span>Khuyến mãi</span>
        <button
          type="button"
          className={styles.chooseVoucherBtn}
          onClick={() => setModalOpen(true)}
          aria-label={appliedName ? 'Đổi mã ưu đãi' : 'Chọn hoặc nhập mã ưu đãi'}
        >
          {appliedName ? 'Đổi mã' : 'Chọn mã ưu đãi'}
        </button>
      </div>

      <div className={styles.inputWrap}>
        <input
          className={styles.promotionInput}
          aria-label="Khuyến mãi"
          value={appliedName ?? ''}
          readOnly
          // Khong khoa o khi chua co ma: khach bam vao o truoc tien, o bi khoa thi khong mo duoc bang chon.
          placeholder="Chọn hoặc nhập mã"
          onClick={() => setModalOpen(true)}
        />
        {manual && (
          <button type="button" className={styles.clearBtn} onClick={onReset}>
            Tự chọn ưu đãi tốt nhất
          </button>
        )}
      </div>

      {voucher && (
        <p className={styles.voucherRequirement}>
          Đã áp mã {voucher.code}, tiết kiệm {formatPrice(voucher.discountAmount)}
        </p>
      )}
      {promotion && (
        <p className={styles.voucherRequirement}>
          Đã áp dụng {promotion.name}, tiết kiệm {formatPrice(promotion.discountAmount)}
        </p>
      )}

      <VoucherModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        offers={offers}
        pending={pending}
        unavailable={unavailable}
        checkCode={checkCode}
        currentAppliedCode={voucher?.code}
        onSelectVoucher={onChoose}
      />
    </div>
  );
}
