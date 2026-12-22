import { lazy } from 'react';

export { shouldRetryAdminQuery } from './admin/admin-errors.js';
export {
  adminAccessGeneration,
  formatAdminDate,
  formatAdminDateTime,
  formatCount,
  useAdminForbidden,
} from './admin/admin-hooks.js';
export { AdminForbidden } from './admin/AdminForbidden.js';
export {
  ADMIN_ROLE,
  hasAdminPortalRole,
  hasAdminRole,
  hasStaffRole,
  STAFF_ROLE,
} from './admin/user-labels.js';
export {
  type Address,
  addressKeys,
  createAddress,
  type CreateAddressInput,
  listAddresses,
  updateAddress,
} from './api/profile-address.api.js';
export { AuthProvider, useAuth, useOptionalAuth } from './AuthProvider.js';
export { type AddressDraft, AddressForm } from './components/AddressForm.js';
export {
  type MemberBenefitLine,
  MemberBenefits,
  useMemberBenefitLines,
} from './components/MemberBenefits.js';
export { SaveOrderSignup } from './components/SaveOrderSignup.js';
export { ForgotPasswordPage } from './pages/ForgotPasswordPage.js';
export { LoginPage } from './pages/LoginPage.js';
export { OAuthCallbackPage } from './pages/OAuthCallbackPage.js';
export { RegisterPage } from './pages/RegisterPage.js';
export { ResetPasswordPage } from './pages/ResetPasswordPage.js';
export { VerifyEmailPage } from './pages/VerifyEmailPage.js';
export { RequireAdmin } from './RequireAdmin.js';
export { RequireAuth } from './RequireAuth.js';
export { SessionChangedError } from './session-sync.js';
export type {
  AuthenticatedUser,
  AuthResponse,
  Credentials,
  ForgotPasswordResponse,
  RegisterResponse,
  ResendVerificationResponse,
  ResetPasswordResponse,
  VerifyEmailResponse,
} from './types.js';

export const AdminSecurityPage = lazy(() =>
  import('./admin/AdminSecurityPage.js').then((m) => ({ default: m.AdminSecurityPage })),
);
export const AdminUserDetailPage = lazy(() =>
  import('./admin/AdminUserDetailPage.js').then((m) => ({ default: m.AdminUserDetailPage })),
);
export const AdminUsersPage = lazy(() =>
  import('./admin/AdminUsersPage.js').then((m) => ({ default: m.AdminUsersPage })),
);
export const AccountLayout = lazy(() =>
  import('./pages/AccountLayout.js').then((m) => ({ default: m.AccountLayout })),
);
export const AddressPage = lazy(() =>
  import('./pages/AddressPage.js').then((m) => ({ default: m.AddressPage })),
);
export const ChangePasswordPage = lazy(() =>
  import('./pages/ChangePasswordPage.js').then((m) => ({ default: m.ChangePasswordPage })),
);
export const PrivacyPage = lazy(() =>
  import('./pages/PrivacyPage.js').then((m) => ({ default: m.PrivacyPage })),
);
export const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.js').then((m) => ({ default: m.ProfilePage })),
);
