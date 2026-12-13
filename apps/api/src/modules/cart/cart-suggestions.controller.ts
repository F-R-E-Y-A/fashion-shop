import { Controller, Get, Header, Headers, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser, type CurrentUserType } from '../auth/index.js';
import { ProductResponse } from '../products/index.js';
import { CartSuggestionsService } from './cart-suggestions.service.js';
import { CartSuggestionsQuery } from './dto/cart-suggestions.query.js';
import { OptionalAuthGuard } from './optional-auth.guard.js';

/** Goi y mua them (ADR-219): nhan dien khach nhu cac endpoint gio (JWT hoac x-guest-token). */
@ApiTags('cart')
@Controller('cart')
@UseGuards(OptionalAuthGuard)
export class CartSuggestionsController {
  constructor(private readonly suggestions: CartSuggestionsService) {}

  @Get('suggestions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Gợi ý mua thêm theo giỏ: món cùng bộ phối, rồi món danh mục gốc khác cùng đối tượng',
    description:
      'Bỏ món đã trong giỏ và món hết hàng; giỏ trống trả []. Thẻ cùng hình dạng GET /products.',
  })
  @ApiHeader({
    name: 'x-guest-token',
    required: false,
    description: 'Định danh giỏ khách; bắt buộc khi chưa đăng nhập',
  })
  @ApiOkResponse({ type: ProductResponse, isArray: true })
  @ApiBadRequestResponse({ description: 'Khách thiếu hoặc sai x-guest-token; limit sai' })
  list(
    @Query() { limit }: CartSuggestionsQuery,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<ProductResponse[]> {
    return this.suggestions.suggest(user?.id, guestToken, limit);
  }
}
