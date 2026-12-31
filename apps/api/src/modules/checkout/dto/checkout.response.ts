import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CheckoutAddressResponse {
  @ApiProperty() id!: string;
  @ApiProperty() recipientName!: string;
  @ApiProperty() phone!: string;
  @ApiProperty() administrativeAreaId!: string;
  @ApiProperty() commune!: string;
  @ApiProperty() province!: string;
  @ApiProperty() detailAddress!: string;
  @ApiProperty({ type: String, nullable: true }) postalCode!: string | null;
}
export class CheckoutItemResponse {
  @ApiProperty() variantId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() variantLabel!: string;
  @ApiProperty({ type: String, nullable: true }) imageUrl!: string | null;
  @ApiProperty() price!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() subtotal!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: Number, nullable: true }) availableQuantity!: number | null;
  @ApiProperty() availability!: string;
  @ApiProperty() isSelected!: boolean;
  @ApiProperty() canCheckout!: boolean;
  @ApiPropertyOptional({ description: 'Gia khach thay lan cuoi, khi khac gia hien tai (ADR-225)' })
  previousPrice?: string;
  @ApiPropertyOptional({ enum: ['UP', 'DOWN'] }) priceChange?: 'UP' | 'DOWN';
}
export class GatewayResponse {
  @ApiProperty({ enum: ['VNPAY', 'MOMO', 'MOMO_ATM', 'COD'] }) code!: string;
  @ApiProperty() label!: string;
  @ApiProperty() configured!: boolean;
  @ApiProperty({ required: false, description: 'Ly do COD bi tat cho don/khach nay (ADR-038)' })
  unavailableReason?: string;
  @ApiProperty({ required: false, description: 'Cong dang o moi truong thu; web hien the mau' })
  testMode?: boolean;
}
export class PendingOrderResponse {
  @ApiProperty() id!: string;
  @ApiProperty() orderCode!: string;
}
export class AppliedDiscountResponse {
  @ApiProperty({ enum: ['VOUCHER', 'PROMOTION'] }) kind!: 'VOUCHER' | 'PROMOTION';
  @ApiProperty() id!: string;
  @ApiProperty({ required: false }) code?: string;
  @ApiProperty() name!: string;
  @ApiProperty() amount!: string;
}
export class QuoteResponse {
  @ApiProperty() fingerprint!: string;
  @ApiProperty({ type: AppliedDiscountResponse, nullable: true })
  appliedDiscount!: AppliedDiscountResponse | null;
  @ApiProperty({ type: CheckoutAddressResponse }) address!: CheckoutAddressResponse;
  @ApiProperty({ type: [CheckoutItemResponse] }) items!: CheckoutItemResponse[];
  @ApiProperty() subtotalAmount!: string;
  @ApiProperty() discountAmount!: string;
  @ApiProperty() shippingFeeAmount!: string;
  @ApiProperty() shippingRateId!: string;
  @ApiPropertyOptional({
    enum: ['GHN', 'RATE_TABLE'],
    description: 'Nguon tinh phi van chuyen: GHN hoac bieu phi du phong RATE_TABLE',
  })
  shippingFeeSource?: 'GHN' | 'RATE_TABLE';
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ngay giao hang du kien (ISO 8601) tu GHN; null khi dung bieu phi du phong',
  })
  estimatedDeliveryAt?: string | null;
  @ApiPropertyOptional({
    description:
      'Nguong tien hang sau giam de mien phi van chuyen (VND) tu cai dat shop; 0 la mien phi moi don',
  })
  freeShippingThreshold?: number;
  @ApiPropertyOptional({
    description: 'ADR-238: nguong freeship cua thanh vien (VND), de web moi khach dang nhap',
  })
  memberFreeShippingThreshold?: number;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() paymentConfigured!: boolean;
  @ApiProperty({ type: [GatewayResponse] }) gateways!: GatewayResponse[];
  @ApiProperty() holdMinutes!: number;
  @ApiProperty({ description: 'Phut link cong con hieu luc; ngan hon hold de cho IPN/query.' })
  payMinutes!: number;
  @ApiProperty({ type: PendingOrderResponse, nullable: true })
  pendingOrder!: PendingOrderResponse | null;
}
export class ProductSnapshotResponse {
  @ApiProperty() name!: string;
  @ApiProperty() variantLabel!: string;
  @ApiProperty({ type: String, nullable: true }) imageUrl!: string | null;
  @ApiProperty() productSlug!: string;
}
export class OrderItemResponse {
  @ApiProperty() variantId!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Chi co o duong dan quan tri (phuc vu in phieu dong goi).',
  })
  sku?: string | null;
  @ApiProperty() quantity!: number;
  @ApiProperty() price!: string;
  @ApiProperty({ type: ProductSnapshotResponse }) snapshot!: ProductSnapshotResponse;
  @ApiPropertyOptional({
    description:
      'Chi co o duong dan cua khach. false: san pham da ngung ban, web hien ten khong gan link',
  })
  productAvailable?: boolean;
}
export class ShipmentResponse {
  @ApiProperty() id!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) carrierName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) trackingNumber!: string | null;
  @ApiProperty({ enum: ['PENDING', 'IN_TRANSIT', 'DELIVERED', 'FAILED', 'RETURNED'] })
  status!: string;
  @ApiPropertyOptional({ type: Boolean, description: 'Đánh dấu vận đơn mô phỏng (Sandbox)' })
  isMock?: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ma trang thai hang van chuyen; chi API admin tra, API khach luon null (ADR-122)',
  })
  carrierStatus?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Admin: ghi chu goc. Khach: ghi chu suy ra tu ma hang, khong lo ghi chu noi bo',
  })
  statusNote?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) expectedDeliveryAt?: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class PaymentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) gateway!: string | null;
  @ApiProperty({ type: String, nullable: true }) reference!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) expiresAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) checkoutUrl!: string | null;
}
export class OrderStatusEventResponse {
  @ApiProperty() status!: string;
  @ApiProperty({ description: 'Thoi diem don vao trang thai nay (ISO 8601)' }) at!: string;
}
export class OrderResponse {
  @ApiProperty({ type: String, nullable: true }) checkoutFingerprint!: string | null;
  @ApiProperty() id!: string;
  @ApiProperty() orderCode!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) paymentDueAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: CheckoutAddressResponse }) address!: CheckoutAddressResponse;
  @ApiProperty() subtotalAmount!: string;
  @ApiProperty() discountAmount!: string;
  @ApiProperty() shippingFeeAmount!: string;
  @ApiPropertyOptional({
    enum: ['GHN', 'RATE_TABLE'],
    nullable: true,
    description: 'Nguon tinh phi luc dat don: GHN hoac bieu phi du phong RATE_TABLE',
  })
  shippingFeeSource?: 'GHN' | 'RATE_TABLE' | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ngay giao du kien (ISO 8601) luc dat don',
  })
  estimatedDeliveryAt?: string | null;
  @ApiProperty() totalAmount!: string;
  @ApiProperty({ type: [OrderItemResponse] }) items!: OrderItemResponse[];
  @ApiProperty({ type: [PaymentResponse] }) payments!: PaymentResponse[];
  @ApiProperty({ description: 'Tong da hoan (REFUND:* da xac nhan)' }) refundedAmount!: string;
  @ApiProperty({ description: 'Co lenh hoan dang cho cong/doi soat' }) refundPending!: boolean;
  @ApiProperty({ description: 'Khach huy duoc don luc nay' }) canCancel!: boolean;
  @ApiProperty({ description: 'Huy luc nay se hoan tien tu dong (ADR-038)' })
  cancelRefunds!: boolean;
  @ApiProperty({
    type: [OrderStatusEventResponse],
    description: 'Lich su trang thai don, cu truoc moi sau (UC-07.3/AC7)',
  })
  history!: OrderStatusEventResponse[];
  @ApiPropertyOptional({ type: ShipmentResponse, nullable: true })
  shipment?: ShipmentResponse | null;
}
export class IpnResponse {
  @ApiProperty() RspCode!: string;
  @ApiProperty() Message!: string;
}
export class RefundCheckResponse {
  @ApiProperty({ description: 'true: cổng xác nhận đã hoàn, lệnh đã ghi sổ (ADR-119)' })
  settled!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Lý do chưa ghi sổ; admin đối chiếu rồi chốt tay',
  })
  detail!: string | null;
  @ApiProperty({ type: OrderResponse }) order!: OrderResponse;
}
