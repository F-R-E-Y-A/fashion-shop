---
title: Hợp đồng module settings
updated: 2026-12-21
status: đang dùng
owner: Tài
---
# Module `settings` (Cài đặt cửa hàng và CMS trang chủ)

**Chức năng:** Các hàm ShopSettingsService công bố cho phân hệ khác và cách cấu hình trang chủ được đọc, kiểm, ghi.

Hợp đồng công bố qua `index.ts`:

- `SettingsModule`: module NestJS cung cấp `GET /api/settings/public`, `GET /api/admin/settings`, `PATCH /api/admin/settings`, `POST /api/admin/settings/upload-tickets`.
- `ShopSettingsService`:
  - `getPublicSettings()`: trả thông tin cửa hàng công khai (`shopName`, `taxCode`, `hotline`, `freeShipThreshold`, `memberFreeShipThreshold` đã kẹp không cao hơn `freeShipThreshold`, `homepage`, `updatedAt`; không lộ `lowStockThreshold`).
  - `getAdminSettings()`: trả đầy đủ cài đặt gồm `lowStockThreshold`.
  - `getFreeShipThreshold(tx?, { member? })`: trả `Decimal` ngưỡng miễn phí vận chuyển (mặc định `500000.00`; `member: true` trả ngưỡng thành viên hiệu lực, mặc định `350000.00`).
  - `getFreeShipThresholds(tx?)`: trả `{ guest, member }`, `member` đã kẹp bằng min(thành viên, chung) ([ADR-244](../../../../../docs/features/settings/LOG.md#adr-244)). Dùng bởi `ShippingService.quote()`.
  - `getLowStockThreshold(tx?)`: trả số nguyên ngưỡng cảnh báo tồn thấp (mặc định `5`). Dùng bởi `AdminInventoryService.lowStock()` và `NotificationReminders`.
  - `updateSettings(dto, actorUserId)`: cập nhật nguyên tử có kiểm tra `expectedUpdatedAt` (`409 SETTINGS_CONFLICT`), ghi `AuditLog`, và xoá cache ngay lập tức.
  - `registerOccasionSource(source)`: phân hệ `products` đăng ký nguồn dịp đang bật lúc khởi động; `updateSettings` dùng để kiểm `homepage.occasionTiles` (dịp tắt hay không có thì 422 `OCCASION_NOT_FOUND`, chưa có nguồn thì 503). `settings` không import `products` vì `inventory` đã import `settings` ([ADR-218](../../../../../docs/LOG.md#adr-218)).
- Cấu hình trang chủ v2 (ADR-218): `normalizeHomepageConfig` đọc dạng cũ (bốn công tắc giao diện cũ, ảnh hero `/images/home/hero.webp`) và trả dạng v2; chỉ dạng v2 được ghi. Phản hồi cài đặt kèm bốn công tắc cũ suy từ công tắc mới để giao diện cũ không gãy; `GET /api/home` của `products` đọc cấu hình qua `getPublicSettings()`.
