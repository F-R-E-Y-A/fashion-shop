import { type ComponentType, lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';

import {
  AccountLayout,
  AddressPage,
  ADMIN_ROLE,
  AdminSecurityPage,
  AdminUserDetailPage,
  AdminUsersPage,
  ChangePasswordPage,
  ForgotPasswordPage,
  LoginPage,
  OAuthCallbackPage,
  PrivacyPage,
  ProfilePage,
  RegisterPage,
  RequireAdmin,
  RequireAuth,
  ResetPasswordPage,
  VerifyEmailPage,
} from '@/features/account';
import { CartPage } from '@/features/cart';
import {
  AdminOrderDetailPage,
  AdminOrdersPage,
  CheckoutEntry,
  CodReconciliationPage,
  OrderEntry,
  OrderLookupPage,
  OrdersPage,
  RefundQueuePage,
} from '@/features/checkout';
import { NotificationPage } from '@/features/notifications';
import {
  ContactPage,
  FaqPage,
  PrivacyPolicyPage,
  ReturnPolicyPage,
  ShippingPolicyPage,
  TermsPage,
} from '@/features/policy';
import {
  AdminCatalogDetailPage,
  AdminCatalogPage,
  AdminCategoriesPage,
  AdminCategoryDetailPage,
  AdminCategoryNewPage,
  AdminLookDetailPage,
  AdminLookNewPage,
  AdminLooksPage,
  AdminProductNewPage,
  AdminSizeChartsPage,
  CategoryPage,
  HomePage,
  ProductDetailPage,
  SearchPage,
} from '@/features/products';
import { AdminReviewsPage, MyReviewsPage } from '@/features/reviews';
import { AdminSettingsPage } from '@/features/settings';
import { Loading } from '@/ui';

import { AuthLayout } from './AuthLayout.js';
import { ScrollManager } from './ScrollManager.js';
import { StoreLayout } from './StoreLayout.js';

function lazyExport<T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) {
  return lazy(async () => {
    const mod = await load();
    const Comp = mod[name] as ComponentType;
    return {
      default: function LazyFeatureRoute() {
        return <Comp />;
      },
    };
  });
}

const loadAdminLayout = () => import('./AdminLayout.js');
const AdminLayout = lazyExport(loadAdminLayout, 'AdminLayout');
const AdminNotFoundPage = lazyExport(loadAdminLayout, 'AdminNotFoundPage');

const loadInventory = () => import('@/features/inventory');
const AdminInventoryDetailPage = lazyExport(loadInventory, 'AdminInventoryDetailPage');
const AdminInventoryPage = lazyExport(loadInventory, 'AdminInventoryPage');

const AdminOverviewPage = lazyExport(() => import('@/features/overview'), 'AdminOverviewPage');
const AdminAuditLogsPage = lazyExport(() => import('@/features/audit'), 'AdminAuditLogsPage');

const loadPromotions = () => import('@/features/promotions');
const AdminPromotionDetailPage = lazyExport(loadPromotions, 'AdminPromotionDetailPage');
const AdminPromotionNewPage = lazyExport(loadPromotions, 'AdminPromotionNewPage');
const AdminPromotionsPage = lazyExport(loadPromotions, 'AdminPromotionsPage');
const AdminVoucherDetailPage = lazyExport(loadPromotions, 'AdminVoucherDetailPage');
const AdminVoucherNewPage = lazyExport(loadPromotions, 'AdminVoucherNewPage');
const AdminVouchersPage = lazyExport(loadPromotions, 'AdminVouchersPage');

const AdminReportsPage = lazyExport(() => import('@/features/reporting'), 'AdminReportsPage');

const loadReturns = () => import('@/features/returns');
const AdminReturnDetailPage = lazyExport(loadReturns, 'AdminReturnDetailPage');
const AdminReturnsPage = lazyExport(loadReturns, 'AdminReturnsPage');
const MyReturnsPage = lazyExport(loadReturns, 'MyReturnsPage');
const ReturnDetailPage = lazyExport(loadReturns, 'ReturnDetailPage');

