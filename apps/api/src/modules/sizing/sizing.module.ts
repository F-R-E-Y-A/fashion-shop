import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/index.js';
import { ProductsModule } from '../products/index.js';
import { ReviewsModule } from '../reviews/index.js';
import { BodyProfilesService } from './body-profiles.service.js';
import {
  BodyProfilesController,
  OptionalSizingAuth,
  SizeRecommendationsController,
} from './sizing.controller.js';

@Module({
  imports: [AuthModule, ProductsModule, ReviewsModule],
  controllers: [BodyProfilesController, SizeRecommendationsController],
  providers: [BodyProfilesService, OptionalSizingAuth],
})
export class SizingModule {}
