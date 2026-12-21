import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { type GatewayCode, gatewayCodes } from '../../payments/index.js';
import {
  DETAIL_ADDRESS_MAX,
  DETAIL_ADDRESS_MIN,
  IsDetailAddress,
  IsMobilePhone,
  IsPersonName,
  IsPostalCode,
  PERSON_NAME_MAX,
} from '../../users/index.js';
import { ConfirmedLineDto } from './checkout.dto.js';
import { OrderResponse } from './checkout.response.js';

const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Dia chi khach vang lai nhap ngay tai trang thanh toan; cung luat voi so dia chi (UC-02.x). */
export class GuestAddressDto {
  @ApiProperty({ example: 'Nguyễn Văn An', maxLength: PERSON_NAME_MAX })
  @IsPersonName('recipientName')
  recipientName!: string;

  @ApiProperty({ example: '0901234567', pattern: '^0[35789]\\d{8}$' })
  @IsMobilePhone('phone')
  phone!: string;

  @ApiProperty({ format: 'uuid', description: 'Id mot XA dang giao duoc' })
  @IsUUID('all', { message: 'administrativeAreaId phai la UUID' })
  administrativeAreaId!: string;

  @ApiProperty({ minLength: DETAIL_ADDRESS_MIN, maxLength: DETAIL_ADDRESS_MAX })
  @IsDetailAddress('detailAddress')
  detailAddress!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPostalCode('postalCode')
  postalCode?: string | null;
}

export class GuestPreviewDto {
  @ApiProperty({ example: 'an@example.com', description: 'Email nhận xác nhận đơn và mã tra cứu' })
  @Transform(lower)
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ type: GuestAddressDto })
  @ValidateNested()
  @Type(() => GuestAddressDto)
  address!: GuestAddressDto;

  @ApiPropertyOptional({
    description: 'Chương trình khuyến mãi tự động (mã giảm giá chỉ cho thành viên)',
  })
  @IsOptional()
  @Transform(lower)
  @IsUUID('4')
  promotionId?: string;

  @ApiPropertyOptional({ description: 'Khách gửi mã thì nhận 422 DISCOUNT_INVALID (ADR-236)' })
  @IsOptional()
  @IsString()
  @Length(1, 32)
  voucherCode?: string;
}

export class GuestCreateCheckoutDto extends GuestPreviewDto {
  @ApiProperty({ enum: gatewayCodes, default: 'VNPAY', required: false })
  @IsOptional()
  @IsIn(gatewayCodes)
  gateway: GatewayCode = 'VNPAY';

  @ApiProperty() @IsString() @Matches(/^[a-f0-9]{64}$/u) fingerprint!: string;
  @ApiProperty() @Transform(lower) @IsUUID('4') idempotencyKey!: string;

  @ApiProperty({ type: [ConfirmedLineDto], required: false })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ConfirmedLineDto)
  items?: ConfirmedLineDto[];

  @ApiProperty({
    description:
      'Khách tick đồng ý xử lý dữ liệu cá nhân để giao đơn (Luật 91/2025/QH15). Không tick sẵn.',
  })
  @Equals(true, { message: 'Cần đồng ý xử lý dữ liệu cá nhân để đặt hàng.' })
  dataConsent!: true;

  @ApiPropertyOptional({
    default: false,
    description: 'Nhận email khuyến mãi; ô riêng, không tick sẵn',
  })
  @IsOptional()
  @IsBoolean()
  marketingOptIn?: boolean;
}

export class GuestOrderCreatedResponse extends OrderResponse {
  @ApiProperty({
    description:
      'Mã truy cập đơn, trả một lần. Web giữ trong sessionStorage và gửi qua header x-order-token.',
  })
  accessToken!: string;
}

export class OrderLookupRequestDto {
  @ApiProperty({ example: 'FR261221ABCD1234' })
  @Transform(upper)
  @IsString()
  @Matches(/^FR\d{6}[0-9A-Z]{8}$/u, { message: 'Mã đơn không đúng dạng' })
  orderCode!: string;

  @ApiProperty()
  @Transform(lower)
  @IsEmail({}, { message: 'Email không hợp lệ' })
  @MaxLength(254)
  email!: string;
}

export class OrderLookupVerifyDto extends OrderLookupRequestDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/u, { message: 'Mã xác minh gồm 6 chữ số' })
  code!: string;
}

export class OrderLookupAcceptedResponse {
  @ApiProperty() message!: string;
}

export class OrderLookupGrantResponse {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty() accessToken!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
}

export class ClaimOrdersResponse {
  @ApiProperty() claimed!: number;
  @ApiProperty({ type: [String] }) orderIds!: string[];
}
