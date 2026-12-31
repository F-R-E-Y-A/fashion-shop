import { sessionQueryKeys } from '@/core';

export type GatewayCode = 'VNPAY' | 'MOMO' | 'MOMO_ATM' | 'COD';
export interface GatewayOption {
  code: GatewayCode;
  label: string;
  configured: boolean;
  /** COD bi tat cho don/khach nay (tran gia tri, tien su giao that bai) — ADR-038. */
  unavailableReason?: string;
  /** Cong dang o moi truong thu cua nha cung cap: hien the mau. */
  testMode?: boolean;
}
export interface AppliedDiscount {
  kind: 'VOUCHER' | 'PROMOTION';
  id: string;
  code?: string;
  name: string;
  amount: string;
}
export interface Quote {
  fingerprint: string;
  address: {
    id: string;
    recipientName: string;
    phone: string;
    detailAddress: string;
    commune: string;
    province: string;
    administrativeAreaId?: string;
    postalCode?: string | null;
  };
  items: {
    variantId: string;
    name: string;
    variantLabel: string;
    price: string;
    /** Gia khach thay lan cuoi khi khac gia hien tai (ADR-225). */
    previousPrice?: string;
    priceChange?: 'UP' | 'DOWN';
    quantity: number;
    imageUrl?: string | null;
    productSlug?: string;
    subtotal?: string;
  }[];
  subtotalAmount: string;
  discountAmount: string;
  /** Uu dai may chu da tinh lai (UC-07.2); null khi khong ap dung. */
  appliedDiscount: AppliedDiscount | null;
  shippingFeeAmount: string;
  shippingFeeSource?: 'GHN' | 'RATE_TABLE';
  estimatedDeliveryAt?: string | null;
  freeShippingThreshold?: number;
  totalAmount: string;
  paymentConfigured: boolean;
  gateways?: GatewayOption[];
  holdMinutes: number;
  /** Link cong het han som hon hold; phan con lai de cho IPN/query. */
  payMinutes?: number;
  pendingOrder?: { id: string; orderCode: string } | null;
}
/** Ma API khi don vi van chuyen tu choi mot o cua dia chi giao (ADR-239). */
export const ADDRESS_REJECTED: ReadonlySet<string> = new Set([
  'ADDRESS_PHONE_REJECTED',
  'ADDRESS_AREA_REJECTED',
  'ADDRESS_DETAIL_REJECTED',
]);
export const checkoutKeys = {
  all: sessionQueryKeys.scope('checkout'),
  /** `discount`: 'VOUCHER:<id>' hoac 'PROMOTION:<id>'; doi uu dai la query moi. */
  preview: (userId: string, addressId: string, discount = '') =>
    [...checkoutKeys.all, userId, addressId, discount] as const,
};
export const orderKeys = {
  all: sessionQueryKeys.scope('orders'),
  detail: (userId: string, id: string) => [...orderKeys.all, userId, id] as const,
  list: (userId: string) => [...orderKeys.all, userId, 'list'] as const,
};
export interface ShipmentView {
  id: string;
  carrierName: string | null;
  trackingNumber: string | null;
  status: 'PENDING' | 'IN_TRANSIT' | 'DELIVERED' | 'FAILED' | 'RETURNED';
  isMock?: boolean;
  /** Chi API admin tra ma hang; API khach luon null (ADR-122). */
  carrierStatus?: string | null;
  /** Khach: ghi chu da loc o may chu, hien nguyen van. */
  statusNote?: string | null;
  expectedDeliveryAt?: string | null;
  fallbackUsed?: boolean;
  fallbackReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderStatusEvent {
  status: string;
  at: string;
}

export interface OrderView {
  checkoutFingerprint: string | null;
  id: string;
  orderCode: string;
  status: string;
  paymentDueAt: string | null;
  createdAt: string;
  address: Quote['address'];
  subtotalAmount: string;
  discountAmount: string;
  shippingFeeAmount: string;
  shippingFeeSource?: 'GHN' | 'RATE_TABLE' | null;
  estimatedDeliveryAt?: string | null;
  totalAmount: string;
  items: {
    variantId: string;
    sku?: string | null;
    quantity: number;
    price: string;
    snapshot: { name: string; variantLabel: string; imageUrl: string | null; productSlug: string };
    /** false: san pham da ngung ban, trang san pham 404 nen khong gan link (ADR-121). */
    productAvailable?: boolean;
  }[];
  payments: {
    id: string;
    gateway?: string | null;
    reference: string | null;
    status: string;
    expiresAt?: string | null;
    checkoutUrl: string | null;
  }[];
  /** Tong da hoan; may chu luon gui, test cu co the bo qua. */
  refundedAmount?: string;
  refundPending?: boolean;
  /** Khach huy duoc luc nay; cancelRefunds: huy se hoan tien tu dong (ADR-038). */
  canCancel?: boolean;
  cancelRefunds?: boolean;
  /** Moc trang thai don, cu truoc moi sau (UC-07.3/AC7); test cu co the bo qua. */
  history?: OrderStatusEvent[];
  shipment?: ShipmentView | null;
}

export const orderStatuses: Record<string, string> = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  PENDING_CONFIRMATION: 'Chờ xử lý · thanh toán khi nhận hàng',
  CONFIRMED: 'Đã thanh toán · chờ shop xử lý',
  PROCESSING: 'Shop đang chuẩn bị và giao hàng',
  SHIPPED: 'Đang giao hàng',
  DELIVERED: 'Đã giao hàng',
  CANCELLED: 'Đã hủy / hết hạn',
  PAYMENT_REVIEW: 'Đã nhận tiền · cần shop đối soát',
  PARTIALLY_REFUNDED: 'Đã hoàn tiền một phần',
  REFUNDED: 'Đã hoàn tiền',
};

