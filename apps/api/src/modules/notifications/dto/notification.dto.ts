import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

const explicitBoolean = ({ value }: { value: unknown }): unknown =>
  value === 'true' || value === true ? true : value === 'false' || value === false ? false : value;

export const NotificationType = {
  ORDER_STATUS_CHANGED: 'ORDER_STATUS_CHANGED',
  ORDER_CREATED: 'ORDER_CREATED',
  PAYMENT_RECEIVED: 'PAYMENT_RECEIVED',
  REFUND_PROCESSED: 'REFUND_PROCESSED',
  SYSTEM: 'SYSTEM',
  RETURN_APPROVED: 'RETURN_APPROVED',
  REVIEW_APPROVED: 'REVIEW_APPROVED',
  VOUCHER_EXPIRING: 'VOUCHER_EXPIRING',
  RETURN_REQUESTED: 'RETURN_REQUESTED',
  LOW_STOCK: 'LOW_STOCK',
  PAYMENT_REVIEW: 'PAYMENT_REVIEW',
  BACK_IN_STOCK: 'BACK_IN_STOCK',
  CART_PRICE_DROP: 'CART_PRICE_DROP',
  CART_LOW_STOCK: 'CART_LOW_STOCK',
} as const;

export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const CUSTOMER_NOTIFICATION_TYPES = [
  NotificationType.ORDER_STATUS_CHANGED,
  NotificationType.ORDER_CREATED,
  NotificationType.PAYMENT_RECEIVED,
  NotificationType.REFUND_PROCESSED,
  NotificationType.SYSTEM,
  NotificationType.RETURN_APPROVED,
  NotificationType.REVIEW_APPROVED,
  NotificationType.VOUCHER_EXPIRING,
  NotificationType.BACK_IN_STOCK,
  NotificationType.CART_PRICE_DROP,
  NotificationType.CART_LOW_STOCK,
] as const;

export class NotificationPreferenceResponse {
  @ApiProperty({ enum: [...CUSTOMER_NOTIFICATION_TYPES] }) type!: NotificationType;
  @ApiProperty() enabled!: boolean;
}

export class UpdateNotificationPreference {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class NotificationResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true }) userId!: string | null;
  @ApiProperty() forAdmin!: boolean;
  @ApiProperty({ enum: NotificationType }) type!: NotificationType;
  @ApiProperty() title!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ nullable: true }) link!: string | null;
  @ApiProperty() isRead!: boolean;
  @ApiProperty({ nullable: true }) orderId!: string | null;
  @ApiProperty() createdAt!: string;
}

export class NotificationListResponse {
  @ApiProperty({ type: [NotificationResponse] }) items!: NotificationResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() unreadCount!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class ListNotificationsQuery {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  page: number = 1;

  @ApiProperty({ required: false, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(explicitBoolean)
  @IsBoolean({ message: 'unreadOnly chỉ nhận true hoặc false' })
  unreadOnly?: boolean;

  @ApiProperty({ required: false, enum: NotificationType })
  @IsOptional()
  @IsEnum(NotificationType)
  type?: NotificationType;
}

export class CreateNotificationInput {
  @IsOptional() @IsUUID('4') userId?: string;
  @IsOptional() @IsBoolean() forAdmin?: boolean;
  @IsOptional() @IsEnum(NotificationType) type?: NotificationType;
  @IsString() title!: string;
  @IsString() message!: string;
  @IsOptional() @IsString() link?: string;
  @IsOptional() @IsUUID('4') orderId?: string;
  @IsOptional() @IsString() eventKey?: string;
}
