---
title: Quyết định về bảng cỡ
updated: 2026-11-25
status: đang dùng
owner: Bảo
---
# Quyết định về bảng cỡ

**Chức năng:** Lưu lý do chọn mô hình bảng, luật gợi ý, hồ sơ và cách chỉnh bảng.

<a id="adr-150"></a>
## 2026-11-25 · ADR-150 — Bảng theo phom được dùng lại trong catalog

**Loại:** quyết định · **Phạm vi:** catalog và seed · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** `5124c67`

### Hiện trạng

Cỡ dùng chung giữa các biến thể. Bảng cỡ có thể thuộc một danh mục và được nhiều sản phẩm tham chiếu. `apps/api/prisma/schema/catalog.prisma:53`, `apps/api/prisma/schema/sizing.prisma:50`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Sao bảng vào từng sản phẩm | Sửa độc lập | Dữ liệu lặp và khó cập nhật cả phom | Có, cần gom dữ liệu |
| **B. Bảng riêng dùng chung** | Mặc định danh mục và gán riêng, kiểm khoảng tại DB | Cần lọc cỡ theo biến thể | Có |

**Chọn B** vì admin có thể sửa một bảng cho cả phom. Catalog sở hữu bảng và lượt gán sản phẩm. Module sizing sở hữu hồ sơ và gọi catalog qua public service.

### Phản biện

Gán hàng loạt theo tên có thể sai khi tên nguồn mơ hồ (suy luận). Dữ liệu mẫu ghi nhãn tham khảo và admin có thể gán riêng. Một danh mục trực tiếp giữ một bảng mặc định.

### Kết quả mong đợi → thực tế

`UC-03.5/AC1–AC3` kiểm seed chạy lại, cỡ đang bán và bảng rỗng.

### Điều kiện xem lại

Khi mỗi danh mục cần nhiều bảng mặc định cho các phân nhóm có quy tắc chính thức.

<a id="adr-151"></a>
## 2026-11-25 · ADR-151 — Gợi ý theo giao khoảng và tâm chuẩn hoá

**Loại:** quyết định · **Phạm vi:** luật gợi ý · **Trạng thái:** đề xuất · **Người quyết:** Bảo

### Hiện trạng

Luật dùng số đo cơ thể, chuẩn hoá khoảng cách theo nửa độ rộng của từng khoảng và kiểm tồn theo màu đang chọn. `apps/api/src/modules/sizing/recommend-size.ts:20`, `apps/api/src/modules/products/products.service.ts:529`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ lấy cỡ theo cân nặng | Ít trường nhập | Bỏ sai khác theo chiều cao và vòng đo | Có |
| **B. Giao khoảng và xếp theo tâm** | Có lý do để giải thích, không tự đoán ngoài bảng | Cần bảng đủ chiều cao và cân nặng | Có |

**Chọn B** vì các khoảng đo giải thích được và xử lý được phần chồng lấn giữa các cỡ. Cỡ thay thế do tồn chỉ được lấy từ hàng liền kề cùng hệ.

### Phản biện

Cỡ thay thế còn hàng có thể nằm ngoài số đo. Giao diện cho khách chọn và báo cỡ gốc đã hết.

### Kết quả mong đợi → thực tế

`UC-03.5/AC4–AC5` kiểm biên đóng, lệch tâm, sở thích, tồn và dữ liệu thiếu.

### Điều kiện xem lại

Khi phép đo thực tế yêu cầu ưu tiên một vòng đo hơn các thông số khác theo loại sản phẩm.

<a id="adr-152"></a>
## 2026-11-25 · ADR-152 — Số đo chỉ lưu khi người dùng đồng ý

**Loại:** quyết định · **Phạm vi:** hồ sơ và PDP · **Trạng thái:** đề xuất · **Người quyết:** Bảo

### Hiện trạng

Hồ sơ có khóa người dùng và `consentAt`. UI hỗ trợ lưu trên tài khoản hoặc trên thiết bị của khách, theo lựa chọn của người nhập. `apps/api/prisma/schema/sizing.prisma:85`, `apps/web/src/features/products/sizing/FindMySize.tsx:60`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Lưu tự động khi tìm cỡ | Điền lại ít thao tác | Người dùng không chủ động chọn | Có, cần xoá dữ liệu cũ |
| **B. Đồng ý riêng và có nút xoá** | Người dùng kiểm soát lưu và thu hồi | Thêm một lựa chọn khi tìm cỡ | Có |

