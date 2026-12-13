import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { RequireRoles, RoleCode } from '../auth/index.js';
import { AdminAuditLogsService } from './admin-audit-logs.service.js';
import { AuditLogPageResponse } from './dto/audit-log.response.js';
import { ListAuditLogsQuery } from './dto/list-audit-logs.query.js';

@ApiTags('admin-audit-logs')
@ApiBearerAuth()
@Controller('admin/audit-logs')
@RequireRoles(RoleCode.ADMIN)
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập' })
@ApiForbiddenResponse({ description: 'Chỉ quản trị viên (ADMIN) mới xem được nhật ký thao tác' })
@ApiBadRequestResponse({ description: 'Tham số lọc nhật ký không hợp lệ' })
export class AdminAuditLogsController {
  constructor(private readonly auditLogs: AdminAuditLogsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AuditLogPageResponse })
  list(@Query() query: ListAuditLogsQuery): Promise<AuditLogPageResponse> {
    return this.auditLogs.list(query);
  }
}
