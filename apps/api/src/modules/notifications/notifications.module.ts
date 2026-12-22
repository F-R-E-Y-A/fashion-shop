import { Module } from '@nestjs/common';

import { MailModule } from '../../infra/mail/mail.module.js';
import { RedisModule } from '../../infra/redis/redis.module.js';
import { AuthModule } from '../auth/index.js';
import { CartModule } from '../cart/index.js';
import { InventoryModule } from '../inventory/index.js';
import { ProductsModule } from '../products/index.js';
import { PromotionsModule } from '../promotions/index.js';
import { SettingsModule } from '../settings/index.js';
import { AdminNotificationsController } from './admin-notifications.controller.js';
import { BackInStockController } from './back-in-stock.controller.js';
import { BackInStockService } from './back-in-stock.service.js';
import { CartAlertsService } from './cart-alerts.service.js';
import { EmailOutboxService } from './email-outbox.service.js';
import { NotificationBus } from './notification-bus.service.js';
import { NotificationReminders } from './notification-reminders.worker.js';
import { NotificationStream } from './notification-stream.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { WelcomeEmailListener } from './welcome-email.listener.js';

@Module({
  imports: [
    AuthModule,
    MailModule,
    RedisModule,
    InventoryModule,
    PromotionsModule,
    ProductsModule,
    CartModule,
    SettingsModule,
  ],
  controllers: [NotificationsController, AdminNotificationsController, BackInStockController],
  providers: [
    NotificationsService,
    NotificationBus,
    NotificationStream,
    EmailOutboxService,
    NotificationReminders,
    BackInStockService,
    CartAlertsService,
    WelcomeEmailListener,
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
