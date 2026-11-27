import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
import { ProductResponse } from './dto/product.response.js';
import { RecentlyViewedQuery } from './dto/recently-viewed.query.js';
import { RecordProductViewDto } from './dto/record-product-view.dto.js';
import { RecentlyViewedService } from './recently-viewed.service.js';

/**
 * Ghi la mot loi goi rieng, co dang nhap, do giao dien gui khi khach mo trang chi tiet. Khong ghi
 * kem `GET /products/:slug`: duong do cong khai, giao dien nho ket qua nen mo lai khong goi, con bot
 * thi goi ma khong xem (ADR-117).
 */
@ApiTags('recently-viewed')
@Controller('recently-viewed')
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({ description: 'Chua dang nhap' })
@ApiBadRequestResponse({ description: 'Than hoac tham so khong hop le; truong la bi tu choi' })
export class RecentlyViewedController {
  constructor(private readonly recentlyViewed: RecentlyViewedService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'San pham minh da xem, moi nhat truoc; chi san pham con hien thi' })
  @ApiOkResponse({ type: [ProductResponse] })
  list(
    @CurrentUser() user: CurrentUserType,
    @Query() query: RecentlyViewedQuery,
  ): Promise<ProductResponse[]> {
    return this.recentlyViewed.list(user.id, query.limit);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Ghi nhan minh vua xem mot san pham; xem lai thi dua len dau' })
  @ApiNoContentResponse({ description: 'Da ghi' })
  @ApiNotFoundResponse({ description: 'San pham khong ton tai hoac khong con hien thi' })
  record(@CurrentUser() user: CurrentUserType, @Body() body: RecordProductViewDto): Promise<void> {
    return this.recentlyViewed.record(user.id, body.slug);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Xoa toan bo lich su xem cua minh; chua co gi thi van 204' })
  @ApiNoContentResponse({ description: 'Da xoa' })
  clear(@CurrentUser() user: CurrentUserType): Promise<void> {
    return this.recentlyViewed.clear(user.id);
  }
}
