import { ApiProperty } from '@nestjs/swagger';

import { CategoryCrumbResponse } from './product-detail.response.js';

export class CategoryNodeResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({
    description:
      'So san pham hien thi duoc; danh muc cha tinh ca cac danh muc con. Giao dien an danh muc co 0',
  })
  productCount!: number;
  @ApiProperty({ type: () => CategoryNodeResponse, isArray: true })
  children!: CategoryNodeResponse[];
}

/** Danh muc con tren trang danh muc (ADR-216): kem so mon va anh do quan tri dat. */
export class CategoryChildResponse extends CategoryCrumbResponse {
  @ApiProperty({ description: 'So san pham hien thi duoc trong danh muc con' })
  productCount!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Anh danh muc do quan tri dat; null khi chua co',
  })
  imageUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) imageAlt!: string | null;
}

export class CategoryDetailResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Anh danh muc do quan tri dat (ADR-216); null khi chua co, giao dien tu chon anh thay',
  })
  imageUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) imageAlt!: string | null;
  @ApiProperty({ type: [CategoryCrumbResponse] }) breadcrumb!: CategoryCrumbResponse[];
  @ApiProperty({ type: [CategoryChildResponse] }) children!: CategoryChildResponse[];
}
