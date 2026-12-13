import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';

/** Cung luat voi ProductSlugParam: slug sai dang bi tu choi truoc khi cham database. */
export class RecordProductViewDto {
  @ApiProperty({ example: 'ao-thun-co-tron-basic', maxLength: 160 })
  @IsString()
  @MaxLength(160)
  @Matches(/^[a-z0-9-]+$/)
  slug!: string;
}
