import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/index.js';
import { UploadsModule } from '../uploads/index.js';
import { AdminSettingsController } from './admin-settings.controller.js';
import { SettingsController } from './settings.controller.js';
import { ShopSettingsService } from './shop-settings.service.js';

@Module({
  imports: [AuthModule, UploadsModule],
  controllers: [SettingsController, AdminSettingsController],
  providers: [ShopSettingsService],
  exports: [ShopSettingsService],
})
export class SettingsModule {}
