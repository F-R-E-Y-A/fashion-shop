import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Validate,
  ValidateIf,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

import {
  diffCalendarDays,
  isValidCalendarDate,
  IsValidCalendarDateConstraint,
} from '../../../common/dates/calendar-date.util.js';
import { PageQuery } from '../../../common/pagination/page.query.js';
import { OrderResponse, OrderStatusEventResponse } from './checkout.response.js';

/** Khai lai enum OrderStatus: DTO khong doc Prisma (luat ranh gioi); spec doi chieu voi enum. */
export const ADMIN_ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAYMENT_REVIEW',
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
] as const;
export type AdminOrderStatus = (typeof ADMIN_ORDER_STATUSES)[number];

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const text = value.trim();
  return text === '' ? undefined : text;
};

@ValidatorConstraint({ name: 'isOrderDateRangeValid', async: false })
export class IsOrderDateRangeValidConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const obj = args.object as { from?: string; to?: string };
    if (obj.from === undefined || obj.to === undefined) return true;
    if (!isValidCalendarDate(obj.from) || !isValidCalendarDate(obj.to)) return true;
    if (obj.from > obj.to) return false;
    return diffCalendarDays(obj.from, obj.to) + 1 <= 366;
  }

  defaultMessage(args: ValidationArguments): string {
    const obj = args.object as { from?: string; to?: string };
    if (obj.from && obj.to && obj.from > obj.to) {
      return 'Ngày bắt đầu (from) không được lớn hơn ngày kết thúc (to).';
    }
    return 'Khoảng thời gian lọc đơn không được vượt quá 366 ngày.';
  }
}

