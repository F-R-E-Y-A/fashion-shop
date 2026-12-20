import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

export class AddToCartDto {
  @IsUUID()
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  quantity!: number;

  @ApiPropertyOptional({
    description:
      'Mua ngay: chỉ chọn đúng biến thể này với số lượng đã chọn và bỏ chọn các món khác trong giỏ',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  buyNow?: boolean;
}

export class UpdateCartItemDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  quantity?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isSelected?: boolean;

  /** Doi dong gio sang bien the khac CUNG san pham (doi mau, co). Khong gui kem quantity, isSelected. */
  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  toVariantId?: string;

  @ApiPropertyOptional({ description: 'Giá mới khách đã xem và xác nhận', example: '329000' })
  @ValidateIf((_object, value) => value !== undefined)
  @Matches(/^\d+(\.\d{1,2})?$/)
  acknowledgePrice?: string;
}

export class CartSelectionDto {
  @ApiProperty()
  @IsBoolean()
  isSelected!: boolean;
}

export class RemoveCartItemsDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  variantIds!: string[];
}
