import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CatalogFacetsResponse } from '../search/dto/catalog-facets.response.js';
import { SearchInterpretationResponse } from '../search/dto/search-interpretation.response.js';

/**
 * Hinh dang du lieu tra ve cho giao dien.
 *
 * price va imageUrl la cac truong response duoc suy ra tu Catalog normalized:
 * gia thap nhat cua phien ban dang ban va anh dau tien theo thu tu hien thi.
 */
export class ProductResponse {
  @ApiProperty({ enum: ['IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN'] }) stockStatus?:
    'IN_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'So hieu cua shop, hien "No.183" (ADR-216); khong doi khi sua hay an san pham',
  })
  styleNumber!: number | null;
  @ApiPropertyOptional({ nullable: true }) description!: string | null;
  @ApiProperty({
    description:
      'Gia ban thap nhat trong cac bien the dang ban (products.price_from), don vi dong, dang chuoi',
  })
  price!: string;
  @ApiPropertyOptional({
    description: 'true khi cac bien the dang ban co nhieu muc gia khac nhau (hien "Tu X d")',
  })
  hasPriceRange?: boolean;
  @ApiPropertyOptional({
    nullable: true,
    description: 'URL ProductImage dau tien theo sort_order; null neu chua co anh',
  })
  imageUrl!: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description:
      'URL anh thu hai theo sort_order, de doi anh khi re chuot; null neu chi co mot anh',
  })
  hoverImageUrl!: string | null;
  @ApiProperty() categoryName!: string;
  @ApiProperty() categorySlug!: string;
  @ApiPropertyOptional({ nullable: true }) brandName!: string | null;
  @ApiPropertyOptional({ nullable: true }) listPrice!: string | null;
  @ApiProperty({
    type: [String],
    description: 'Ma mau hien thi cua ho mau cac bien the dang ban, toi da 4, khong lap',
  })
  colorSwatches!: string[];
  @ApiProperty({ description: 'So ten mau khac nhau dang ban, khong tinh mau mac dinh' })
  colorCount!: number;
  @ApiProperty({ description: 'Trung binh sao cua danh gia da duyet, 2 chu so; 0 khi chua co' })
  ratingAverage!: number;
  @ApiProperty({ description: 'So danh gia da duyet' })
  ratingCount!: number;
}

/** Goi y khi cau tim chi con danh muc hay doi tuong sau khi bo tu khong khop (UC-03.2/AC19). */
export class RelatedProductsResponse {
  @ApiProperty({ type: [ProductResponse], description: 'Toi da 8 san pham' })
  items!: ProductResponse[];
  @ApiProperty({ description: 'So san pham cua phan con lai cua cau' }) total!: number;
  @ApiProperty({ description: 'Cau da bo cac tu khong khop, vd "áo"; dung de mo trang ket qua do' })
  query!: string;
}

export class ProductListResponse {
  @ApiProperty({ type: [ProductResponse] }) items!: ProductResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
  @ApiPropertyOptional({
    type: SearchInterpretationResponse,
    description: 'Chi co khi co tham so search',
  })
  interpretation?: SearchInterpretationResponse;
  @ApiPropertyOptional({
    type: [String],
    description:
      'Chi co khi co tham so search. Nhan cac buoc da noi truy van vi khong co san pham khop du cac y; rong neu khong phai noi',
  })
  relaxed?: string[];
  @ApiPropertyOptional({
    type: [String],
    description:
      'Chi co khi co tham so search. Loai hang trong cau ma cua hang chua ban (vd. "túi xách"), theo cach khach go; co thi items rong va khong noi truy van (UC-03.2/AC15)',
  })
  unavailable?: string[];
  @ApiPropertyOptional({
    type: [String],
    description:
      'Chi co khi co tham so search. Cum tu trong cau khong san pham nao khop (vd. "hoodie"), theo cach khach go; rong khi moi y deu khop (UC-03.2/AC19)',
  })
  unmatched?: string[];
  @ApiPropertyOptional({
    type: RelatedProductsResponse,
    description:
      'Chi co khi bo `unmatched` di thi cau chi con danh muc hay doi tuong: items rong, day la vai goi y, khong phai ket qua (UC-03.2/AC19)',
  })
  related?: RelatedProductsResponse;
  @ApiPropertyOptional({
    enum: ['hybrid', 'rules'],
    description:
      'Chi co khi co tham so search. hybrid: xep gop luat va ngu nghia (ADR-048); rules: chi theo luat (tat, chua san sang, loi hay xep theo gia)',
  })
  ranking?: 'hybrid' | 'rules';
  @ApiPropertyOptional({
    type: CatalogFacetsResponse,
    description: 'Chi co khi facets=true',
  })
  facets?: CatalogFacetsResponse;
}
