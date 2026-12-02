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
export { hasAdminRole } from './admin/user-labels.js';
export {
  type Address,
  addressKeys,
  createAddress,
  type CreateAddressInput,
  listAddresses,
} from './api/profile-address.api.js';
export { AuthProvider, useAuth, useOptionalAuth } from './AuthProvider.js';
export { AddressForm } from './components/AddressForm.js';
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
export const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage.js').then((m) => ({ default: m.ForgotPasswordPage })),
);
export const LoginPage = lazy(() =>
  import('./pages/LoginPage.js').then((m) => ({ default: m.LoginPage })),
);
export const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.js').then((m) => ({ default: m.ProfilePage })),
);
export const RegisterPage = lazy(() =>
  import('./pages/RegisterPage.js').then((m) => ({ default: m.RegisterPage })),
);
export const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage.js').then((m) => ({ default: m.ResetPasswordPage })),
);
export const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage.js').then((m) => ({ default: m.VerifyEmailPage })),
);
