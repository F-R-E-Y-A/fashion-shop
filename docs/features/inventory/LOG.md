---
title: Tồn kho — nhật ký quyết định và thay đổi
updated: 2026-09-24
status: đang dùng
owner: Duy
---
# Tồn kho — nhật ký (chỉ thêm vào cuối)

Quyết định và thay đổi đáng nhớ của feature này, mới nhất ở cuối. Khuôn một mục: [LOG-entry.md](../../shared/templates/LOG-entry.md). Quyết định chạm cả nhóm ghi ở [docs/LOG.md](../../LOG.md).

---

## 2026-11-11 — Thêm endpoint cảnh báo tồn thấp (Issue #92)

- **Bối cảnh:** Màn hình Tổng quan admin cần hiển thị danh sách cảnh báo các biến thể có tồn khả dụng thấp (ngưỡng 5).
- **Quyết định:** Thêm route `@Get('low-stock')` đặt trước route `@Get(':id')` trong `AdminInventoryController` để tránh xung đột UUID parameter. Tính toán khả dụng trực tiếp trong SQL bằng `$queryRaw` với `RepeatableRead` transaction và `COUNT(*)` toàn cục trước khi áp dụng `LIMIT`.
- **Hệ quả:** Cho phép truy vấn cảnh báo tồn kho an toàn, không tải toàn bộ bản ghi vào bộ nhớ Node.js, không ảnh hưởng đến các API tồn kho hiện có.

**Trạng thái mục Issue #92:** đề xuất, chờ Duy review nghiệp vụ và Bảo review app/UI; agent không tự chốt.

---

<a id="adr-060"></a>
## 2026-11-13 · ADR-060 — Thêm API và giao diện nhập/điều chỉnh tồn kho kèm lý do

