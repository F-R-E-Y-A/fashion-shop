---
title: Nhật ký quyết định phân hệ cài đặt shop (settings)
updated: 2026-12-03
status: đang dùng
owner: Tài
---
# Nhật ký quyết định — `settings`

**Chức năng:** Ghi lại các quyết định kiến trúc của phân hệ cài đặt cửa hàng và CMS trang chủ (PH-03, Issue #196).

<a id="adr-202"></a>
## 2026-12-03 · ADR-202 — Lưu cài đặt shop và CMS trang chủ trong bảng singleton `shop_settings` thuộc `identity.prisma`

**Loại:** quyết định · **Phạm vi:** `settings`, `shipping`, `inventory`, `notifications`, `products`, `app` · **Trạng thái:** đề xuất · **Người quyết:** Tài · **Commit:** (điền khi gộp PR #196)

### Hiện trạng

- `ShippingService.quote()` cố định ngưỡng miễn phí vận chuyển `500_000` tại `apps/api/src/modules/shipping/shipping.service.ts:434`.
- `LowStockQuery` và `NotificationReminders` cố định ngưỡng tồn thấp `5` tại `apps/api/src/modules/inventory/dto/admin-inventory.dto.ts:45` và `apps/api/src/modules/notifications/notification-reminders.worker.ts:16`.
- Lược đồ có sẵn bảng `homepage_sections` trong `apps/api/prisma/schema/catalog.prisma:171-182` (thuộc quyền ghi của Bảo theo `docs/CONTRIBUTING.md`), nhưng chưa có bảng cài đặt cửa hàng nào.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Tách `shop_settings` (Tài) và ghi thẳng vào `homepage_sections` (`catalog.prisma`) | Tận dụng bảng đã có trong baseline | Phạm luật sở hữu bảng (`CONTRIBUTING.md`), tách một màn quản trị thành 2 bảng khác chủ, tăng độ phức tạp khoá lạc quan | Có, cần migration di chuyển dữ liệu |
| **B. Một bảng singleton `public.shop_settings` trong `identity.prisma` kèm cột `homepage_config` JSONB (chọn)** | Đúng luật sở hữu bảng; 1 giao dịch nguyên tử + 1 khoá lạc quan `updated_at` + 1 `AuditLog` + 1 khoá cache; `homepage_sections` giữ nguyên không xung đột Bảo | Không tái dùng bảng `homepage_sections` cũ | Có, có thể tách bảng section riêng sau nếu CMS mở rộng đa trang |
| Không làm gì | Không thêm bảng mới | Không đáp ứng tiêu chí chấp nhận #196 và chặn #193, #194 | Không đạt yêu cầu |

**Chọn B** vì tuân thủ trọn vẹn luật sở hữu bảng của nhóm, đơn giản hoá cập nhật nguyên tử cho toàn bộ màn cài đặt quản trị và sẵn sàng hợp đồng ổn định cho `#193` và `#194`. Trade-off chấp nhận: `homepage_sections` trong `catalog.prisma` tiếp tục để trống cho tới khi Bảo quyết định dùng hoặc gỡ ở đợt dọn lược đồ sau.

### Kết quả mong đợi → thực tế

Mong đợi: `npm run check` và `apps/api/test/settings.http.spec.ts` xanh; đổi ngưỡng freeship trên `/admin/settings` làm báo giá checkout dùng ngay giá trị mới; đổi banner/khối sản phẩm làm trang chủ cập nhật ngay.
Thực tế: (cập nhật sau khi PR được duyệt và gộp).

### Điều kiện xem lại

Mở lại quyết định nếu nhóm cần quản trị đa trang CMS (nhiều landing page độc lập, lập lịch xuất bản theo thời gian) vượt quá phạm vi một cấu hình trang chủ.
