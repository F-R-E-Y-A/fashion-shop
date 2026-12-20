import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import type { Env } from '../../infra/config/env.js';
import {
  AuthGuard,
  clearRefreshCookieOptions,
  CurrentUser,
  type CurrentUserType,
  isSecureCookieEnvironment,
  REFRESH_TOKEN_COOKIE_NAME,
} from '../auth/index.js';
import { AccountPrivacyService } from './account-privacy.service.js';
import {
  DeleteAccountRequest,
  DeleteAccountResponse,
  UserDataExportResponse,
} from './dto/privacy.dto.js';
import { NoStoreInterceptor } from './no-store.interceptor.js';

/**
 * Quyen du lieu ca nhan cua khach (HT-06, viec 90): xuat JSON du lieu va tu xoa tai khoan kem
 * an danh hoa don hang. Phan hoi chua PII nen luon gan `Cache-Control: no-store`.
 */
@ApiTags('users')
@Controller('users/me')
@UseGuards(AuthGuard)
@UseInterceptors(NoStoreInterceptor)
@ApiUnauthorizedResponse({ description: 'Chua dang nhap hoac phien khong con hop le' })
export class AccountPrivacyController {
  constructor(
    private readonly privacy: AccountPrivacyService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('data-export')
  @ApiOperation({ summary: 'Xuat toan bo du lieu ca nhan cua chinh minh dang JSON' })
  @ApiOkResponse({ type: UserDataExportResponse })
  exportMyData(@CurrentUser() user: CurrentUserType): Promise<UserDataExportResponse> {
    return this.privacy.exportMyData(user.id);
  }

  @Post('delete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Tu xoa tai khoan vinh vien va an danh hoa don hang cu (yeu cau mat khau hien tai)',
  })
  @ApiOkResponse({ type: DeleteAccountResponse })
  @ApiBadRequestResponse({ description: 'CURRENT_PASSWORD_INVALID: mat khau hien tai khong dung' })
  @ApiConflictResponse({
    description:
      'ACTIVE_ORDERS_EXIST, ACTIVE_RETURNS_EXIST hoac REFUND_OUTSTANDING: con don/tra hang/tien hoan chua xong',
  })
  @ApiUnprocessableEntityResponse({
    description: 'CANNOT_DELETE_ADMIN: khong the tu xoa tai khoan quan tri vien',
  })
  async deleteMyAccount(
    @CurrentUser() user: CurrentUserType,
    @Body() body: DeleteAccountRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DeleteAccountResponse> {
    const result = await this.privacy.deleteMyAccount(user.id, body.password);
    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      clearRefreshCookieOptions(
        isSecureCookieEnvironment(this.config.get('NODE_ENV', { infer: true })),
      ),
    );
    return result;
  }
}
