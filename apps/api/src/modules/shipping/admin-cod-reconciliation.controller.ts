import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser, type CurrentUserType, RequireRoles, RoleCode } from '../auth/index.js';
import { CodReconciliationService } from './cod-reconciliation.service.js';
import {
  CodReconciliationListResponse,
  CodReconciliationResponse,
  ListCodReconciliationsQuery,
  ResolveCodReconciliationDto,
} from './dto/cod-reconciliation.dto.js';

/** Viec 146 (ADR-204): man doi soat tien thu ho GHN cua admin. */
@ApiTags('admin-shipping')
@ApiBearerAuth()
@RequireRoles(RoleCode.ADMIN)
@Controller('admin/cod-reconciliations')
export class AdminCodReconciliationController {
  constructor(private readonly reconciliation: CodReconciliationService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Danh sách đối soát tiền thu hộ GHN, kèm số dòng theo trạng thái' })
  @ApiOkResponse({ type: CodReconciliationListResponse })
  list(@Query() query: ListCodReconciliationsQuery): Promise<CodReconciliationListResponse> {
    return this.reconciliation.list(query);
  }

  @Post(':orderId/recheck')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Hỏi lại GHN tiền thu hộ của một vận đơn và chấm lại' })
  @ApiCreatedResponse({ type: CodReconciliationResponse })
  recheck(@Param('orderId', ParseUUIDPipe) orderId: string): Promise<CodReconciliationResponse> {
    return this.reconciliation.reconcileOrder(orderId);
  }

  @Post(':orderId/resolve')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Đánh dấu khoản lệch đã xử lý, ghi cách xử lý (không đổi tiền hay đơn)',
  })
  @ApiCreatedResponse({ type: CodReconciliationResponse })
  resolve(
    @CurrentUser() user: CurrentUserType,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: ResolveCodReconciliationDto,
  ): Promise<CodReconciliationResponse> {
    return this.reconciliation.resolve(orderId, user.id, dto.note);
  }
}
