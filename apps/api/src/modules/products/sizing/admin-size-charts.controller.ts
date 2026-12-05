import { Body, Controller, Get, Header, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';

import { RequireRoles, RoleCode } from '../../auth/index.js';
import {
  AdminChartOptions,
  AdminChartPage,
  AdminSizeChartResponse,
  AssignSizeChartDto,
  ChartProductPage,
  SizeChartPageQuery,
  UpdateSizeChartDto,
  WriteSizeChartDto,
} from './admin-size-chart.dto.js';
import { AdminSizeChartsService } from './admin-size-charts.service.js';
import { SizingIdParam } from './sizing.dto.js';

@ApiTags('admin-size-charts')
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
@Controller('admin/size-charts')
export class AdminSizeChartsController {
  constructor(private readonly charts: AdminSizeChartsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminChartPage })
  list(@Query() query: SizeChartPageQuery): Promise<AdminChartPage> {
    return this.charts.list(query);
  }

  @Get('options')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminChartOptions })
  options(): Promise<AdminChartOptions> {
    return this.charts.options();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: AdminSizeChartResponse })
  get(@Param() { id }: SizingIdParam): Promise<AdminSizeChartResponse> {
    return this.charts.get(id);
  }

  @Post()
  @ApiCreatedResponse({ type: AdminSizeChartResponse })
  create(@Body() input: WriteSizeChartDto): Promise<AdminSizeChartResponse> {
    return this.charts.create(input);
  }

  @Put(':id')
  @ApiOkResponse({ type: AdminSizeChartResponse })
  update(
    @Param() { id }: SizingIdParam,
    @Body() input: UpdateSizeChartDto,
  ): Promise<AdminSizeChartResponse> {
    return this.charts.update(id, input);
  }

  @Post(':id/duplicate')
  @ApiCreatedResponse({ type: AdminSizeChartResponse })
  duplicate(@Param() { id }: SizingIdParam): Promise<AdminSizeChartResponse> {
    return this.charts.duplicate(id);
  }

  @Get(':id/products')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ChartProductPage })
  products(
    @Param() { id }: SizingIdParam,
    @Query() query: SizeChartPageQuery,
  ): Promise<ChartProductPage> {
    return this.charts.products(id, query);
  }
}

@ApiTags('admin-size-charts')
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
@Controller('admin/products')
export class AdminProductSizeChartController {
  constructor(private readonly charts: AdminSizeChartsService) {}

  @Put(':id/size-chart')
  @HttpCode(204)
  assign(
    @Param() { id }: SizingIdParam,
    @Body() { sizeChartId }: AssignSizeChartDto,
  ): Promise<void> {
    return this.charts.assign(id, sizeChartId);
  }
}
