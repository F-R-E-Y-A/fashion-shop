---
title: Hộp thông báo và email giao dịch
updated: 2026-11-27
status: đề xuất
owner: Duy
---
# UC-15.1 · Xem và nhận thông báo

**Chức năng:** Tiêu chí chấp nhận của hộp thông báo, phân phát theo phiên, tùy chọn khách, email giao dịch và báo món trong giỏ.

| Mã | Tiêu chí chấp nhận |
|---|---|
| UC-15.1/AC1 | Từ chối stream thiếu Bearer. Thông báo nghiệp vụ đi cùng transaction và tín hiệu Redis chỉ phát sau commit. Nối lại bằng `Last-Event-ID` phát theo thứ tự commit, giới hạn đúng hộp thư. Stream gửi heartbeat khi Redis gián đoạn. |
| UC-15.1/AC2 | Chuông hiển thị thông báo mới và toast. Khi luồng gián đoạn, web nối lại có backoff, polling mỗi 30 giây và đồng bộ thao tác đã đọc giữa các tab cùng tài khoản. |
| UC-15.1/AC3 | Khách và ADMIN có trang lọc theo loại, phân trang, mở liên kết nghiệp vụ, đánh dấu đã đọc từng mục hoặc toàn bộ hộp thư của mình. |
| UC-15.1/AC4 | Mỗi ADMIN nhận bản ghi riêng cho đơn mới, yêu cầu trả hàng, tồn thấp và `PAYMENT_REVIEW`. Đọc ở một tài khoản không đổi trạng thái tài khoản khác. |
| UC-15.1/AC5 | Khách nhận thông báo duyệt trả hàng, duyệt đánh giá, nhắc mã sắp hết hạn và báo có hàng ([UC-13.4](../inventory/use-cases.md)). Tùy chọn tắt áp dụng cho thông báo in-app mới của đúng loại; email báo có hàng vẫn gửi vì khách chủ động đăng ký. |
| UC-15.1/AC6 | Email đơn hàng và vận đơn được ghi outbox cùng transaction. SMTP lỗi giữ email để retry theo backoff. Hết lượt, bản ghi chuyển sang thất bại. |
| UC-15.1/AC7 | Khách đã đăng nhập có món trong giỏ mà giá hiện tại thấp hơn giá lúc thêm hoặc lần xác nhận gần nhất thì nhận `CART_PRICE_DROP` dẫn tới `/gio-hang`. Mỗi món báo một lần cho mỗi mức giá: giá tăng rồi giảm về mức đã báo thì không báo lại, giảm sâu hơn thì báo, khách xác nhận giá mới thì lần giảm sau tính từ giá đó. |
| UC-15.1/AC8 | Biến thể trong giỏ còn khả dụng từ 1 tới ngưỡng `CART_LOW_STOCK_THRESHOLD` (mặc định 3) thì nhận `CART_LOW_STOCK` một lần; chỉ báo lại sau khi một lượt quét thấy tồn trên ngưỡng. Không báo khi đã hết, chưa có dòng tồn, ngừng bán, hoặc khi chính khách đang giữ biến thể đó cho đơn chưa xong. |
| UC-15.1/AC9 | Mỗi loại tối đa một thông báo mỗi ngày (giờ Việt Nam) cho một khách, gom nhiều món: nêu món đầu theo thứ tự trong giỏ và đếm "N món khác". Món phát hiện sau khi đã báo trong ngày dời sang ngày sau. Quét theo trang không bỏ sót khách; dòng giỏ đang bị khóa thì lượt đó bỏ qua, lượt sau xét lại. |
| UC-15.1/AC10 | Khách tắt loại thì không nhận và không ghi mốc; bật lại thì món còn đủ điều kiện được báo. Chỉ tài khoản khách hàng ở trạng thái `ACTIVE` được báo; giỏ khách vãng lai không được báo. |
