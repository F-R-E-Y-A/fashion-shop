---
title: Phân hệ thông báo — bản đồ và ma trận đa kênh
updated: 2026-12-21
status: đang dùng
owner: Duy
---
# Phân hệ thông báo

**Chức năng:** Bản đồ phân hệ thông báo và ma trận đầy đủ bước chuyển, nội dung tiếng Việt, kênh phát hành cho khách hàng và quản trị.

| | |
|---|---|
| **Người sở hữu** | Phan Ngọc Duy · `apps/api/src/modules/notifications` · `apps/web/src/features/notifications` · `orders.prisma` |
| **Dòng việc** | PH-15 · #133, #134, #135, #136, #79 |
| **Use case** | [UC-15.1](use-cases.md) |

## Ma trận thông báo khi đơn đổi trạng thái (Góp ý 4)

Hộp thư và email giao dịch được ghi cùng transaction. Post-commit hook chỉ phát tín hiệu Redis. [orders.service.ts:353](../../../apps/api/src/modules/orders/orders.service.ts#L353) · [notifications.service.ts:105](../../../apps/api/src/modules/notifications/notifications.service.ts#L105)

| Sự kiện / Trạng thái | Kênh cho Khách (In-App DB + SSE) | Email giao dịch qua outbox | Kênh cho Admin (In-App + SSE) | Nội dung chính |
|---|---|---|---|---|
| `PENDING_PAYMENT` | Có (`userId`) | Có (`customerEmail`) | Có | Mã đơn, tổng tiền VNĐ, nhắc hoàn tất thanh toán trước khi hết giữ hàng |
| `PENDING_CONFIRMATION` (COD) | Có | Có | Có | Xác nhận đã tiếp nhận đơn COD, nhắc admin gọi xác nhận |
| `PAYMENT_REVIEW` | Có | Có | Có (cảnh báo) | Báo giao dịch đang đối soát (không thanh toán lại), nhắc admin kiểm tra |
| `CONFIRMED` | Có | Có | Có | Xác nhận đã nhận thanh toán thành công, chuẩn bị đóng gói |
| `PROCESSING` | Có | Có | Không | Đang đóng gói, đính kèm tên hãng & mã vận đơn nếu đã tạo |
| Gắn vận đơn lúc đang `PROCESSING` | Có (`notifyShipmentCreated`) | Có | Không | Thông báo mã vận đơn mới, đơn vị vận chuyển, ngày dự kiến giao |
| `SHIPPED` | Có | Có | Không | Đang giao hàng, kèm mã vận đơn & đơn vị vận chuyển |
| Vận đơn `FAILED` | Có (`notifyShipmentFailed`) | Có | Có | Báo giao chưa thành công, lý do cụ thể từ GHN/mô phỏng, nhắc giữ liên lạc |
| `DELIVERED` | Có | Có | Có nếu từ webhook GHN | Xác nhận giao thành công, nhắc đánh giá (30 ngày) / đổi trả (15 ngày) |
| `CANCELLED` (`CUSTOMER` / `EXPIRED` / `ADMIN` / `DELIVERY_FAILED`) | Có | Có | Có | Phân biệt rõ 4 nguồn hủy (`cancelSource`) kèm lý do cụ thể |
| `PARTIALLY_REFUNDED` / `REFUNDED` | Có | Có | Có | Hiển thị chính xác số tiền hoàn (`refundedAmount`), thời gian tiền về |

Nguyên tắc an toàn nội dung email & liên kết:
- Nhãn trạng thái trong email map qua `ORDER_STATUS_LABELS` (tiếng Việt hoàn chỉnh, không lộ raw enum như `SHIPPED`).
- Toàn bộ trường do người dùng/hãng nhập (`reason`, `note`, `title`, `message`) được thoát ký tự HTML qua `escapeHtml()`.
- Email dùng URL tuyệt đối của cửa hàng. Worker xử lý outbox theo lịch retry và giữ trạng thái thất bại khi hết lượt. [notifications.service.ts:454](../../../apps/api/src/modules/notifications/notifications.service.ts#L454) · [email-outbox.service.ts:66](../../../apps/api/src/modules/notifications/email-outbox.service.ts#L66)

## Hộp thư và loại thông báo

- Khách mở `/thong-bao`, ADMIN mở `/admin/notifications`. Chuông dẫn đến hộp thư. Trang lọc theo loại, phân trang và đánh dấu một hoặc tất cả đã đọc. [routes.tsx:157](../../../apps/web/src/app/routes.tsx#L157) · [routes.tsx:202](../../../apps/web/src/app/routes.tsx#L202) · [NotificationPage.tsx:63](../../../apps/web/src/features/notifications/pages/NotificationPage.tsx#L63)
- Mỗi ADMIN có bản ghi và trạng thái đọc riêng. Đơn mới, yêu cầu trả hàng và ca đối soát dẫn đến trang xử lý tương ứng. Tồn có thể bán ở ngưỡng thấp dẫn đến chi tiết biến thể. [notifications.service.ts:120](../../../apps/api/src/modules/notifications/notifications.service.ts#L120) · [returns.service.ts:170](../../../apps/api/src/modules/returns/returns.service.ts#L170) · [notification-reminders.worker.ts:110](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L110)
- Khách có thể tắt từng loại thông báo in-app. Trả hàng hoặc đánh giá được duyệt dẫn đến trang tài khoản tương ứng. Nhắc mã giảm giá dẫn đến giỏ hàng, nơi khách chọn mã theo điều kiện đơn. [notifications.service.ts:212](../../../apps/api/src/modules/notifications/notifications.service.ts#L212) · [admin-returns.service.ts:117](../../../apps/api/src/modules/returns/admin-returns.service.ts#L117) · [admin-reviews.service.ts:111](../../../apps/api/src/modules/reviews/admin-reviews.service.ts#L111) · [notification-reminders.worker.ts:157](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L157)
- Chuông dùng SSE có Bearer, nối lại theo cursor và chuyển sang polling 30 giây khi luồng không cập nhật được. Thao tác đọc đồng bộ qua `BroadcastChannel`. [useNotificationRealtime.ts:12](../../../apps/web/src/features/notifications/useNotificationRealtime.ts#L12) · [NotificationBell.tsx:99](../../../apps/web/src/features/notifications/components/NotificationBell.tsx#L99) · [notification-updates.ts:1](../../../apps/web/src/features/notifications/notification-updates.ts#L1)
- Biến thể hết hàng: khách đã đăng nhập bấm "Báo khi có hàng" trên trang sản phẩm. Khi có hàng lại, khách nhận đúng một thông báo `BACK_IN_STOCK` và một email dẫn về đúng màu, cỡ; biến thể ngừng bán thì đăng ký bị hủy kèm thông báo. Tắt loại này chỉ tắt in-app, email vẫn gửi vì khách chủ động đăng ký. [UC-13.4](../inventory/use-cases.md) · [back-in-stock.service.ts:143](../../../apps/api/src/modules/notifications/back-in-stock.service.ts#L143) · [BackInStockButton.tsx:39](../../../apps/web/src/features/notifications/components/BackInStockButton.tsx#L39)
- Email chào mừng: tài khoản vừa xác minh email nhận một thông báo `SYSTEM` và một email kèm mã chào mừng đang chạy (không có mã thì chỉ chào mừng). [welcome-email.listener.ts:40](../../../apps/api/src/modules/notifications/welcome-email.listener.ts#L40) · [ADR-243](../promotions/LOG.md#adr-243)
- Món trong giỏ của khách đã đăng nhập: worker quét 5 phút một lần, báo `CART_PRICE_DROP` khi giá xuống dưới giá khách đã thêm hoặc xác nhận, `CART_LOW_STOCK` khi khả dụng còn từ 1 tới ngưỡng `CART_LOW_STOCK_THRESHOLD`. Mỗi loại tối đa một thông báo mỗi ngày, gom nhiều món, dẫn tới `/gio-hang`. Mốc đã báo nằm ở `notification_cart_alerts`, không ghi vào giỏ. [UC-15.1/AC7–AC10](use-cases.md) · [cart-alerts.service.ts:63](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L63) · [cart-alerts.rules.ts:36](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L36) · [notification-reminders.worker.ts:25](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L25)

## Quyết định liên quan

[Postgres và Redis](LOG.md#adr-170) · [Client SSE](LOG.md#adr-171) · [Hộp thư ADMIN](LOG.md#adr-172) · [Tùy chọn và nguồn nhắc](LOG.md#adr-173) · [Email outbox](LOG.md#adr-174) · [Báo có hàng](../inventory/LOG.md#adr-194) · [Món trong giỏ](LOG.md#adr-195).
