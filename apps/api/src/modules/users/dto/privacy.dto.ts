import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class DeleteAccountRequest {
  @ApiProperty({
    description: 'Mật khẩu hiện tại để xác nhận xóa tài khoản vĩnh viễn',
    example: 'MatKhau123',
  })
  @IsString({ message: 'password phải là chuỗi' })
  @IsNotEmpty({ message: 'Vui lòng nhập mật khẩu hiện tại để xác nhận' })
  @MaxLength(128, { message: 'Mật khẩu vượt quá độ dài cho phép' })
  password!: string;
}

export class ExportedProfileDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  fullName!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  phone!: string | null;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  emailVerifiedAt!: string | null;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  updatedAt!: string;
}

export class ExportedAddressDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  recipientName!: string;

  @ApiProperty()
  phone!: string;

  @ApiProperty()
  province!: string;

  @ApiProperty()
  commune!: string;

  @ApiProperty()
  detailAddress!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  postalCode!: string | null;

  @ApiProperty()
  isDefault!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class ExportedOrderItemDto {
  @ApiProperty()
  quantity!: number;

  @ApiProperty()
  unitPrice!: string;

  @ApiProperty({ type: Object })
  productSnapshot!: unknown;
}

export class ExportedOrderDto {
  @ApiProperty()
  orderCode!: string;

  @ApiProperty()
  status!: string;

  @ApiProperty()
  subtotalAmount!: string;

  @ApiProperty()
  discountAmount!: string;

  @ApiProperty()
  shippingFeeAmount!: string;

  @ApiProperty()
  totalAmount!: string;

  @ApiProperty({ type: Object })
  shippingAddress!: unknown;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty({ type: [ExportedOrderItemDto] })
  items!: ExportedOrderItemDto[];
}

export class ExportedReviewDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  productName!: string;

  @ApiProperty()
  productSlug!: string;

  @ApiProperty()
  rating!: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  content!: string | null;

  @ApiProperty()
  isAnonymous!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class ExportedReturnDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  reasonCode!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty()
  hasRefundBankAccount!: boolean;

  @ApiProperty()
  createdAt!: string;
}

export class ExportedBodyProfileDto {
  @ApiProperty()
  heightCm!: number;

  @ApiProperty()
  weightKg!: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  chestCm!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  waistCm!: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  hipCm!: number | null;

  @ApiProperty()
  fitPreference!: string;

  @ApiProperty()
  consentAt!: string;
}

export class UserDataExportResponse {
  @ApiProperty({ example: 1 })
  schemaVersion!: number;

  @ApiProperty()
  exportedAt!: string;

  @ApiProperty({ type: ExportedProfileDto })
  profile!: ExportedProfileDto;

  @ApiProperty({ type: [ExportedAddressDto] })
  addresses!: ExportedAddressDto[];

  @ApiProperty({ type: [ExportedOrderDto] })
  orders!: ExportedOrderDto[];

  @ApiProperty({ type: [ExportedReviewDto] })
  reviews!: ExportedReviewDto[];

  @ApiProperty({ type: [ExportedReturnDto] })
  returns!: ExportedReturnDto[];

  @ApiProperty({ type: [String] })
  mutedNotificationTypes!: string[];

  @ApiPropertyOptional({ type: ExportedBodyProfileDto, nullable: true })
  bodyProfile!: ExportedBodyProfileDto | null;
}

export class DeleteAccountResponse {
  @ApiProperty({ example: true })
  deleted!: boolean;

  @ApiProperty({ example: 2 })
  anonymizedOrdersCount!: number;
}
