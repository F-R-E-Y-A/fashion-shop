import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ProductSlugParam } from '../dto/product-slug.param.js';
import { ListLooksQuery, ProductLooksQuery } from './dto/list-looks.query.js';
import { LookResponse } from './dto/look.response.js';
import { LooksService } from './looks.service.js';

/** Bo phoi cong khai (ADR-217); khong can dang nhap. */
@ApiTags('looks')
@Controller()
export class LooksController {
  constructor(private readonly looks: LooksService) {}

  @Get('looks')
  @ApiOperation({
    summary: 'Bộ phối đang bật, mọi món còn bán; món hết hàng vẫn hiện kèm available=false',
  })
  @ApiOkResponse({ type: LookResponse, isArray: true })
  list(@Query() query: ListLooksQuery): Promise<LookResponse[]> {
    return this.looks.list(query);
  }

  @Get('products/:slug/looks')
  @ApiOperation({ summary: 'Bộ phối có chứa sản phẩm này (khối "Gợi ý phối đồ")' })
  @ApiOkResponse({ type: LookResponse, isArray: true })
  @ApiNotFoundResponse({ description: 'Sản phẩm không tồn tại hoặc đang ẩn' })
  forProduct(
    @Param() { slug }: ProductSlugParam,
    @Query() { limit }: ProductLooksQuery,
  ): Promise<LookResponse[]> {
    return this.looks.forProduct(slug, limit);
  }
}
