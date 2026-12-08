import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PageQuery } from '../../../common/pagination/page.query.js';

const integer = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
  const raw = obj[key];
  return typeof raw === 'string' && /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
};

const optionalInteger = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
  const raw = obj[key];
  if (raw === undefined || raw === '') return undefined;
  return typeof raw === 'string' && /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
};

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export const INVENTORY_STOCK_STATUSES = [
  'all',
  'in_stock',
  'low_or_out',
  'low_stock',
  'out_of_stock',
  'untracked',
] as const;
export type InventoryStockStatus = (typeof INVENTORY_STOCK_STATUSES)[number];

export const INVENTORY_SORT_OPTIONS = ['sku_asc', 'available_asc', 'available_desc'] as const;
export type InventorySortOption = (typeof INVENTORY_SORT_OPTIONS)[number];

const quantityNumber = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
  const raw = obj[key];
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) return Number(raw.trim());
  return NaN;
};

const lowercaseUuid = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class LowStockQuery {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 100,
    description: 'Bỏ trống để dùng ngưỡng tồn thấp trong cài đặt shop',
  })
  @Transform(optionalInteger)
  @IsInt({ message: 'threshold phai la so nguyen' })
  @Min(1, { message: 'threshold nho nhat la 1' })
  @Max(100, { message: 'threshold lon nhat la 100' })
  @IsOptional()
  threshold?: number;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 10 })
  @Transform(optionalInteger)
  @IsInt({ message: 'limit phai la so nguyen' })
  @Min(1, { message: 'limit nho nhat la 1' })
  @Max(10, { message: 'limit lon nhat la 10' })
  @IsOptional()
  limit = 5;
}

export class AdminLowStockItem {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  sku!: string;
  @ApiProperty()
  productName!: string;
  @ApiProperty()
  colorName!: string;
  @ApiProperty()
  sizeCode!: string;
  @ApiProperty({ type: Number })
  quantityOnHand!: number;
  @ApiProperty({ description: 'Giữ chưa nhả và expiresAt > asOf' })
  reservedQuantity!: number;
  @ApiProperty({ type: Number })
  availableQuantity!: number;
}

export class AdminLowStockResponse {
  @ApiProperty({ type: [AdminLowStockItem] })
  items!: AdminLowStockItem[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  threshold!: number;
  @ApiProperty({ format: 'date-time' })
  asOf!: string;
}

export class InventoryPageQuery extends PageQuery {
  @ApiPropertyOptional({ default: 1, maximum: 100000 })
  @Transform(integer)
  @Max(100000)
  override page = 1;