/** Nhan ngan cho the danh sach; tieu de trang don van dung orderStatuses day du. */
export const orderBadges: Record<string, string> = {
  PENDING_PAYMENT: 'Chờ thanh toán',
  PENDING_CONFIRMATION: 'COD · chờ xử lý',
  CONFIRMED: 'Đã thanh toán',
  PROCESSING: 'Đang giao',
  SHIPPED: 'Đang giao',
  DELIVERED: 'Đã giao',
  CANCELLED: 'Đã hủy',
  PAYMENT_REVIEW: 'Cần đối soát',
  PARTIALLY_REFUNDED: 'Hoàn một phần',
  REFUNDED: 'Đã hoàn tiền',
};

const checkoutGateways: readonly GatewayCode[] = ['VNPAY', 'MOMO', 'MOMO_ATM', 'COD'];
/** Moi cong mot khoa: doi cong khong mang khoa cua cong cu, may chu se tra 409 (BUG-075). */
const checkoutStorageKey = (userId: string, fingerprint: string, gateway: GatewayCode) =>
  `freya:checkout:${userId}:${fingerprint}:${gateway}`;

/** Persist only a random request key, never an address, token or payment URL. */
export function checkoutKey(
  userId: string,
  fingerprint: string,
  gateway: GatewayCode = 'VNPAY',
): string {
  const storageKey = checkoutStorageKey(userId, fingerprint, gateway);
  const raw = sessionStorage.getItem(storageKey);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as { key: string; expires: number };
      if (saved.expires > Date.now()) return saved.key;
    } catch {
      /* Old or corrupt value: generate a new key. */
    }
  }
  const key = crypto.randomUUID();
  sessionStorage.setItem(storageKey, JSON.stringify({ key, expires: Date.now() + 15 * 60_000 }));
  return key;
}

/**
 * Bo khoa cua mot cong de lan gui sau sinh khoa moi: khoa cu thuoc don da ket thuc (huy o tab khac)
 * hoac may chu bao khoa da dung cho noi dung khac (BUG-075).
 */
export function rotateCheckoutKey(userId: string, fingerprint: string, gateway: GatewayCode) {
  sessionStorage.removeItem(checkoutStorageKey(userId, fingerprint, gateway));
}

export function forgetCheckout(userId: string, fingerprint: string) {
  // Ban truoc BUG-075 luu VNPAY/MOMO_ATM/COD chung mot khoa khong hau to.
  sessionStorage.removeItem(`freya:checkout:${userId}:${fingerprint}`);
  for (const gateway of checkoutGateways) rotateCheckoutKey(userId, fingerprint, gateway);
}
