import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

import { AuthenticatedUserResponse } from './auth.response.js';

export class VerifyTwoFactorLoginDto {
  @ApiProperty({ description: 'Challenge token ngắn hạn trả về từ bước đăng nhập mật khẩu' })
  @IsString()
  @IsNotEmpty({ message: 'Thiếu challengeToken' })
  @MaxLength(2048)
  challengeToken!: string;

  @ApiProperty({
    description: 'Mã TOTP 6 chữ số từ ứng dụng Authenticator hoặc mã khôi phục 8 ký tự (XXXX-XXXX)',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập mã xác thực 2FA hoặc mã khôi phục' })
  @MinLength(6)
  @MaxLength(32)
  code!: string;
}

export class EnableTotpDto {
  @ApiProperty({ description: 'Setup token trả về từ POST /api/auth/2fa/setup' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  setupToken!: string;

  @ApiProperty({ description: 'Mã TOTP 6 chữ số đầu tiên để xác nhận đã quét đúng ứng dụng' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(16)
  code!: string;
}

export class DisableTotpDto {
  @ApiProperty({ description: 'Mật khẩu hiện tại của tài khoản quản trị' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;

  @ApiProperty({ description: 'Mã TOTP 6 chữ số hoặc mã khôi phục hợp lệ' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(32)
  code!: string;
}

export class RegenerateRecoveryCodesDto {
  @ApiProperty({ description: 'Mật khẩu hiện tại của tài khoản quản trị' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;

  @ApiProperty({ description: 'Mã TOTP 6 chữ số hiện tại để xác nhận tạo lại bộ mã khôi phục' })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  @MaxLength(16)
  code!: string;
}

export class TwoFactorStatusResponse {
  @ApiProperty()
  enabled!: boolean;

  @ApiPropertyOptional({ nullable: true, format: 'date-time' })
  enabledAt!: string | null;

  @ApiProperty({ description: 'Số mã khôi phục chưa sử dụng còn lại' })
  remainingRecoveryCodes!: number;
}

export class TwoFactorSetupResponse {
  @ApiProperty({ description: 'Khóa Base32 để nhập tay vào ứng dụng Authenticator' })
  secret!: string;

  @ApiProperty({ description: 'Chuỗi otpauth://totp/... để quét bằng ứng dụng Authenticator' })
  otpauthUri!: string;

  @ApiProperty({ description: 'Setup token ngắn hạn gửi kèm khi gọi POST /api/auth/2fa/enable' })
  setupToken!: string;
}

export class TwoFactorEnableResponse {
  @ApiProperty({ example: true })
  enabled!: true;

  @ApiProperty({
    type: [String],
    description: '8 mã khôi phục dùng một lần — chỉ hiển thị một lần duy nhất',
  })
  recoveryCodes!: string[];
}

export class TwoFactorRecoveryCodesResponse {
  @ApiProperty({ type: [String] })
  recoveryCodes!: string[];
}

export class TwoFactorDisableResponse {
  @ApiProperty({ example: false })
  enabled!: false;
}

export class TwoFactorChallengeResponse {
  @ApiProperty({ example: true })
  requiresTwoFactor!: true;

  @ApiProperty()
  challengeToken!: string;
}

export type LoginOrChallengeResponse =
  | { accessToken: string; user: AuthenticatedUserResponse; requiresTwoFactor?: false }
  | TwoFactorChallengeResponse;
