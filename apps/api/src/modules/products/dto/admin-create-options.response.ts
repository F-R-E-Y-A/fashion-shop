import { ApiProperty } from '@nestjs/swagger';

import { AdminOptionColor, AdminOptionSize } from './admin-variant-options.response.js';

export class AdminOptionBrand {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
}

/** Dip mac dang bat cho o chon "Dip mac" trong trang sua san pham (ADR-216). */
export class AdminOptionOccasion {
  @ApiProperty({ example: 'CONG_SO' }) code!: string;
  @ApiProperty({ example: 'Công sở' }) name!: string;
}

export class AdminCreateOptionsResponse {
  @ApiProperty({ type: [AdminOptionBrand] }) brands!: AdminOptionBrand[];
  @ApiProperty({ type: [AdminOptionColor] }) colors!: AdminOptionColor[];
  @ApiProperty({ type: [AdminOptionSize] }) sizes!: AdminOptionSize[];
  @ApiProperty({ type: [AdminOptionOccasion] }) occasions!: AdminOptionOccasion[];
}