export class ExportAdminOrdersQuery {
  @ApiPropertyOptional({
    description: 'Mot hoac nhieu trang thai, cach nhau bang dau phay',
    example: 'PROCESSING,SHIPPED',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim()
      ? value.split(',').map((item) => item.trim())
      : undefined,
  )
  @IsIn(ADMIN_ORDER_STATUSES, { each: true, message: 'status khong hop le' })
  @IsOptional()
  status?: AdminOrderStatus[];

  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: don can shop xu ly (doi soat, lenh hoan chua chot, huy da thu tien)',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'attention chi nhan true hoac false' })
  @IsOptional()
  attention?: boolean;

  @ApiPropertyOptional({ description: 'Ma don hoac email khach', maxLength: 254 })
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(254)
  @IsOptional()
  q?: string;

  @ApiPropertyOptional({
    description: 'Từ ngày đặt hàng (YYYY-MM-DD, giờ VN)',
    example: '2026-12-01',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from phải có định dạng YYYY-MM-DD' })
  @Validate(IsValidCalendarDateConstraint)
  @Validate(IsOrderDateRangeValidConstraint)
  from?: string;

  @ApiPropertyOptional({
    description: 'Đến ngày đặt hàng (YYYY-MM-DD, giờ VN)',
    example: '2026-12-04',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to phải có định dạng YYYY-MM-DD' })
  @Validate(IsValidCalendarDateConstraint)
  @Validate(IsOrderDateRangeValidConstraint)
  to?: string;
}

export class ListAdminOrdersQuery extends PageQuery {
  @ApiPropertyOptional({
    description: 'Mot hoac nhieu trang thai, cach nhau bang dau phay',
    example: 'PROCESSING,SHIPPED',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim()
      ? value.split(',').map((item) => item.trim())
      : undefined,
  )
  @IsIn(ADMIN_ORDER_STATUSES, { each: true, message: 'status khong hop le' })
  @IsOptional()
  status?: AdminOrderStatus[];

  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: don can shop xu ly (doi soat, lenh hoan chua chot, huy da thu tien)',
  })
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean({ message: 'attention chi nhan true hoac false' })
  @IsOptional()
  attention?: boolean;

  @ApiPropertyOptional({ description: 'Ma don hoac email khach', maxLength: 254 })
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(254)
  @IsOptional()
  q?: string;

  @ApiPropertyOptional({
    description: 'Từ ngày đặt hàng (YYYY-MM-DD, giờ VN)',
    example: '2026-12-01',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from phải có định dạng YYYY-MM-DD' })
  @Validate(IsValidCalendarDateConstraint)
  @Validate(IsOrderDateRangeValidConstraint)
  from?: string;

  @ApiPropertyOptional({
    description: 'Đến ngày đặt hàng (YYYY-MM-DD, giờ VN)',
    example: '2026-12-04',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to phải có định dạng YYYY-MM-DD' })
  @Validate(IsValidCalendarDateConstraint)
  @Validate(IsOrderDateRangeValidConstraint)
  to?: string;
}

export class UpdateOrderInternalNoteDto {
  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 2000,
    example: 'Khách hẹn giao sau 18h, gọi trước 15 phút.',
    description: 'Ghi chú nội bộ của quản trị viên (chỉ hiển thị ở màn admin, không lộ cho khách).',
  })
  @Transform(({ value }: { value: unknown }) => {
    if (value === null) return null;
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString({ message: 'internalNote phải là chuỗi hoặc null.' })
  @MaxLength(2000, { message: 'Ghi chú nội bộ không vượt quá 2000 ký tự.' })
  internalNote!: string | null;
}

export class DeliveryFailedDto {
  @ApiProperty({ example: 'Khách từ chối nhận, không nghe máy sau 3 lần gọi.' })
  @IsString()
  @Length(1, 500)
  reason!: string;
}

export class CancelRefundDto {
  @ApiProperty({ example: 'Khách gọi báo hủy; hết size.' })
  @IsString()
  @Length(1, 500)
  reason!: string;
}

export class AdminOrderSummaryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() orderCode!: string;
  @ApiProperty({ enum: ADMIN_ORDER_STATUSES }) status!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty() customerEmail!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() itemCount!: number;
  @ApiProperty({ type: String, nullable: true }) gateway!: string | null;
  @ApiProperty({ type: String, nullable: true }) paymentStatus!: string | null;
  @ApiProperty({ type: String, nullable: true }) refundChannel!: string | null;
  @ApiProperty() reviewAmount!: string;
  @ApiProperty() refundedAmount!: string;
  @ApiProperty() refundPending!: boolean;
}
export class AdminOrderPageResponse {
  @ApiProperty({ type: [AdminOrderSummaryResponse] }) items!: AdminOrderSummaryResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
}
export class RefundEntryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() at!: string;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
}
export class PendingRefundResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: String, nullable: true }) lastError!: string | null;
  @ApiProperty({ description: 'true: da duoc chot tay (co loi hoac qua 60 giay)' })
  resolvable!: boolean;
  @ApiProperty({ description: 'true: tra duoc lenh tren cong (POST refund/check, ADR-119)' })
  checkable!: boolean;
}
export class PaymentLedgerResponse {
  @ApiProperty() paymentId!: string;
  @ApiProperty({ type: String, nullable: true }) gateway!: string | null;
  @ApiProperty() status!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() refundedAmount!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null: khong hoan tay duoc luc nay (CONFIRMED dung cancel-refund)',
  })
  refundableAmount!: string | null;
  @ApiProperty({
    enum: ['GATEWAY', 'MANUAL'],
    nullable: true,
    description:
      'GATEWAY: gọi API cổng; MANUAL: cổng tắt hoàn tự động, gửi transferReference (ADR-111)',
  })
  refundMode!: 'GATEWAY' | 'MANUAL' | null;
  @ApiProperty({ type: [RefundEntryResponse] }) refunds!: RefundEntryResponse[];
  @ApiProperty({ type: PendingRefundResponse, nullable: true })
  pendingRefund!: PendingRefundResponse | null;
}
export class OrderHistoryResponse extends OrderStatusEventResponse {
  @ApiProperty({ type: String, nullable: true }) actorUserId!: string | null;
}
export class AdminOrderActionsResponse {
  @ApiProperty() confirmCod!: boolean;
  @ApiProperty() startProcessing!: boolean;
  @ApiProperty({ description: 'Huy don online da tra chua xu ly: tra kho va hoan toan bo' })
  cancelRefund!: boolean;
  @ApiProperty() markDelivered!: boolean;
  @ApiProperty() deliveryFailed!: boolean;
  @ApiProperty({ description: 'Huy don co van don GHN chua lay hang: huy van don, tra kho' })
  cancelWithCarrier!: boolean;
}
export class AdminOrderResponse extends OrderResponse {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Cuoc van chuyen thuc te cua hang (hoac bieu phi du phong) luc dat don de shop doi chieu (ke ca khi khach duoc mien phi ship).',
  })
  carrierShippingFee?: string | null;
  @ApiProperty({ type: String, nullable: true }) userId!: string | null;
  @ApiProperty() customerEmail!: string;
  @ApiProperty({ type: String, nullable: true }) internalNote!: string | null;
  @ApiProperty({ type: [OrderHistoryResponse] }) override history: OrderHistoryResponse[] = [];
  @ApiProperty({ type: [PaymentLedgerResponse] }) ledgers!: PaymentLedgerResponse[];
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Đơn PAYMENT_REVIEW vì nhận thêm tiền trên hàng đã chốt: số đang giữ vượt tổng đơn. Hoàn đúng số này thì đơn trở lại trạng thái trước khi đối soát (ADR-165). null: không thuộc trường hợp này.',
  })
  surplusAmount!: string | null;
  @ApiProperty({ type: AdminOrderActionsResponse }) actions!: AdminOrderActionsResponse;
}
