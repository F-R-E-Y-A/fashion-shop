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
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  registerDecorator,
  ValidateIf,
  ValidateNested,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator';

import {
  HOMEPAGE_SECTION_SOURCES,
  type HomepageCmsView,
  type HomepageSectionSource,
  isSafeSettingUrl,
  MAX_OCCASION_TILES,
  OCCASION_CODE_PATTERN,
} from '../settings.defaults.js';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Bo qua validation chi khi field khong duoc gui (`undefined`); `null` van bi chan 400. */
const WhenDefined = () => ValidateIf((_obj, value) => value !== undefined);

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

function IsParseableIsoTimestamp(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isParseableIsoTimestamp',
      target: object.constructor,
      propertyName,
      options: {
        message: 'expectedUpdatedAt phải là mốc thời gian ISO 8601 hợp lệ',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'string') return false;
          // Yeu cau dang YYYY-MM-DDT... de tranh 2026-W01-1 hay 20261203 (new Date -> Invalid Date).
          if (!/^\d{4}-\d{2}-\d{2}T/.test(value)) return false;
          return !Number.isNaN(new Date(value).getTime());
        },
      },
    });
  };
}

function IsValidProductBlockQuery(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isValidProductBlockQuery',
      target: object.constructor,
      propertyName,
      options: {
        message: 'Từ khóa tìm kiếm cho khối sản phẩm cần ít nhất 2 ký tự',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const block = args.object as { source?: HomepageSectionSource };
          if (block.source !== 'search') return true;
          return typeof value === 'string' && value.trim().length >= 2;
        },
      },
    });
  };
}

export class UpdateHomepageAnnouncementDto {
  @ApiPropertyOptional()
  @WhenDefined()
  @IsBoolean({ message: 'announcement.enabled phải là boolean' })
  enabled?: boolean;

