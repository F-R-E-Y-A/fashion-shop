import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/** `cong-so` hoac `CONG_SO` thanh `CONG_SO`; gia tri khac giu de Matches bao 400. */
export const toOccasionParam = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase().replace(/-/g, '_') : value;

export class ListLooksQuery {
  @ApiPropertyOptional({
    enum: ['nam', 'nu'],
    description: 'Lọc theo đối tượng; bộ unisex hoặc không gắn đối tượng vẫn hiện',
  })
  @IsIn(['nam', 'nu'], { message: 'audience chỉ nhận nam hoặc nu' })
  @IsOptional()
  audience?: 'nam' | 'nu';

  @ApiPropertyOptional({
    example: 'cong-so',
    description: 'Mã dịp (bảng occasions); nhận cong-so hoặc CONG_SO',
  })
  @Transform(toOccasionParam)
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Z0-9]+(?:_[A-Z0-9]+)*$/, { message: 'occasion không hợp lệ' })
  @IsOptional()
  occasion?: string;

  @ApiPropertyOptional({ default: 8, minimum: 1, maximum: 24 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  @IsOptional()
  limit = 8;
}

export class ProductLooksQuery {
  @ApiPropertyOptional({ default: 4, minimum: 1, maximum: 12 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  @IsOptional()
  limit = 4;
}
