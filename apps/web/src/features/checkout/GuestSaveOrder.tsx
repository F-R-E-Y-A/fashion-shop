import { useEffect, useState } from 'react';

import { formatPrice } from '@/core';
import { MemberBenefits, SaveOrderSignup } from '@/features/account';
import { useWelcomeOffer, welcomeOfferAmount } from '@/features/promotions';
import { usePublicShopSettings } from '@/features/settings';

import styles from './Checkout.module.css';
import { dismissGuestSave, guestOrderEmail, guestSaveDismissed } from './guest-orders.js';
import type { OrderView } from './types.js';

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Dem so tien len MOT lan (~0,6 giay); tat khi nguoi dung chon giam chuyen dong. */
function useCountUp(target: number, durationMs = 600): number {
  const still = reducedMotion() || typeof requestAnimationFrame !== 'function';
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      setValue(
        progress < 1 ? Math.round((target * (1 - (1 - progress) ** 3)) / 1000) * 1000 : target,
      );
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [still, target, durationMs]);
  return still ? target : value;
}

/**
 * Tieu de chon theo CHINH don vua dat (ADR-238 quyen loi 2): don co phi giao va tien hang sau giam
 * da toi nguong thanh vien thi noi so phi le ra duoc mien; con lai moi ma chao mung cho don sau.
 * Chi noi cau dung voi don do; khong co ma dang chay thi khong hua ma.
 */
export function saveOrderHeadline(
  order: Pick<OrderView, 'subtotalAmount' | 'discountAmount' | 'shippingFeeAmount'>,
  memberThreshold: string,
  offerAmount: string | null,
): { kind: 'shipping'; amount: number } | { kind: 'welcome'; amount: string } | null {
  const fee = Number(order.shippingFeeAmount);
  const goods = Number(order.subtotalAmount) - Number(order.discountAmount);
  const threshold = Number(memberThreshold);
  if (fee > 0 && Number.isFinite(threshold) && goods >= threshold)
    return { kind: 'shipping', amount: fee };
  return offerAmount ? { kind: 'welcome', amount: offerAmount } : null;
}

export function GuestSaveOrder({ order }: { order: OrderView }) {
  const settings = usePublicShopSettings();
  const offer = useWelcomeOffer();
  const offerAmount = offer ? welcomeOfferAmount(offer) : null;
  const headline = saveOrderHeadline(order, settings.memberFreeShipThreshold, offerAmount);
  const counted = useCountUp(headline?.kind === 'shipping' ? headline.amount : 0);
  const [dismissed, setDismissed] = useState(() => guestSaveDismissed(order.id));

  if (dismissed) return null;
  return (
    <section
      className={styles.saveOrder}
      aria-labelledby="save-order-title"
      data-testid="guest-save-order"
    >
      <h2 id="save-order-title" className={styles.saveOrderTitle}>
        {headline?.kind === 'shipping' ? (
          <>
            Là thành viên, đơn này đã được miễn{' '}
            <span className={styles.saveOrderAmount}>{formatPrice(String(counted))}</span> phí giao
          </>
        ) : headline?.kind === 'welcome' ? (
          <>
            Tạo tài khoản, nhận ngay mã{' '}
            <span className={styles.saveOrderAmount}>{headline.amount}</span> cho đơn sau
          </>
        ) : (
          'Lưu đơn vào tài khoản'
        )}
      </h2>
      <p className={styles.saveOrderLead}>
        Tạo tài khoản bằng email đặt đơn {order.orderCode}: xác minh email xong, đơn tự vào “Đơn
        hàng của tôi” để theo dõi, đánh giá và đổi trả.
      </p>
      <MemberBenefits context="next" animate />
      <SaveOrderSignup
        defaultEmail={guestOrderEmail(order.id)}
        from="/tai-khoan/don-hang"
        submitLabel={offerAmount ? `Lưu đơn và nhận ${offerAmount}` : 'Lưu đơn vào tài khoản'}
      />
      <button
        type="button"
        className={styles.saveOrderLater}
        onClick={() => {
          dismissGuestSave(order.id);
          setDismissed(true);
        }}
      >
        Để sau
      </button>
    </section>
  );
}
