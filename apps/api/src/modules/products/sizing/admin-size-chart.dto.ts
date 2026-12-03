import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { PageQuery } from '../../../common/pagination/page.query.js';
import {
  type ChartFit,
  chartFits,
  ChartSizeResponse,
  MeasurementResponse,
  SizeChartResponse,
} from './sizing.dto.js';

export class AdminChartCellDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() sizeId!: string;
  @ApiProperty() @IsString() @Length(1, 32) measurementCode!: string;
  @ApiProperty({ minimum: 1, maximum: 400 }) @IsInt() @Min(1) @Max(400) minValue!: number;
  @ApiProperty({ minimum: 1, maximum: 400 }) @IsInt() @Min(1) @Max(400) maxValue!: number;
}

export class WriteSizeChartDto {
  @ApiProperty()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 120)
  name!: string;

  @ApiProperty({ enum: chartFits }) @IsIn(chartFits) fit!: ChartFit;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  note?: string | null;

  @ApiProperty() @IsBoolean() isActive!: boolean;

  @ApiProperty({ type: [AdminChartCellDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @ValidateNested({ each: true })
  @Type(() => AdminChartCellDto)
  entries!: AdminChartCellDto[];
}

export class UpdateSizeChartDto extends WriteSizeChartDto {
  @ApiProperty({ description: 'Phiên bản đọc trước khi chỉnh sửa' })
  @IsInt()
  @Min(1)
  @Max(2147483646)
  version!: number;
}

export class AssignSizeChartDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsUUID()
  sizeChartId!: string | null;
}

export class AdminSizeChartResponse extends SizeChartResponse {
  @ApiProperty({ type: String, nullable: true }) categoryId!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() version!: number;
}

export class AdminChartSummary {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: chartFits }) fit!: ChartFit;
  @ApiProperty() isActive!: boolean;
}

export class ChartCategoryOption {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ type: String, nullable: true }) defaultSizeChartId!: string | null;
}

export class AdminChartOptions {
  @ApiProperty({ type: [ChartCategoryOption] }) categories!: ChartCategoryOption[];
  @ApiProperty({ type: [ChartSizeResponse] }) sizes!: ChartSizeResponse[];
  @ApiProperty({ type: [MeasurementResponse] }) measurements!: MeasurementResponse[];
}

export class ChartProductResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) sizeChartId!: string | null;
  @ApiProperty() inherited!: boolean;
}

export class ChartProductPage {
  @ApiProperty({ type: [ChartProductResponse] }) items!: ChartProductResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
}

export class AdminChartPage {
  @ApiProperty({ type: [AdminChartSummary] }) items!: AdminChartSummary[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
}

export class SizeChartPageQuery extends PageQuery {
  @ApiPropertyOptional({ minimum: 1, maximum: 100000, default: 1 })
  @IsInt()
  @Min(1)
  @Max(100000)
  override page = 1;
}
