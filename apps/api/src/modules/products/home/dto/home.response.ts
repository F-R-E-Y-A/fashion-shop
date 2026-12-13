import { ApiProperty } from '@nestjs/swagger';

import { HomepageHeroResponse } from '../../../settings/index.js';
import { ProductResponse } from '../../dto/product.response.js';
import { ProductOccasionResponse } from '../../dto/product-detail.response.js';
import { LookResponse } from '../../looks/dto/look.response.js';

export class HomeAudienceSummary {
  @ApiProperty({ enum: ['nu', 'nam'] }) value!: 'nu' | 'nam';
  @ApiProperty({ example: 'Nữ' }) label!: string;
  @ApiProperty({ description: 'Số món đang bán của đối tượng' }) count!: number;
}

export class HomeSummaryResponse {
  @ApiProperty({ description: 'Tổng số món đang bán trên cửa hàng' }) productCount!: number;
  @ApiProperty({ type: [HomeAudienceSummary], description: 'Chỉ đối tượng có ít nhất một món' })
  audiences!: HomeAudienceSummary[];
}

export class HomeOccasionTileResponse {
  @ApiProperty({ description: 'id ô trong cấu hình trang chủ' }) id!: string;
  @ApiProperty({ type: ProductOccasionResponse }) occasion!: ProductOccasionResponse;
  @ApiProperty({ description: 'Nhãn cấu hình; cấu hình để trống thì là tên dịp' })
  label!: string;
  @ApiProperty({ description: 'Số món đang bán của dịp' }) count!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Ảnh cấu hình; không có thì ảnh món bán chạy/mới nhất của dịp, ưu tiên ảnh người mặc (kind=MODEL)',
  })
  imageUrl!: string | null;
  @ApiProperty({ example: '/tim-kiem?occasions=cong-so' }) href!: string;
}

export class HomeCategoryChildResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() productCount!: number;
}

export class HomeCategoryTileResponse {
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Gồm cả món của danh mục con' }) productCount!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'categories.image_url; không có thì ảnh người mặc của món bán chạy, không có nữa thì ảnh món bán chạy',
  })
  imageUrl!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Chỉ có khi dùng ảnh danh mục; ảnh lấy từ món thì null (ảnh trang trí)',
  })
  imageAlt!: string | null;
  @ApiProperty({ type: [HomeCategoryChildResponse], description: 'Chỉ danh mục con có món' })
  children!: HomeCategoryChildResponse[];
}

export class HomeProductBlockResponse {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() eyebrow!: string;
  @ApiProperty() linkUrl!: string;
  @ApiProperty() linkLabel!: string;
  @ApiProperty({ type: [ProductResponse], description: 'Rỗng vẫn trả khối; giao diện tự quyết' })
  items!: ProductResponse[];
}

export class HomeVisibilityResponse {
  @ApiProperty() showOccasionTiles!: boolean;
  @ApiProperty() showLooks!: boolean;
  @ApiProperty() showCategoryTiles!: boolean;
  @ApiProperty() showAudienceLinks!: boolean;
}

/** Trang chu trong mot loi goi (ADR-218); cache bo nho 60 giay. */
export class HomeResponse {
  @ApiProperty({ type: HomepageHeroResponse }) hero!: HomepageHeroResponse;
  @ApiProperty({ type: HomeSummaryResponse }) summary!: HomeSummaryResponse;
  @ApiProperty({
    type: [HomeOccasionTileResponse],
    description: 'Theo cấu hình; ô của dịp không tồn tại hay đang tắt bị bỏ',
  })
  occasionTiles!: HomeOccasionTileResponse[];
  @ApiProperty({ type: [HomeCategoryTileResponse], description: 'Danh mục gốc có món' })
  categoryTiles!: HomeCategoryTileResponse[];
  @ApiProperty({ type: [LookResponse], description: 'Tối đa 4 bộ phối' })
  looks!: LookResponse[];
  @ApiProperty({
    type: [HomeProductBlockResponse],
    description: 'Khối sản phẩm đang bật theo homepageConfig.productBlocks',
  })
  blocks!: HomeProductBlockResponse[];
  @ApiProperty({ type: HomeVisibilityResponse }) visibility!: HomeVisibilityResponse;
}
