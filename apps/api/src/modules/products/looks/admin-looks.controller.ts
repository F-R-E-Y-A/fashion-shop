import { Body, Controller, Delete, Get, Header, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';

import { RequireRoles, RoleCode } from '../../auth/index.js';
import { AdminLooksService } from './admin-looks.service.js';
import {
  AdminLookIdParam,
  CreateLookDto,
  ListAdminLooksQuery,
  UpdateLookDto,
} from './dto/admin-look.dto.js';
import { AdminLookPage, AdminLookResponse } from './dto/admin-look.response.js';

const UNPROCESSABLE =
  'Sản phẩm không tồn tại (LOOK_PRODUCT_NOT_FOUND), màu không thuộc sản phẩm (LOOK_COLOR_NOT_FOUND) hoặc dịp không bật (OCCASION_NOT_FOUND)';

/** Quan tri bo phoi (ADR-217), cung quyen quan tri catalog. */
@ApiTags('admin-looks')
@Controller('admin/looks')
@RequireRoles(RoleCode.ADMIN)
@ApiBadRequestResponse({ description: 'Query/body/UUID không hợp lệ; trường lạ bị từ chối' })
export class AdminLooksController {
  constructor(private readonly looks: AdminLooksService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Danh sách bộ phối, kể cả bộ đang tắt, theo thứ tự hiển thị' })
  @ApiOkResponse({ type: AdminLookPage })
  list(@Query() query: ListAdminLooksQuery): Promise<AdminLookPage> {
    return this.looks.list(query);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Chi tiết một bộ phối' })
  @ApiOkResponse({ type: AdminLookResponse })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bộ phối' })
  detail(@Param() { id }: AdminLookIdParam): Promise<AdminLookResponse> {
    return this.looks.findById(id);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tạo bộ phối (nguồn ADMIN)' })
  @ApiCreatedResponse({ type: AdminLookResponse })
  @ApiConflictResponse({ description: 'Slug đã dùng (LOOK_SLUG_TAKEN)' })
  @ApiUnprocessableEntityResponse({ description: UNPROCESSABLE })
  create(@Body() dto: CreateLookDto): Promise<AdminLookResponse> {
    return this.looks.create(dto);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Sửa bộ phối; gửi items thì thay cả danh sách món. Bộ chuyển sang nguồn ADMIN',
  })
  @ApiOkResponse({ type: AdminLookResponse })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bộ phối' })
  @ApiConflictResponse({ description: 'expectedUpdatedAt lệch bản mới nhất (LOOK_CONFLICT)' })
  @ApiUnprocessableEntityResponse({ description: UNPROCESSABLE })
  update(
    @Param() { id }: AdminLookIdParam,
    @Body() dto: UpdateLookDto,
  ): Promise<AdminLookResponse> {
    return this.looks.update(id, dto);
  }

  @Delete(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Xoá mềm: tắt bộ (isActive=false, nguồn ADMIN), không xoá dòng; bật lại bằng PATCH',
  })
  @ApiOkResponse({ type: AdminLookResponse })
  @ApiNotFoundResponse({ description: 'Không tìm thấy bộ phối' })
  remove(@Param() { id }: AdminLookIdParam): Promise<AdminLookResponse> {
    return this.looks.remove(id);
  }
}
