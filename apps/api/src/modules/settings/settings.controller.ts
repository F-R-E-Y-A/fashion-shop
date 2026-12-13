import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { PublicShopSettingsResponse } from './dto/settings.dto.js';
import { ShopSettingsService } from './shop-settings.service.js';

@ApiTags('settings')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: ShopSettingsService) {}

  @Get('public')
  @ApiOperation({ summary: 'Đọc thông tin cửa hàng công khai, ngưỡng freeship và CMS trang chủ' })
  @ApiOkResponse({ type: PublicShopSettingsResponse })
  getPublic(): Promise<PublicShopSettingsResponse> {
    return this.settings.getPublicSettings();
  }
}
