---
title: Nhật ký quyết định phân hệ cài đặt shop (settings)
updated: 2026-12-21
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

<a id="adr-244"></a>
## 2026-12-21 · ADR-244 — Ngưỡng freeship thành viên kẹp không cao hơn ngưỡng chung lúc đọc, chỉ chặn khi admin gửi chính ngưỡng thành viên

**Loại:** quyết định · **Phạm vi:** `settings` (Tài), `shipping` (Duy), giỏ và thanh toán; chi tiết thi hành quyền lợi 1 của [ADR-238](https://github.com/F-R-E-Y-A/fashion-shop/pull/250) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- ADR-238 điểm 1 thêm `memberFreeShipThreshold` (350.000đ) cạnh `freeShipThreshold` (500.000đ). Ngưỡng thành viên cao hơn ngưỡng chung thì thành viên thiệt hơn khách: vô nghĩa.
- Bài HTTP cài đặt cũ hạ ngưỡng chung xuống 250.000đ, 300.000đ mà không gửi ngưỡng thành viên (`settings.http.spec.ts`, 21/12).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Từ chối mọi lần lưu làm ngưỡng thành viên > ngưỡng chung | Dữ liệu lưu luôn đúng | Admin hạ ngưỡng chung bị 400 vì ô mình không sửa; phải sửa hai ô | Có |
| **B. Lưu nguyên, kẹp lúc đọc: ngưỡng hiệu lực = min(thành viên, chung); 400 chỉ khi admin gửi ngưỡng thành viên cao hơn (chọn)** | Hạ ngưỡng chung một ô là đủ; công khai và báo giá luôn dùng giá trị hiệu lực | Trang admin thấy giá trị đã lưu, có thể khác giá trị hiệu lực | Có |

**Chọn B.** Báo giá trả `freeShippingThreshold` là ngưỡng áp cho người mua đó và thêm `memberFreeShippingThreshold`, để trang của khách mời đăng nhập theo đúng số.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5) đổi từ A sang B khi làm PR A3, vì A làm vỡ luồng hạ ngưỡng chung | Chờ Bảo |
| Người phản biện | Tài (`settings`), Duy (`shipping`) | [TBD — hỏi khi mở PR A3] |

**Kết luận:** chờ Bảo chốt.
**Bằng chứng:** `effectiveMemberThreshold` ([shop-settings.service.ts:58](../../../apps/api/src/modules/settings/shop-settings.service.ts#L58)), chặn khi gửi ([shop-settings.service.ts:402](../../../apps/api/src/modules/settings/shop-settings.service.ts#L402)); bài `UC-07.1/AC26` ở [member-benefits.http.spec.ts](../../../apps/api/test/member-benefits.http.spec.ts).

### Điều kiện xem lại
Admin bối rối vì giá trị lưu khác giá trị hiệu lực; cần ngưỡng theo hạng thành viên.
