import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';

import { toPage } from '../../common/pagination/page.response.js';
import { SkipGlobalRateLimit } from '../../common/rate-limit/skip-global-rate-limit.decorator.js';
import {
  AuthGuard,
  CurrentUser,
  type CurrentUserType,
  RequireRoles,
  RoleCode,
} from '../auth/index.js';
import { CheckoutService } from './checkout.service.js';
import { CheckoutRateLimitService } from './checkout-rate-limit.service.js';
import {
  AdminOrderPageResponse,
  AdminOrderResponse,
  CancelRefundDto,
  DeliveryFailedDto,
  ExportAdminOrdersQuery,
  ListAdminOrdersQuery,
  UpdateOrderInternalNoteDto,
} from './dto/admin-orders.dto.js';
import {
  CreateCheckoutDto,
  ListMyOrdersQuery,
  MY_ORDER_TAB_STATUSES,
  PreviewDto,
  ResolveRefundDto,
  RetryPaymentDto,
} from './dto/checkout.dto.js';
import {
  IpnResponse,
  OrderResponse,
  QuoteResponse,
  RefundCheckResponse,
} from './dto/checkout.response.js';
import { ClaimOrdersResponse } from './dto/guest-checkout.dto.js';
import { OrderPageResponse } from './dto/order-page.response.js';
import { GuestOrdersService } from './guest-orders.service.js';
import { OrderAdminService } from './order-admin.service.js';
import { SettlementService } from './settlement.service.js';

@ApiTags('checkout')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('checkout')
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly rateLimit: CheckoutRateLimitService,
  ) {}
  @ApiCreatedResponse({ type: QuoteResponse })
  @Post('preview')
  @Header('Cache-Control', 'no-store')
  preview(@CurrentUser() user: CurrentUserType, @Body() input: PreviewDto) {
    return this.checkout.preview(user.id, input);
  }
  @ApiCreatedResponse({ type: OrderResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 10 lần mỗi phút một tài khoản; có Retry-After' })
  @Post('orders')
  @Header('Cache-Control', 'no-store')
  async create(
    @CurrentUser() user: CurrentUserType,
    @Body() input: CreateCheckoutDto,
    @Ip() ip: string,
  ) {
    await this.rateLimit.enforce(user.id, 'order');
    return this.checkout.withProductLink(await this.checkout.create(user, input, ip));
  }
}

@ApiTags('orders')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly settlement: SettlementService,
    private readonly rateLimit: CheckoutRateLimitService,
    private readonly guests: GuestOrdersService,
  ) {}
  @ApiOkResponse({ type: ClaimOrdersResponse })
  @Post('claim')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  claim(@CurrentUser() user: CurrentUserType) {
    // ADR-236 diem 4: don mua khong can tai khoan cung email da xac minh vao lich su don.
    return this.guests.claim(user.id);
  }
  @ApiOkResponse({ type: OrderPageResponse })
  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@CurrentUser() user: CurrentUserType, @Query() query: ListMyOrdersQuery) {
    const statuses =
      query.tab && query.tab !== 'all' ? MY_ORDER_TAB_STATUSES[query.tab] : undefined;
    const { items, total } = await this.checkout.orders.list(user.id, {
      page: query.page,
      pageSize: query.pageSize,
      statuses,
    });
    const views = items.map((order) => this.checkout.view(order));
    return toPage(await this.checkout.withProductLinks(views), total, query);
  }
  @ApiOkResponse({ type: OrderResponse })
  @Get('by-payment/:reference')
  @Header('Cache-Control', 'no-store')
  async byPayment(@CurrentUser() user: CurrentUserType, @Param('reference') reference: string) {
    const payment = await this.checkout.payments.byReference(reference);
    const order = await this.checkout.orders.get(
      payment?.orderId ?? '00000000-0000-4000-8000-000000000000',
      user.id,
    );
    return this.checkout.withProductLink(this.checkout.view(order));
  }
  @ApiOkResponse({ type: OrderResponse })
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  async get(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.checkout.withProductLink(
      this.checkout.view(await this.checkout.orders.get(id, user.id)),
    );
  }
  @ApiCreatedResponse({ type: OrderResponse })
  @Post(':id/cancel')
  @Header('Cache-Control', 'no-store')
  async cancel(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.checkout.withProductLink(await this.checkout.cancel(id, user.id));
  }
  @ApiCreatedResponse({ type: OrderResponse })
  @ApiTooManyRequestsResponse({ description: 'Quá 20 lần mỗi phút một tài khoản; có Retry-After' })
  @Post(':id/payments')
  @Header('Cache-Control', 'no-store')
  async retry(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: RetryPaymentDto,
    @Ip() ip: string,
  ) {
    await this.rateLimit.enforce(user.id, 'payment');
    return this.checkout.withProductLink(
      await this.checkout.retry(id, user.id, input.idempotencyKey, ip),
    );
  }
  @ApiCreatedResponse({ type: OrderResponse })
  @Post(':id/reconcile')
  @Header('Cache-Control', 'no-store')
  async reconcile(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    const order = await this.checkout.orders.get(id, user.id);
    for (const payment of order.payments)
      if (payment.reference) await this.settlement.reconcile(payment.reference);
    return this.checkout.withProductLink(
      this.checkout.view(await this.checkout.orders.get(id, user.id)),
    );
  }
}