  @ApiPropertyOptional({ maxLength: 200 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(200, { message: 'Nội dung thanh thông báo tối đa 200 ký tự' })
  text?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  linkUrl?: string;
}

export class UpdateHomepageHeroDto {
  @ApiPropertyOptional({ maxLength: 160 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tiêu đề banner không được để trống' })
  @MaxLength(160, { message: 'Tiêu đề banner tối đa 160 ký tự' })
  title?: string;

  @ApiPropertyOptional({ maxLength: 400 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(400, { message: 'Mô tả banner tối đa 400 ký tự' })
  subtitle?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  imageUrl?: string;

  @ApiPropertyOptional({
    maxLength: 255,
    description: 'Khóa ảnh vừa tải qua POST /admin/settings/upload-tickets',
  })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  imageUploadKey?: string;

  @ApiPropertyOptional({ maxLength: 160 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  imageAlt?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  searchPlaceholder?: string;

  @ApiPropertyOptional({ maxLength: 60 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  ctaLabel?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @WhenDefined()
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
  @WhenDefined()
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
  @ValidateIf(
    (obj: { source?: HomepageSectionSource }, value) =>
      obj.source === 'search' || value !== undefined,
  )
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  @IsValidProductBlockQuery()
  query?: string;

  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt({ message: 'Số sản phẩm hiển thị phải là số nguyên' })
  @Min(1, { message: 'Số sản phẩm hiển thị tối thiểu là 1' })
  @Max(20, { message: 'Số sản phẩm hiển thị tối đa là 20' })
  limit!: number;

  @ApiPropertyOptional({ maxLength: 60 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(60)
  linkLabel?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @WhenDefined()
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
  @ApiPropertyOptional({ description: 'Khối ô dịp mặc dưới hero' })
  @WhenDefined()
  @IsBoolean()
  showOccasionTiles?: boolean;

  @ApiPropertyOptional({ description: 'Khối "Phối đồ" (bộ phối, ADR-217)' })
  @WhenDefined()
  @IsBoolean()
  showLooks?: boolean;

  @ApiPropertyOptional({ description: 'Khối ô danh mục' })
  @WhenDefined()
  @IsBoolean()
  showCategoryTiles?: boolean;

  @ApiPropertyOptional({ description: 'Liên kết Đồ nữ / Đồ nam cuối khối danh mục' })
  @WhenDefined()
  @IsBoolean()
  showAudienceLinks?: boolean;

  // Khoa cu (ADR-218): van nhan de trang quan tri cu luu duoc, doi sang khoa moi khi ghi.
  @ApiPropertyOptional({ deprecated: true, description: 'Khối đã bỏ; nhận rồi bỏ qua' })
  @WhenDefined()
  @IsBoolean()
  showCategoryMarquee?: boolean;

  @ApiPropertyOptional({ deprecated: true, description: 'Tên cũ của showCategoryTiles' })
  @WhenDefined()
  @IsBoolean()
  showCategoryBento?: boolean;

  @ApiPropertyOptional({ deprecated: true, description: 'Tên cũ của showAudienceLinks' })
  @WhenDefined()
  @IsBoolean()
  showAudienceDuo?: boolean;

  @ApiPropertyOptional({ deprecated: true, description: 'Khối đã bỏ; nhận rồi bỏ qua' })
  @WhenDefined()
  @IsBoolean()
  showMaterialStory?: boolean;
}

export class UpdateHomepageOccasionTileDto {
  @ApiProperty({ maxLength: 48, example: 'cong-so' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(48)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Mã ô dịp mặc chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới',
  })
  id!: string;

  @ApiProperty({
    example: 'CONG_SO',
    description: 'Mã dịp đang bật (bảng occasions); nhận cả cong-so',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase().replace(/-/g, '_') : value,
  )
  @IsString()
  @MaxLength(40)
  @Matches(OCCASION_CODE_PATTERN, { message: 'occasionCode không hợp lệ' })
  occasionCode!: string;

  @ApiPropertyOptional({ maxLength: 60, description: 'Rỗng = dùng tên dịp' })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(60, { message: 'Nhãn ô dịp mặc tối đa 60 ký tự' })
  label?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Rỗng = trang chủ tự chọn ảnh món bán chạy của dịp',
  })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @IsSafeSettingUrl()
  imageUrl?: string;
}

export class UpdateHomepageCmsDto {
  @ApiPropertyOptional({ type: UpdateHomepageAnnouncementDto })
  @WhenDefined()
  @IsObject({ message: 'homepage.announcement phải là đối tượng JSON' })
  @ValidateNested()
  @Type(() => UpdateHomepageAnnouncementDto)
  announcement?: UpdateHomepageAnnouncementDto;

  @ApiPropertyOptional({ type: UpdateHomepageHeroDto })
  @WhenDefined()
  @IsObject({ message: 'homepage.hero phải là đối tượng JSON' })
  @ValidateNested()
  @Type(() => UpdateHomepageHeroDto)
  hero?: UpdateHomepageHeroDto;

  @ApiPropertyOptional({ type: [UpdateHomepageProductBlockDto] })
  @WhenDefined()
  @IsArray()
  @ArrayMaxSize(6, { message: 'Tối đa 6 khối sản phẩm trên trang chủ' })
  @IsObject({ each: true, message: 'Mỗi phần tử trong productBlocks phải là đối tượng JSON' })
  @ValidateNested({ each: true })
  @Type(() => UpdateHomepageProductBlockDto)
  productBlocks?: UpdateHomepageProductBlockDto[];

  @ApiPropertyOptional({ type: UpdateHomepageVisibilityDto })
  @WhenDefined()
  @IsObject({ message: 'homepage.visibility phải là đối tượng JSON' })
  @ValidateNested()
  @Type(() => UpdateHomepageVisibilityDto)
  visibility?: UpdateHomepageVisibilityDto;

  @ApiPropertyOptional({
    type: [UpdateHomepageOccasionTileDto],
    description: 'Thay cả danh sách ô dịp mặc; mỗi dịp một ô, dịp phải đang bật',
  })
  @WhenDefined()
  @IsArray()
  @ArrayMaxSize(MAX_OCCASION_TILES, { message: 'Tối đa 8 ô dịp mặc trên trang chủ' })
  @IsObject({ each: true, message: 'Mỗi phần tử trong occasionTiles phải là đối tượng JSON' })
  @ValidateNested({ each: true })
  @Type(() => UpdateHomepageOccasionTileDto)
  occasionTiles?: UpdateHomepageOccasionTileDto[];
}

export class UpdateShopSettingsDto {
  @ApiPropertyOptional({ example: 'F.R.E.Y.A.', maxLength: 120 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Tên shop không được để trống' })
  @MaxLength(120, { message: 'Tên shop tối đa 120 ký tự' })
  shopName?: string;

  @ApiPropertyOptional({ example: '0312345678', maxLength: 32 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(32, { message: 'Mã số thuế tối đa 32 ký tự' })
  @Matches(/^[0-9A-Za-z-]*$/, { message: 'Mã số thuế chỉ gồm chữ, số và dấu gạch ngang' })
  taxCode?: string;

  @ApiPropertyOptional({ example: '1900 6868', maxLength: 32 })
  @WhenDefined()
  @Transform(trimString)
  @IsString()
  @MaxLength(32, { message: 'Hotline tối đa 32 ký tự' })
  @Matches(/^[0-9+\-().\s]*$/, { message: 'Hotline chứa ký tự không hợp lệ' })
  hotline?: string;

  @ApiPropertyOptional({ example: 500000, minimum: 0, maximum: 100000000 })
  @WhenDefined()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Ngưỡng freeship phải là số hợp lệ' })
  @Min(0, { message: 'Ngưỡng freeship không được âm' })
  @Max(100_000_000, { message: 'Ngưỡng freeship tối đa 100.000.000đ' })
  freeShipThreshold?: number;

  @ApiPropertyOptional({
    example: 350000,
    minimum: 0,
    maximum: 100000000,
    description:
      'ADR-238: ngưỡng freeship cho đơn đặt bằng tài khoản, không cao hơn freeShipThreshold',
  })
  @WhenDefined()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Ngưỡng freeship thành viên phải là số hợp lệ' })
  @Min(0, { message: 'Ngưỡng freeship thành viên không được âm' })
  @Max(100_000_000, { message: 'Ngưỡng freeship thành viên tối đa 100.000.000đ' })
  memberFreeShipThreshold?: number;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 100 })
  @WhenDefined()
  @IsInt({ message: 'Ngưỡng tồn thấp phải là số nguyên' })
  @Min(1, { message: 'Ngưỡng tồn thấp tối thiểu là 1' })
  @Max(100, { message: 'Ngưỡng tồn thấp tối đa là 100' })
  lowStockThreshold?: number;

  @ApiPropertyOptional({ type: UpdateHomepageCmsDto })
  @WhenDefined()
  @IsObject({ message: 'homepage phải là đối tượng JSON' })
  @ValidateNested()
  @Type(() => UpdateHomepageCmsDto)
  homepage?: UpdateHomepageCmsDto;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Khóa lạc quan chống ghi đè khi nhiều tab cùng sửa cài đặt',
  })
  @WhenDefined()
  @IsISO8601({}, { message: 'expectedUpdatedAt phải là ISO 8601 hợp lệ' })
  @IsParseableIsoTimestamp()
  expectedUpdatedAt?: string;
}

export class HomepageAnnouncementResponse {
  @ApiProperty() enabled!: boolean;
  @ApiProperty() text!: string;
  @ApiProperty() linkUrl!: string;
}

export class HomepageHeroResponse {
  @ApiProperty() title!: string;
  @ApiProperty() subtitle!: string;
  @ApiProperty({ description: 'Rỗng = dùng biểu tượng F.R.E.Y.A. thay ảnh (ADR-218)' })
  imageUrl!: string;
  @ApiProperty() imageAlt!: string;
  @ApiProperty() searchPlaceholder!: string;
  @ApiProperty() ctaLabel!: string;
  @ApiProperty() ctaUrl!: string;
}

export class HomepageProductBlockResponse {
  @ApiProperty() id!: string;
  @ApiProperty() eyebrow!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: HOMEPAGE_SECTION_SOURCES }) source!: HomepageSectionSource;
  @ApiProperty() query!: string;
  @ApiProperty() limit!: number;
  @ApiProperty() linkLabel!: string;
  @ApiProperty() linkUrl!: string;
  @ApiProperty() enabled!: boolean;
}

export class HomepageVisibilityResponse {
  @ApiProperty() showOccasionTiles!: boolean;
  @ApiProperty() showLooks!: boolean;
  @ApiProperty() showCategoryTiles!: boolean;
  @ApiProperty() showAudienceLinks!: boolean;
  @ApiProperty({ deprecated: true, description: 'Bằng showCategoryTiles; sẽ bỏ' })
  showCategoryBento!: boolean;
  @ApiProperty({ deprecated: true, description: 'Bằng showAudienceLinks; sẽ bỏ' })
  showAudienceDuo!: boolean;
  @ApiProperty({ deprecated: true, description: 'Khối đã bỏ, luôn false' })
  showCategoryMarquee!: boolean;
  @ApiProperty({ deprecated: true, description: 'Khối đã bỏ, luôn false' })
  showMaterialStory!: boolean;
}

export class HomepageOccasionTileResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'CONG_SO' }) occasionCode!: string;
  @ApiProperty({ description: 'Rỗng = dùng tên dịp' }) label!: string;
  @ApiProperty({ description: 'Rỗng = trang chủ tự chọn ảnh' }) imageUrl!: string;
}

export class HomepageCmsResponse {
  @ApiProperty({ type: HomepageAnnouncementResponse })
  announcement!: HomepageAnnouncementResponse;
  @ApiProperty({ type: HomepageHeroResponse }) hero!: HomepageHeroResponse;
  @ApiProperty({ type: [HomepageProductBlockResponse] })
  productBlocks!: HomepageProductBlockResponse[];
  @ApiProperty({ type: HomepageVisibilityResponse }) visibility!: HomepageVisibilityResponse;
  @ApiProperty({ type: [HomepageOccasionTileResponse] })
  occasionTiles!: HomepageOccasionTileResponse[];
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
  @ApiProperty({ example: '350000.00', description: 'ADR-238: ngưỡng freeship của thành viên' })
  memberFreeShipThreshold!: string;
  @ApiProperty({ type: HomepageCmsResponse, description: 'Cấu hình trang chủ v2 (ADR-218)' })
  homepage!: HomepageCmsView;
  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  updatedAt!: string | null;
}

export class AdminShopSettingsResponse extends PublicShopSettingsResponse {
  @ApiProperty({ example: 5 })
  lowStockThreshold!: number;
}
