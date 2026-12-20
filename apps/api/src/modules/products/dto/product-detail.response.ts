import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { COLOR_FAMILY_KEYS, type ColorFamily } from '../search/color-family.js';
import { SizeChartResponse } from '../sizing/sizing.dto.js';
import {
  IMAGE_KIND_VALUES,
  type ImageKindValue,
  PRODUCT_FIT_VALUES,
  type ProductFitValue,
} from './catalog-enums.js';
import { ProductResponse } from './product.response.js';

export class CategoryCrumbResponse {
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

export class ProductColorResponse {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) hex!: string | null;
  @ApiProperty({
    enum: COLOR_FAMILY_KEYS,
    enumName: 'ColorFamily',
    example: 'xanh-duong',
    description:
      'Ho mau phan theo ten mau, cung khoa voi bo loc colors= (BUG-068): trang chi tiet mo tu ket qua loc theo ho thi chon mau co family nay',
  })
  family!: ColorFamily;
}

export class ProductImageResponse {
  @ApiProperty() url!: string;
  @ApiPropertyOptional({ nullable: true }) alt!: string | null;
  @ApiPropertyOptional({ nullable: true }) colorCode!: string | null;
  @ApiProperty({
    enum: IMAGE_KIND_VALUES,
    enumName: 'ImageKind',
    nullable: true,
    description:
      'Loai anh do quan tri gan: MODEL nguoi mac, FLAT trai phang, DETAIL can canh; null chua phan loai',
  })
  kind!: ImageKindValue | null;
}

/** Dip mac dang bat cua san pham, theo thu tu hien thi (ADR-216). */
export class ProductOccasionResponse {
  @ApiProperty({ example: 'CONG_SO' }) code!: string;
  @ApiProperty({ example: 'Công sở' }) name!: string;
}

export class ProductVariantResponse {
  @ApiProperty() id!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() colorCode!: string;
  @ApiProperty() sizeCode!: string;
  @ApiProperty() price!: string;
  @ApiPropertyOptional({ nullable: true }) listPrice!: string | null;
  @ApiProperty({ nullable: true, description: 'Ton kha dung; null khi chua co du lieu kho' })
  availableQuantity!: number | null;
}

export class ProductDetailResponse extends ProductResponse {
  @ApiPropertyOptional({ nullable: true }) material!: string | null;
  @ApiPropertyOptional({ nullable: true }) careInstructions!: string | null;
  @ApiProperty({
    enum: PRODUCT_FIT_VALUES,
    enumName: 'ProductFit',
    nullable: true,
    description: 'Dang mac; null khi chua biet',
  })
  fit!: ProductFitValue | null;
  @ApiProperty({ type: [ProductOccasionResponse] }) occasions!: ProductOccasionResponse[];
  @ApiProperty({ type: [CategoryCrumbResponse] }) breadcrumb!: CategoryCrumbResponse[];
  @ApiProperty({ type: [ProductColorResponse] }) colors!: ProductColorResponse[];
  @ApiProperty({ type: [ProductImageResponse] }) images!: ProductImageResponse[];
  @ApiProperty({ type: [ProductVariantResponse] }) variants!: ProductVariantResponse[];
  @ApiProperty({ type: SizeChartResponse, nullable: true }) sizeChart!: SizeChartResponse | null;
}
