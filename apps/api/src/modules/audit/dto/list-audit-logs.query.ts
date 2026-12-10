import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  type ValidationArguments,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

import { PageQuery } from '../../../common/pagination/page.query.js';

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

function isValidCalendarDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function diffDays(fromStr: string, toStr: string): number {
  const fromDate = new Date(`${fromStr}T00:00:00Z`);
  const toDate = new Date(`${toStr}T00:00:00Z`);
  return Math.round((toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24));
}

@ValidatorConstraint({ name: 'isAuditCalendarDate', async: false })
class IsAuditCalendarDateConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidCalendarDate(value);
  }
  defaultMessage(args: ValidationArguments): string {
    return `${args.property} phải là ngày lịch hợp lệ (YYYY-MM-DD).`;
  }
}

@ValidatorConstraint({ name: 'isAuditDateRangeValid', async: false })
class IsAuditDateRangeValidConstraint implements ValidatorConstraintInterface {
  validate(_value: unknown, args: ValidationArguments): boolean {
    const obj = args.object as { from?: string; to?: string };
    if (!obj.from || !obj.to) return true;
    if (!isValidCalendarDate(obj.from) || !isValidCalendarDate(obj.to)) return true;
    if (obj.from > obj.to) return false;
    return diffDays(obj.from, obj.to) + 1 <= 366;
  }
  defaultMessage(args: ValidationArguments): string {
    const obj = args.object as { from?: string; to?: string };
    if (obj.from && obj.to && obj.from > obj.to) {
      return 'Ngày bắt đầu (from) không được lớn hơn ngày kết thúc (to).';
    }
    return 'Khoảng ngày tra cứu nhật ký không được vượt quá 366 ngày.';
  }
}

export class ListAuditLogsQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Trang, bắt đầu từ 1 (tối đa 100.000)', default: 1 })
  @Type(() => Number)
  @IsInt({ message: 'page phải là số nguyên' })
  @Min(1, { message: 'page nhỏ nhất là 1' })
  @Max(100_000, { message: 'page lớn nhất là 100.000' })
  @IsOptional()
  override page: number = 1;
  @ApiPropertyOptional({ description: 'Lọc theo mã hành động (vd: VIEW_REFUND_ACCOUNT)' })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  action?: string;

  @ApiPropertyOptional({
    description: 'Lọc theo loại đối tượng (vd: ORDER, REFUND, PRODUCT_VARIANT)',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityType?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Lọc theo UUID đối tượng' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  )
  @IsOptional()
  @IsUUID()
  entityId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Lọc theo UUID người thao tác' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() || undefined : value,
  )
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ description: 'Tìm theo email người thao tác hoặc mã hành động' })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ description: 'Từ ngày (YYYY-MM-DD, giờ VN)' })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from phải có định dạng YYYY-MM-DD' })
  @Validate(IsAuditCalendarDateConstraint)
  @Validate(IsAuditDateRangeValidConstraint)
  from?: string;

  @ApiPropertyOptional({ description: 'Đến ngày (YYYY-MM-DD, giờ VN)' })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to phải có định dạng YYYY-MM-DD' })
  @Validate(IsAuditCalendarDateConstraint)
  @Validate(IsAuditDateRangeValidConstraint)
  to?: string;
}
