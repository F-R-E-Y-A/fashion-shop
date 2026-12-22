/** Stable public integration boundary for feature modules. */
export { AuthGuard } from './auth.guard.js';
export { AuthModule } from './auth.module.js';
export { CurrentUser } from './current-user.decorator.js';
export type { CurrentUserType } from './current-user.type.js';
// OTP dung chung cho checkout: tra cuu don cua khach vang lai (ADR-236, OtpPurpose.ORDER_LOOKUP).
export {
  AuthEventsService,
  type EmailVerifiedListener,
  type EmailVerifiedUser,
} from './auth-events.service.js';
export { OtpService, type OtpVerifyOutcome } from './otp.service.js';
export { PasswordHasherService } from './password-hasher.service.js';
export {
  clearRefreshCookieOptions,
  isSecureCookieEnvironment,
  REFRESH_TOKEN_COOKIE_NAME,
} from './refresh-cookie.js';
export { RequireRoles } from './require-roles.decorator.js';
export { ROLE_CODES, RoleCode } from './role-code.js';
export { RolesGuard } from './roles.guard.js';
