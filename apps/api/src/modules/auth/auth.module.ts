import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import type { Env } from '../../infra/config/env.js';
import { MailModule } from '../../infra/mail/mail.module.js';
import { RateLimitModule } from '../../infra/rate-limit/rate-limit.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { AuthEventsService } from './auth-events.service.js';
import { AuthRateLimitService } from './auth-rate-limit.service.js';
import { GlobalRateLimitGuard } from './global-rate-limit.guard.js';
import { OAuthService } from './oauth.service.js';
import { HttpOAuthProviderGateway, OAuthProviderGateway } from './oauth-provider.gateway.js';
import { OtpService } from './otp.service.js';
import { PasswordHasherService } from './password-hasher.service.js';
import { RolesGuard } from './roles.guard.js';
import { TokenService } from './token.service.js';
import { TotpService } from './totp.service.js';

/** Phase 1 security primitives; HTTP endpoints are added in later PH3 phases. */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        secret: config.get('JWT_ACCESS_SECRET', { infer: true }),
      }),
    }),
    MailModule,
    RateLimitModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthEventsService,
    AuthGuard,
    AuthRateLimitService,
    AuthService,
    OAuthService,
    { provide: OAuthProviderGateway, useClass: HttpOAuthProviderGateway },
    OtpService,
    PasswordHasherService,
    RolesGuard,
    TokenService,
    TotpService,
    // Gioi han tan suat chung cho moi route (ADR-128). Dat o Auth vi can TokenService de dem theo tai khoan.
    { provide: APP_GUARD, useClass: GlobalRateLimitGuard },
  ],
  exports: [
    AuthEventsService,
    AuthGuard,
    AuthService,
    OAuthService,
    OtpService,
    PasswordHasherService,
    RolesGuard,
    TokenService,
    TotpService,
  ],
})
export class AuthModule {}