  @ApiPropertyOptional({ default: 12, maximum: 60 })
  @Transform(integer)
  override pageSize = 12;
}

export class ListAdminInventoryQuery extends InventoryPageQuery {
  @ApiPropertyOptional({
    description: 'Tìm theo mã SKU, tên sản phẩm, màu sắc hoặc kích cỡ (không phân biệt hoa thường)',
    maxLength: 100,
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsString({ message: 'q phải là chuỗi' })
  @MaxLength(100, { message: 'q tối đa 100 ký tự' })
  q?: string;

  @ApiPropertyOptional({
    enum: INVENTORY_STOCK_STATUSES,
    default: 'all',
    description:
      'Lọc trạng thái tồn: all, in_stock (> threshold), low_or_out (<= threshold), low_stock (1..threshold), out_of_stock (= 0), untracked (chưa khởi tạo)',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsIn(INVENTORY_STOCK_STATUSES, { message: 'stockStatus không hợp lệ' })
  stockStatus?: InventoryStockStatus;

  @ApiPropertyOptional({
    default: 5,
    minimum: 1,
    maximum: 100,
    description: 'Ngưỡng tồn thấp dùng cho bộ lọc low_or_out / low_stock / in_stock',
  })
  @Transform(optionalInteger)
  @IsOptional()
  @IsInt({ message: 'threshold phải là số nguyên' })
  @Min(1, { message: 'threshold nhỏ nhất là 1' })
  @Max(100, { message: 'threshold lớn nhất là 100' })
  threshold?: number;

  @ApiPropertyOptional({
    enum: INVENTORY_SORT_OPTIONS,
    default: 'sku_asc',
    description: 'Thứ tự sắp xếp: sku_asc, available_asc, available_desc',
  })
  @Transform(trimToUndefined)
  @IsOptional()
  @IsIn(INVENTORY_SORT_OPTIONS, { message: 'sort không hợp lệ' })
  sort?: InventorySortOption;
}

export class InventoryVariantParam {
  @ApiProperty({ format: 'uuid' })
  @Transform(lowercaseUuid)
  @IsUUID()
  id!: string;
}

export class AdminInventoryRow {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  sku!: string;
  @ApiProperty()
  productName!: string;
  @ApiProperty()
  colorName!: string;
  @ApiProperty()
  sizeCode!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'null khi chưa nhập tồn' })
  quantityOnHand!: number | null;
  @ApiProperty({ description: 'Giữ chưa nhả và expiresAt > asOf' })
  reservedQuantity!: number;
  @ApiProperty({ type: Number, nullable: true })
  availableQuantity!: number | null;
}

export class AdminInventoryPage {
  @ApiProperty({ type: [AdminInventoryRow] })
  items!: AdminInventoryRow[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  pageSize!: number;
  @ApiProperty()
  totalPages!: number;
  @ApiProperty({ format: 'date-time' })
  asOf!: string;
  @ApiPropertyOptional({ description: 'Ngưỡng tồn thấp đang áp dụng cho bộ lọc' })
  threshold?: number;
}

export class AdminStockMovement {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ enum: ['RECEIPT', 'SALE', 'RETURN', 'ADJUSTMENT'] })
  movementType!: string;
  @ApiProperty()
  quantityDelta!: number;
  @ApiPropertyOptional({ example: 'Nhập lô hàng từ nhà cung cấp', nullable: true })
  reason!: string | null;
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export type StockAdjustmentType = 'RECEIPT' | 'ADJUSTMENT';

export class AdminAdjustStockDto {
  @ApiProperty({
    enum: ['RECEIPT', 'ADJUSTMENT'],
    example: 'RECEIPT',
    description: 'Loại thao tác: RECEIPT (nhập thêm) hoặc ADJUSTMENT (cân bằng kiểm kê)',
  })
  @IsIn(['RECEIPT', 'ADJUSTMENT'], {
    message: 'type phai la RECEIPT hoac ADJUSTMENT',
  })
  type!: StockAdjustmentType;

  @ApiProperty({
    type: Number,
    example: 50,
    description:
      'RECEIPT: số lượng nhập thêm (> 0). ADJUSTMENT: số tồn thực tế sau kiểm kê (>= 0).',
  })
  @Transform(quantityNumber)
  @IsInt({ message: 'quantity phai la so nguyen' })
  @Min(0, { message: 'quantity nho nhat la 0' })
  @Max(1000000, { message: 'quantity lon nhat la 1000000' })
  quantity!: number;

  @ApiProperty({
    example: 'Nhập lô hàng từ nhà cung cấp',
    maxLength: 255,
    description: 'Lý do nhập hoặc điều chỉnh tồn kho',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'reason phai la chuoi' })
  @IsNotEmpty({ message: 'Ly do khong duoc de trong' })
  @MaxLength(255, { message: 'Ly do khong duoc vuot qua 255 ky tu' })
  reason!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Khóa idempotency chống cộng trùng tồn kho khi gửi lại do mất phản hồi',
  })
  @IsOptional()
  @Transform(lowercaseUuid)
  @IsUUID(undefined, { message: 'requestKey phai la UUID hop le' })
  requestKey?: string;
}

export class AdminMovementPage {
  @ApiProperty({ type: [AdminStockMovement] })
  items!: AdminStockMovement[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  pageSize!: number;
  @ApiProperty()
  totalPages!: number;
}

export class AdminInventoryDetail extends AdminInventoryRow {
  @ApiProperty({ format: 'date-time' })
  asOf!: string;
  @ApiProperty({ type: AdminMovementPage })
  movements!: AdminMovementPage;
}
