import {
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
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
import { CurrentUser, type CurrentUserType, RequireRoles, RoleCode } from '../auth/index.js';
import {
  ListNotificationsQuery,
  NotificationListResponse,
  NotificationResponse,
} from './dto/notification.dto.js';
import { NotificationStream } from './notification-stream.service.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Admin Notifications')
@ApiBearerAuth()
@Controller('admin/notifications')
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
export class AdminNotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly streams: NotificationStream,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy danh sách thông báo quản trị viên' })
  @ApiOkResponse({ type: NotificationListResponse })
  list(
    @CurrentUser() user: CurrentUserType,
    @Query() query: ListNotificationsQuery,
  ): Promise<NotificationListResponse> {
    return this.notifications.listUser(user.id, query, true);
  }

  @Get('unread-count')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lấy số lượng thông báo quản trị viên chưa đọc' })
  getUnreadCount(@CurrentUser() user: CurrentUserType): Promise<{ unreadCount: number }> {
    return this.notifications.getUnreadCount(user.id, true);
  }

  @Patch(':id/read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đánh dấu một thông báo quản trị viên là đã đọc' })
  @ApiOkResponse({ type: NotificationResponse })
  markAsRead(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationResponse> {
    return this.notifications.markAsRead(id, user.id, true);
  }

  @Post('mark-all-read')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Đánh dấu tất cả thông báo quản trị viên là đã đọc' })
  markAllAsRead(@CurrentUser() user: CurrentUserType): Promise<{ count: number }> {
    return this.notifications.markAllAsRead(user.id, true);
  }

  @SkipGlobalRateLimit()
  @Get('stream')
  @ApiProduces('text/event-stream')
  @ApiHeader({ name: 'Last-Event-ID', required: false })
  @ApiOperation({ summary: 'Theo dõi thông báo quản trị viên theo thời gian thực (SSE)' })
  stream(
    @CurrentUser() user: CurrentUserType,
    @Headers('last-event-id') lastEventId: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res() response: Response,
  ) {
    return this.streams.open(response, user.id, true, lastEventId, authorization);
  }
}
