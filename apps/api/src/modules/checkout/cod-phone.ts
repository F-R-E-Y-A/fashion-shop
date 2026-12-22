import { createHash } from 'node:crypto';

/**
 * SDT nhan hang dung de dem chong bom COD theo SDT (ADR-236 diem 5). So dia chi chi nhan dang
 * `0xxxxxxxxx` (`users/dto/contact-fields.ts`), nen ban chup dia chi cua don cung o dang do; ham nay
 * van doi `+84`/`84` ve `0` va bo dau cach, cham, gach de du lieu cu hay seed lech dang khong lot.
 * Rong hay sai dang thi tra `null`: bo nhanh dem theo SDT, vi don da an danh mang `phone: ''`
 * (`orders.service.ts` scrubOrderAddressSnapshot) va mot SDT rong se khop het cac don do.
 */
export function normalizeCodPhone(phone: string | null | undefined): string | null {
  const compact = (phone ?? '').replace(/[\s.()-]/g, '');
  const local = compact.startsWith('+84')
    ? `0${compact.slice(3)}`
    : /^84\d{9}$/.test(compact)
      ? `0${compact.slice(2)}`
      : compact;
  return /^0\d{9}$/.test(local) ? local : null;
}

/**
 * Khoa advisory cho mot SDT nhan hang khi tao don COD. Bam sha256 de SDT khong vao tham so SQL hay
 * log khoa, giong khoa gio (`cart-transaction.ts`). Bac khoa: sau gio va don, truoc voucher va kho
 * (docs/shared/lock-order.md).
 */
export function codPhoneLockKey(phone: string): string {
  return `cod-phone:${createHash('sha256').update(phone).digest('hex')}`;
}
