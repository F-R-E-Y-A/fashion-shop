import { ApiProperty } from '@nestjs/swagger';

import { ProductResponse } from '../../dto/product.response.js';
import { ProductOccasionResponse } from '../../dto/product-detail.response.js';

export const LOOK_AUDIENCES = ['nam', 'nu', 'unisex'] as const;
export type LookAudience = (typeof LOOK_AUDIENCES)[number];

export class LookItemResponse {
  @ApiProperty({
    type: ProductResponse,
    description: 'Cùng hình dạng thẻ sản phẩm của GET /products, kèm stockStatus',
  })
  product!: ProductResponse;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Màu gợi ý trong bộ; có thì imageUrl của thẻ là ảnh màu đó (nếu có ảnh)',
  })
  colorCode!: string | null;

  @ApiProperty({ description: 'Thứ tự trong bộ, từ 0' })
  sortOrder!: number;

  @ApiProperty({
    description:
      'false khi món (hoặc màu gợi ý) đã hết hàng; món vẫn hiện để bộ không hụt, giao diện gắn cờ',
  })
  available!: boolean;
}

/** Một bộ phối công khai (ADR-217): chỉ bộ đang bật và mọi món còn bán trên cửa hàng. */
export class LookResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ example: 'Công sở · Nữ 01' }) title!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;

  @ApiProperty({ enum: LOOK_AUDIENCES, nullable: true })
  audience!: LookAudience | null;

  @ApiProperty({
    type: ProductOccasionResponse,
    nullable: true,
    description: 'Dịp của bộ; null khi bộ không gắn dịp hoặc dịp đang tắt',
  })
  occasion!: ProductOccasionResponse | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Ảnh bìa do quản trị đặt; không có thì là ảnh món đầu tiên',
  })
  coverImageUrl!: string | null;

  @ApiProperty({ type: [LookItemResponse] })
  items!: LookItemResponse[];
}
