import { Module } from '@nestjs/common';

import { RateLimitModule } from '../../infra/rate-limit/rate-limit.module.js';
import { AuthModule } from '../auth/index.js';
import { CartModule } from '../cart/index.js';
import { InventoryModule } from '../inventory/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { OrdersModule } from '../orders/index.js';
import { PaymentsModule } from '../payments/index.js';
import { ProductsModule } from '../products/index.js';
import { PromotionsModule } from '../promotions/index.js';
import { ShippingModule } from '../shipping/index.js';
import { UsersModule } from '../users/index.js';
import {
  AdminOrderCancelRefundController,
  AdminOrdersController,
  AdminPaymentsController,
  CheckoutController,
  MomoController,
  OrdersController,
  VnpayController,
} from './checkout.controller.js';
import { CheckoutService } from './checkout.service.js';
import { CheckoutRateLimitService } from './checkout-rate-limit.service.js';
import {
  GuestCheckoutController,
  GuestOrdersController,
  OrderLookupController,
} from './guest-checkout.controller.js';
import { GuestOrdersService } from './guest-orders.service.js';
import { OrderAdminService } from './order-admin.service.js';
import { SettlementService } from './settlement.service.js';
@Module({
  imports: [
    RateLimitModule,
    AuthModule,
    CartModule,
    InventoryModule,
    NotificationsModule,
    OrdersModule,
    PaymentsModule,
    ProductsModule,
    PromotionsModule,
    ShippingModule,
    UsersModule,
  ],
  providers: [
    CheckoutService,
    CheckoutRateLimitService,
    SettlementService,
    OrderAdminService,
    GuestOrdersService,
  ],
  // Phan he returns dung withOrder, claimRefund, sendRefund va recordManualRefund (xem README.md).
  exports: [CheckoutService],
  controllers: [
    CheckoutController,
    GuestCheckoutController,
    OrdersController,
    GuestOrdersController,
    OrderLookupController,
    VnpayController,
    MomoController,
    AdminPaymentsController,
    AdminOrdersController,
    AdminOrderCancelRefundController,
  ],
})
export class CheckoutModule {}
