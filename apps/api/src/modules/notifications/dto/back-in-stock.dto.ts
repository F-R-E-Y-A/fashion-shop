import { ApiProperty } from '@nestjs/swagger';

export class BackInStockStatus {
  @ApiProperty({ description: 'Khách đang chờ báo có hàng cho biến thể này' })
  subscribed!: boolean;
}
