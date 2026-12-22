import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';

import { CheckoutService } from './checkout.service.js';
import { CheckoutRateLimitService } from './checkout-rate-limit.service.js';
import { RetryPaymentDto } from './dto/checkout.dto.js';
import { OrderResponse, QuoteResponse } from './dto/checkout.response.js';
import {
  GuestCreateCheckoutDto,
  GuestOrderCreatedResponse,
  GuestPreviewDto,
  OrderLookupAcceptedResponse,
  OrderLookupGrantResponse,
  OrderLookupRequestDto,
  OrderLookupVerifyDto,
} from './dto/guest-checkout.dto.js';
import { GUEST_ORDER_TOKEN_HEADER, guestCartToken } from './guest-access.js';
import { GuestOrdersService, LOOKUP_ACCEPTED } from './guest-orders.service.js';
import { SettlementService } from './settlement.service.js';

const GUEST_TOKEN_HEADER = 'x-guest-token';
const guestCartHeader = ApiHeader({
  name: GUEST_TOKEN_HEADER,
  required: true,
  description: 'Định danh giỏ khách (giống API giỏ hàng)',
});
const orderTokenHeader = ApiHeader({
  name: GUEST_ORDER_TOKEN_HEADER,
  required: true,
  description: 'Mã truy cập đơn nhận lúc đặt hoặc sau khi tra cứu OTP',
});

/** Mua khong can tai khoan (ADR-236): cung bao gia va dat don nhu thanh vien, dia chi nhap tai cho. */
@ApiTags('checkout')
@Controller('checkout/guest')
export class GuestCheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly rateLimit: CheckoutRateLimitService,
  ) {}

  @ApiCreatedResponse({ type: QuoteResponse })
  @guestCartHeader
  @Post('preview')
  @Header('Cache-Control', 'no-store')
  preview(@Headers(GUEST_TOKEN_HEADER) header: string | undefined, @Body() input: GuestPreviewDto) {
    const guestToken = guestCartToken(header);
    return this.checkout.previewGuest(
      { guestToken, email: input.email, address: input.address },
      input,
    );
  }

  @ApiCreatedResponse({ type: GuestOrderCreatedResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 10 lần mỗi phút một giỏ, 30 lần một IP' })
  @guestCartHeader
  @Post('orders')
  @Header('Cache-Control', 'no-store')
  async create(
    @Headers(GUEST_TOKEN_HEADER) header: string | undefined,
    @Body() input: GuestCreateCheckoutDto,
    @Ip() ip: string,
  ) {
    const guestToken = guestCartToken(header);
    await this.rateLimit.enforceSubject(`ip:${ip}`, 'guest-order-ip');
    await this.rateLimit.enforceSubject(`guest:${guestToken}`, 'order');
    const { accessToken, ...view } = await this.checkout.createGuest(
      {
        guestToken,
        email: input.email,
        address: input.address,
        marketingOptIn: input.marketingOptIn ?? false,
      },
      input,
      ip,
    );
    return { ...(await this.checkout.withProductLink(view)), accessToken };
  }
}

/** Don cua khach vang lai mo bang ma truy cap; moi loi quyen deu 404 nhu don khong ton tai. */
@ApiTags('orders')
@orderTokenHeader
@Controller('guest-orders')
export class GuestOrdersController {
  constructor(
    private readonly guests: GuestOrdersService,
    private readonly checkout: CheckoutService,
    private readonly settlement: SettlementService,
    private readonly rateLimit: CheckoutRateLimitService,
  ) {}

  @ApiOkResponse({ type: OrderResponse })
  @Get('by-payment/:reference')
  @Header('Cache-Control', 'no-store')
  async byPayment(
    @Param('reference') reference: string,
    @Headers(GUEST_ORDER_TOKEN_HEADER) token: string | undefined,
  ) {
    return this.checkout.withProductLink(await this.guests.byPayment(reference, token));
  }

  @ApiOkResponse({ type: OrderResponse })
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async get(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(GUEST_ORDER_TOKEN_HEADER) token: string | undefined,
  ) {
    return this.checkout.withProductLink(await this.guests.view(id, token));
  }

  @ApiCreatedResponse({ type: OrderResponse })
  @Post(':id/cancel')
  @Header('Cache-Control', 'no-store')
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(GUEST_ORDER_TOKEN_HEADER) token: string | undefined,
  ) {
    const owner = await this.guests.ownerByToken(id, token);
    return this.checkout.withProductLink(await this.checkout.cancel(id, owner));
  }

  @ApiCreatedResponse({ type: OrderResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 20 lần mỗi phút một đơn' })
  @Post(':id/payments')
  @Header('Cache-Control', 'no-store')
  async retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(GUEST_ORDER_TOKEN_HEADER) token: string | undefined,
    @Body() input: RetryPaymentDto,
    @Ip() ip: string,
  ) {
    const owner = await this.guests.ownerByToken(id, token);
    await this.rateLimit.enforceSubject(`guest:${id}`, 'payment');
    return this.checkout.withProductLink(
      await this.checkout.retry(id, owner, input.idempotencyKey, ip),
    );
  }

  @ApiCreatedResponse({ type: OrderResponse })
  @Post(':id/reconcile')
  @Header('Cache-Control', 'no-store')
  async reconcile(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers(GUEST_ORDER_TOKEN_HEADER) token: string | undefined,
  ) {
    const owner = await this.guests.ownerByToken(id, token);
    const order = await this.checkout.ownedOrder(id, owner);
    for (const payment of order.payments)
      if (payment.reference) await this.settlement.reconcile(payment.reference);
    return this.checkout.withProductLink(await this.guests.view(id, token));
  }
}

/** Tra cuu don khach vang lai: ma don + email, OTP gui qua email, roi cap ma truy cap 60 phut. */
@ApiTags('orders')
@Controller('order-lookup')
export class OrderLookupController {
  constructor(
    private readonly guests: GuestOrdersService,
    private readonly rateLimit: CheckoutRateLimitService,
  ) {}

  @ApiAcceptedResponse({ type: OrderLookupAcceptedResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 5 lần / 15 phút một email, 20 lần một IP' })
  @Post('request')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  async request(@Body() input: OrderLookupRequestDto, @Ip() ip: string) {
    // Dem theo email truoc khi tra cuu: email khong co don cung bi dem, 429 khong lo don co that.
    await this.rateLimit.enforceSubject(`ip:${ip}`, 'lookup-request-ip');
    await this.rateLimit.enforceSubject(`email:${input.email}`, 'lookup-request');
    await this.guests.requestLookup(input.orderCode, input.email);
    return { message: LOOKUP_ACCEPTED };
  }

  @ApiCreatedResponse({ type: OrderLookupGrantResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 30 lần nhập mã / 15 phút một IP' })
  @Post('verify')
  @Header('Cache-Control', 'no-store')
  async verify(@Body() input: OrderLookupVerifyDto, @Ip() ip: string) {
    await this.rateLimit.enforceSubject(`ip:${ip}`, 'lookup-verify-ip');
    return this.guests.verifyLookup(input.orderCode, input.email, input.code);
  }
}
