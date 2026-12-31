import { apiRequest, type ApiRequestOptions } from '@/core';
import type { AddressDraft } from '@/features/account';

import type { OrderView } from './types.js';

/**
 * Ma truy cap don cua khach vang lai (ADR-236). Chi giu trong sessionStorage cua tab: dong tab la mat,
 * muon xem lai thi tra cuu bang ma don + email + OTP. Khong dua ma vao URL nao (ke ca URL gui cong
 * thanh toan) de ma khong lot vao Referer, lich su trinh duyet hay nhat ky may chu.
 */
const PREFIX = 'freya:guest-order:';
const LAST = `${PREFIX}last`;
export const ORDER_TOKEN_HEADER = 'x-order-token';
/**
 * Pham vi khoa idempotency va cache cua khach (thay cho userId cua thanh vien): theo gio khach, de
 * hai gio khac nhau tren cung trinh duyet khong dung chung khoa.
 */
export function guestScope(): string {
  return `guest:${readGuestToken()}`;
}

/** Ma gio khach; rong khi chua co gio hay trinh duyet chan storage (coi nhu chua co gio khach). */
export function readGuestToken(): string {
  try {
    return localStorage.getItem('guestToken') ?? '';
  } catch {
    return '';
  }
}

interface Saved {
  orderId: string;
  token: string;
  /** Ma tu tra cuu OTP het han; ma luc dat khong co han (null). */
  expiresAt: string | null;
  /** Email dat don, de dien san form luu don o trang cam on (ADR-238); chi trong sessionStorage. */
  email?: string;
}

function read(key: string): Saved | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    if (saved.expiresAt && Date.parse(saved.expiresAt) <= Date.now()) {
      sessionStorage.removeItem(key);
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function rememberGuestOrder(
  orderId: string,
  token: string,
  expiresAt: string | null = null,
  email?: string,
) {
  const saved = JSON.stringify({ orderId, token, expiresAt, email } satisfies Saved);
  // Khong nem: ham nay chay ngay sau khi don da tao. Storage day (QuotaExceededError) hay bi chan ma
  // nem o day thi khach khong duoc dua sang trang don hay cong thanh toan. Mat ma thi khach van mo
  // lai don bang tra cuu ma don + email + OTP.
  try {
    sessionStorage.setItem(`${PREFIX}${orderId}`, saved);
    // Trang quay ve tu cong chi co ma thanh toan; dung don vua dat gan nhat de mo.
    sessionStorage.setItem(LAST, saved);
  } catch {
    // bo qua
  }
}

export function guestOrderToken(orderId: string): string | null {
  return read(`${PREFIX}${orderId}`)?.token ?? null;
}

export function lastGuestOrder(): Saved | null {
  return read(LAST);
}

export function guestOrderEmail(orderId: string): string {
  return read(`${PREFIX}${orderId}`)?.email ?? '';
}

/** "De sau" o trang cam on: an khoi luu don cua don nay trong the hien tai. */
export function dismissGuestSave(orderId: string) {
  try {
    sessionStorage.setItem(`${PREFIX}dismissed:${orderId}`, '1');
  } catch {
    // storage day hay bi chan: chi an trong lan mo trang nay
  }
}

export function guestSaveDismissed(orderId: string): boolean {
  try {
    return sessionStorage.getItem(`${PREFIX}dismissed:${orderId}`) === '1';
  } catch {
    return false;
  }
}

/** Goi API don khach kem header ma truy cap; cung chu ky voi authenticatedRequest. */
export function guestOrderRequest(token: string) {
  return <T>(path: string, options: Omit<ApiRequestOptions, 'accessToken'> = {}) =>
    apiRequest<T>(path, {
      ...options,
      headers: { ...options.headers, [ORDER_TOKEN_HEADER]: token },
    });
}

/**
 * Email va dia chi cua don vua huy de "Đổi cách thanh toán", de trang thanh toan khach dien san. Chi di
 * trong state cua router: khong them noi luu thong tin ca nhan nao ngoai ma truy cap don o tren.
 */
export interface GuestPrefill {
  email: string;
  address: AddressDraft;
}

export function guestPrefill(order: OrderView): GuestPrefill | undefined {
  const { recipientName, phone, detailAddress, administrativeAreaId, postalCode } = order.address;
  if (!administrativeAreaId) return undefined;
  return {
    email: guestOrderEmail(order.id),
    // Ban chup dia chi cua don khong giu ma tinh; chi can khi khach bam "Sửa".
    address: {
      recipientName,
      phone,
      detailAddress,
      administrativeAreaId,
      provinceId: '',
      ...(postalCode ? { postalCode } : {}),
    },
  };
}