**Chọn B** vì người dùng có thể lấy gợi ý một lần và tự quyết định lưu sau đó. Máy chủ ghi thời điểm đồng ý và chỉ truy cập bằng danh tính phiên.

### Phản biện

Trình duyệt có thể chặn lưu local. Nếu gợi ý đã xong, luồng vẫn trả kết quả và báo việc lưu chưa thành công.

### Kết quả mong đợi → thực tế

`UC-03.5/AC6–AC7` kiểm cô lập hồ sơ, xoá và lưu có lựa chọn.

### Điều kiện xem lại

Khi có yêu cầu chính thức về vòng đời hoặc đồng bộ dữ liệu số đo.

<a id="adr-153"></a>
## 2026-11-25 · ADR-153 — Lưu lưới bảng cỡ theo phiên bản

**Loại:** quyết định · **Phạm vi:** quản trị catalog · **Trạng thái:** đề xuất · **Người quyết:** Bảo

### Hiện trạng

Lưới lưu trong một transaction với kiểm phiên bản và thay các dòng đo. Bản sao giữ phom và số đo, khởi đầu ở trạng thái ngừng dùng. `apps/api/src/modules/products/sizing/admin-size-charts.service.ts:114`, `apps/api/src/modules/products/sizing/admin-size-charts.service.ts:150`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Lưu từng ô ngay khi nhập | Thấy thay đổi sớm | Bảng có thể dở dang giữa hai lượt ghi | Có |
| **B. Lưu cả lưới và kiểm phiên bản** | Khách đọc một lưới nhất quán, phát hiện ghi đè | Admin cần tải lại khi xung đột | Có |

**Chọn B** vì một lần sửa phom có thể làm thay đổi nhiều khoảng liên quan. Có thể tắt một bảng để giữ lịch sử gán.

### Phản biện

Một bảng mới nhân bản chưa phù hợp để bán ngay. Admin chủ động bật và gán sau khi đối chiếu.

### Kết quả mong đợi → thực tế

`UC-04.2/AC11–AC14` kiểm quyền, biên ô, xung đột phiên bản, bản sao và gán.

### Điều kiện xem lại

Khi admin cần chia sẻ bản nháp hoặc xem lịch sử từng thay đổi.

<a id="adr-154"></a>
## 2026-11-25 · ADR-154 — Chỉ hiệu chỉnh khi phản hồi độ vừa đủ mẫu

**Loại:** quyết định · **Phạm vi:** reviews và sizing · **Trạng thái:** đề xuất · **Người quyết:** Bảo

### Hiện trạng

Thanh độ vừa và luật gợi ý dùng đánh giá đã duyệt, chưa xoá, có trả lời độ vừa. `apps/api/src/modules/reviews/reviews.service.ts:115`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Dịch theo nhóm phản hồi nhiều nhất | Tín hiệu sớm | Mẫu nhỏ dễ chi phối kết quả | Có |
| **B. Có ngưỡng mẫu và tỷ lệ** | Giải thích được khi dịch, tránh đổi vì ít phiếu | Phản ứng chậm cho sản phẩm mới | Có |

**Chọn B** với `MIN_FIT_FEEDBACK = 10` và tỷ lệ chật hoặc rộng **lớn hơn** `FIT_FEEDBACK_THRESHOLD = 0.6`. Hiệu chỉnh chỉ được dịch một cỡ liền kề cùng hệ.

### Phản biện

Phản hồi gộp theo sản phẩm, chưa tách theo màu hoặc cỡ. Mẫu có thể lệch vì những người phản hồi tự chọn tham gia (suy luận).

### Kết quả mong đợi → thực tế

`UC-03.5/AC8` kiểm ngưỡng, biên và tập phản hồi đã duyệt.

### Điều kiện xem lại

Khi có dữ liệu đổi trả và phản hồi đủ để đo độ chính xác theo loại sản phẩm.
