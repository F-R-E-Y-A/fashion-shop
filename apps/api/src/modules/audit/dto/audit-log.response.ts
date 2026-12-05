import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuditLogActorResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  fullName!: string | null;
}

export class AuditLogItemResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'VIEW_REFUND_ACCOUNT' })
  action!: string;

  @ApiProperty({ example: 'REFUND' })
  entityType!: string;

  @ApiProperty({ format: 'uuid' })
  entityId!: string;

  @ApiPropertyOptional({ type: AuditLogActorResponse, nullable: true })
  actor!: AuditLogActorResponse | null;

  @ApiPropertyOptional({ type: Object, nullable: true })
  metadata!: Record<string, unknown> | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class AuditLogPageResponse {
  @ApiProperty({ type: [AuditLogItemResponse] })
  items!: AuditLogItemResponse[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  totalPages!: number;
}
