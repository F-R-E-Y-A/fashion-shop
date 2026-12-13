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

<a id="adr-195"></a>
## 2026-11-27 · ADR-195 — Báo món trong giỏ giảm giá hoặc sắp hết bằng lượt quét 5 phút, mốc đã báo ở bảng riêng của Notifications

**Loại:** quyết định · **Phạm vi:** khách đã đăng nhập có món trong giỏ; phân hệ Notifications (bảng mốc, worker, hai loại thông báo), Cart, Products và Inventory chỉ đọc · **Trạng thái:** đề xuất · **Người quyết:** Bảo, Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
- #135 đợt 1 đã thêm các loại thông báo và tùy chọn tắt theo loại ([ADR-173](#adr-173)), còn thiếu loại "yêu thích có hàng/giảm giá". Bảo chốt bỏ trang Yêu thích riêng, giỏ đóng vai danh sách lưu, nên phần thiếu đổi thành báo món trong giỏ giảm giá hoặc sắp hết; báo có hàng theo biến thể là [ADR-194](../inventory/LOG.md#adr-194).
- Dòng giỏ đã giữ giá khách thêm hoặc xác nhận lần cuối ([orders.prisma:118](../../../apps/api/prisma/schema/orders.prisma#L118)); giỏ hiện giá cũ khi giá đổi ([cart.service.ts:255](../../../apps/api/src/modules/cart/cart.service.ts#L255)) và khách xác nhận giá mới bằng `acknowledgePrice` ([cart.service.ts:377](../../../apps/api/src/modules/cart/cart.service.ts#L377)). Đây là mốc so sánh sẵn có.
- Catalog và tồn kho có revision: trigger tăng `catalog_revision_seq` sau mọi câu lệnh trên `product_variants` ([ph11_live_revision:26](../../../apps/api/prisma/migrations/20261028120000_ph11_live_revision/migration.sql#L26), [catalog-events.service.ts:52](../../../apps/api/src/modules/products/catalog-events.service.ts#L52)), tồn khả dụng có [inventory.service.ts:215](../../../apps/api/src/modules/inventory/inventory.service.ts#L215). Không revision nào đổi khi khách thêm, xoá, đổi biến thể hay xác nhận giá trong giỏ, khi khách bật lại một loại thông báo, khi tài khoản đổi trạng thái hay khi sang ngày mới.
- Ghi thông báo bỏ khách đã tắt loại ([notifications.service.ts:131](../../../apps/api/src/modules/notifications/notifications.service.ts#L131)) và chống trùng theo `(userId, forAdmin, eventKey)` ([orders.prisma:265](../../../apps/api/prisma/schema/orders.prisma#L265)); `createManyAndReturn` với `skipDuplicates` trả đúng các khách vừa được ghi ([notifications.service.ts:138](../../../apps/api/src/modules/notifications/notifications.service.ts#L138)).
- Số thứ tự thông báo lấy `pg_advisory_xact_lock(15133, 1)` trong constraint trigger hoãn tới lúc commit ([ph15_notifications_realtime:91](../../../apps/api/prisma/migrations/20261125120000_ph15_notifications_realtime/migration.sql#L91)). Thanh toán chuyển trạng thái đơn rồi mới gỡ món đã mua khỏi giỏ ([settlement.service.ts:111](../../../apps/api/src/modules/checkout/settlement.service.ts#L111)).
- Cảnh báo tồn thấp cho admin dùng ngưỡng cố định 5 ([notification-reminders.worker.ts:18](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L18)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Thêm cột mốc đã báo vào `cart_items` | Không thêm bảng | Notifications ghi bảng của Cart (phá Luật 2); mỗi lần ghi mốc khoá dòng giỏ, đụng thao tác của khách | Khó: gỡ cột trên bảng giỏ đang dùng |
| B. Products và Inventory gọi Notifications khi đổi giá, đổi tồn | Báo gần như tức thì | Phụ thuộc ngược sang Notifications; giá và tồn đổi qua nhiều đường (trang admin, nhập CSV, giữ hàng hết hạn) dễ sót; vẫn phải quét khi khách thêm món hay bật lại loại | Dễ |
| C. Quét theo lịch nhưng chỉ khi revision catalog hoặc tồn kho đổi | Lúc yên không tốn lượt đọc | Revision không phủ giỏ, tùy chọn, trạng thái tài khoản và sang ngày, nên vẫn cần lượt quét đủ định kỳ; thêm một đường chạy phải kiểm | Dễ |
| **D. Bảng `notification_cart_alerts` khoá theo dòng giỏ, xoá theo dòng giỏ; worker quét mọi giỏ tài khoản 5 phút một lần, trang 50 giỏ, giữ dòng bằng `FOR KEY SHARE SKIP LOCKED`; mỗi loại tối đa một thông báo mỗi ngày (chọn)** | Không ghi bảng của Cart; một đường duy nhất bắt mọi thay đổi giá, tồn, giỏ, tùy chọn; lượt quét không bao giờ chờ khoá của khách | Trễ tới 5 phút; mỗi lượt đọc hết giỏ tài khoản dù không có gì đổi; thêm một bảng và hai giá trị enum | Dễ: gỡ timer, xoá bảng, không chạm dữ liệu khác |
| Không làm gì | Không tốn công | Khách không biết món đang nằm trong giỏ vừa giảm giá hay sắp hết | Dễ |

**Chọn D** vì kết quả quét phụ thuộc cả những thứ không có revision, và một lượt quét đủ theo lịch đơn giản, kiểm được. Trade-off chấp nhận: trễ tới 5 phút, mỗi lượt đọc toàn bộ giỏ tài khoản (chưa đo trên dữ liệu lớn).

Luật báo ([UC-15.1/AC7–AC10](use-cases.md)):
1. Giảm giá: giá hiện tại thấp hơn giá khách đã thêm hoặc xác nhận. Mỗi (dòng giỏ, mức giá) báo một lần: cùng mốc xác nhận thì chỉ báo lại khi giá xuống sâu hơn mức đã báo; khách xác nhận giá mới thì lần giảm sau tính từ giá đó. Mốc gắn với biến thể: đổi biến thể trên dòng giỏ thì xét lại từ đầu.
2. Sắp hết: khả dụng từ 1 tới `CART_LOW_STOCK_THRESHOLD` (mặc định 3, [env.ts:135](../../../apps/api/src/infra/config/env.ts#L135); chọn tạm, chưa có số liệu). Đã báo thì chỉ mở lại khi một lượt quét thấy tồn trên ngưỡng: hết hàng rồi nhập lại ít không báo lặp; tồn lên rồi xuống lại giữa hai lượt quét cũng không mở lại. Không báo khi biến thể chưa có dòng tồn, ngừng bán, hay khi chính khách đang giữ biến thể đó cho đơn chưa xong.
3. Một thông báo mỗi loại mỗi ngày giờ Việt Nam cho một khách (`eventKey` theo ngày), gom nhiều món. Mốc chỉ ghi cho khách thật sự được ghi thông báo, nên món phát hiện sau trong ngày dời sang ngày sau, khách đang tắt loại được báo khi bật lại.
4. Chỉ tài khoản `ACTIVE` có vai trò `CUSTOMER`; giỏ khách vãng lai không có hộp thư nên bỏ qua. Chỉ in-app, không email: đây là lời nhắc, không phải thông báo giao dịch.

Khoá: lượt quét không chờ dòng giỏ. Giao dịch đang chờ dòng giỏ, như thanh toán gỡ món đã mua, chưa giữ khoá số thứ tự thông báo vì khoá đó chỉ lấy lúc commit, nên không thành vòng chờ; tệ nhất thanh toán chờ transaction của một trang quét commit. Kết luận này rút từ đọc mã ở hai neo cuối của Hiện trạng (suy luận): chưa có test chạy lượt quét song song với thanh toán. `holdItems` chỉ bỏ dòng đã xoá hoặc đang bị khoá vì xoá hay đổi biến thể. Khách đổi biến thể hay xác nhận giá xong trong khoảng từ lúc đọc giỏ tới lúc giữ dòng thì dòng vẫn được giữ với dữ liệu đã đọc: tệ nhất khách nhận một thông báo theo biến thể hay giá cũ. Mốc ghi cho biến thể cũ bị bỏ ở lượt sau vì khác biến thể ([cart-alerts.rules.ts:28](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L28)); mốc ghi theo giá xác nhận cũ thì lượt sau tính lại từ giá vừa xác nhận ([:43](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L43)).

Giả định một tiến trình quét: chặn chạy chồng chỉ trong một tiến trình ([notification-reminders.worker.ts:87](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L87)). Hai bản API cùng quét vẫn không gửi trùng trong ngày nhờ `eventKey`, nhưng mốc đọc ngoài transaction ([cart-alerts.service.ts:142](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L142)) có thể bị lượt chậm ghi đè, làm cùng mức giá được báo lại vào ngày sau ([ND-24](../../TECH_DEBT.md)). `render.yaml` hiện chạy một bản API.

Cài đặt: [cart-alerts.service.ts:63](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L63) (quét theo trang), [:91](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L91) (giữ dòng giỏ), [cart-alerts.rules.ts:36](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L36), [:52](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L52), [:66](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L66), [notification-reminders.worker.ts:24](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L24). Cart công bố [cart.service.ts:127](../../../apps/api/src/modules/cart/cart.service.ts#L127) và [:167](../../../apps/api/src/modules/cart/cart.service.ts#L167), Inventory công bố [inventory.service.ts:157](../../../apps/api/src/modules/inventory/inventory.service.ts#L157).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude (advisor, phiên long run 27/11): chỉ mở lại báo sắp hết khi tồn lên trên ngưỡng, để hết hàng rồi nhập lại ít không báo lặp | giữ: [cart-alerts.rules.ts:66](../../../apps/api/src/modules/notifications/cart-alerts.rules.ts#L66), ca AC8 thứ nhất |
| AI sai | Claude Code ghi trong comment của worker rằng giá ở Catalog không có revision nên phải quét theo lịch | Claude Code tự bắt khi tra neo cho mục này (đọc migration `ph11_live_revision`); sửa comment, thêm phương án C |
| AI gợi ý | Claude (advisor): xét vòng chờ giữa lượt quét và thanh toán, và hai bản API cùng quét | giữ kết luận không có vòng chờ; hai bản API ghi thành giả định và ND-24, chưa thêm khoá |
| AI sai | Claude Code ghi ở comment bước giữ dòng rằng dòng bị xoá hay đổi biến thể giữa lúc đọc và lúc ghi đều bị bỏ | Claude (advisor, 28/11) bắt: dòng đổi xong trước lúc giữ vẫn được giữ. Sửa comment [cart-alerts.service.ts:90](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L90) và đoạn Khoá; giữ mã vì tệ nhất một thông báo cũ |
| Câu hỏi phản biện | Giá tăng lại rồi giảm về đúng mức đã báo có báo lặp không? | Làm hỏng có chủ đích `priceDropDue` để báo lại cùng mức: 2 ca đỏ (AC7, AC9 gom món) |
| Câu hỏi phản biện | Khách đang thanh toán có bị báo "sắp hết" vì chính hàng mình đang giữ? | Bỏ điều kiện `heldByOwner`: ca AC8 giữ hàng đỏ |
| Câu hỏi phản biện | Khách tắt loại rồi bật lại có mất báo? | Ghi mốc cả cho khách không được ghi thông báo: 2 ca đỏ (AC9 gom món, AC10 tắt loại) |
| Câu hỏi phản biện | Lượt quét có chờ khi khách đang xoá dòng hay đổi biến thể? | Bỏ `SKIP LOCKED`: ca dòng bị khoá hết giờ transaction 5 giây |
| Tài (review PR #211, 03/12) | Mốc ghi bằng `upsert` từng dòng cho mọi dòng giỏ của một trang 50 giỏ trong một transaction 15 giây: đợt giảm giá lớn dễ quá hạn | nhận: mốc của cả trang ghi bằng một lệnh `INSERT ... ON CONFLICT`, [cart-alerts.service.ts:191](../../../apps/api/src/modules/notifications/cart-alerts.service.ts#L191) `saveMarks`. Ca AC9 "mốc của cả trang quét" đếm ở tầng driver: 1 lệnh ghi cho 6 dòng giỏ, trước khi sửa là 6; kiểm cả giá, giờ, ô trống, lượt tạo mới lẫn lượt cập nhật. Worker ghi thêm nguyên nhân khi một lượt quét hỏng |

**Kết luận:** Báo món trong giỏ giảm giá hoặc sắp hết bằng lượt quét 5 phút, mỗi loại tối đa một thông báo mỗi ngày, mốc ở bảng riêng của Notifications.
**Bằng chứng:** commit chưa đẩy nên chưa có link theo mã commit. Trong `apps/api`, DB `fashion_shop_l4_test`: `npx vitest run --project unit src/modules/notifications/cart-alerts.rules.spec.ts` → `Tests 11 passed (11)`; `npx vitest run --project http test/cart-alerts.http.spec.ts` → `Tests 8 passed (8)`. Bốn lần làm hỏng ở bảng trên đều làm đúng các ca nêu đỏ, mã đã trả lại (`cmp` khớp bản lưu). `npm run db:drift -w apps/api` → `No difference detected`. Ở gốc worktree, `npm run check` → API `Tests 840 passed (840)`, web `Tests 919 passed (919)` (chạy trước khi sửa một dòng comment ở bước giữ dòng). Ngày 03/12, sau khi gộp `develop` và sửa theo review (DB `fs_pr211_test`): `npm run test:http -w apps/api -- back-in-stock cart-alerts` → `Test Files 2 passed (2)`, `Tests 18 passed (18)` · `npm run check` → API `Tests 866 passed (866)`, web `Tests 973 passed (973)`; `npm run build` và `npm run db:drift -w apps/api` thoát 0.

### Kết quả mong đợi → thực tế
Mong đợi: trên DB tích hợp, hạ giá bán một biến thể đang nằm trong giỏ khách thì trong 5 phút khách thấy một thông báo "Món trong giỏ đang giảm giá"; kiểm khi gộp vào `task/dot1-integration`.
Thực tế: (điền sau)

### Điều kiện xem lại
Một lượt quét quá vài giây hoặc số giỏ tài khoản vượt vài nghìn (chưa có số đo): chuyển sang phương án C. Chạy hơn một bản API: xử lý ND-24 trước. Khách cần tự chọn ngưỡng hay kênh email; trang Yêu thích quay lại.
