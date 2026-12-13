import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  NotContains,
  ValidateIf,
} from 'class-validator';

import { IsStrictIsoDateString } from './change-category-visibility.dto.js';
import { IsStrictNonNegativeInt32, IsTrimmedCategoryName } from './create-category.dto.js';

/** Cat khoang trang; chuoi rong coi nhu null (xoa anh). */
const nullableTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class UpdateCategoryDto {
  @ApiPropertyOptional({ type: [String], description: 'Tên gọi khác khi tìm kiếm' })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray({ message: 'searchAliases phải là mảng tên gọi khác' })
  @ArrayMaxSize(32, { message: 'searchAliases nhận tối đa 32 tên gọi khác' })
  @ArrayUnique(
    (alias: unknown) => (typeof alias === 'string' ? alias.trim().toLowerCase() : alias),
    { message: 'searchAliases không được trùng nhau' },
  )
  @Matches(/^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u, {
    each: true,
    message:
      'Mỗi tên gọi khác chỉ gồm chữ và số, các từ cách nhau một dấu cách hoặc một gạch ngang',
  })
  @MaxLength(80, { each: true, message: 'Mỗi tên gọi khác dài tối đa 80 ký tự' })
  searchAliases?: string[];

  @ApiPropertyOptional({ description: 'Tên danh mục mới (2–120 ký tự)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'name phải là chuỗi' })
  @IsTrimmedCategoryName(2, 120)
  name?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'UUID danh mục cha cấp 1 mới, hoặc null để đưa lên làm danh mục gốc',
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID('4', { message: 'parentId phải là UUID v4 hợp lệ' })
  parentId?: string | null;

  @ApiPropertyOptional({ description: 'Thứ tự hiển thị mới (>= 0, số nguyên Int32)' })
  @ValidateIf((_, value) => value !== undefined)
  @IsStrictNonNegativeInt32()
  sortOrder?: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 500,
    description:
      'Ảnh danh mục (ADR-216): URL http(s) hoặc đường dẫn gốc bắt đầu bằng "/"; null hoặc chuỗi rỗng để xoá (xoá luôn imageAlt)',
  })
  @Transform(nullableTrim)
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'imageUrl phải là chuỗi' })
  @MaxLength(500, { message: 'imageUrl dài tối đa 500 ký tự' })
  @Matches(/^(?:https?:\/\/[^\s/]+(?:\/\S*)?|\/(?!\/)\S*)$/u, {
    message: 'imageUrl phải là URL http(s) hoặc đường dẫn bắt đầu bằng "/"',
  })
  imageUrl?: string | null;

  @ApiPropertyOptional({
    maxLength: 255,
    description:
      'Ảnh danh mục vừa tải lên (ADR-218): `key` của phiếu POST /admin/products/upload-tickets; máy chủ kiểm ảnh rồi đổi ra URL. Không gửi cùng imageUrl',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString({ message: 'imageKey phải là chuỗi' })
  @IsNotEmpty({ message: 'imageKey không được để trống' })
  @MaxLength(255, { message: 'imageKey dài tối đa 255 ký tự' })
  @NotContains('\0')
  imageKey?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    description: 'Mô tả ảnh danh mục cho trình đọc màn hình; null để xoá',
  })
  @Transform(nullableTrim)
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'imageAlt phải là chuỗi' })
  @MaxLength(200, { message: 'imageAlt dài tối đa 200 ký tự' })
  imageAlt?: string | null;

  @ApiProperty({
    description:
      'Thời điểm cập nhật dự kiến (ISO 8601 mili-giây UTC kết thúc bằng Z) dùng làm token CAS',
    example: '2026-11-10T08:00:00.000Z',
  })
  @IsString()
  @IsNotEmpty()
  @IsStrictIsoDateString()
  expectedUpdatedAt!: string;
}
