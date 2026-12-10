import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { SkipGlobalRateLimit } from '../../common/rate-limit/skip-global-rate-limit.decorator.js';
import type { Env } from '../../infra/config/env.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';
import type { CurrentUserType } from './current-user.type.js';
import {
  AuthenticatedUserResponse,
  AuthResponse,
  ForgotPasswordResponse,
  RegisterResponse,
  ResendVerificationResponse,
  ResetPasswordResponse,
  VerifyEmailResponse,
  VerifyPasswordResetOtpResponse,
} from './dto/auth.response.js';
import { LoginRequest, RegisterRequest } from './dto/auth-credentials.request.js';
import { ChangePasswordRequest } from './dto/change-password.request.js';
import { ForgotPasswordRequest } from './dto/forgot-password.request.js';
import {
  OAuthCallbackDto,
  OAuthLoginResponse,
  OAuthProviderParam,
  OAuthProvidersResponse,
  OAuthUrlQuery,
  OAuthUrlResponse,
} from './dto/oauth.dto.js';
import { ResendVerificationRequest } from './dto/resend-verification.request.js';
import { ResetPasswordRequest } from './dto/reset-password.request.js';
import {
  DisableTotpDto,
  EnableTotpDto,
  type LoginOrChallengeResponse,
  RegenerateRecoveryCodesDto,
  TwoFactorDisableResponse,
  TwoFactorEnableResponse,
  TwoFactorRecoveryCodesResponse,
  TwoFactorSetupResponse,
  TwoFactorStatusResponse,
  VerifyTwoFactorLoginDto,
} from './dto/totp.dto.js';
import { VerifyEmailRequest } from './dto/verify-email.request.js';
import { VerifyPasswordResetOtpRequest } from './dto/verify-password-reset-otp.request.js';
import { OAuthService } from './oauth.service.js';
import {
  clearOAuthBindingCookieOptions,
  OAUTH_BINDING_COOKIE_NAME,
  oauthBindingCookieOptions,
  oauthBindingFromCookieHeader,
} from './oauth-cookie.js';
import {
  clearRefreshCookieOptions,
  REFRESH_TOKEN_COOKIE_NAME,
  refreshCookieOptions,
  refreshTokenFromCookieHeader,
} from './refresh-cookie.js';
import { RequireRoles } from './require-roles.decorator.js';
import { RoleCode } from './role-code.js';
import { TotpService } from './totp.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
    private readonly totp: TotpService,
    private readonly oauth: OAuthService,
  ) {}

  @Get('me')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Lay thong tin nguoi dung dang dang nhap' })
  @ApiOkResponse({ type: AuthenticatedUserResponse })
  @ApiUnauthorizedResponse({
    description: 'Access token khong hop le hoac tai khoan khong duoc phep',
  })
  me(@CurrentUser() user: CurrentUserType): CurrentUserType {
    return user;
  }

  @SkipGlobalRateLimit()
  @Post('refresh')
  @ApiTooManyRequestsResponse({
    description: 'Vuot gioi han toc do theo IP; xem header Retry-After (giay).',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lam moi access token bang refresh cookie' })
  @ApiOkResponse({ type: AuthResponse })
  @ApiUnauthorizedResponse({ description: 'Phien dang nhap khong hop le' })
  async refresh(
    @Req() request: Request,
    @Ip() ip: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const result = await this.auth.refresh(
      refreshTokenFromCookieHeader(request.headers.cookie),
      ip,
    );
    this.setRefreshCookie(response, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  @Post('logout')
  @ApiTooManyRequestsResponse({
    description: 'Vuot gioi han toc do theo IP; xem header Retry-After (giay).',
  })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Dang xuat: huy ca family cua refresh token trong cookie (ke ca token vua xoay)',
  })
  @ApiNoContentResponse({
    description: 'Da xoa refresh cookie va huy family neu token con ton tai',
  })
  async logout(
    @Req() request: Request,
    @Ip() ip: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(refreshTokenFromCookieHeader(request.headers.cookie), ip);
    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      clearRefreshCookieOptions(this.config.get('NODE_ENV', { infer: true }) === 'production'),
    );
  }

  @Post('register')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Kho gioi han toc do tam thoi khong dung duoc va endpoint nay chan khi do (gui email den dia chi tuy y).',
  })
  @ApiOperation({
    summary: 'Dang ky tai khoan, gui OTP xac thuc email. Khong cap phien dang nhap.',
  })
  @ApiCreatedResponse({ type: RegisterResponse })
  @ApiBadRequestResponse({ description: 'Email hoac mat khau khong hop le' })
  @ApiConflictResponse({ description: 'Email da duoc su dung' })
  async register(
    @Body() request: RegisterRequest,
    @Ip() ip: string | undefined,
  ): Promise<RegisterResponse> {
    return this.auth.register(request, ip);
  }

  @Post('verify-email')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xac thuc email bang OTP 6 chu so, chuyen tai khoan sang ACTIVE' })
  @ApiOkResponse({ type: VerifyEmailResponse })
  @ApiBadRequestResponse({
    description: 'Ma xac thuc khong dung, da het han, hoac vuot qua so lan thu',
  })
  async verifyEmail(
    @Body() request: VerifyEmailRequest,
    @Ip() ip: string | undefined,
  ): Promise<VerifyEmailResponse> {
    return this.auth.verifyEmail(request, ip);
  }

  @Post('resend-verification')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Kho gioi han toc do tam thoi khong dung duoc va endpoint nay chan khi do (gui email den dia chi tuy y).',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Gui lai OTP xac thuc email; luon tra ve phan hoi chung chung' })
  @ApiOkResponse({ type: ResendVerificationResponse })
  async resendVerification(
    @Body() request: ResendVerificationRequest,
    @Ip() ip: string | undefined,
  ): Promise<ResendVerificationResponse> {
    return this.auth.resendVerification(request, ip);
  }

  @Post('forgot-password')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @ApiServiceUnavailableResponse({
    description:
      'Kho gioi han toc do tam thoi khong dung duoc va endpoint nay chan khi do (gui email den dia chi tuy y).',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Yeu cau OTP dat lai mat khau; luon tra ve phan hoi chung chung' })
  @ApiOkResponse({ type: ForgotPasswordResponse })
  async forgotPassword(
    @Body() request: ForgotPasswordRequest,
    @Ip() ip: string | undefined,
  ): Promise<ForgotPasswordResponse> {
    return this.auth.forgotPassword(request, ip);
  }

  @Post('verify-password-reset-otp')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xac thuc OTP dat lai mat khau va cap resetToken ngan han (dung 1 lan)',
  })
  @ApiOkResponse({ type: VerifyPasswordResetOtpResponse })
  @ApiBadRequestResponse({
    description: 'Ma xac thuc khong dung, da het han, hoac vuot qua so lan thu',
  })
  async verifyPasswordResetOtp(
    @Body() request: VerifyPasswordResetOtpRequest,
    @Ip() ip: string | undefined,
  ): Promise<VerifyPasswordResetOtpResponse> {
    return this.auth.verifyPasswordResetOtp(request, ip);
  }

  @Post('reset-password')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Dat lai mat khau bang resetToken (hoac email+OTP); khong cap phien dang nhap',
  })
  @ApiOkResponse({ type: ResetPasswordResponse })
  @ApiBadRequestResponse({
    description:
      'resetToken khong hop le/het han/da dung, OTP khong dung, hoac mat khau moi khong hop le',
  })
  async resetPassword(
    @Body() request: ResetPasswordRequest,
    @Ip() ip: string | undefined,
  ): Promise<ResetPasswordResponse> {
    return this.auth.resetPassword(request, ip);
  }

  @Post('change-password')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @UseGuards(AuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Doi mat khau cua chinh nguoi dang dang nhap; huy toan bo phien, xoa refresh cookie',
  })
  @ApiNoContentResponse({ description: 'Da doi mat khau va huy moi refresh session' })
  @ApiUnauthorizedResponse({
    description: 'Access token khong hop le hoac tai khoan khong duoc phep',
  })
  @ApiBadRequestResponse({
    description: 'Mat khau hien tai sai, mat khau moi khong hop le, hoac trung mat khau hien tai',
  })
  async changePassword(
    @CurrentUser() user: CurrentUserType,
    @Body() request: ChangePasswordRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.changePassword(user.id, request);
    response.clearCookie(
      REFRESH_TOKEN_COOKIE_NAME,
      clearRefreshCookieOptions(this.config.get('NODE_ENV', { infer: true }) === 'production'),
    );
  }

  @Post('login')
  @ApiTooManyRequestsResponse({
    description:
      'Vuot gioi han toc do; xem header Retry-After (giay). Khong tiet lo tai khoan co ton tai hay khong.',
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Dang nhap va tao phien dang nhap moi' })
  @ApiOkResponse({ type: AuthResponse })
  @ApiBadRequestResponse({ description: 'Du lieu dang nhap khong hop le' })
  @ApiUnauthorizedResponse({ description: 'Email hoac mat khau khong dung' })
  async login(
    @Body() request: LoginRequest,
    @Ip() ip: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginOrChallengeResponse> {
    const result = await this.auth.login(request, ip);
    if (result.requiresTwoFactor) {
      return { requiresTwoFactor: true, challengeToken: result.challengeToken };
    }
    this.setRefreshCookie(response, result.refreshToken);
    return { accessToken: result.accessToken, user: result.user };
  }

  // --- 2FA TOTP cho ADMIN (PH-03 #199) ---

  @Post('2fa/verify-login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Xac thuc buoc 2FA khi dang nhap (ma TOTP 6 so hoac ma khoi phuc dung 1 lan)',
  })
  @ApiOkResponse({ type: AuthResponse })
  @ApiUnauthorizedResponse({ description: 'Challenge het han hoac ma TOTP/khoi phuc khong dung' })
  @ApiTooManyRequestsResponse({ description: 'Vuot gioi han thu ma 2FA' })
  async verifyTwoFactorLogin(
    @Body() dto: VerifyTwoFactorLoginDto,
    @Ip() ip: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthResponse> {
    const session = await this.totp.verifyLoginChallenge(dto, ip);
    this.setRefreshCookie(response, session.refreshToken);
    return { accessToken: session.accessToken, user: session.user };
  }

  @Get('2fa/status')
  @RequireRoles(RoleCode.ADMIN)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Xem trang thai 2FA va so ma khoi phuc con lai cua tai khoan ADMIN' })
  @ApiOkResponse({ type: TwoFactorStatusResponse })
  twoFactorStatus(@CurrentUser() user: CurrentUserType): Promise<TwoFactorStatusResponse> {
    return this.totp.getStatus(user.id);
  }

  @Post('2fa/setup')
  @RequireRoles(RoleCode.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Khoi tao khoa bi mat TOTP va otpauth URI de quet ma QR (ADMIN)' })
  @ApiOkResponse({ type: TwoFactorSetupResponse })
  twoFactorSetup(@CurrentUser() user: CurrentUserType): Promise<TwoFactorSetupResponse> {
    return this.totp.beginSetup(user.id);
  }

  @Post('2fa/enable')
  @RequireRoles(RoleCode.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Xac nhan ma TOTP dau tien de bat 2FA va nhan 8 ma khoi phuc (ADMIN)' })
  @ApiOkResponse({ type: TwoFactorEnableResponse })
  twoFactorEnable(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: EnableTotpDto,
    @Ip() ip: string | undefined,
  ): Promise<TwoFactorEnableResponse> {
    return this.totp.enable(user.id, dto, ip);
  }

  @Post('2fa/disable')
  @RequireRoles(RoleCode.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tat 2FA sau khi xac minh mat khau va ma TOTP/khoi phuc (ADMIN)' })
  @ApiOkResponse({ type: TwoFactorDisableResponse })
  twoFactorDisable(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: DisableTotpDto,
    @Ip() ip: string | undefined,
  ): Promise<TwoFactorDisableResponse> {
    return this.totp.disable(user.id, dto, ip);
  }

  @Post('2fa/recovery-codes/regenerate')
  @RequireRoles(RoleCode.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Tao bo 8 ma khoi phuc moi (huy bo cu) sau khi xac minh mat khau va TOTP (ADMIN)',
  })
  @ApiOkResponse({ type: TwoFactorRecoveryCodesResponse })
  regenerateRecoveryCodes(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: RegenerateRecoveryCodesDto,
    @Ip() ip: string | undefined,
  ): Promise<TwoFactorRecoveryCodesResponse> {
    return this.totp.regenerateRecoveryCodes(user.id, dto, ip);
  }

  // --- Dang nhap OAuth Google / Zalo (PH-03 #199) ---

  @Get('oauth/providers')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Danh sach nha cung cap OAuth (Google, Zalo) dang duoc bat' })
  @ApiOkResponse({ type: OAuthProvidersResponse })
  oauthProviders(): OAuthProvidersResponse {
    return this.oauth.getEnabledProviders();
  }

  @Get('oauth/:provider/url')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Tao URL uy quyen OAuth2 kem state chong CSRF cho Google hoac Zalo' })
  @ApiOkResponse({ type: OAuthUrlResponse })
  @ApiServiceUnavailableResponse({ description: 'Nha cung cap OAuth chua duoc cau hinh' })
  async oauthAuthorizationUrl(
    @Param() { provider }: OAuthProviderParam,
    @Query() query: OAuthUrlQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<OAuthUrlResponse> {
    const result = await this.oauth.createAuthorizationUrl(provider, query.redirect);
    response.cookie(
      OAUTH_BINDING_COOKIE_NAME,
      result.bindingSecret,
      oauthBindingCookieOptions(this.config.get('NODE_ENV', { infer: true }) === 'production'),
    );
    return { url: result.url, state: result.state };
  }

  @Post('oauth/:provider/callback')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Xu ly callback OAuth2: tao tai khoan lan dau hoac gop vao tai khoan cung email',
  })
  @ApiOkResponse({ type: OAuthLoginResponse })
  async oauthCallback(
    @Param() { provider }: OAuthProviderParam,
    @Body() dto: OAuthCallbackDto,
    @Req() request: Request,
    @Ip() ip: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<OAuthLoginResponse> {
    const isProduction = this.config.get('NODE_ENV', { infer: true }) === 'production';
    const bindingSecret = oauthBindingFromCookieHeader(request.headers.cookie);
    response.clearCookie(OAUTH_BINDING_COOKIE_NAME, clearOAuthBindingCookieOptions(isProduction));
    const result = await this.oauth.handleCallback(provider, dto, bindingSecret, ip);
    if (result.refreshToken) {
      this.setRefreshCookie(response, result.refreshToken);
    }
    return result.response;
  }

  private setRefreshCookie(response: Response, refreshToken: string): void {
    response.cookie(
      REFRESH_TOKEN_COOKIE_NAME,
      refreshToken,
      refreshCookieOptions(
        this.config.get('REFRESH_TOKEN_TTL', { infer: true }),
        this.config.get('NODE_ENV', { infer: true }) === 'production',
      ),
    );
  }
}
