import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/index.js';
import { OrdersModule } from '../orders/index.js';
import { ShippingModule } from '../shipping/index.js';
import { AccountPrivacyController } from './account-privacy.controller.js';
import { AccountPrivacyService } from './account-privacy.service.js';
import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { AdministrativeAreasController } from './administrative-areas.controller.js';
import { AdministrativeAreasService } from './administrative-areas.service.js';
import { CheckoutAddressService } from './checkout-address.service.js';
import { ProfileController } from './profile.controller.js';
import { ProfileService } from './profile.service.js';

/**
 * Tai khoan (Tai): quan tri tai khoan (can ADMIN), ho so va so dia chi cua chinh minh (chi can dang
 * nhap), quyen du lieu ca nhan (HT-06), danh muc tinh/xa (cong khai). Import AuthModule de dung
 * AuthGuard, RequireRoles, RolesGuard, PasswordHasherService va OrdersModule de xuat/an danh don hang;
 * ShippingModule de loc xa GHN giao duoc va kiem dia chi voi GHN khi luu (ADR-239).
 * Xuat CheckoutAddressService de Checkout doc dia chi cua dung principal trong transaction.
 */
@Module({
  imports: [AuthModule, OrdersModule, ShippingModule],
  controllers: [
    AdminUsersController,
    AdministrativeAreasController,
    AddressesController,
    ProfileController,
    AccountPrivacyController,
  ],
  providers: [
    AdminUsersService,
    AdministrativeAreasService,
    AddressesService,
    ProfileService,
    AccountPrivacyService,
    CheckoutAddressService,
  ],
  exports: [CheckoutAddressService],
})
export class UsersModule {}
