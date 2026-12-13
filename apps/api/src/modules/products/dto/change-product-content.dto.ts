import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  NotContains,
  ValidateIf,
} from 'class-validator';

import { ADMIN_CONTENT_FIELDS } from '../product-content.js';
import {
  ATTRIBUTE_SOURCE_VALUES,
  type AttributeSourceValue,
  PRODUCT_FIT_VALUES,
  type ProductFitValue,
} from './catalog-enums.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const nullableTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const notNull = (_: unknown, value: unknown) => value !== null;

export class ChangeProductContentDto {
  @ApiProperty({ minLength: 1, maxLength: 200 })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  @NotContains('\0')
  name!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 20000 })
  @Transform(nullableTrim)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(20000)
  @NotContains('\0')
  description!: string | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 500 })
  @Transform(nullableTrim)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(500)
  @NotContains('\0')
  material!: string | null;

  @ApiProperty({ type: String, nullable: true, maxLength: 5000 })
  @Transform(nullableTrim)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(5000)
  @NotContains('\0')
  careInstructions!: string | null;

  @ApiPropertyOptional({
    enum: PRODUCT_FIT_VALUES,
    enumName: 'ProductFit',
    nullable: true,
    description:
      'Dáng mặc (ADR-216). Bỏ trống: giữ nguyên; null: xoá. Khác hiện trạng thì ghi nguồn ADMIN và luật không ghi đè nữa',
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsIn(PRODUCT_FIT_VALUES, { message: 'fit phải là SLIM, REGULAR, RELAXED hoặc OVERSIZE' })
  fit?: ProductFitValue | null;

  @ApiPropertyOptional({
    type: [String],
    example: ['CONG_SO', 'HANG_NGAY'],
    description:
      'Mã dịp mặc đang bật (GET /admin/products/create-options). Bỏ trống: giữ nguyên; []: xoá hết. Khác hiện trạng thì thay toàn bộ, nguồn ADMIN',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray({ message: 'occasionCodes phải là mảng mã dịp' })
  @ArrayMaxSize(20, { message: 'occasionCodes nhận tối đa 20 mã' })
  @ArrayUnique({ message: 'occasionCodes không được trùng nhau' })
  @IsString({ each: true, message: 'Mỗi mã dịp phải là chuỗi' })
  @Matches(/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/, { each: true, message: 'Mã dịp dạng CONG_SO' })
  @MaxLength(40, { each: true })
  occasionCodes?: string[];

  @ApiProperty({ minimum: 0, maximum: 2147483646 })
  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedVersion!: number;
}

export class AdminProductOccasion {
  @ApiProperty({ example: 'CONG_SO' }) code!: string;
  @ApiProperty({ example: 'Công sở' }) name!: string;
  @ApiProperty({ enum: ATTRIBUTE_SOURCE_VALUES, enumName: 'AttributeSource' })
  source!: AttributeSourceValue;
}

export class AdminProductContent {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) material!: string | null;
  @ApiProperty({ type: String, nullable: true }) careInstructions!: string | null;
  @ApiProperty({ enum: PRODUCT_FIT_VALUES, enumName: 'ProductFit', nullable: true })
  fit!: ProductFitValue | null;
  @ApiProperty({
    enum: ATTRIBUTE_SOURCE_VALUES,
    enumName: 'AttributeSource',
    nullable: true,
    description: 'Nguồn của fit: CRAWL (dữ liệu nguồn), RULE (luật theo tên), ADMIN',
  })
  fitSource!: AttributeSourceValue | null;
  @ApiProperty({ type: [AdminProductOccasion], description: 'Mọi dịp đã gán, kể cả dịp đang tắt' })
  occasions!: AdminProductOccasion[];
  @ApiProperty() contentVersion!: number;
  @ApiProperty({ isArray: true, enum: ADMIN_CONTENT_FIELDS }) adminContentFields!: string[];
}
