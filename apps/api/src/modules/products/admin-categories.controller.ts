import { Body, Controller, Get, Header, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';

import { CurrentUser, type CurrentUserType, RequireRoles, RoleCode } from '../auth/index.js';
import { AdminCategoriesService } from './admin-categories.service.js';
import { AdminCategoryDetail, AdminCategoryNode } from './dto/admin-category.response.js';
import {
  AdminCategoryIdParam,
  AdminCategoryVisibilityResponse,
  ChangeCategoryVisibilityDto,
} from './dto/change-category-visibility.dto.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { SearchDictionaryService } from './search/search-dictionary.service.js';

@ApiTags('admin-categories')
@Controller('admin/categories')
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập' })
@ApiForbiddenResponse({ description: 'Cần vai trò ADMIN hoặc STAFF' })
@ApiBadRequestResponse({ description: 'Query/body/UUID không hợp lệ; tham số lạ bị từ chối' })
export class AdminCategoriesController {
  constructor(
    private readonly categories: AdminCategoriesService,
    private readonly dictionary: SearchDictionaryService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Cây danh mục quản trị, bao gồm cả danh mục ẩn, đếm sản phẩm trực tiếp và cả nhánh',
  })
  @ApiOkResponse({ type: [AdminCategoryNode] })
  tree(): Promise<AdminCategoryNode[]> {
    return this.categories.tree();
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Chi tiết danh mục quản trị theo UUID, thông tin cha–con và số đếm sản phẩm',
  })
  @ApiOkResponse({ type: AdminCategoryDetail })
  @ApiNotFoundResponse({ description: 'UUID hợp lệ nhưng danh mục không tồn tại' })
  detail(@Param() { id }: AdminCategoryIdParam): Promise<AdminCategoryDetail> {
    return this.categories.findById(id);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Tạo danh mục mới (mặc định ẩn isActive=false), idempotent theo UUID v4',
  })
  @ApiCreatedResponse({ type: AdminCategoryDetail })
  @ApiNotFoundResponse({ description: 'Danh mục cha không tồn tại' })
  @ApiConflictResponse({ description: 'Trùng slug hoặc trùng UUID với nội dung khác' })
  @ApiUnprocessableEntityResponse({
    description: 'Vi phạm cây 2 cấp hoặc danh mục cha đang có sản phẩm trực tiếp',
  })
  async create(@Body() input: CreateCategoryDto): Promise<AdminCategoryDetail> {
    // Tu dien tim kiem sinh tu bang categories: nap lai ngay, khong cho het TTL.
    const created = await this.categories.create(input);
    this.dictionary.invalidate();
    return created;
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Cập nhật tên, thứ tự, danh mục cha, ảnh (imageUrl hoặc imageKey từ phiếu tải ảnh quản trị) với CAS (slug giữ bất biến)',
  })
  @ApiOkResponse({ type: AdminCategoryDetail })
  @ApiNotFoundResponse({ description: 'Không tìm thấy danh mục hoặc danh mục cha' })
  @ApiConflictResponse({ description: 'Xung đột phiên bản CAS: tải lại và xác nhận lại' })
  @ApiUnprocessableEntityResponse({
    description:
      'Vi phạm cây 2 cấp, tự làm cha, hoặc cha mục tiêu đang có sản phẩm; ảnh imageKey sai, quá hạn hay không thuộc phiên của bạn (INVALID_MEDIA)',
  })
  @ApiServiceUnavailableResponse({ description: 'Kho ảnh tắt hoặc lỗi khi kiểm imageKey' })
  async update(
    @Param() { id }: AdminCategoryIdParam,
    @Body() input: UpdateCategoryDto,
    @CurrentUser() user: CurrentUserType,
  ): Promise<AdminCategoryDetail> {
    const updated = await this.categories.update(id, input, user.id);
    this.dictionary.invalidate();
    return updated;
  }

  @Patch(':id/visibility')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Ẩn hoặc hiện danh mục, kiểm soát tương tranh lạc quan (CAS) bằng expectedUpdatedAt',
  })
  @ApiOkResponse({ type: AdminCategoryVisibilityResponse })
  @ApiNotFoundResponse({ description: 'Không tìm thấy danh mục' })
  @ApiConflictResponse({ description: 'Xung đột phiên bản: tải lại và xác nhận lại' })
  async changeVisibility(
    @Param() { id }: AdminCategoryIdParam,
    @Body() input: ChangeCategoryVisibilityDto,
  ): Promise<AdminCategoryVisibilityResponse> {
    const changed = await this.categories.changeVisibility(id, input);
    this.dictionary.invalidate();
    return changed;
  }
}
