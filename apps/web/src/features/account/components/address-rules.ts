import { ApiError } from '@/core';

/** O cua form dia chi co the mang loi rieng. */
export type AddressField = 'recipientName' | 'phone' | 'area' | 'detailAddress' | 'postalCode';

/**
 * Cung luat voi API (users/dto/contact-fields.ts, ADR-239): so nguoi nhan la di dong 10 so, dau 03, 05,
 * 07, 08, 09 theo dot chuyen ma mang 2018; dia chi chi tiet tu 5 ky tu va co chu.
 */
export const MOBILE_PHONE_PATTERN = /^0[35789]\d{8}$/;
export const DETAIL_ADDRESS_MIN = 5;
const HAS_LETTER = /\p{L}/u;
const CONTROL_CHARACTER = /[\p{Cc}]/u;

export const ADDRESS_RULE_TEXT = {
  recipientName: 'Tên người nhận phải có 1–100 ký tự và không chứa ký tự điều khiển.',
  phone: 'Nhập số di động 10 số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.',
  area: 'Chọn tỉnh / thành phố và xã / phường giao hàng.',
  commune: 'Chọn xã / phường giao hàng.',
  detailAddress: 'Ghi rõ số nhà, tên đường hoặc thôn, ấp (5–255 ký tự).',
  postalCode: 'Mã bưu chính tối đa 10 ký tự: chữ, số, dấu cách hoặc dấu gạch ngang.',
} as const satisfies Record<AddressField | 'commune', string>;

export function recipientNameError(name: string): string | null {
  return !name || name.length > 100 || CONTROL_CHARACTER.test(name)
    ? ADDRESS_RULE_TEXT.recipientName
    : null;
}

export function phoneError(phone: string): string | null {
  return MOBILE_PHONE_PATTERN.test(phone) ? null : ADDRESS_RULE_TEXT.phone;
}

export function detailAddressError(detail: string): string | null {
  return detail.length < DETAIL_ADDRESS_MIN ||
    detail.length > 255 ||
    CONTROL_CHARACTER.test(detail) ||
    !HAS_LETTER.test(detail)
    ? ADDRESS_RULE_TEXT.detailAddress
    : null;
}

const REJECTION_FIELD: Readonly<Record<string, AddressField>> = {
  ADDRESS_PHONE_REJECTED: 'phone',
  ADDRESS_AREA_REJECTED: 'area',
  ADDRESS_DETAIL_REJECTED: 'detailAddress',
};

/** Don vi van chuyen tu choi o nao (API tra ma ADDRESS_*_REJECTED); null khi khong phai loi do. */
export function addressRejectionField(error: unknown): AddressField | null {
  return error instanceof ApiError ? (REJECTION_FIELD[error.body.code] ?? null) : null;
}
