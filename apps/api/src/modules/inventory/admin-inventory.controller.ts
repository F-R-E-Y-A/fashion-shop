import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentUser, type CurrentUserType, RequireRoles, RoleCode } from '../auth/index.js';
import { AdminInventoryService } from './admin-inventory.service.js';
import {
  AdminAdjustStockDto,
  AdminInventoryDetail,
  AdminInventoryPage,
  AdminLowStockResponse,
  InventoryPageQuery,
  InventoryVariantParam,
  ListAdminInventoryQuery,
  LowStockQuery,
} from './dto/admin-inventory.dto.js';

@ApiTags('admin-inventory')
@ApiBearerAuth()
@Controller('admin/inventory')
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập' })
@ApiForbiddenResponse({ description: 'Cần quyền ADMIN hoặc STAFF' })
@ApiBadRequestResponse({ description: 'UUID hoặc phân trang không hợp lệ' })
export class AdminInventoryController {
  constructor(private readonly inventory: AdminInventoryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminInventoryPage })
  list(@Query() query: ListAdminInventoryQuery) {
    return this.inventory.list(query);
  }

  @Get('low-stock')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminLowStockResponse })
  lowStock(@Query() query: LowStockQuery) {
    return this.inventory.lowStock(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminInventoryDetail })
  @ApiNotFoundResponse({ description: 'Không tìm thấy biến thể' })
  detail(@Param() { id }: InventoryVariantParam, @Query() query: InventoryPageQuery) {
    return this.inventory.detail(id, query);
  }

  @Post(':id/adjust')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminInventoryDetail })
  @ApiNotFoundResponse({ description: 'Không tìm thấy biến thể' })
  @ApiConflictResponse({ description: 'requestKey đã được sử dụng cho thao tác điều chỉnh khác' })
  @ApiBadRequestResponse({
    description: 'Số lượng hoặc lý do không hợp lệ, hoặc nhỏ hơn lượng đang giữ cho đơn hàng',
  })
  adjust(
    @Param() { id }: InventoryVariantParam,
    @Body() dto: AdminAdjustStockDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.inventory.adjust(id, dto, user.id);
  }
}
