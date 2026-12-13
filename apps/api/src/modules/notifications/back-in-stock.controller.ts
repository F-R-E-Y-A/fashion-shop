import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
import { BackInStockService } from './back-in-stock.service.js';
import { BackInStockStatus } from './dto/back-in-stock.dto.js';

/**
 * Bao khi co hang theo bien the (UC-13.4, ADR-194). Can dang nhap vi thong bao va email gui ve tai
 * khoan; dang ky xong thi worker gui dung mot lan roi xoa dang ky.
 */
@ApiTags('back-in-stock')
@ApiBearerAuth()
@Controller('back-in-stock')
@UseGuards(AuthGuard)
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập' })
export class BackInStockController {
  constructor(private readonly backInStock: BackInStockService) {}

  @Get(':variantId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Mình có đang chờ báo có hàng cho biến thể này không' })
  @ApiOkResponse({ type: BackInStockStatus })
  async status(
    @CurrentUser() user: CurrentUserType,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<BackInStockStatus> {
    return { subscribed: await this.backInStock.isSubscribed(user.id, variantId) };
  }

  @Put(':variantId')
  @ApiOperation({
    summary: 'Đăng ký báo khi biến thể đang hết hàng có hàng trở lại; gọi lại vẫn 200',
  })
  @ApiOkResponse({ type: BackInStockStatus })
  @ApiNotFoundResponse({ description: 'Biến thể không tồn tại hoặc ngừng bán' })
  @ApiConflictResponse({
    description: 'VARIANT_IN_STOCK: biến thể còn hàng; BACK_IN_STOCK_LIMIT: đã chờ đủ 20 biến thể',
  })
  async subscribe(
    @CurrentUser() user: CurrentUserType,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<BackInStockStatus> {
    await this.backInStock.subscribe(user.id, variantId);
    return { subscribed: true };
  }

  @Delete(':variantId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Hủy báo có hàng; chưa đăng ký thì vẫn 204' })
  @ApiNoContentResponse({ description: 'Đã hủy' })
  cancel(
    @CurrentUser() user: CurrentUserType,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ): Promise<void> {
    return this.backInStock.cancel(user.id, variantId);
  }
}
