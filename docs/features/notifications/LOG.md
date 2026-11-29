---
title: Nhật ký quyết định — phân hệ thông báo
updated: 2026-11-14
status: đang dùng
owner: Duy
---
# Nhật ký phân hệ thông báo

**Chức năng:** Lưu trữ các quyết định kiến trúc và thay đổi kỹ thuật của phân hệ thông báo.

<a id="adr-050"></a>
## 2026-11-09 · ADR-050 — Kiến trúc phân hệ thông báo đa kênh: In-App, Server-Sent Events và Transactional Email

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/notifications`, `apps/web/src/features/notifications`, `apps/api/prisma/schema/orders.prisma` · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
Hệ thống bán hàng F.R.E.Y.A. đã hoàn thiện các khâu giỏ hàng, đặt hàng (PH-11) và khuyến mãi (PH-10, PR #41). Tuy nhiên, khách hàng và quản trị viên chưa có kênh cập nhật kịp thời khi trạng thái đơn hàng thay đổi (ví dụ xác nhận thanh toán thành công, bắt đầu giao hàng, hủy đơn hoặc hoàn tiền).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Polling định kỳ từ client (Short Polling) | Cài đặt đơn giản | Gây tải thừa lên database và API server khi lượng truy cập tăng | Dễ |
| B. WebSocket hai chiều | Hai chiều thời gian thực | Cần duy trì stateful connection, phức tạp khi scale ngang qua reverse proxy | Khó |
| **C. Server-Sent Events (SSE) kết hợp Transactional Email và In-App Storage (chọn)** | Tận dụng HTTP tiêu chuẩn, nhẹ, một chiều từ server phù hợp tính chất thông báo; email đảm bảo thông tin quan trọng luôn tới khách; in-app lưu vết lịch sử | Cần xử lý reconnect SSE phía client | Dễ |

**Chọn C** vì thông báo đơn hàng có đặc thù phân phối một chiều từ máy chủ tới người dùng. SSE hoạt động trên giao thức HTTP thông thường qua NestJS `@Sse()`, không đòi hỏi hạ tầng socket riêng biệt. Kết hợp với `MailService` sẵn có giúp gửi email giao dịch ngay khi đơn đổi trạng thái.

### Kết quả mong đợi → thực tế
Mong đợi:
- `npm run check` đạt 100% xanh.
- `GET /api/notifications/stream` đẩy sự kiện realtime tới `EventSource`.
- Đổi trạng thái đơn gửi email giao dịch tiếng Việt chính xác.
Thực tế:
- 2026-11-09: Unit tests backend `notifications.service.spec.ts` 4/4 pass, component tests `notifications.test.tsx` 6/6 pass, `orders.service.spec.ts` 7/7 pass.
- 2026-11-13: Qua review PR #74, trên frontend chuyển `NotificationBell` sang polling 30 giây qua `apiGet` (đảm bảo đính kèm header `Authorization: Bearer` và đi qua `BASE_URL` trên staging), đồng thời gom thông báo và email vào post-commit hook sau khi transaction đơn hàng commit.
- 2026-11-14: Đổi lưu trữ post-commit hook trong `OrdersService` từ thuộc tính `Symbol` trên `tx` sang `WeakMap<Prisma.TransactionClient, PostCommitHook[]>` (do `tx` của Prisma 7.10 là `Proxy` chuyển tiếp phép gán thuộc tính xuống `PrismaClient` gốc), bổ sung log cảnh báo khi `registerPostCommitHook` được gọi ngoài vùng gắn hook, bật `autoFetch` cho chuông quản trị viên trên `AdminLayout` và thêm kiểm thử HTTP đặt 2 đơn liên tiếp tạo đủ 2 bản ghi thông báo (`orders.service.spec.ts` 12/12 pass, `cod.http.spec.ts` pass).

### Điều kiện xem lại
Khi lượng người dùng đồng thời vượt quá 10,000 kết nối trực tiếp, xem xét chuyển sang Redis Pub/Sub hoặc message broker phân tán.

<a id="adr-072"></a>
## 2026-11-16 · ADR-072 — Chuẩn hóa thông báo đa kênh theo đủ vòng đời đơn hàng, sự cố vận chuyển và lý do hủy

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/notifications`, `apps/api/src/modules/orders`, `apps/api/src/modules/checkout`, `apps/api/src/modules/shipping` · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
Qua rà soát góp ý (4) trên [notifications.service.ts](../../../apps/api/src/modules/notifications/notifications.service.ts): (a) email còn hiển thị raw enum `status` thay vì nhãn tiếng Việt; (b) email gửi link tương đối `/don-hang/:id` khiến bấm từ hộp thư bị hỏng; (c) mọi ca hủy đơn dùng chung một câu thông điệp bất kể hủy do khách, hết hạn thanh toán, admin hủy hay giao thất bại hoàn kho; (d) chưa có thông báo khi gắn vận đơn mới ở trạng thái `PROCESSING` hoặc khi shipper báo giao thất bại (`FAILED`).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ nguyên switch status cơ bản | Ít sửa code gọi từ Orders/Checkout/Shipping | Thiếu thông tin mã vận đơn, link trong mail không bấm được, hiểu nhầm lý do hủy | Dễ |
| **B. Mở rộng `OrderStatusNotificationContext` truyền `cancelSource`, `trackingNumber`, `refundedAmount` và thêm `notifyShipmentCreated`, `notifyShipmentFailed` (chọn)** | Đủ mọi mốc đơn hàng & vận chuyển, nội dung tiếng Việt thoát HTML an toàn, link đầy đủ theo `WEB_PUBLIC_URL`, vẫn giữ tương thích ngược cho caller 3 tham số | Cần cập nhật các test kiểm tra `transition` truyền thêm context | Dễ |

