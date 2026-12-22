---
title: Cài đặt cửa hàng và CMS trang chủ (PH-03)
updated: 2026-12-21
status: đang dùng
owner: Tài
---
# Cài đặt cửa hàng và CMS trang chủ (`settings`)

**Chức năng:** Bản đồ mã nguồn, luồng dữ liệu, ranh giới module và trạng thái hiện tại của cài đặt shop (Việc 82) và CMS trang chủ (Việc 58).

## Trạng thái hiện tại

- **Bảng dữ liệu:** `public.shop_settings` trong [identity.prisma](../../../apps/api/prisma/schema/identity.prisma) (migration `20261203100000_ph03_shop_settings`), kèm seed idempotent tại [settings.seed.ts](../../../apps/api/prisma/seed/settings.seed.ts).
- **Máy chủ (`apps/api/src/modules/settings/`):**
  - `GET /api/settings/public`: trả `shopName`, `taxCode`, `hotline`, `freeShipThreshold`, `memberFreeShipThreshold` (đã kẹp không cao hơn ngưỡng chung, [ADR-244](LOG.md#adr-244)), `homepage`, `updatedAt` (ẩn `lowStockThreshold`, cache in-memory 30 giây, xoá cache ngay khi cập nhật).
  - `GET /api/admin/settings`, `PATCH /api/admin/settings`, `POST /api/admin/settings/upload-tickets`: yêu cầu vai trò `ADMIN`, `Cache-Control: no-store`, khoá lạc quan `expectedUpdatedAt` (`409 SETTINGS_CONFLICT`), kiểm URL an toàn chống `javascript:`/`data:`, ghi `AuditLog`.
  - Cấu hình trang chủ v2 ([ADR-218](../../LOG.md#adr-218), đề xuất, nhánh `task/storefront-v21` chưa commit): công tắc khối mới, ô dịp mặc `occasionTiles`, ảnh hero trống là dùng biểu tượng; dạng cũ trong DB đọc chuyển sang v2, chỉ ghi v2, phản hồi kèm công tắc cũ để giao diện cũ không gãy. Tài chưa phản biện [TBD — hỏi Tài].
- **Giao diện (`apps/web/src/features/settings/`):**
  - Trang quản trị `/admin/settings` ([AdminSettingsPage.tsx](../../../apps/web/src/features/settings/admin/AdminSettingsPage.tsx)) chỉnh sửa thông tin cửa hàng, ngưỡng freeship chung và ngưỡng cho thành viên ([quyền lợi thành viên](../checkout/member-benefits.md)), ngưỡng tồn thấp, thanh thông báo, banner chính (hỗ trợ tải ảnh qua Cloudinary khi máy chủ bật) và tối đa 6 khối sản phẩm trang chủ.
  - Theo cấu hình v2 ([ADR-218](../../LOG.md#adr-218)): bốn công tắc "Ô dịp mặc dưới banner", "Khối Phối đồ (bộ phối)", "Ô danh mục", "Liên kết Đồ nữ / Đồ nam" thay các ô của khoá cũ; lưu chỉ gửi bốn khoá mới. Ảnh banner để trống là dùng khối chữ và biểu tượng, có nút "Bỏ ảnh banner".
  - Mục "Ô dịp mặc" ([OccasionTilesEditor.tsx](../../../apps/web/src/features/settings/admin/OccasionTilesEditor.tsx)): tối đa 8 ô, mỗi dịp một ô, chọn từ dịp đang bật, nhãn và URL ảnh tùy chọn (trống thì dùng tên dịp và ảnh món tự chọn), Lên/Xuống/Bỏ. Danh sách dịp đọc từ `create-options` của catalog quản trị qua HTTP, không import `products`; tải hỏng thì vẫn sửa được ô hiện có nhưng không thêm ô.
  - Storefront: [HomePage.tsx](../../../apps/web/src/features/products/pages/HomePage.tsx) dựng nội dung theo CMS (rơi an toàn về mặc định), [StoreLayout.tsx](../../../apps/web/src/app/StoreLayout.tsx) hiển thị tên shop/hotline/MST ở chân trang, [CheckoutPage.tsx](../../../apps/web/src/features/checkout/CheckoutPage.tsx) và [ProductDetailPage.tsx](../../../apps/web/src/features/products/pages/ProductDetailPage.tsx) hiển thị ngưỡng freeship động.

## Hợp đồng tích hợp liên module

Các phân hệ khác chỉ nhập qua `apps/api/src/modules/settings/index.js`:

- `ShippingService.quote()` đọc `ShopSettingsService.getFreeShipThresholds(tx)`: ngưỡng chung cho khách, ngưỡng thành viên cho đơn đặt bằng tài khoản ([quyền lợi thành viên](../checkout/member-benefits.md)).
- `AdminInventoryService.lowStock()` đọc `ShopSettingsService.getLowStockThreshold()` khi query không truyền `?threshold`.
- `NotificationReminders.checkStock()` đọc `ShopSettingsService.getLowStockThreshold()` và gắn ngưỡng vào khoá revision để quét lại ngay khi quản trị viên đổi ngưỡng.
- `#193` đọc thông tin cửa hàng công khai từ `GET /api/settings/public` hoặc `usePublicShopSettings()`.
- `products` đăng ký nguồn dịp đang bật qua `ShopSettingsService.registerOccasionSource()` lúc khởi động để kiểm `occasionTiles` (settings không import ngược products); `GET /api/home` của `products` đọc cấu hình qua `getPublicSettings()` ([ADR-218](../../LOG.md#adr-218)).

## Kiểm thử

- Đơn vị API: `apps/api/src/modules/settings/*.spec.ts`, `shipping.service.spec.ts`, `admin-inventory.service.spec.ts`, `notification-reminders.worker.spec.ts`.
- HTTP PostgreSQL: `apps/api/test/settings.http.spec.ts` (gồm RBAC 401/403, AC1 báo giá checkout đổi ngay khi sửa ngưỡng freeship, AC2 cập nhật CMS/tồn thấp, CAS 409, chặn URL độc hại, `AuditLog`, cấu hình v2 đọc dạng cũ và kiểm ô dịp); `apps/api/test/home.http.spec.ts` cho `GET /api/home`; `apps/api/test/member-benefits.http.spec.ts` (`UC-07.1/AC26`, ngưỡng thành viên kẹp theo ngưỡng chung).
- Giao diện Web: `AdminSettingsPage.test.tsx` (gồm nhóm ADR-218: công tắc mới, ô dịp, ảnh banner trống), `HomePage.test.tsx`, `AdminLayout.test.tsx`, `AdminUsers.test.tsx`.
