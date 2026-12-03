import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

import { PageQuery } from '../../../common/pagination/page.query.js';
import {
  COD_RECONCILIATION_STATUSES,
  type CodIssue,
  type CodReconciliationStatusCode,
} from '../cod-reconciliation.js';

export class ListCodReconciliationsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: COD_RECONCILIATION_STATUSES, description: 'Loc theo trang thai' })
  @IsIn(COD_RECONCILIATION_STATUSES, { message: 'status khong hop le' })
  @IsOptional()
  status?: CodReconciliationStatusCode;
}

export class ResolveCodReconciliationDto {
  @ApiProperty({
    description: 'Cach shop da xu ly khoan lech',
    example: 'GHN xac nhan thu thieu, da tru vao ky sau',
  })
  // Cat khoang trang truoc khi kiem do dai: ghi chu toan khoang trang khong qua duoc AC16.
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'note phai la chuoi' })
  @Length(1, 500, { message: 'note tu 1 den 500 ky tu' })
  note!: string;
}

export class CodReconciliationResponse {
  @ApiProperty() orderId!: string;
  @ApiProperty() orderCode!: string;
  @ApiProperty() trackingNumber!: string;
  @ApiProperty({ example: '250000.00' }) expectedAmount!: string;
  @ApiProperty({ example: '250000.00' }) carrierCodAmount!: string;
  @ApiProperty({ example: '0.00' }) carrierFailedAmount!: string;
  @ApiProperty() carrierCollected!: boolean;
  @ApiProperty({ type: String, nullable: true }) carrierCollectedAt!: string | null;
  @ApiProperty() carrierTransferred!: boolean;
  @ApiProperty({ type: String, nullable: true }) carrierTransferredAt!: string | null;
  @ApiProperty({ enum: COD_RECONCILIATION_STATUSES }) status!: CodReconciliationStatusCode;
  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['AMOUNT_DIFF', 'COLLECTED_NOT_RECORDED', 'RECORDED_NOT_COLLECTED'],
  })
  issue!: CodIssue | null;
  @ApiProperty() checkedAt!: string;
  @ApiProperty({ type: String, nullable: true }) resolvedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) resolutionNote!: string | null;
}

export class CodReconciliationCounts {
  @ApiProperty() PENDING!: number;
  @ApiProperty() AWAITING_TRANSFER!: number;
  @ApiProperty() MATCHED!: number;
  @ApiProperty() MISMATCH!: number;
  @ApiProperty() RESOLVED!: number;
}

export class CodReconciliationListResponse {
  @ApiProperty({ type: [CodReconciliationResponse] }) items!: CodReconciliationResponse[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalPages!: number;
  @ApiProperty({ type: CodReconciliationCounts }) counts!: CodReconciliationCounts;
}