**Chọn B** vì giải quyết triệt để đủ bước — đúng nội dung — đúng kênh mà không phá vỡ các call-site hiện tại hay cần thêm bảng CSDL mới.

### Kết quả mong đợi → thực tế
Mong đợi:
- Unit tests `notifications.service.spec.ts`, `orders.service.spec.ts`, `shipping.service.spec.ts` kiểm tra đủ nhãn tiếng Việt, escape HTML, link `WEB_PUBLIC_URL`, 4 nguồn `cancelSource` và thông báo sự cố `FAILED`.
Thực tế: đang kiểm định toàn kho cùng đợt hoàn thiện cuối kỳ.

### Điều kiện xem lại
Khi nhóm mở rộng thêm kênh thông báo khác như SMS/Zalo OA hoặc Web Push Notification.

<a id="adr-170"></a>
## 2026-11-25 · ADR-170 — Postgres cấp cursor theo thứ tự commit và Redis báo có dữ liệu mới

**Loại:** quyết định · **Phạm vi:** API SSE, PostgreSQL, Redis · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** xem lịch sử PH-15

### Hiện trạng

Cursor cấp tại INSERT có thể tạo thứ tự visibility khác thứ tự phát lại (suy luận). Migration cấp cursor ở lúc commit, giữ lock transaction đến khi dữ liệu hiện ra. [migration.sql:91](../../../apps/api/prisma/migrations/20261125120000_ph15_notifications_realtime/migration.sql#L91)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Sequence cấp khi INSERT | Ít thay đổi luồng cũ | Cần xử lý thêm khi phân phát gián đoạn hoặc thay đổi phạm vi | Có |
| B. Dùng sequence ở thời điểm commit | Đáp ứng hành vi phân phát đã chọn | Commit serialize phần cấp cursor | Có, cần giữ tương thích dữ liệu |

Chọn cấp cursor ở commit để reconnect và Redis gián đoạn vẫn truy xuất được các bản ghi theo thứ tự.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm theo [UC-15.1](use-cases.md) ở lane l13. Kết quả thực tế được ghi trong báo cáo lane.

### Điều kiện xem lại

Đo độ chờ advisory lock nếu tốc độ ghi thông báo tăng.

<a id="adr-171"></a>
## 2026-11-25 · ADR-171 — Client dùng fetch SSE với Bearer và polling dự phòng

**Loại:** quyết định · **Phạm vi:** Web thông báo, phiên tài khoản · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** xem lịch sử PH-15

### Hiện trạng

Client dùng chung cơ chế refresh token và hủy request khi đổi phiên. [AuthProvider.tsx:271](../../../apps/web/src/features/account/AuthProvider.tsx#L271)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Dùng EventSource với ticket riêng | Ít thay đổi luồng cũ | Cần xử lý thêm khi phân phát gián đoạn hoặc thay đổi phạm vi | Có |
| B. Dùng fetch qua phiên đã có | Đáp ứng hành vi phân phát đã chọn | Client tự đọc event và xử lý backoff | Có, cần giữ tương thích dữ liệu |

Chọn fetch để giữ Bearer trong header và tái sử dụng refresh single-flight.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm theo [UC-15.1](use-cases.md) ở lane l13. Kết quả thực tế được ghi trong báo cáo lane.

### Điều kiện xem lại

Xem lại khi cần Web Push hoặc cập nhật khi tab đã đóng.

<a id="adr-172"></a>
## 2026-11-25 · ADR-172 — Mỗi quản trị viên có bản ghi và trạng thái đọc riêng

**Loại:** quyết định · **Phạm vi:** Hộp thư admin · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** xem lịch sử PH-15

### Hiện trạng

Service tạo bản ghi theo ADMIN đang hoạt động và giới hạn truy xuất theo tài khoản. [notifications.service.ts:107](../../../apps/api/src/modules/notifications/notifications.service.ts#L107)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Một bản ghi dùng chung | Ít thay đổi luồng cũ | Cần xử lý thêm khi phân phát gián đoạn hoặc thay đổi phạm vi | Có |
| B. Bản ghi riêng từng ADMIN | Đáp ứng hành vi phân phát đã chọn | Tăng số dòng theo số người nhận | Có, cần giữ tương thích dữ liệu |

Chọn bản ghi riêng để trạng thái đã đọc độc lập.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm theo [UC-15.1](use-cases.md) ở lane l13. Kết quả thực tế được ghi trong báo cáo lane.

### Điều kiện xem lại

Xem lại nếu cần trạng thái tiếp nhận công việc dùng chung cho cả nhóm.

<a id="adr-173"></a>
## 2026-11-25 · ADR-173 — Tùy chọn in-app lưu theo loại và nhắc định kỳ theo trạng thái

**Loại:** quyết định · **Phạm vi:** Returns, Reviews, Inventory, Promotions · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** xem lịch sử PH-15

### Hiện trạng

Ngưỡng tồn lấy theo mức mặc định của admin. Nhắc mã xét hiệu lực và lượt dùng. [notification-reminders.worker.ts:23](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L23)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Nhắc theo từng thay đổi của mọi nguồn | Ít thay đổi luồng cũ | Cần xử lý thêm khi phân phát gián đoạn hoặc thay đổi phạm vi | Có |
| B. Ghi theo transaction cho duyệt, quét theo lịch cho tồn và thời hạn | Đáp ứng hành vi phân phát đã chọn | Quét có độ trễ và gom các thay đổi ngắn giữa hai lần đọc | Có, cần giữ tương thích dữ liệu |

Chọn kết hợp để dùng lại revision tồn kho và xử lý hết hạn giữ hàng. Lượt nhắc voucher có khóa theo mã, hạn và người dùng.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm theo [UC-15.1](use-cases.md) ở lane l13. Kết quả thực tế được ghi trong báo cáo lane.

### Điều kiện xem lại

Xem lại khi #77 cung cấp nguồn sự kiện yêu thích hoặc có danh sách mã đã lưu theo khách.

<a id="adr-174"></a>
## 2026-11-25 · ADR-174 — Email đơn và vận đơn đi qua outbox Postgres

**Loại:** quyết định · **Phạm vi:** Orders, Shipping, SMTP · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** xem lịch sử PH-15

### Hiện trạng

Worker claim bằng lease và `FOR UPDATE SKIP LOCKED`, lùi thời gian thử lại khi SMTP lỗi. [email-outbox.service.ts:85](../../../apps/api/src/modules/notifications/email-outbox.service.ts#L85)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Gọi SMTP sau commit | Ít thay đổi luồng cũ | Cần xử lý thêm khi phân phát gián đoạn hoặc thay đổi phạm vi | Có |
| B. Ghi email cùng transaction rồi gửi bằng worker | Đáp ứng hành vi phân phát đã chọn | SMTP nhận rồi worker mất kết nối DB có thể gửi lặp | Có, cần giữ tương thích dữ liệu |

Chọn outbox để email còn dữ liệu xử lý khi SMTP gián đoạn hoặc process restart.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm theo [UC-15.1](use-cases.md) ở lane l13. Kết quả thực tế được ghi trong báo cáo lane.

### Điều kiện xem lại

Xem lại khi cần phát lại thủ công hoặc giảm rủi ro gửi trùng ở nhà cung cấp.