@ApiTags('payments')
@SkipGlobalRateLimit()
@Controller('payments/vnpay')
export class VnpayController {
  constructor(private readonly settlement: SettlementService) {}
  @ApiOkResponse({ type: IpnResponse })
  @Get('ipn')
  @Header('Cache-Control', 'no-store')
  ipn(@Query() query: Record<string, unknown>) {
    return this.settlement.ipn(query);
  }
}

@ApiTags('payments')
@SkipGlobalRateLimit()
@Controller('payments/momo')
export class MomoController {
  constructor(private readonly settlement: SettlementService) {}
  @Post('ipn')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async ipn(@Body() body: Record<string, unknown>) {
    await this.settlement.momoIpn(body);
  }
}

/** Hoan tien la thao tac van hanh: chi ADMIN, ghi day vung payment_transactions. */
@ApiTags('admin-payments')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@RequireRoles(RoleCode.ADMIN)
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly checkout: CheckoutService) {}
  @ApiCreatedResponse({ type: OrderResponse })
  @Post(':id/refund/resolve')
  @Header('Cache-Control', 'no-store')
  resolveRefund(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ResolveRefundDto,
  ) {
    return this.checkout.resolveRefund(id, user.id, input);
  }
  /** Tra lenh hoan dang cho tren cong (MoMo refund/query, ADR-119); xac nhan thi ghi so. */
  @ApiCreatedResponse({ type: RefundCheckResponse })
  @Post(':id/refund/check')
  @Header('Cache-Control', 'no-store')
  checkRefund(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.checkout.checkRefund(id, user.id);
  }
}

/** Man quan tri don hang (ADR-038, #198): STAFF van hanh don, rieng cancel-refund tach rieng chi ADMIN. */
@ApiTags('admin-orders')
@ApiBearerAuth()
@RequireRoles(RoleCode.ADMIN, RoleCode.STAFF)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly admin: OrderAdminService) {}
  @ApiOkResponse({ type: AdminOrderPageResponse })
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query() query: ListAdminOrdersQuery) {
    return this.admin.list({
      statuses: query.status,
      attention: query.attention,
      q: query.q,
      from: query.from,
      to: query.to,
      page: query.page,
      pageSize: query.pageSize,
    });
  }
  @Get('export')
  @Header('Cache-Control', 'no-store')
  async exportCsv(
    @Query() query: ExportAdminOrdersQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { csv, filename } = await this.admin.exportCsv({
      statuses: query.status,
      attention: query.attention,
      q: query.q,
      from: query.from,
      to: query.to,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return csv;
  }
  @ApiOkResponse({ type: AdminOrderResponse })
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.admin.detail(id);
  }
  @ApiOkResponse({ type: AdminOrderResponse })
  @Patch(':id/internal-note')
  @Header('Cache-Control', 'no-store')
  updateInternalNote(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateOrderInternalNoteDto,
  ) {
    return this.admin.updateInternalNote(id, user.id, input.internalNote);
  }
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/confirm-cod')
  @Header('Cache-Control', 'no-store')
  confirmCod(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.confirmCod(id, user.id);
  }
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/start-processing')
  @Header('Cache-Control', 'no-store')
  startProcessing(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.startProcessing(id, user.id);
  }
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/cancel-with-carrier')
  @Header('Cache-Control', 'no-store')
  cancelWithCarrier(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelRefundDto,
  ) {
    return this.admin.cancelWithCarrier(id, user.id, input.reason);
  }
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/delivered')
  @Header('Cache-Control', 'no-store')
  delivered(@CurrentUser() user: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.admin.markDelivered(id, user.id);
  }
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/delivery-failed')
  @Header('Cache-Control', 'no-store')
  deliveryFailed(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: DeliveryFailedDto,
  ) {
    return this.admin.deliveryFailed(id, user.id, input.reason);
  }
}

/** Huy va hoan tien don hang (chi ADMIN, tach controller rieng de tranh fail-open tren AdminOrdersController). */
@ApiTags('admin-orders')
@ApiBearerAuth()
@RequireRoles(RoleCode.ADMIN)
@Controller('admin/orders')
export class AdminOrderCancelRefundController {
  constructor(private readonly admin: OrderAdminService) {}
  @ApiCreatedResponse({ type: AdminOrderResponse })
  @Post(':id/cancel-refund')
  @Header('Cache-Control', 'no-store')
  cancelRefund(
    @CurrentUser() user: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CancelRefundDto,
  ) {
    return this.admin.cancelRefund(id, user.id, input.reason);
  }
}
