import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  InternalServerErrorException,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { RequireRoles, RoleCode } from '../auth/index.js';
import { AdminReportExportQueryDto, AdminReportQueryDto } from './dto/admin-report-query.dto.js';
import {
  AdminReportRefreshResponse,
  AdminReportSummaryResponse,
} from './dto/admin-report-summary.response.js';
import { ReportingService } from './reporting.service.js';
import { ReportingAggregatorService } from './reporting-aggregator.service.js';

@ApiTags('admin-reporting')
@ApiBearerAuth()
@Controller('admin/reports')
@RequireRoles(RoleCode.ADMIN)
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập' })
@ApiForbiddenResponse({ description: 'Cần quyền ADMIN' })
@ApiBadRequestResponse({ description: 'Tham số bộ lọc không hợp lệ' })
export class AdminReportingController {
  constructor(
    private readonly reportingService: ReportingService,
    private readonly aggregator: ReportingAggregatorService,
  ) {}

  @Get('summary')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminReportSummaryResponse })
  getSummaryReport(@Query() query: AdminReportQueryDto): Promise<AdminReportSummaryResponse> {
    return this.reportingService.getSummaryReport(query);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminReportRefreshResponse })
  async refreshSnapshot(): Promise<AdminReportRefreshResponse> {
    const result = await this.aggregator.refreshSnapshot();
    if (!result.success && !result.skippedDueToLock) {
      throw new InternalServerErrorException(
        result.error ?? 'Không thể làm mới dữ liệu báo cáo lúc này.',
      );
    }
    return {
      status: result.skippedDueToLock ? 'SKIPPED_LOCK' : 'READY',
      snapshotVersion: result.snapshotVersion ?? null,
      asOf: result.asOf ?? null,
    };
  }

  @Get('export')
  @Header('Cache-Control', 'no-store')
  async exportRevenueCsv(
    @Query() query: AdminReportExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { csv, filename } = await this.reportingService.exportRevenueCsv(query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return csv;
  }
}
