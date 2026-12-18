import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import {
  AuthGuard,
  CurrentUser,
  type CurrentUserType,
  RequireRoles,
  RoleCode,
  RolesGuard,
} from '../auth/index.js';
import {
  LIBRARY_FOLDERS,
  type LibraryFolder,
  LibraryPageResponse,
  UploadsService,
  UploadTicketResponse,
} from '../uploads/index.js';
import { AdminShopSettingsResponse, UpdateShopSettingsDto } from './dto/settings.dto.js';
import { ShopSettingsService } from './shop-settings.service.js';

@ApiTags('admin-settings')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Yêu cầu quyền quản trị (ADMIN)' })
@UseGuards(AuthGuard, RolesGuard)
@RequireRoles(RoleCode.ADMIN)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(
    private readonly settings: ShopSettingsService,
    private readonly uploads: UploadsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đọc toàn bộ cài đặt cửa hàng và CMS trang chủ (Admin)' })
  @ApiOkResponse({ type: AdminShopSettingsResponse })
  get(): Promise<AdminShopSettingsResponse> {
    return this.settings.getAdminSettings();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cập nhật thông tin cửa hàng, ngưỡng vận hành và CMS trang chủ' })
  @ApiOkResponse({ type: AdminShopSettingsResponse })
  @ApiConflictResponse({ description: 'Cài đặt đã bị thay đổi từ phiên khác (SETTINGS_CONFLICT)' })
  update(
    @Body() dto: UpdateShopSettingsDto,
    @CurrentUser() user: CurrentUserType,
  ): Promise<AdminShopSettingsResponse> {
    return this.settings.updateSettings(dto, user.id);
  }

  @Post('upload-tickets')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cấp phiếu tải ảnh banner trang chủ cho quản trị viên' })
  @ApiOkResponse({ type: UploadTicketResponse })
  @ApiServiceUnavailableResponse({ description: 'Máy chủ chưa cấu hình kho lưu ảnh' })
  createUploadTicket(@CurrentUser() user: CurrentUserType): Promise<UploadTicketResponse> {
    return this.uploads.ticket(user.id, 'homepage');
  }

  @Get('media-library')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Thư viện ảnh đã có trên kho (trang chủ, sản phẩm) để chọn cho ô CMS; cache 5 phút',
  })
  @ApiQuery({ name: 'folder', enum: LIBRARY_FOLDERS, required: false })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'fresh', required: false, description: '1 = bỏ qua cache' })
  @ApiOkResponse({ type: LibraryPageResponse })
  @ApiServiceUnavailableResponse({ description: 'UPLOADS_DISABLED hoặc UPLOADS_UNAVAILABLE' })
  mediaLibrary(
    @Query('folder') folder = 'homepage',
    @Query('cursor') cursor?: string,
    @Query('fresh') fresh?: string,
  ): Promise<LibraryPageResponse> {
    if (!(LIBRARY_FOLDERS as readonly string[]).includes(folder)) {
      throw new BadRequestException({ error: 'INVALID_FOLDER', message: 'folder không hợp lệ' });
    }
    if (cursor !== undefined && (cursor.length > 200 || !/^[\w=+/-]+$/u.test(cursor))) {
      throw new BadRequestException({ error: 'INVALID_CURSOR', message: 'cursor không hợp lệ' });
    }
    return this.uploads.listLibrary(folder as LibraryFolder, cursor ?? null, {
      fresh: fresh === '1',
    });
  }
}
