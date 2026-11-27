---
title: Hộp thông báo và email giao dịch
updated: 2026-11-27
status: đề xuất
owner: Duy
---
# UC-15.1 · Xem và nhận thông báo

**Chức năng:** Tiêu chí chấp nhận của hộp thông báo, phân phát theo phiên, tùy chọn khách và email giao dịch.

| Mã | Tiêu chí chấp nhận |
|---|---|
| UC-15.1/AC1 | Từ chối stream thiếu Bearer. Thông báo nghiệp vụ đi cùng transaction và tín hiệu Redis chỉ phát sau commit. Nối lại bằng `Last-Event-ID` phát theo thứ tự commit, giới hạn đúng hộp thư. Stream gửi heartbeat khi Redis gián đoạn. |
| UC-15.1/AC2 | Chuông hiển thị thông báo mới và toast. Khi luồng gián đoạn, web nối lại có backoff, polling mỗi 30 giây và đồng bộ thao tác đã đọc giữa các tab cùng tài khoản. |
| UC-15.1/AC3 | Khách và ADMIN có trang lọc theo loại, phân trang, mở liên kết nghiệp vụ, đánh dấu đã đọc từng mục hoặc toàn bộ hộp thư của mình. |
| UC-15.1/AC4 | Mỗi ADMIN nhận bản ghi riêng cho đơn mới, yêu cầu trả hàng, tồn thấp và `PAYMENT_REVIEW`. Đọc ở một tài khoản không đổi trạng thái tài khoản khác. |
| UC-15.1/AC5 | Khách nhận thông báo duyệt trả hàng, duyệt đánh giá, nhắc mã sắp hết hạn và báo có hàng ([UC-13.4](../inventory/use-cases.md)). Tùy chọn tắt áp dụng cho thông báo in-app mới của đúng loại; email báo có hàng vẫn gửi vì khách chủ động đăng ký. |
| UC-15.1/AC6 | Email đơn hàng và vận đơn được ghi outbox cùng transaction. SMTP lỗi giữ email để retry theo backoff. Hết lượt, bản ghi chuyển sang thất bại. |
