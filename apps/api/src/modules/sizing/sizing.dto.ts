import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const fitPreferences = ['TIGHT', 'REGULAR', 'LOOSE'] as const;
export type FitPreference = (typeof fitPreferences)[number];

export class BodyMeasurementsDto {
  @ApiProperty({ minimum: 70, maximum: 250 })
  @IsInt()
  @Min(70)
  @Max(250)
  heightCm!: number;

  @ApiProperty({ minimum: 8, maximum: 350 })
  @IsInt()
  @Min(8)
  @Max(350)
  weightKg!: number;

  @ApiPropertyOptional({ type: Number, minimum: 35, maximum: 250, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(35)
  @Max(250)
  chestCm?: number | null;

  @ApiPropertyOptional({ type: Number, minimum: 35, maximum: 250, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(35)
  @Max(250)
  waistCm?: number | null;

  @ApiPropertyOptional({ type: Number, minimum: 35, maximum: 250, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(35)
  @Max(250)
  hipCm?: number | null;

  @ApiPropertyOptional({ enum: fitPreferences, default: 'REGULAR' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(fitPreferences)
  fitPreference?: FitPreference;
}

export class SaveBodyProfileDto extends BodyMeasurementsDto {
  @ApiProperty({ description: 'Đồng ý lưu số đo. Máy chủ đặt thời điểm đồng ý.' })
  @Equals(true)
  consent!: true;
}

export class BodyProfileResponse extends BodyMeasurementsDto {
  @ApiProperty({ type: String, format: 'date-time' })
  consentAt!: Date;
}

export class BodyProfileEnvelope {
  @ApiProperty({ type: BodyProfileResponse, nullable: true })
  profile!: BodyProfileResponse | null;
}

export class RecommendSizeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional({ description: 'Màu đang chọn để đối chiếu với tồn kho' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(80)
  colorCode?: string;

  @ApiPropertyOptional({ type: BodyMeasurementsDto })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => BodyMeasurementsDto)
  measurements?: BodyMeasurementsDto;

  @ApiPropertyOptional({ description: 'Dùng hồ sơ đã đồng ý lưu của tài khoản hiện tại' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  useProfile?: boolean;
}

export class SizeRecommendationResponse {
  @ApiProperty({ type: String, nullable: true })
  sizeCode!: string | null;
  @ApiProperty({ type: Boolean, nullable: true })
  inStock!: boolean | null;
  @ApiProperty({ type: String, nullable: true })
  alternateSizeCode!: string | null;
  @ApiProperty()
  explanation!: string;
}
