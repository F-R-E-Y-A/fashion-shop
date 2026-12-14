import type { ShipmentStatus } from './dto/shipment.dto.js';

export const CARRIER_MODES = ['AUTO', 'GHN', 'MOCK'] as const;
export type CarrierMode = (typeof CARRIER_MODES)[number];

export type ShippingFeeSource = 'GHN' | 'RATE_TABLE';

export interface CarrierFeeQuoteInput {
  administrativeAreaId: string;
  weightGrams: number;
  insuranceValue: number;
}

export interface CarrierFeeQuoteResult {
  fee: number;
  expectedDeliveryAt: string | null;
}

export interface CarrierOrderItem {
  name: string;
  code: string;
  quantity: number;
  weightGrams: number;
  price: number;
}

export interface CreateCarrierShipmentInput {
  orderId: string;
  orderCode: string;
  carrierName: string;
  customTrackingNumber?: string;
  recipientName: string;
  phone: string;
  detailAddress: string;
  administrativeAreaId?: string;
  commune: string;
  province: string;
  codAmount: number;
  insuranceValue: number;
  items: CarrierOrderItem[];
}

export interface CreateCarrierShipmentResult {
  carrierName: string;
  trackingNumber: string;
  isMock: boolean;
  status?: ShipmentStatus;
  carrierStatus: string;
  statusNote: string;
  expectedDeliveryAt: string | null;
  occurredAt?: string;
}

/** Tien thu ho theo van don, doc tu chi tiet van don cua hang (viec 146, ADR-204). */
export interface CarrierCodInfo {
  /** Tien hang yeu cau thu cua nguoi nhan (VND). */
  amount: number;
  collected: boolean;
  collectedAt: string | null;
  transferred: boolean;
  transferredAt: string | null;
  /** Tien thu duoc khi giao that bai (VND). */
  failedAmount: number;
}

export interface CarrierStatusEvent {
  trackingNumber: string;
  clientOrderCode?: string;
  status: ShipmentStatus;
  carrierStatus: string;
  note?: string;
  occurredAt?: string;
  /** Chi co khi tra cuu chi tiet (queryOrder) va hang tra du truong tien thu ho. */
  cod?: CarrierCodInfo;
}

export interface ShippingCarrierGateway {
  readonly code: string;
  configured(): boolean;
  quoteFee?(
    input: CarrierFeeQuoteInput,
    options?: { timeoutMs?: number },
  ): Promise<CarrierFeeQuoteResult | null>;
  createOrder(input: CreateCarrierShipmentInput): Promise<CreateCarrierShipmentResult>;
  queryOrder?(trackingNumber: string): Promise<CarrierStatusEvent | null>;
  queryOrderByClientCode?(clientOrderCode: string): Promise<CreateCarrierShipmentResult | null>;
  printLabelUrl?(trackingNumber: string): Promise<string>;
  switchStatus?(action: 'cancel' | 'storing' | 'return', trackingNumber: string): Promise<void>;
}
