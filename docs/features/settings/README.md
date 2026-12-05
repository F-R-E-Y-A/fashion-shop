---
title: Cài đặt cửa hàng và CMS trang chủ (PH-03)
updated: 2026-12-03
status: đang dùng
owner: Tài
---
# Cài đặt cửa hàng và CMS trang chủ (`settings`)

**Chức năng:** Bản đồ mã nguồn, luồng dữ liệu, ranh giới module và trạng thái hiện tại của cài đặt shop (Việc 82) và CMS trang chủ (Việc 58).

## Trạng thái hiện tại

- **Bảng dữ liệu:** `public.shop_settings` trong [identity.prisma](../../../apps/api/prisma/schema/identity.prisma) (migration `20261203100000_ph03_shop_settings`), kèm seed idempotent tại [settings.seed.ts](../../../apps/api/prisma/seed/settings.seed.ts).
- **Máy chủ (`apps/api/src/modules/settings/`):**
  - `GET /api/settings/public`: trả `shopName`, `taxCode`, `hotline`, `freeShipThreshold`, `homepage`, `updatedAt` (ẩn `lowStockThreshold`, cache in-memory 30 giây, xoá cache ngay khi cập nhật).
  - `GET /api/admin/settings`, `PATCH /api/admin/settings`, `POST /api/admin/settings/upload-tickets`: yêu cầu vai trò `ADMIN`, `Cache-Control: no-store`, khoá lạc quan `expectedUpdatedAt` (`409 SETTINGS_CONFLICT`), kiểm URL an toàn chống `javascript:`/`data:`, ghi `AuditLog`.
- **Giao diện (`apps/web/src/features/settings/`):**
  - Trang quản trị `/admin/settings` ([AdminSettingsPage.tsx](../../../apps/web/src/features/settings/admin/AdminSettingsPage.tsx)) chỉnh sửa thông tin cửa hàng, ngưỡng freeship, ngưỡng tồn thấp, thanh thông báo, banner chính (hỗ trợ tải ảnh qua Cloudinary khi máy chủ bật) và tối đa 6 khối sản phẩm trang chủ.
  - Storefront: [HomePage.tsx](../../../apps/web/src/features/products/pages/HomePage.tsx) dựng nội dung theo CMS (rơi an toàn về mặc định), [StoreLayout.tsx](../../../apps/web/src/app/StoreLayout.tsx) hiển thị tên shop/hotline/MST ở chân trang, [CheckoutPage.tsx](../../../apps/web/src/features/checkout/CheckoutPage.tsx) và [ProductDetailPage.tsx](../../../apps/web/src/features/products/pages/ProductDetailPage.tsx) hiển thị ngưỡng freeship động.

## Hợp đồng tích hợp liên module

Các phân hệ khác chỉ nhập qua `apps/api/src/modules/settings/index.js`:

- `ShippingService.quote()` đọc `ShopSettingsService.getFreeShipThreshold(tx)` thay cho hằng số `500_000` (sẵn sàng cho `#194`).
- `AdminInventoryService.lowStock()` đọc `ShopSettingsService.getLowStockThreshold()` khi query không truyền `?threshold`.
- `NotificationReminders.checkStock()` đọc `ShopSettingsService.getLowStockThreshold()` và gắn ngưỡng vào khoá revision để quét lại ngay khi quản trị viên đổi ngưỡng.
- `#193` đọc thông tin cửa hàng công khai từ `GET /api/settings/public` hoặc `usePublicShopSettings()`.

## Kiểm thử

- Đơn vị API: `apps/api/src/modules/settings/*.spec.ts`, `shipping.service.spec.ts`, `admin-inventory.service.spec.ts`, `notification-reminders.worker.spec.ts`.
- HTTP PostgreSQL: `apps/api/test/settings.http.spec.ts` (gồm RBAC 401/403, AC1 báo giá checkout đổi ngay khi sửa ngưỡng freeship, AC2 cập nhật CMS/tồn thấp, CAS 409, chặn URL độc hại, `AuditLog`).
- Giao diện Web: `AdminSettingsPage.test.tsx`, `HomePage.test.tsx`, `AdminLayout.test.tsx`, `AdminUsers.test.tsx`.
