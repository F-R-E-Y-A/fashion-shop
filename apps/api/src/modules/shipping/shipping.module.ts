import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/index.js';
import { InventoryModule } from '../inventory/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { OrdersModule } from '../orders/index.js';
import { PaymentsModule } from '../payments/index.js';
import { PromotionsModule } from '../promotions/index.js';
import { SettingsModule } from '../settings/index.js';
import { AdminCodReconciliationController } from './admin-cod-reconciliation.controller.js';
import { AdminShipmentController } from './admin-shipment.controller.js';
import { CodReconciliationService } from './cod-reconciliation.service.js';
import { ShippingDestinationService } from './destination.service.js';
import { GhnCarrierGateway } from './ghn.carrier.js';
import { MockCarrierGateway } from './mock.carrier.js';
import { ShipmentPollWorker } from './shipment-poll.worker.js';
import { ShipmentWebhookController } from './shipment-webhook.controller.js';
import { ShippingService } from './shipping.service.js';

@Module({
  imports: [
    AuthModule,
    InventoryModule,
    NotificationsModule,
    OrdersModule,
    PaymentsModule,
    PromotionsModule,
    SettingsModule,
  ],
  controllers: [
    AdminShipmentController,
    AdminCodReconciliationController,
    ShipmentWebhookController,
  ],
  providers: [
    ShippingService,
    ShippingDestinationService,
    CodReconciliationService,
    GhnCarrierGateway,
    MockCarrierGateway,
    ShipmentPollWorker,
  ],
  exports: [ShippingService, ShippingDestinationService],
})
export class ShippingModule {}
