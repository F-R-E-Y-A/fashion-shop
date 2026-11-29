import { ApiProperty } from '@nestjs/swagger';

import { OrderResponse } from './checkout.response.js';

/** Trang don cua khach (GET /orders), cung hinh dang Page<T> voi moi duong dan liet ke. */
export class OrderPageResponse {
  @ApiProperty({ type: [OrderResponse] }) items!: OrderResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
}
