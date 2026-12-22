import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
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

/** POST /cart/merge (ADR-237). Khong gui body hay khong gui `intent` thi coi la `browse`. */
export class MergeCartDto {
  @ApiPropertyOptional({
    enum: ['browse', 'checkout'],
    description:
      'browse: mon trung lay so lon hon, kep theo ton. checkout: chi chon mon dang chon o phien khach, dung so luong do; mon cu cua tai khoan bo chon.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['browse', 'checkout'])
  intent?: 'browse' | 'checkout';
}
