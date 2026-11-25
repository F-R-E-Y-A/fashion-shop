import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export const chartFits = ['SLIM', 'REGULAR', 'OVERSIZE'] as const;
export const sizeSystems = ['ALPHA', 'NUMERIC_WAIST', 'FREE'] as const;
export type ChartFit = (typeof chartFits)[number];
export type SizeSystem = (typeof sizeSystems)[number];

export class MeasurementResponse {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['BODY', 'GARMENT'] }) kind!: 'BODY' | 'GARMENT';
  @ApiProperty() unit!: string;
  @ApiProperty() howToMeasure!: string;
  @ApiProperty() sortOrder!: number;
}

export class ChartSizeResponse {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty({ enum: sizeSystems }) system!: SizeSystem;
  @ApiProperty() sortOrder!: number;
}

export class ChartEntryResponse {
  @ApiProperty() sizeId!: string;
  @ApiProperty() measurementCode!: string;
  @ApiProperty() minValue!: number;
  @ApiProperty() maxValue!: number;
}

export class SizeChartResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: chartFits }) fit!: ChartFit;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: [ChartSizeResponse] }) sizes!: ChartSizeResponse[];
  @ApiProperty({ type: [MeasurementResponse] }) measurements!: MeasurementResponse[];
  @ApiProperty({ type: [ChartEntryResponse] }) entries!: ChartEntryResponse[];
}

export class SizingIdParam {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}
