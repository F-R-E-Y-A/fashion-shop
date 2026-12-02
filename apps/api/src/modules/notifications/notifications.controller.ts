import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { SkipGlobalRateLimit } from '../../common/rate-limit/skip-global-rate-limit.decorator.js';
import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
import {
  CUSTOMER_NOTIFICATION_TYPES,
  ListNotificationsQuery,
  NotificationListResponse,
  NotificationPreferenceResponse,
  NotificationResponse,
  NotificationType,
  UpdateNotificationPreference,
} from './dto/notification.dto.js';
import { NotificationStream } from './notification-stream.service.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly streams: NotificationStream,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy danh sách thông báo của tài khoản hiện tại' })
  @ApiOkResponse({ type: NotificationListResponse })
  list(
    @CurrentUser() user: CurrentUserType,
    @Query() query: ListNotificationsQuery,
  ): Promise<NotificationListResponse> {
    return this.notifications.listUser(user.id, query);
  }

  @Get('unread-count')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy số lượng thông báo chưa đọc của tài khoản' })
  getUnreadCount(@CurrentUser() user: CurrentUserType): Promise<{ unreadCount: number }> {
    return this.notifications.getUnreadCount(user.id, false);
  }

  @Patch(':id/read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đánh dấu một thông báo là đã đọc' })
  @ApiOkResponse({ type: NotificationResponse })
  markAsRead(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationResponse> {
    return this.notifications.markAsRead(id, user.id, false);
  }

  @Post('mark-all-read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đánh dấu tất cả thông báo của tài khoản là đã đọc' })
  markAllAsRead(@CurrentUser() user: CurrentUserType): Promise<{ count: number }> {
    return this.notifications.markAllAsRead(user.id, false);
  }

  @Get('preferences')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy cài đặt thông báo trong ứng dụng' })
  @ApiOkResponse({ type: [NotificationPreferenceResponse] })
  getPreferences(@CurrentUser() user: CurrentUserType) {
    return this.notifications.getPreferences(user.id);
  }

  @Patch('preferences/:type')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Bật hoặc tắt một loại thông báo trong ứng dụng' })
  @ApiOkResponse({ type: NotificationPreferenceResponse })
  setPreference(
    @CurrentUser() user: CurrentUserType,
    @Param('type', new ParseEnumPipe(NotificationType)) type: NotificationType,
    @Body() input: UpdateNotificationPreference,
  ) {
    if (!CUSTOMER_NOTIFICATION_TYPES.some((candidate) => candidate === type)) {
      throw new BadRequestException('Loại thông báo này chỉ dành cho quản trị viên.');
    }
    return this.notifications.setPreference(user.id, type, input.enabled);
  }

  @SkipGlobalRateLimit()
  @Get('stream')
  @ApiProduces('text/event-stream')
  @ApiHeader({ name: 'Last-Event-ID', required: false })
  @ApiOperation({ summary: 'Theo dõi thông báo thời gian thực qua Server-Sent Events (SSE)' })
  stream(
    @CurrentUser() user: CurrentUserType,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res() response: Response,
  ) {
    return this.streams.open(response, user.id, false, lastEventId, authorization);
  }
}
