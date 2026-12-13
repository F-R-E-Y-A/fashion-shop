import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const BULK_PRICE_MODES = ['PERCENT', 'FIXED'] as const;
export type BulkPriceMode = (typeof BULK_PRICE_MODES)[number];

export const BULK_PRICE_TARGETS = ['LIST_PRICE', 'SALE_PRICE'] as const;
export type BulkPriceTarget = (typeof BULK_PRICE_TARGETS)[number];

export class BulkPriceAdjustmentDto {
  @ApiProperty({ enum: BULK_PRICE_MODES, example: 'PERCENT' })
  @IsIn(BULK_PRICE_MODES, { message: 'mode phải là PERCENT hoặc FIXED' })
  mode!: BulkPriceMode;

  @ApiProperty({
    description:
      'Mức điều chỉnh: % (-90..500) khi mode=PERCENT hoặc số tiền VND (-999000000..999000000) khi mode=FIXED',
    example: -10,
  })
  @Type(() => Number)
  @IsNumber({}, { message: 'value phải là số hợp lệ' })
  @Min(-999_000_000, { message: 'value vượt giới hạn dưới' })
  @Max(999_000_000, { message: 'value vượt giới hạn trên' })
  value!: number;

  @ApiPropertyOptional({ enum: BULK_PRICE_TARGETS, default: 'LIST_PRICE' })
  @IsOptional()
  @IsIn(BULK_PRICE_TARGETS, { message: 'target phải là LIST_PRICE hoặc SALE_PRICE' })
  target?: BulkPriceTarget;
}

export class BulkUpdateProductsDto {
  @ApiProperty({ type: [String], description: 'Danh sách UUID sản phẩm (1..100)' })
  @IsArray({ message: 'productIds phải là mảng UUID' })
  @ArrayMinSize(1, { message: 'Cần chọn ít nhất 1 sản phẩm' })
  @ArrayMaxSize(100, { message: 'Chỉ được cập nhật tối đa 100 sản phẩm mỗi lần' })
  @IsUUID('all', { each: true, message: 'Mỗi phần tử trong productIds phải là UUID hợp lệ' })
  productIds!: string[];

  @ApiPropertyOptional({ description: 'Bật/tắt bán hàng loạt' })
  @IsOptional()
  @IsBoolean({ message: 'isActive phải là kiểu boolean' })
  isActive?: boolean;

  @ApiPropertyOptional({ format: 'uuid', description: 'Chuyển sang danh mục lá mới' })
  @IsOptional()
  @IsUUID('all', { message: 'categoryId phải là UUID hợp lệ' })
  categoryId?: string;

  @ApiPropertyOptional({ type: BulkPriceAdjustmentDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BulkPriceAdjustmentDto)
  priceAdjustment?: BulkPriceAdjustmentDto;
}

export class BulkUpdateProductErrorItem {
  @ApiProperty({ format: 'uuid' })
  productId!: string;

  @ApiProperty()
  reason!: string;
}

export class BulkUpdateProductsResponse {
  @ApiProperty()
  updatedCount!: number;

  @ApiProperty()
  variantsUpdated!: number;

  @ApiProperty({ type: [String] })
  skippedIds!: string[];

  @ApiProperty({ type: [BulkUpdateProductErrorItem] })
  errors!: BulkUpdateProductErrorItem[];
}

export class ImportProductsCsvDto {
  @ApiProperty({
    description:
      'Nội dung CSV UTF-8. Cột bắt buộc: name, slug, category_slug, sku, color_code, size_code, list_price',
  })
  @IsString({ message: 'csv phải là chuỗi văn bản' })
  @IsNotEmpty({ message: 'Nội dung CSV không được để trống' })
  @MaxLength(1_000_000, { message: 'Nội dung CSV vượt quá 1MB' })
  csv!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Khi true chỉ kiểm tra hợp lệ và trả về bản xem trước, không ghi vào CSDL',
  })
  @IsOptional()
  @IsBoolean({ message: 'dryRun phải là kiểu boolean' })
  dryRun?: boolean;
}

export class ImportProductsCsvRowResult {
  @ApiProperty()
  rowNumber!: number;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty({ enum: ['created', 'updated', 'error'] })
  status!: 'created' | 'updated' | 'error';

  @ApiPropertyOptional()
  message?: string;
}

export class ImportProductsCsvResponse {
  @ApiProperty()
  dryRun!: boolean;

  @ApiProperty()
  totalRows!: number;

  @ApiProperty()
  createdCount!: number;

  @ApiProperty()
  updatedCount!: number;

  @ApiProperty()
  errorCount!: number;

  @ApiProperty({ type: [ImportProductsCsvRowResult] })
  results!: ImportProductsCsvRowResult[];
}
