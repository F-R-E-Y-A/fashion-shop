import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import { EvaluatedPromotionItem } from './evaluate-promotions.dto.js';
import { VoucherApplyResult, VoucherResponse } from './voucher.response.js';

export class CartOffersDto {
  @ApiPropertyOptional({ description: 'Mã khách nhập hoặc muốn giữ khi giỏ thay đổi' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  code?: string;
}

export class VoucherEligibility {
  @ApiProperty()
  eligible!: boolean;

  @ApiProperty()
  discountAmount!: string;

  @ApiProperty({ type: String, nullable: true })
  reasonCode!: string | null;

  @ApiProperty()
  message!: string;

  @ApiProperty({ type: String, nullable: true })
  missingAmount!: string | null;

  @ApiProperty({ type: () => VoucherApplyResult, nullable: true })
  application!: VoucherApplyResult | null;
}

export class CartVoucherOffer extends VoucherEligibility {
  @ApiProperty({ type: () => VoucherResponse })
  voucher!: VoucherResponse;
}

export class CartNextOffer {
  @ApiProperty({ description: 'Mã sẽ dùng được khi mua thêm' })
  code!: string;

  @ApiProperty({ description: 'Số tiền cần mua thêm, đồng' })
  missingAmount!: string;

  @ApiProperty({ description: 'Số tiền mã giảm khi vừa đạt đơn tối thiểu, đồng' })
  discountAmount!: string;
}

export class CartOffersResponse {
  @ApiProperty()
  cartId!: string;

  @ApiProperty({ description: 'Dấu của tập dòng đã dùng để tính báo giá' })
  selectionKey!: string;

  @ApiProperty()
  subtotal!: string;

  @ApiProperty({ type: [CartVoucherOffer] })
  offers!: CartVoucherOffer[];

  @ApiProperty({ type: () => EvaluatedPromotionItem, nullable: true })
  automaticPromotion!: EvaluatedPromotionItem | null;

  @ApiProperty({
    type: () => CartNextOffer,
    nullable: true,
    description: 'Gợi ý mua thêm gần nhất để giảm nhiều hơn ưu đãi đang có',
  })
  nextOffer!: CartNextOffer | null;

  @ApiProperty({ type: () => VoucherEligibility, nullable: true })
  requestedVoucher!: VoucherEligibility | null;
}
