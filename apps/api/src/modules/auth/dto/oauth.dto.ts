import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { AuthenticatedUserResponse } from './auth.response.js';

export const OAUTH_PROVIDER_SLUGS = ['google', 'zalo'] as const;
export type OAuthProviderSlug = (typeof OAUTH_PROVIDER_SLUGS)[number];

export class OAuthProviderParam {
  @ApiProperty({ enum: OAUTH_PROVIDER_SLUGS })
  @IsIn(OAUTH_PROVIDER_SLUGS, { message: 'Nhà cung cấp OAuth phải là google hoặc zalo' })
  provider!: OAuthProviderSlug;
}

export class OAuthUrlQuery {
  @ApiPropertyOptional({ description: 'Đường dẫn nội bộ sau khi đăng nhập (bắt đầu bằng /)' })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  redirect?: string;
}

export class OAuthCallbackDto {
  @ApiProperty({ description: 'Authorization code trả về từ nhà cung cấp OAuth' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu mã xác thực (code)' })
  @MaxLength(2048)
  code!: string;

  @ApiProperty({ description: 'State token chống CSRF đã cấp ở bước /url' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu tham số state' })
  @MaxLength(2048)
  state!: string;
}

export class OAuthProvidersResponse {
  @ApiProperty()
  google!: boolean;

  @ApiProperty()
  zalo!: boolean;
}

export class OAuthUrlResponse {
  @ApiProperty()
  url!: string;

  @ApiProperty()
  state!: string;
}

export class OAuthLoginResponse {
  @ApiPropertyOptional()
  accessToken?: string;

  @ApiPropertyOptional({ type: AuthenticatedUserResponse })
  user?: AuthenticatedUserResponse;

  @ApiPropertyOptional()
  requiresTwoFactor?: boolean;

  @ApiPropertyOptional()
  challengeToken?: string;

  @ApiPropertyOptional()
  isNewUser?: boolean;

  @ApiPropertyOptional()
  linkedExistingAccount?: boolean;

  @ApiPropertyOptional({ nullable: true })
  redirect?: string | null;
}
