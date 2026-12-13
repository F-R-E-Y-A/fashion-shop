import { ApiProperty } from '@nestjs/swagger';

import { ATTRIBUTE_SOURCE_VALUES, type AttributeSourceValue } from '../../dto/catalog-enums.js';
import { ProductOccasionResponse } from '../../dto/product-detail.response.js';
import { LOOK_AUDIENCES, type LookAudience } from './look.response.js';

export class AdminLookItem {
  @ApiProperty({ format: 'uuid' }) productId!: string;
  @ApiProperty() productSlug!: string;
  @ApiProperty() productName!: string;
  @ApiProperty({ type: Number, nullable: true }) styleNumber!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'Ảnh đầu (của màu gợi ý nếu có)' })
  imageUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) colorCode!: string | null;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({
    description: 'Sản phẩm đang hiện trên cửa hàng; có món false thì bộ không hiện công khai',
  })
  productVisible!: boolean;
}

export class AdminLookResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ enum: LOOK_AUDIENCES, nullable: true }) audience!: LookAudience | null;
  @ApiProperty({ type: ProductOccasionResponse, nullable: true })
  occasion!: ProductOccasionResponse | null;
  @ApiProperty({ type: String, nullable: true }) coverImageUrl!: string | null;
  @ApiProperty() sortOrder!: number;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({
    enum: ATTRIBUTE_SOURCE_VALUES,
    description: 'RULE: do scripts/seed-looks.ts ghép; ADMIN: quản trị đã tạo hoặc sửa',
  })
  source!: AttributeSourceValue;
  @ApiProperty({ description: 'Bộ hiện được trên cửa hàng: đang bật và mọi món còn bán' })
  publiclyVisible!: boolean;
  @ApiProperty({ type: [AdminLookItem] }) items!: AdminLookItem[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time', description: 'Token CAS khi sửa' }) updatedAt!: string;
}

export class AdminLookPage {
  @ApiProperty({ type: [AdminLookResponse] }) items!: AdminLookResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
}