function NotFoundPage() {
  return (
    <div className="page-state">
      <div>
        <p className="eyebrow">Lỗi 404</p>
        <h1>Không tìm thấy trang</h1>
        <p>Đường dẫn có thể đã đổi hoặc sản phẩm không còn bán.</p>
        <div className="page-state-actions">
          <Link className="button-primary" to="/">
            Về trang chủ
          </Link>
          <Link className="button-secondary" to="/tim-kiem">
            Tìm sản phẩm
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Duong cu /quan-tri: chuyen han sang /admin, giu query va hash. Chi doi pathname co dinh nen
 * khong mo ra dich ngoai trang; khong dung noi dung quan tri nao truoc RequireAdmin.
 */
function LegacyAdminRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/admin', search, hash }} replace />;
}

export function AppRoutes() {
  return (
    <>
      <ScrollManager />

      <Suspense
        fallback={
          <div className="page-state">
            <Loading />
          </div>
        }
      >
        <Routes>
          <Route element={<StoreLayout />}>
            <Route index element={<HomePage />} />

            <Route path="danh-muc/:slug" element={<CategoryPage />} />
            <Route path="tim-kiem" element={<SearchPage />} />
            <Route path="san-pham/:slug" element={<ProductDetailPage />} />

            <Route path="gio-hang" element={<CartPage />} />

            <Route path="chinh-sach/tra-hang" element={<ReturnPolicyPage />} />
            <Route path="chinh-sach/giao-hang" element={<ShippingPolicyPage />} />
            <Route path="chinh-sach/bao-mat" element={<PrivacyPolicyPage />} />
            <Route path="chinh-sach/dieu-khoan" element={<TermsPage />} />
            <Route path="lien-he" element={<ContactPage />} />
            <Route path="hoi-dap" element={<FaqPage />} />
            {/* ADR-236: mua khong can tai khoan; trang tu chon luong thanh vien hay khach. */}
            <Route path="thanh-toan" element={<CheckoutEntry />} />
            <Route path="thanh-toan/ket-qua" element={<OrderEntry />} />
            <Route path="don-hang/:id" element={<OrderEntry />} />
            <Route path="tra-cuu-don" element={<OrderLookupPage />} />

            <Route element={<RequireAuth />}>
              <Route path="thong-bao" element={<NotificationPage />} />
              <Route path="don-hang" element={<Navigate to="/tai-khoan/don-hang" replace />} />
              <Route path="tai-khoan" element={<AccountLayout />}>
                <Route index element={<Navigate to="ho-so" replace />} />
                <Route path="ho-so" element={<ProfilePage />} />
                <Route path="dia-chi" element={<AddressPage />} />
                <Route path="don-hang" element={<OrdersPage />} />
                <Route path="danh-gia" element={<MyReviewsPage />} />
                <Route path="tra-hang" element={<MyReturnsPage />} />
                <Route path="tra-hang/:id" element={<ReturnDetailPage />} />
                <Route path="doi-mat-khau" element={<ChangePasswordPage />} />
                <Route path="quyen-rieng-tu" element={<PrivacyPage />} />
              </Route>
            </Route>

            {/* Duong cu doi-mat-khau tung la trang roi; gio la tab trong tai khoan. */}
            <Route
              path="doi-mat-khau"
              element={<Navigate to="/tai-khoan/doi-mat-khau" replace />}
            />

            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Trang xac thuc dung khung rieng NGANG HANG StoreLayout: full man hinh,
              khong keo header/menu/footer cua hang theo (chi co link thuong hieu ve trang chu). */}
          <Route element={<AuthLayout />}>
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<RegisterPage />} />
            <Route path="auth/oauth/:provider/callback" element={<OAuthCallbackPage />} />
            <Route path="xac-thuc-email" element={<VerifyEmailPage />} />
            <Route path="quen-mat-khau" element={<ForgotPasswordPage />} />
            <Route path="dat-lai-mat-khau" element={<ResetPasswordPage />} />
          </Route>

          {/* Khu quan tri dung URL tieng Anh (ngoai le cua quy uoc duong dan tieng Viet, xem
              docs/shared/code.md). RequireAdmin dat NGOAI AdminLayout: dang khoi phuc phien hay
              khong du quyen thi khong dung khung va khong goi API quan tri. */}
          <Route path="quan-tri" element={<LegacyAdminRedirect />} />
          <Route path="admin" element={<RequireAdmin />}>
            <Route element={<AdminLayout />}>
              <Route path="notifications" element={<NotificationPage isAdmin />} />
              <Route index element={<AdminOverviewPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="inventory" element={<AdminInventoryPage />} />
              <Route path="inventory/:id" element={<AdminInventoryDetailPage />} />
              <Route path="categories" element={<AdminCategoriesPage />} />
              <Route path="categories/new" element={<AdminCategoryNewPage />} />
              <Route path="categories/:id" element={<AdminCategoryDetailPage />} />
              <Route path="products" element={<AdminCatalogPage />} />
              <Route path="products/new" element={<AdminProductNewPage />} />
              <Route path="products/:id" element={<AdminCatalogDetailPage />} />
              <Route path="size-charts" element={<AdminSizeChartsPage />} />
              <Route path="promotions" element={<AdminPromotionsPage />} />
              <Route path="promotions/new" element={<AdminPromotionNewPage />} />
              <Route path="promotions/:id" element={<AdminPromotionDetailPage />} />
              <Route path="orders" element={<AdminOrdersPage />} />
              <Route path="orders/:id" element={<AdminOrderDetailPage />} />
              <Route path="reviews" element={<AdminReviewsPage />} />

              {/* Khu vuc nhay cam chi danh cho ADMIN: STAFF bi chan ngay tai router, khong goi API 403. */}
              <Route element={<RequireAdmin allowedRoles={[ADMIN_ROLE]} inline />}>
                <Route path="users" element={<AdminUsersPage />} />
                <Route path="users/:id" element={<AdminUserDetailPage />} />
                {/* Ma giam gia chi ADMIN (ADR-224); khuyen mai van mo cho STAFF o tren. */}
                <Route path="vouchers" element={<AdminVouchersPage />} />
                <Route path="vouchers/new" element={<AdminVoucherNewPage />} />
                <Route path="vouchers/:id" element={<AdminVoucherDetailPage />} />
                <Route path="refunds" element={<RefundQueuePage />} />
                <Route path="cod-reconciliation" element={<CodReconciliationPage />} />
                <Route path="returns" element={<AdminReturnsPage />} />
                <Route path="returns/:id" element={<AdminReturnDetailPage />} />
                <Route path="audit-logs" element={<AdminAuditLogsPage />} />
                <Route path="security" element={<AdminSecurityPage />} />
                <Route path="looks" element={<AdminLooksPage />} />
                <Route path="looks/new" element={<AdminLookNewPage />} />
                <Route path="looks/:id" element={<AdminLookDetailPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>
              <Route path="*" element={<AdminNotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
