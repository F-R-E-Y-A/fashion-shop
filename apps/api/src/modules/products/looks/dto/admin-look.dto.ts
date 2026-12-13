import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { PageQuery } from '../../../../common/pagination/page.query.js';
import { IsStrictIsoDateString } from '../../dto/change-category-visibility.dto.js';
import { toOccasionParam } from './list-looks.query.js';
import { LOOK_AUDIENCES, type LookAudience } from './look.response.js';

export const LOOK_MIN_ITEMS = 2;
export const LOOK_MAX_ITEMS = 6;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Cat khoang trang; chuoi rong coi nhu null (xoa gia tri). */
const nullableTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const WhenDefined = () => ValidateIf((_obj, value) => value !== undefined);
const WhenPresent = () => ValidateIf((_obj, value) => value !== undefined && value !== null);
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Cung luat anh danh muc (update-category.dto.ts): http(s) hoac duong dan goc "/".
const IMAGE_URL_PATTERN = /^(?:https?:\/\/[^\s/]+(?:\/\S*)?|\/(?!\/)\S*)$/u;

export class AdminLookIdParam {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'id phải là UUID hợp lệ' })
  id!: string;
}

export class ListAdminLooksQuery extends PageQuery {
  @ApiPropertyOptional({
    enum: ['all', 'active', 'inactive'],
    default: 'all',
    description: 'Lọc theo trạng thái bật/tắt của bộ',
  })
  @IsIn(['all', 'active', 'inactive'])
  @IsOptional()
  status: 'all' | 'active' | 'inactive' = 'all';
}

export class LookItemInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'productId phải là UUID hợp lệ' })
  productId!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'den',
    description: 'Mã màu gợi ý; phải là màu sản phẩm đang có. null = không chọn màu',
  })
  @Transform(nullableTrim)
  @WhenPresent()
  @IsString()
  @MaxLength(60)
  @Matches(SLUG_PATTERN, { message: 'colorCode không hợp lệ' })
  colorCode?: string | null;
}

/** Truong chung cua tao va sua; sua thi moi truong deu tuy chon. */
class LookFieldsDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 })
  @Transform(nullableTrim)
  @WhenPresent()
  @IsString()
  @MaxLength(1000, { message: 'Ghi chú tối đa 1000 ký tự' })
  note?: string | null;

  @ApiPropertyOptional({ enum: LOOK_AUDIENCES, nullable: true })
  @WhenPresent()
  @IsIn(LOOK_AUDIENCES, { message: 'audience chỉ nhận nam, nu hoặc unisex' })
  audience?: LookAudience | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'CONG_SO',
    description: 'Mã dịp đang bật; nhận cả cong-so. null = không gắn dịp',
  })
  @Transform((params) => (params.value === null ? null : toOccasionParam(params)))
  @WhenPresent()
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/, { message: 'occasionCode không hợp lệ' })
  occasionCode?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 500,
    description: 'Ảnh bìa: URL http(s) hoặc đường dẫn bắt đầu bằng "/". null = dùng ảnh món đầu',
  })
  @Transform(nullableTrim)
  @WhenPresent()
  @IsString()
  @MaxLength(500)
  @Matches(IMAGE_URL_PATTERN, {
    message: 'coverImageUrl phải là URL http(s) hoặc đường dẫn bắt đầu bằng "/"',
  })
  coverImageUrl?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999, description: 'Thứ tự hiển thị, nhỏ trước' })
  @WhenDefined()
  @IsInt({ message: 'sortOrder phải là số nguyên' })
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional({ description: 'Bật/tắt bộ trên cửa hàng' })
  @WhenDefined()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateLookDto extends LookFieldsDto {
  @ApiProperty({ maxLength: 120, example: 'Công sở · Nữ 01' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Tên bộ không được để trống' })
  @MaxLength(120)
  title!: string;

  @ApiPropertyOptional({
    maxLength: 80,
    description: 'Không gửi thì sinh từ tên; không đổi được sau khi tạo',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_PATTERN, { message: 'slug chỉ gồm chữ thường, số và gạch ngang' })
  slug?: string;

  @ApiProperty({
    type: [LookItemInputDto],
    description: `Các món theo thứ tự hiển thị, ${LOOK_MIN_ITEMS}–${LOOK_MAX_ITEMS} món, không trùng sản phẩm`,
  })
  @IsArray()
  @ArrayMinSize(LOOK_MIN_ITEMS, { message: `Một bộ cần ít nhất ${LOOK_MIN_ITEMS} món` })
  @ArrayMaxSize(LOOK_MAX_ITEMS, { message: `Một bộ tối đa ${LOOK_MAX_ITEMS} món` })
  @ArrayUnique((item: { productId?: unknown }) => item?.productId, {
    message: 'Mỗi sản phẩm chỉ xuất hiện một lần trong bộ',
  })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LookItemInputDto)
  items!: LookItemInputDto[];
}

export class UpdateLookDto extends LookFieldsDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @Transform(trim)
  @WhenDefined()
  @IsString()
  @IsNotEmpty({ message: 'Tên bộ không được để trống' })
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({
    type: [LookItemInputDto],
    description: 'Gửi thì thay cả danh sách món theo thứ tự mới',
  })
  @WhenDefined()
  @IsArray()
  @ArrayMinSize(LOOK_MIN_ITEMS, { message: `Một bộ cần ít nhất ${LOOK_MIN_ITEMS} món` })
  @ArrayMaxSize(LOOK_MAX_ITEMS, { message: `Một bộ tối đa ${LOOK_MAX_ITEMS} món` })
  @ArrayUnique((item: { productId?: unknown }) => item?.productId, {
    message: 'Mỗi sản phẩm chỉ xuất hiện một lần trong bộ',
  })
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LookItemInputDto)
  items?: LookItemInputDto[];

  @ApiPropertyOptional({
    example: '2026-12-13T08:00:00.000Z',
    description: 'updatedAt đang xem; gửi thì lệch bản mới nhất trả 409 LOOK_CONFLICT',
  })
  @WhenDefined()
  @IsString()
  @IsStrictIsoDateString()
  expectedUpdatedAt?: string;
}
