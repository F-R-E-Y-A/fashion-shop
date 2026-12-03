import {
  BadRequestException,
  Body,
  type CanActivate,
  Controller,
  Delete,
  type ExecutionContext,
  Get,
  Header,
  HttpCode,
  Injectable,
  Post,
  Put,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
import { ProductsService } from '../products/index.js';
import { ReviewsService } from '../reviews/index.js';
import { BodyProfilesService } from './body-profiles.service.js';
import { recommendSize } from './recommend-size.js';
import {
  BodyProfileEnvelope,
  RecommendSizeDto,
  SaveBodyProfileDto,
  SizeRecommendationResponse,
} from './sizing.dto.js';

@Injectable()
export class OptionalSizingAuth implements CanActivate {
  constructor(private readonly auth: AuthGuard) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ headers: { authorization?: string } }>();
    return request.headers.authorization === undefined || this.auth.canActivate(context);
  }
}

@ApiTags('sizing')
@Controller('users/me/body-profile')
@UseGuards(AuthGuard)
export class BodyProfilesController {
  constructor(private readonly profiles: BodyProfilesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: BodyProfileEnvelope })
  async get(@CurrentUser() user: CurrentUserType): Promise<BodyProfileEnvelope> {
    return { profile: await this.profiles.find(user.id) };
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: BodyProfileEnvelope })
  async save(
    @CurrentUser() user: CurrentUserType,
    @Body() input: SaveBodyProfileDto,
  ): Promise<BodyProfileEnvelope> {
    return { profile: await this.profiles.save(user.id, input) };
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Xóa hồ sơ và thu hồi đồng ý lưu số đo' })
  remove(@CurrentUser() user: CurrentUserType): Promise<void> {
    return this.profiles.remove(user.id);
  }
}

@ApiTags('sizing')
@Controller('size-recommendations')
export class SizeRecommendationsController {
  constructor(
    private readonly products: ProductsService,
    private readonly profiles: BodyProfilesService,
    private readonly reviews: ReviewsService,
  ) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(OptionalSizingAuth)
  @ApiOkResponse({ type: SizeRecommendationResponse })
  async recommend(
    @Body() input: RecommendSizeDto,
    @CurrentUser() user?: CurrentUserType,
  ): Promise<SizeRecommendationResponse> {
    if (Boolean(input.measurements) === (input.useProfile === true)) {
      throw new BadRequestException('Chọn số đo nhập tay hoặc hồ sơ đã lưu.');
    }
    if (input.useProfile && !user)
      throw new UnauthorizedException('Đăng nhập để dùng hồ sơ số đo.');
    const measurements = input.measurements ?? (user ? await this.profiles.find(user.id) : null);
    if (!measurements) throw new BadRequestException('Bạn chưa lưu hồ sơ số đo.');
    const { chart, stockBySize } = await this.products.findSizingContext(
      input.productId,
      input.colorCode,
    );
    const fit = chart ? await this.reviews.fitSummary(input.productId) : undefined;
    return recommendSize(chart, measurements, stockBySize, fit);
  }
}
