import type { CSSProperties } from 'react';

import { formatPrice } from '@/core';
import { useWelcomeOffer, welcomeOfferAmount } from '@/features/promotions';
import { usePublicShopSettings } from '@/features/settings';

import styles from './MemberBenefits.module.css';

export interface MemberBenefitLine {
  key: 'ship' | 'welcome' | 'profile';
  text: string;
}

/**
 * Ba quyen loi thanh vien (ADR-238), so lay tu cai dat va ma chao mung dang chay. `first`: trang dang
 * nhap, dang ky, thanh toan khach (don dau tien bang tai khoan). `next`: trang cam on sau khi khach da
 * dat (don ke tiep). Khong co ma dang chay thi bo dong ma, khong hua so tien may chu khong xac nhan.
 */
export function useMemberBenefitLines(context: 'first' | 'next'): MemberBenefitLine[] {
  const settings = usePublicShopSettings();
  const offer = useWelcomeOffer();
  const member = Number(settings.memberFreeShipThreshold);
  const guest = Number(settings.freeShipThreshold);
  const ship =
    Number.isFinite(member) && member <= 0
      ? 'Thành viên được miễn phí giao mọi đơn'
      : Number.isFinite(guest) && member < guest
        ? `Freeship từ ${formatPrice(settings.memberFreeShipThreshold)} (khách vãng lai: ${formatPrice(settings.freeShipThreshold)})`
        : `Freeship từ ${formatPrice(settings.memberFreeShipThreshold)}`;
  const lines: MemberBenefitLine[] = [{ key: 'ship', text: ship }];
  if (offer) {
    const min = Number(offer.minOrderAmount ?? 0);
    const condition = min > 0 ? ` từ ${formatPrice(offer.minOrderAmount!)}` : '';
    lines.push({
      key: 'welcome',
      text:
        context === 'next'
          ? `Mã ${welcomeOfferAmount(offer)} cho đơn kế tiếp${condition}`
          : `Mã ${welcomeOfferAmount(offer)} cho đơn đầu tiên bằng tài khoản${condition}`,
    });
  }
  lines.push({ key: 'profile', text: 'Lưu địa chỉ và số đo, lần sau gợi ý cỡ ngay' });
  return lines;
}

/**
 * Khoi quyen loi nen sang. `animate`: ba dong truot vao lan luot MOT lan (tong duoi 1 giay, khong
 * lap, tat khi prefers-reduced-motion), theo NN/g va WCAG 2.2 SC 2.2.2: khong xoay vong.
 */
export function MemberBenefits({
  context,
  title,
  animate = false,
  className,
}: {
  context: 'first' | 'next';
  title?: string;
  animate?: boolean;
  className?: string;
}) {
  const lines = useMemberBenefitLines(context);
  return (
    <section
      className={[styles.benefits, animate ? styles.animate : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
      aria-label="Quyền lợi thành viên"
      data-testid="member-benefits"
    >
      {title && <p className={styles.title}>{title}</p>}
      <ul className={styles.list}>
        {lines.map((line, index) => (
          <li key={line.key} className={styles.item} style={{ '--i': index } as CSSProperties}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
              <path
                d="M20 6 9 17l-5-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{line.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
