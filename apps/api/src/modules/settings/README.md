# Module `settings` (Cài đặt cửa hàng và CMS trang chủ)

Hợp đồng công bố qua `index.ts`:

- `SettingsModule`: module NestJS cung cấp `GET /api/settings/public`, `GET /api/admin/settings`, `PATCH /api/admin/settings`, `POST /api/admin/settings/upload-tickets`.
- `ShopSettingsService`:
  - `getPublicSettings()`: trả thông tin cửa hàng công khai (`shopName`, `taxCode`, `hotline`, `freeShipThreshold`, `homepage`, `updatedAt`; không lộ `lowStockThreshold`).
  - `getAdminSettings()`: trả đầy đủ cài đặt gồm `lowStockThreshold`.
  - `getFreeShipThreshold(tx?)`: trả `Decimal` ngưỡng miễn phí vận chuyển (mặc định `500000.00`). Dùng bởi `ShippingService.quote()` và `#194`.
  - `getLowStockThreshold(tx?)`: trả số nguyên ngưỡng cảnh báo tồn thấp (mặc định `5`). Dùng bởi `AdminInventoryService.lowStock()` và `NotificationReminders`.
  - `updateSettings(dto, actorUserId)`: cập nhật nguyên tử có kiểm tra `expectedUpdatedAt` (`409 SETTINGS_CONFLICT`), ghi `AuditLog`, và xoá cache ngay lập tức.
