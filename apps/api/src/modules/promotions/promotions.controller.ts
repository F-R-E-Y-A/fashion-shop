import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type CurrentUserType } from '../auth/index.js';
import { CartService } from '../cart/index.js';
import { CartOffersDto, CartOffersResponse } from './dto/cart-offers.dto.js';
import {
  EvaluatePromotionsDto,
  EvaluatePromotionsResponse,
} from './dto/evaluate-promotions.dto.js';
import { PromotionResponse } from './dto/promotion.dto.js';
import { ValidateVoucherDto } from './dto/validate-voucher.dto.js';
import {
  VoucherApplyResult,
  VoucherResponse,
  WelcomeOfferEnvelope,
} from './dto/voucher.response.js';
import { OptionalAuthGuard } from './optional-auth.guard.js';
import { PromotionsService } from './promotions.service.js';

@ApiTags('promotions')
@Controller('promotions')
export class PromotionsController {
  constructor(
    private readonly promotionsService: PromotionsService,
    private readonly cartService: CartService,
  ) {}

  @Post('evaluate')
  @UseGuards(OptionalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Đánh giá các chương trình khuyến mãi tự động cho giỏ hàng',
    description:
      'Đánh giá các điều kiện khuyến mãi (nhóm khách hàng, giá trị đơn, danh mục) và đề xuất ưu đãi tốt nhất.',
  })
  @ApiOkResponse({ type: EvaluatePromotionsResponse })
  async evaluate(
    @Body() dto: EvaluatePromotionsDto,
    @CurrentUser() user?: CurrentUserType,
  ): Promise<EvaluatePromotionsResponse> {
    return this.promotionsService.evaluateCart(dto, user?.id);
  }

  @Post('vouchers/apply')
  @UseGuards(OptionalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Kiểm tra và áp dụng mã giảm giá cho giỏ hàng / đơn hàng (UC-07.2)',
    description:
      'Xác thực mã voucher, kiểm tra hạn mức, thời gian hiệu lực và tính toán số tiền thực tế được giảm.',
  })
  @ApiOkResponse({ type: VoucherApplyResult })
  async applyVoucher(
    @Body() dto: ValidateVoucherDto,
    @CurrentUser() user?: CurrentUserType,
  ): Promise<VoucherApplyResult> {
    return this.promotionsService.validateVoucher(dto.code, dto.subtotal, user?.id);
  }

  @Get('vouchers/available')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Danh sách các mã giảm giá đang hoạt động dành cho khách hàng',
    description: 'Trả về các mã voucher hợp lệ để người dùng có thể tham khảo và áp dụng nhanh.',
  })
  @ApiOkResponse({ type: [VoucherResponse] })
  async getAvailableVouchers(): Promise<VoucherResponse[]> {
    return this.promotionsService.getAvailableVouchers();
  }

  @Post('vouchers/available')
  @UseGuards(OptionalAuthGuard)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tính voucher và khuyến mãi theo các món đang chọn trong giỏ' })
  @ApiOkResponse({ type: CartOffersResponse })
  async quoteCartOffers(
    @Body() dto: CartOffersDto,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartOffersResponse> {
    const cart = await this.cartService.getCart(user?.id, guestToken);
    const items = cart.items.filter((item) => item.isSelected && item.canCheckout);
    return {
      cartId: cart.cartId,
      selectionKey: items
        .map((item) => `${item.variantId}:${item.quantity}:${item.price}`)
        .sort()
        .join('|'),
      ...(await this.promotionsService.quoteCartOffers(
        { subtotal: cart.total, items },
        user?.id,
        dto.code,
      )),
    };
  }

  @Get('welcome-offer')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Ưu đãi chào mừng thành viên mới (ADR-238 quyền lợi 3, 5)',
    description:
      'Số tiền và đơn tối thiểu của mã chào mừng đang chạy, để trang đăng ký, đăng nhập, thanh toán khách và trang cảm ơn nêu quyền lợi. Không trả mã: mã chỉ gửi qua email sau khi xác minh. Không có mã đang chạy thì `offer: null`.',
  })
  @ApiOkResponse({ type: WelcomeOfferEnvelope })
  async welcomeOffer(): Promise<WelcomeOfferEnvelope> {
    const voucher = await this.promotionsService.welcomeVoucher();
    if (!voucher) return { offer: null };
    const { code: _code, endsAt: _endsAt, ...offer } = voucher;
    return { offer };
  }

  @Get('active')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Danh sách các chương trình khuyến mãi tự động đang hoạt động (UC-10.1)',
    description: 'Phục vụ hiển thị banner khuyến mãi, thông báo ưu đãi trên trang chủ và danh mục.',
  })
  @ApiOkResponse({ type: [PromotionResponse] })
  async getActivePromotions(): Promise<PromotionResponse[]> {
    return this.promotionsService.getActivePromotions();
  }
}
