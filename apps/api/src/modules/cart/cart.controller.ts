import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
import { CartService } from './cart.service.js';
import {
  AddToCartDto,
  CartSelectionDto,
  MergeCartDto,
  RemoveCartItemsDto,
  UpdateCartItemDto,
} from './dto/cart.dto.js';
import { CartMergeResponse, CartResponse } from './dto/cart.response.js';
import { OptionalAuthGuard } from './optional-auth.guard.js';

/**
 * Quan ly gio hang:
 * - Nguoi dung da dang nhap: tu dong nhan dien qua JWT Bearer token va decorator @CurrentUser().
 * - Khach vang lai chua dang nhap: nhan dien qua header x-guest-token (UUID luu o phia client).
 * - Client khong the tu gui hay gia mao user_id qua header nua (dam bao bao mat).
 */
@Controller('cart')
@UseGuards(OptionalAuthGuard)
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getCart(
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    return this.cartService.getCart(user?.id, guestToken);
  }

  @Post('items')
  addItem(
    @Body() dto: AddToCartDto,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    return this.cartService.addItem(dto.variantId, dto.quantity, user?.id, guestToken, dto.buyNow);
  }

  @Patch('items/:variantId')
  updateItem(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateCartItemDto,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    if (dto.toVariantId !== undefined) {
      if (
        dto.quantity !== undefined ||
        dto.isSelected !== undefined ||
        dto.acknowledgePrice !== undefined
      ) {
        throw new BadRequestException('Đổi phân loại không đi kèm số lượng hay trạng thái chọn.');
      }
      return this.cartService.switchVariant(variantId, dto.toVariantId, user?.id, guestToken);
    }
    return this.cartService.updateItem(
      variantId,
      dto.quantity,
      user?.id,
      guestToken,
      dto.isSelected,
      dto.acknowledgePrice,
    );
  }

  @Patch('selection')
  selectAll(
    @Body() dto: CartSelectionDto,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    return this.cartService.selectAll(dto.isSelected, user?.id, guestToken);
  }

  @Post('items/remove')
  removeItems(
    @Body() dto: RemoveCartItemsDto,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    return this.cartService.removeItems(dto.variantIds, user?.id, guestToken);
  }

  @Delete('items/:variantId')
  removeItem(
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<CartResponse> {
    return this.cartService.removeItem(variantId, user?.id, guestToken);
  }

  @Delete()
  async clearCart(
    @CurrentUser() user?: CurrentUserType,
    @Headers('x-guest-token') guestToken?: string,
  ): Promise<{ ok: boolean }> {
    await this.cartService.clearCart(user?.id, guestToken);
    return { ok: true };
  }

  /** ADR-237: body `{ intent }` tuy chon; khong gui thi gop nhu `browse`. Tra them `merge` de web bao lai. */
  @Post('merge')
  @UseGuards(AuthGuard)
  mergeCarts(
    @Headers('x-guest-token') guestToken: string,
    @CurrentUser() user: CurrentUserType,
    @Body() body: MergeCartDto = {},
  ): Promise<CartMergeResponse> {
    return this.cartService.mergeCarts(guestToken, user.id, body.intent ?? 'browse');
  }
}
