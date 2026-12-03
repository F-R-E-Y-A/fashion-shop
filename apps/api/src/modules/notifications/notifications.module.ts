import { Module } from '@nestjs/common';

import { MailModule } from '../../infra/mail/mail.module.js';
import { RedisModule } from '../../infra/redis/redis.module.js';
import { AuthModule } from '../auth/index.js';
import { InventoryModule } from '../inventory/index.js';
import { PromotionsModule } from '../promotions/index.js';
import { SettingsModule } from '../settings/index.js';
import { AdminNotificationsController } from './admin-notifications.controller.js';
import { EmailOutboxService } from './email-outbox.service.js';
import { NotificationBus } from './notification-bus.service.js';
import { NotificationReminders } from './notification-reminders.worker.js';
import { NotificationStream } from './notification-stream.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [AuthModule, MailModule, RedisModule, InventoryModule, PromotionsModule, SettingsModule],
  controllers: [NotificationsController, AdminNotificationsController],
  providers: [
    NotificationsService,
    NotificationBus,
    NotificationStream,
    EmailOutboxService,
    NotificationReminders,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