**Loại:** quyết định · **Phạm vi:** Admin và phân hệ Inventory · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
Phân hệ Inventory trước đây mới chỉ hỗ trợ xem tồn kho chỉ đọc và xem lịch sử (UC-13.1, Issue #81). Việc nhập kho hoặc kiểm kê thực tế chỉ có thể thực hiện thông qua script CSV `npm run stock:import` ([README.md:21](README.md#L21), [ADR-034](../../LOG.md#adr-034)). Quản trị viên chưa có giao diện trên web để nhập thêm hàng hoặc điều chỉnh tồn kho khi phát hiện chênh lệch kiểm kê thực tế, đồng thời bảng `stock_movements` chưa lưu lý do biến động.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Cập nhật trực tiếp tồn mà không lưu lịch sử | Đơn giản, không cần migration | Mất khả năng đối soát K3 ([reconcile-inventory.sql:47](../../../tools/db/reconcile-inventory.sql#L47)), không giải trình được lý do chênh lệch | Khó |
| **B. Thêm cột reason, actor_user_id và request_key (unique) vào stock_movements, thêm API điều chỉnh và ConfirmDialog trên UI (chọn)** | Giữ nguyên bất biến đối soát số cái, bắt buộc nhập lý do, ghi nhận quản trị viên thao tác, chống nhập trùng khi mất mạng bằng `requestKey` (UUID), chống race condition bằng lockStock + ReadCommitted, chặn giảm dưới lượng đang giữ | Cần thêm migration cho orders.prisma | Dễ |
| Không làm gì | Quản trị viên không thể nhập hàng hay điều chỉnh tồn trên web | Không đáp ứng yêu cầu vận hành kho | Dễ |

**Chọn B** vì bảo đảm trọn vẹn bất biến "tồn vật lý = tổng biến động kho" và bảo vệ an toàn cho các đơn hàng đang giữ chỗ của khách.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Có nguy cơ xung đột khóa hoặc đọc snapshot cũ khi khách đang giữ hàng cùng lúc quản trị viên điều chỉnh tồn không? | Sử dụng hàm lockStock dùng chung cơ chế khóa advisory lock theo thứ tự biến thể trong giao dịch ReadCommitted (để sau khi chờ lock sẽ thấy ngay các reservation vừa commit), còn list/detail chỉ đọc thì giữ RepeatableRead. |
| Người phản biện | Nếu quản trị viên kiểm kê giảm tồn xuống dưới số lượng đang giữ cho các đơn chờ xử lý thì sao? | Chặn với BadRequestException: không cho phép tồn mới nhỏ hơn reservedQuantity. |

**Kết luận:** Cung cấp chức năng nhập kho (RECEIPT) và điều chỉnh kiểm kê (ADJUSTMENT) an toàn, minh bạch lý do và bảo vệ luồng thanh toán.
**Bằng chứng:** `npm run check` xanh toàn bộ; 37 tests unit inventory qua.

### Điều kiện xem lại
Khi có nghiệp vụ chuyển kho giữa các chi nhánh hoặc tích hợp phần mềm WMS ngoài.

<a id="adr-194"></a>
## 2026-11-27 · ADR-194 — Báo khi có hàng là đăng ký một lần theo biến thể, worker quét theo revision tồn kho

**Loại:** quyết định · **Phạm vi:** khách hàng trên trang sản phẩm; phân hệ Notifications (bảng đăng ký, worker, email), Products và Inventory chỉ đọc · **Trạng thái:** đề xuất · **Người quyết:** Duy, Tài · **Commit:** (điền khi thi hành)

### Hiện trạng
- Đặc tả cũ PH-13.4 ([uc-ph13-ton-kho.md:209](../../shared/uc-ph13-ton-kho.md#L209)) cho job chạy từ lệnh nhập hàng, giữ đăng ký sau khi gửi và đánh dấu `notified_at` ([:242](../../shared/uc-ph13-ton-kho.md#L242), BR2 [:257](../../shared/uc-ph13-ton-kho.md#L257)), endpoint `POST /api/products/skus/:sku_id/notify-me`, lỗi 422 `sku_still_in_stock` ([:249](../../shared/uc-ph13-ton-kho.md#L249), [:264](../../shared/uc-ph13-ton-kho.md#L264)). Tệp này còn mã cũ, chuẩn hoá chờ PR #26.
- Tồn khả dụng đổi qua nhiều đường: nhập, điều chỉnh ở trang admin ([ADR-060](#adr-060)), kiểm kê CSV, giữ và nhả giữ hàng, giữ hàng hết hạn. Revision tồn kho đã gom mọi đường đó, kể cả mốc hết hạn sớm nhất của lượt giữ còn hiệu lực ([inventory.service.ts:195](../../../apps/api/src/modules/inventory/inventory.service.ts#L195), [ADR-037](../../LOG.md#adr-037)).
- Giỏ hàng coi biến thể chưa có dòng tồn là mua được, chỉ chặn khi khả dụng bằng 0 ([cart.service.ts:253](../../../apps/api/src/modules/cart/cart.service.ts#L253)).
- Hộp thư, tùy chọn tắt theo loại và email outbox đã có ([ADR-170](../notifications/LOG.md#adr-170), [ADR-173](../notifications/LOG.md#adr-173), [ADR-174](../notifications/LOG.md#adr-174)); worker nhắc đã chạy nhịp 5 giây ([notification-reminders.worker.ts:18](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L18)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Theo đặc tả cũ: gọi từ lệnh nhập hàng, giữ đăng ký kèm `notified_at` | Khớp tài liệu cũ | Bỏ sót nhả giữ, giữ hết hạn, kiểm kê CSV; Inventory phải gọi ngược Notifications; chưa rõ khi nào báo lại | Dễ |
| B. Gọi từ lệnh nhập hàng và thêm worker dự phòng | Báo nhanh hơn khi nhập ở trang admin | Hai đường gửi phải chống trùng; vẫn phải thêm phụ thuộc ngược | Dễ |
| **C. Bảng đăng ký riêng; worker quét khi revision tồn kho đổi và ít nhất mỗi phút; xoá dòng là bước nhận việc (chọn)** | Bắt mọi đường có hàng lại; gửi đúng một lần kể cả khi hai tiến trình cùng quét; Inventory không biết tới Notifications | Trễ tới 5 giây; ngừng bán chỉ phát hiện trong khoảng một phút; thêm một bảng và một giá trị enum | Dễ: xoá bảng và gỡ nút, không chạm dữ liệu khác |
| Không làm gì | Không tốn công | Khách phải tự quay lại xem, mất đơn khi hàng về | Dễ |

**Chọn C** vì "đúng một lần" là yêu cầu chính và revision tồn kho đã sẵn có. Trade-off chấp nhận: trễ vài giây, thêm một lượt đọc revision mỗi 5 giây.

Cài đặt: [back-in-stock.service.ts:50](../../../apps/api/src/modules/notifications/back-in-stock.service.ts#L50) (đăng ký, khoá advisory theo khách để giữ trần), [:90](../../../apps/api/src/modules/notifications/back-in-stock.service.ts#L90) (cổng revision), [:143](../../../apps/api/src/modules/notifications/back-in-stock.service.ts#L143) (`DELETE … FOR UPDATE SKIP LOCKED RETURNING` rồi ghi thông báo và email trong cùng transaction), [notification-reminders.worker.ts:75](../../../apps/api/src/modules/notifications/notification-reminders.worker.ts#L75), nút ở [BackInStockButton.tsx:39](../../../apps/web/src/features/notifications/components/BackInStockButton.tsx#L39).

Khoá ngoại tới khách và biến thể dùng `CASCADE` như `wishlists`, `recently_viewed`: đăng ký là danh sách cá nhân, không phải lịch sử, nên vẫn giữ chốt chặn của [ADR-121](../products/LOG.md#adr-121). Danh sách bảng được `CASCADE` trong AC63 thêm bảng này ([admin-product-status.http.spec.ts:379](../../../apps/api/test/admin-product-status.http.spec.ts#L379)).

Lệch so với đặc tả cũ, chờ duyệt:
1. `GET`, `PUT`, `DELETE /api/back-in-stock/:variantId` theo biến thể, thay `POST`, `DELETE /api/products/skus/:sku_id/notify-me`; `DELETE` khi chưa đăng ký trả 204 thay 404.
2. 409 `VARIANT_IN_STOCK` thay 422 `sku_still_in_stock`. Biến thể chưa có dòng tồn cũng bị từ chối, vì giỏ vẫn cho mua.
3. Gửi xong thì xoá đăng ký thay vì giữ kèm `notified_at` (BR2): một lần bấm, một lần báo; muốn báo tiếp thì bấm lại.
4. Biến thể hay sản phẩm ngừng bán thì hủy đăng ký, báo in-app, không email. Ẩn tạm sản phẩm hơn một phút cũng hủy.
5. Tắt loại "Báo có hàng" chỉ tắt in-app; email vẫn gửi vì khách chủ động bấm.
6. Trần 20 đăng ký đang chờ mỗi khách; chưa có trang liệt kê ([ND-21](../../TECH_DEBT.md)).
7. Test http kiểm email bằng FakeMail, chưa qua Mailpit.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Codex, bản nháp lane L4 ngày 27/11 trước khi dừng giao Codex: bảng đăng ký, hẹn giờ worker, đăng ký module, nhãn trang thông báo; service quét mọi đăng ký mỗi 5 giây dưới một khoá advisory chung, nhận từng dòng bằng `deleteMany`, liên kết về trang sản phẩm không kèm màu và cỡ, lỗi 409 không có mã | sửa: giữ khung bảng và hẹn giờ; viết lại service theo cổng revision, nhận theo lô `SKIP LOCKED`, liên kết đúng biến thể, email HTML đã thoát ký tự, mã lỗi cho giao diện |
| Câu hỏi phản biện | Bỏ gọi từ lệnh nhập hàng thì nhập kho ở trang admin có được báo? | Ca AC4 thứ hai nhập kho qua API admin rồi chạy một lượt quét thường, không ép: đúng một thông báo, một email |
| Câu hỏi phản biện | Hai bản API cùng chạy worker có gửi trùng? | Ca AC7 chạy hai lượt quét song song: mỗi đăng ký một thông báo, một email |
| Tài (review PR #211, 03/12) | Lượt nhận việc xếp email từng dòng, tối đa 100 lệnh `INSERT`, trong transaction dùng hạn mặc định 5 giây của Prisma ([prisma.service.ts:28](../../../apps/api/src/infra/prisma/prisma.service.ts#L28) chỉ đặt `maxWait`): đường tới DB chậm thì quá hạn, rollback rồi lặp lại | nhận: xếp cả lô bằng một lệnh, [email-outbox.service.ts:141](../../../apps/api/src/modules/notifications/email-outbox.service.ts#L141) `enqueueMany`, gọi ở [back-in-stock.service.ts:168](../../../apps/api/src/modules/notifications/back-in-stock.service.ts#L168). Ca AC4 "nhiều khách cùng chờ một biến thể" đếm lệnh ở tầng driver: 1 lệnh `INSERT` vào `email_outbox` cho 3 khách, trước khi sửa là 3 |

**Kết luận:** Báo khi có hàng là đăng ký một lần theo biến thể, worker quét theo revision tồn kho và gửi in-app cùng email đúng một lần.
**Bằng chứng:** commit chưa đẩy nên chưa có link theo mã commit. `npx vitest run --project http test/back-in-stock.http.spec.ts` (DB `fashion_shop_l4_test`) → `Tests 8 passed (8)`; `npx vitest run src/features/notifications/components/BackInStockButton.test.tsx` → `Tests 5 passed (5)`. Ba lần làm hỏng có chủ đích ở web (bỏ `onStale`, bỏ `key`, đổi điều kiện hết hàng) đều làm đúng một ca đỏ. `npm run check` exit 0 (API `Tests 829 passed (829)`, web `Tests 919 passed (919)`). `test/admin-product-status.http.spec.ts` → `Tests 22 passed (22)` sau khi thêm bảng vào danh sách `CASCADE`. Bộ `npm run test:http` đầy đủ bị dừng giữa chừng vì máy thiếu RAM, chưa chạy lại. Ngày 03/12, sau khi gộp `develop` và sửa theo review (DB `fs_pr211_test`): `npm run test:http -w apps/api -- back-in-stock cart-alerts` → `Test Files 2 passed (2)`, `Tests 18 passed (18)`.

### Kết quả mong đợi → thực tế
Mong đợi: trên DB tích hợp, nhập kho ở trang admin cho biến thể có người chờ thì trong 10 giây khách thấy thông báo và Mailpit có một email; kiểm khi gộp vào `task/dot1-integration`.
Thực tế: (điền sau)

### Điều kiện xem lại
Số đăng ký đang chờ vượt vài nghìn dòng hoặc một lượt quét quá một giây; có trang Yêu thích hay danh sách chờ để khách tự quản lý; chuyển worker sang hàng đợi job thật.
