---
title: Chọn cỡ và quản trị bảng cỡ
updated: 2026-12-22
status: đã cài đặt
owner: Bảo
---
# Chọn cỡ và quản trị bảng cỡ

**Chức năng:** Mô tả hành vi và tiêu chí chấp nhận cho khách mua và admin.

## UC-03.5 · Xem hướng dẫn và tìm cỡ

| Mã | Tiêu chí chấp nhận |
|---|---|
| UC-03.5/AC1 | Ưu tiên bảng riêng đang hoạt động, sau đó tới mặc định danh mục. Seed nhận diện bảng tham khảo cho mẫu catalog và chạy lại giữ dữ liệu admin. |
| UC-03.5/AC2 | Sản phẩm công khai không có bảng dùng được vẫn mở được trang chi tiết. Ẩn nút bảng cỡ và trả lý do khi gọi gợi ý trực tiếp. |
| UC-03.5/AC3 | Hiển thị riêng số đo cơ thể và thành phẩm, kèm đơn vị cm hoặc kg và cách đo. Chỉ hiện cỡ đang bán. |
| UC-03.5/AC4 | Lọc chiều cao, cân nặng và số đo đã nhập có trong bảng, tính cả hai đầu mút. Xếp theo khoảng cách chuẩn hoá đến tâm. Khi ở biên, ưu tiên phom nếu cỡ liền kề cùng hệ còn khớp. |
| UC-03.5/AC5 | Trả lời có lý do khi thiếu số đo hoặc ngoài bảng. Nếu cỡ gợi ý hết hàng, đưa cỡ liền kề cùng hệ còn hàng khi có. |
| UC-03.5/AC6 | Khách đăng nhập chủ động đồng ý để lưu hồ sơ, chỉ xem hoặc dùng hồ sơ của mình, có thể xoá hồ sơ. |
| UC-03.5/AC7 | Khách dùng bàn phím để mở và chọn tab bảng cỡ. Luồng tìm cỡ có hai bước, lưu theo lựa chọn và hiện chip gợi ý cạnh nút chọn cỡ. |
| UC-03.5/AC8 | Thanh độ vừa dùng phản hồi của đánh giá đã duyệt, chưa xoá. Khi đủ mẫu và tỷ lệ chật hoặc rộng vượt ngưỡng, dịch tối đa một cỡ cho bước hiệu chỉnh và giải thích lý do. |
| UC-03.5/AC9 | Khách chưa đăng nhập tìm cỡ xong được mời đăng nhập để lưu số đo; đăng nhập xong quay lại trang sản phẩm, số đo vừa nhập được lưu vào hồ sơ có đồng ý, không phải nhập lại. Nếu lần lưu đó lỗi rồi khách lưu số đo mới hoặc xoá số đo thì số đo cũ đang chờ bị bỏ, không ghi đè ([quyền lợi thành viên](../checkout/member-benefits.md#4-lưu-số-đo-vào-tài-khoản)). |

## UC-04.2 · Quản lý thông tin sản phẩm, phần bảng cỡ

| Mã | Tiêu chí chấp nhận |
|---|---|
| UC-04.2/AC11 | Admin xem bảng cỡ, số đo và danh mục. Khách và người dùng thiếu vai trò nhận 401 hoặc 403. |
| UC-04.2/AC12 | Admin tạo hoặc sửa lưới với `min ≤ max`, không lưu ô trùng. Sửa từ phiên bản đã cũ nhận xung đột và cần tải lại. |
| UC-04.2/AC13 | Nhân bản giữ số đo và phom. Bản sao chưa hoạt động, chưa làm mặc định hay gán sản phẩm. |
| UC-04.2/AC14 | Admin xem sản phẩm dùng bảng trực tiếp hoặc theo danh mục, gán bảng còn hiệu lực khi có cỡ trùng, và trả về mặc định danh mục. |

Hiện trạng trang quản trị catalog nằm ở [use case của products](../products/use-cases.md).
