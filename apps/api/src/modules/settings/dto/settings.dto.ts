import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidateNested,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

import {
  HOMEPAGE_SECTION_SOURCES,
  type HomepageCmsConfig,
  type HomepageSectionSource,
  isSafeSettingUrl,
} from '../settings.defaults.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

function IsSafeSettingUrl(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isSafeSettingUrl',
      target: object.constructor,
      propertyName,
      options: {
        message: 'URL chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng / hoặc http(s)://',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, _args: ValidationArguments) {
          return typeof value === 'string' && isSafeSettingUrl(value);
        },
      },
    });
  };
}

export class UpdateHomepageAnnouncementDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean({ message: 'announcement.enabled phải là boolean' })
  enabled?: boolean;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200, { message: 'Nội dung thanh thông báo tối đa 200 ký tự' })
  text?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  linkUrl?: string;
}

export class UpdateHomepageHeroDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tiêu đề banner không được để trống' })
  @MaxLength(160, { message: 'Tiêu đề banner tối đa 160 ký tự' })
  title?: string;

  @ApiPropertyOptional({ maxLength: 400 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(400, { message: 'Mô tả banner tối đa 400 ký tự' })
  subtitle?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  imageUrl?: string;

  @ApiPropertyOptional({
    maxLength: 255,
    description: 'Khóa ảnh vừa tải qua POST /admin/settings/upload-tickets',
  })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  imageUploadKey?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  imageAlt?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  searchPlaceholder?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  ctaLabel?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  ctaUrl?: string;
}

export class UpdateHomepageProductBlockDto {
  @ApiProperty({ maxLength: 48 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Mã khối chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới',
  })
  id!: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  eyebrow?: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tiêu đề khối sản phẩm không được để trống' })
  @MaxLength(120)
  title!: string;

  @ApiProperty({ enum: HOMEPAGE_SECTION_SOURCES })
  @IsIn(HOMEPAGE_SECTION_SOURCES, { message: 'Nguồn khối sản phẩm không hợp lệ' })
  source!: HomepageSectionSource;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  query?: string;

  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt({ message: 'Số sản phẩm hiển thị phải là số nguyên' })
  @Min(1, { message: 'Số sản phẩm hiển thị tối thiểu là 1' })
  @Max(20, { message: 'Số sản phẩm hiển thị tối đa là 20' })
  limit!: number;

  @ApiPropertyOptional({ maxLength: 60 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  linkLabel?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  linkUrl?: string;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

export class UpdateHomepageVisibilityDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showCategoryMarquee?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showCategoryBento?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showOccasionTiles?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showAudienceDuo?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showMaterialStory?: boolean;
}

export class UpdateHomepageCmsDto {
  @ApiPropertyOptional({ type: UpdateHomepageAnnouncementDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateHomepageAnnouncementDto)
  announcement?: UpdateHomepageAnnouncementDto;

  @ApiPropertyOptional({ type: UpdateHomepageHeroDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateHomepageHeroDto)
  hero?: UpdateHomepageHeroDto;

  @ApiPropertyOptional({ type: [UpdateHomepageProductBlockDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6, { message: 'Tối đa 6 khối sản phẩm trên trang chủ' })
  @ValidateNested({ each: true })
  @Type(() => UpdateHomepageProductBlockDto)
  productBlocks?: UpdateHomepageProductBlockDto[];

  @ApiPropertyOptional({ type: UpdateHomepageVisibilityDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateHomepageVisibilityDto)
  visibility?: UpdateHomepageVisibilityDto;
}

export class UpdateShopSettingsDto {
  @ApiPropertyOptional({ example: 'F.R.E.Y.A.', maxLength: 120 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tên shop không được để trống' })
  @MaxLength(120, { message: 'Tên shop tối đa 120 ký tự' })
  shopName?: string;

  @ApiPropertyOptional({ example: '0312345678', maxLength: 32 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32, { message: 'Mã số thuế tối đa 32 ký tự' })
  @Matches(/^[0-9A-Za-z-]*$/, { message: 'Mã số thuế chỉ gồm chữ, số và dấu gạch ngang' })
  taxCode?: string;

  @ApiPropertyOptional({ example: '1900 6868', maxLength: 32 })
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32, { message: 'Hotline tối đa 32 ký tự' })
  @Matches(/^[0-9+\-().\s]*$/, { message: 'Hotline chứa ký tự không hợp lệ' })
  hotline?: string;

  @ApiPropertyOptional({ example: 500000, minimum: 0, maximum: 100000000 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Ngưỡng freeship phải là số hợp lệ' })
  @Min(0, { message: 'Ngưỡng freeship không được âm' })
  @Max(100_000_000, { message: 'Ngưỡng freeship tối đa 100.000.000đ' })
  freeShipThreshold?: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 100 })
  @IsOptional()
  @IsInt({ message: 'Ngưỡng tồn thấp phải là số nguyên' })
  @Min(1, { message: 'Ngưỡng tồn thấp tối thiểu là 1' })
  @Max(100, { message: 'Ngưỡng tồn thấp tối đa là 100' })
  lowStockThreshold?: number;

  @ApiPropertyOptional({ type: UpdateHomepageCmsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateHomepageCmsDto)
  homepage?: UpdateHomepageCmsDto;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Khóa lạc quan chống ghi đè khi nhiều tab cùng sửa cài đặt',
  })
  @IsOptional()
  @IsISO8601({}, { message: 'expectedUpdatedAt phải là ISO 8601 hợp lệ' })
  expectedUpdatedAt?: string;
}

export class PublicShopSettingsResponse {
  @ApiProperty({ example: 'F.R.E.Y.A.' })
  shopName!: string;
  @ApiProperty({ example: '0312345678' })
  taxCode!: string;
  @ApiProperty({ example: '1900 6868' })
  hotline!: string;
  @ApiProperty({ example: '500000.00' })
  freeShipThreshold!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  homepage!: HomepageCmsConfig;
  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  updatedAt!: string | null;
}

export class AdminShopSettingsResponse extends PublicShopSettingsResponse {
  @ApiProperty({ example: 5 })
  lowStockThreshold!: number;
}
