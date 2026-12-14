---
title: Danh mục use case
updated: 2026-12-14
status: đang dùng
owner: Duy
---
# Danh mục use case

**Chức năng:** Danh mục đầy đủ các use case toàn hệ thống theo bộ mã `UC-NN.m`: tác nhân, mức ưu tiên, dòng việc, người viết và liên kết đặc tả.

> Chuẩn hóa từ sơ đồ tổng quan và toàn bộ đặc tả trong `docs/features/*/use-cases.md` (tính tới `develop@811734b` ngày 04/12/2026; một số nhánh S12–S14 đang mở PR được ghi chú rõ ở cột Trạng thái).

| Mã | Tên use case | Tác nhân chính | Mức | Độ ưu tiên | Độ phức tạp | Dòng việc | Người viết đặc tả | Trạng thái |
|---|---|---|---|---|---|---|---|---|
| UC-01.1 | Đăng ký tài khoản và xác thực email OTP | Khách vãng lai | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Duy, Tài | Đã cài ([auth/README](../features/auth/README.md), [bản S2](uc-ph01-tai-khoan-xac-thuc.md)) |
| UC-01.2 | Đăng nhập tài khoản | Khách vãng lai | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Duy, Tài | Đã cài ([auth/README](../features/auth/README.md), [bản S2](uc-ph01-tai-khoan-xac-thuc.md)) |
| UC-01.3 | Đặt lại và đổi mật khẩu | Khách vãng lai / Khách hàng | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Duy, Tài | [Đã viết](../features/auth/use-cases.md) (mục `UC-01.5` trong tệp auth) |
| UC-01.4 | Làm mới phiên và đăng xuất | Khách hàng | Mục tiêu con | Phải có | Vừa | PH-03 | Tài | [Đã viết](../features/auth/use-cases.md) |
| UC-01.5 | Xem và cập nhật hồ sơ cá nhân | Khách hàng | Mục tiêu người dùng | Phải có | Thấp | PH-03 | Duy, Tài | Đã cài ([profile-address](../features/users/profile-address.md)) |
| UC-01.6 | Quản lý sổ địa chỉ giao hàng | Khách hàng | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Duy, Tài | Đã cài ([profile-address](../features/users/profile-address.md)) |
| UC-01.7 | Cập nhật hồ sơ số đo vóc dáng (Body Profile) | Khách hàng | Mục tiêu con | Có thì tốt | Thấp | PH-01 | Duy, Bảo | [Đã viết](../features/sizing/use-cases.md) |
| UC-01.8 | Xuất dữ liệu cá nhân (JSON) và tự xóa tài khoản | Khách hàng | Mục tiêu người dùng | Nên có | Vừa | HT-06 | Duy | Đang mở PR #217 (#193) |
| UC-02.1 | Quản trị tài khoản và khóa/mở khóa người dùng | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Tài | [Đã viết](../features/users/use-cases.md) |
| UC-02.2 | Quản lý nhân viên (`STAFF`) và gán vai trò | Quản trị viên | Mục tiêu người dùng | Có thì tốt | Vừa | PH-03 | Duy | Đã cài ([ADR-210](../features/users/LOG.md#adr-210); mã giảm giá chỉ `ADMIN`: [ADR-224](../features/users/LOG.md#adr-224)) |
| UC-03.1 | Duyệt danh mục sản phẩm | Khách vãng lai | Mục tiêu người dùng | Phải có | Vừa | PH-01 | Duy, Bảo | [Đã viết](../features/products/use-cases.md) |
| UC-03.2 | Tìm kiếm sản phẩm (luật, từ điển, gợi ý, ngữ nghĩa) | Khách vãng lai | Mục tiêu người dùng | Phải có | Cao | PH-01 | Bảo | [Đã viết](../features/products/use-cases.md) |
| UC-03.3 | Lọc đa thuộc tính và sắp xếp sản phẩm | Khách vãng lai | Mục tiêu con | Phải có | Vừa | PH-01 | Duy, Bảo | [Đã viết](../features/products/use-cases.md) |
| UC-03.4 | Xem chi tiết sản phẩm, chọn biến thể và lịch sử đã xem | Khách vãng lai | Mục tiêu người dùng | Phải có | Cao | PH-01 | Duy, Bảo | [Đã viết](../features/products/use-cases.md) |
| UC-03.5 | Xem bảng hướng dẫn chọn cỡ và tìm cỡ theo số đo | Khách vãng lai | Mục tiêu con | Có thì tốt | Vừa | PH-01 | Bảo | [Đã viết](../features/sizing/use-cases.md) |
| UC-04.1 | Quản trị danh mục hai cấp (tạo, sửa, đổi cha, ẩn/hiện) | Quản trị viên | Mục tiêu người dùng | Phải có | Cao | PH-03 | Tài | Đã cài ([products/README](../features/products/README.md)) |
| UC-04.2 | Quản trị sản phẩm (danh sách, tạo mới, sửa nội dung, mở/ngừng bán) | Quản trị viên | Mục tiêu người dùng | Phải có | Cao | PH-03 | Bảo, Tài | [Đã viết](../features/products/use-cases.md) |
| UC-04.3 | Quản trị biến thể, SKU và giá sản phẩm | Quản trị viên | Mục tiêu con | Phải có | Cao | PH-03 | Tài | Đã cài ([products/README](../features/products/README.md)) |
| UC-04.4 | Quản trị ảnh sản phẩm (Cloudinary) | Quản trị viên | Mục tiêu con | Nên có | Vừa | PH-03 | Tài | Đã cài ([products/README](../features/products/README.md)) |
| UC-04.5 | Quản trị bảng kích cỡ và gán danh mục | Quản trị viên | Mục tiêu con | Có thì tốt | Vừa | PH-01 | Bảo | [Đã viết](../features/sizing/use-cases.md) |
| UC-05.1 | Xem giỏ hàng và kiểm tra giá, tồn kho trực tiếp | Khách vãng lai | Mục tiêu người dùng | Phải có | Vừa | PH-02 | Duy | [Đã viết](../features/cart/use-cases.md) |
| UC-05.2 | Thêm sản phẩm vào giỏ hàng | Khách vãng lai | Mục tiêu người dùng | Phải có | Vừa | PH-02 | Duy | [Đã viết](../features/cart/use-cases.md) |
| UC-05.3 | Cập nhật số lượng, chọn món, đổi phân loại và xóa món | Khách vãng lai | Mục tiêu con | Phải có | Vừa | PH-02 | Duy | [Đã viết](../features/cart/use-cases.md) |
| UC-05.4 | Xóa toàn bộ giỏ hàng | Khách vãng lai | Mục tiêu con | Nên có | Thấp | PH-02 | Duy | [Đã viết](../features/cart/use-cases.md) |
| UC-05.5 | Hợp nhất giỏ hàng khách vãng lai khi đăng nhập | Khách hàng | Mục tiêu con | Phải có | Vừa | PH-02 | Duy | [Đã viết](../features/cart/use-cases.md) |
| UC-06.1 | Quản lý danh sách yêu thích (Wishlist) | Khách hàng | Mục tiêu người dùng | Có thì tốt | Thấp | PH-01 | Bảo | Đã cài (API `wishlist` + giao diện sản phẩm) |
| UC-07.1 | Tạo đơn đặt hàng (VNPAY, MoMo, COD) | Khách hàng | Mục tiêu người dùng | Phải có | Cao | PH-11 | Bảo | [Đã viết](../features/checkout/use-cases.md) |
| UC-07.2 | Áp dụng khuyến mãi tự động và mã giảm giá | Khách hàng | Mục tiêu con | Phải có | Cao | PH-10 | Bảo, Duy | [Đã viết](../features/promotions/use-cases.md) |
| UC-07.3 | Xem danh sách và theo dõi trạng thái đơn hàng | Khách hàng | Mục tiêu người dùng | Phải có | Vừa | PH-11 | Bảo | [Đã viết](../features/checkout/use-cases.md) |
| UC-07.4 | Hủy đơn hàng trước khi shop xử lý | Khách hàng | Mục tiêu người dùng | Nên có | Vừa | PH-11 | Bảo | [Đã viết](../features/checkout/use-cases.md) |
| UC-08.1 | Thanh toán đơn hàng trực tuyến qua cổng | Khách hàng | Mục tiêu người dùng | Phải có | Cao | PH-11 | Bảo | [Đã viết](../features/payments/use-cases.md) |
| UC-08.2 | Xác nhận và đối soát thanh toán qua IPN/webhook và query | Cổng thanh toán | Mục tiêu con | Phải có | Cao | PH-11 | Bảo | [Đã viết](../features/payments/use-cases.md) |
| UC-09.1 | Tạo vận đơn và báo giá phí vận chuyển (GHN / dự phòng) | Quản trị viên / Hệ thống | Mục tiêu con | Phải có | Cao | PH-02 | Duy | [Đã viết](../features/shipping/use-cases.md) (mở rộng ở PR #208) |
| UC-09.2 | Cập nhật trạng thái vận chuyển qua webhook và poll GHN | Hãng vận chuyển | Mục tiêu con | Phải có | Cao | PH-02 | Duy | [Đã viết](../features/shipping/use-cases.md) |
| UC-09.3 | Xác nhận giao hàng thành công / thất bại và đối soát COD | Quản trị viên / Hãng vận chuyển | Mục tiêu con | Phải có | Cao | PH-02 | Bảo, Duy | [Đã viết](../features/shipping/use-cases.md) (đối soát COD ở PR #182) |
| UC-10.1 | Quản trị chương trình khuyến mãi đơn giản | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-10 | Tài | [Đã viết](../features/promotions/use-cases.md) |
| UC-10.2 | Quản trị mã giảm giá (Voucher) | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-10 | Tài | [Đã viết](../features/promotions/use-cases.md) |
| UC-10.3 | Xem thống kê lượt sử dụng mã giảm giá | Quản trị viên | Mục tiêu con | Có thì tốt | Thấp | PH-10 | Tài | Gộp trong chi tiết voucher ([promotions/use-cases](../features/promotions/use-cases.md)) |
| UC-11.1 | Viết và sửa đánh giá sản phẩm sau khi nhận hàng | Khách hàng | Mục tiêu người dùng | Nên có | Vừa | PH-01 | Bảo | [Đã viết](../features/reviews/use-cases.md) |
| UC-11.2 | Duyệt, ẩn và phản hồi đánh giá | Quản trị viên | Mục tiêu người dùng | Nên có | Thấp | PH-01 | Bảo | [Đã viết](../features/reviews/use-cases.md) |
| UC-11.3 | Xem, bình chọn hữu ích và báo cáo đánh giá | Khách vãng lai | Mục tiêu con | Nên có | Vừa | PH-01 | Bảo | [Đã viết](../features/reviews/use-cases.md) |
| UC-12.1 | Tiếp nhận, điều hướng và xác nhận đơn hàng quản trị | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-11, PH-03 | Bảo, Tài | [Nghiệp vụ](../features/checkout/use-cases.md), [điều hướng](../features/orders/use-cases.md) |
| UC-12.2 | Đóng gói, bàn giao vận chuyển và hủy vận đơn | Quản trị viên | Mục tiêu con | Phải có | Vừa | PH-11, PH-02 | Bảo, Duy | [Checkout](../features/checkout/use-cases.md), [Shipping](../features/shipping/use-cases.md) |
| UC-13.1 | Xem tồn kho vật lý, đang giữ và khả dụng theo biến thể | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-03 | Tài, Duy | [Đã viết](../features/inventory/use-cases.md) |
| UC-13.2 | Nhập hàng và điều chỉnh tồn kho kèm lý do | Quản trị viên | Mục tiêu người dùng | Phải có | Vừa | PH-02 | Duy | [Đã viết](../features/inventory/use-cases.md), [README](../features/inventory/README.md) |
| UC-13.3 | Xem lịch sử biến động tồn kho theo biến thể | Quản trị viên | Mục tiêu con | Phải có | Thấp | PH-03 | Tài, Duy | [Đã viết](../features/inventory/use-cases.md) |
| UC-13.4 | Đăng ký nhận thông báo khi biến thể có hàng trở lại | Khách hàng | Mục tiêu con | Có thì tốt | Vừa | PH-01 | Duy, Bảo | Đang mở PR #211 ([bản S2](uc-ph13-ton-kho.md)) |
| UC-14.1 | Gửi yêu cầu trả hàng và hoàn tiền (trong 15 ngày) | Khách hàng | Mục tiêu người dùng | Nên có | Vừa | PH-11 | Bảo | [Đã viết](../features/returns/use-cases.md) |
| UC-14.2 | Duyệt, nhận hàng hoàn và xử lý yêu cầu trả hàng | Quản trị viên | Mục tiêu người dùng | Nên có | Cao | PH-11 | Bảo | [Đã viết](../features/returns/use-cases.md) |
| UC-14.3 | Thực hiện hoàn tiền (cổng thanh toán, chuyển khoản, voucher) | Quản trị viên | Mục tiêu con | Nên có | Cao | PH-11 | Bảo | [Đã viết](../features/payments/use-cases.md) |
| UC-14.4 | Đổi trực tiếp sang sản phẩm/cỡ khác | Khách hàng | Mục tiêu con | Có thì tốt | Cao | — | Bảo | Cắt khỏi phạm vi (hệ thống chỉ hỗ trợ trả hàng và hoàn tiền, [returns/README](../features/returns/README.md)) |
| UC-15.1 | Xem hộp thông báo thời gian thực (SSE), tùy chọn và email giao dịch | Khách hàng / Quản trị viên | Mục tiêu người dùng | Nên có | Cao | PH-02 | Duy | [Đã viết](../features/notifications/use-cases.md) |
| UC-16.1 | Xem tổng quan vận hành và báo cáo bán hàng định kỳ | Quản trị viên | Mục tiêu người dùng | Nên có | Vừa | PH-03 | Tài | [Tổng quan](../features/overview/use-cases.md), [Báo cáo](../features/reporting/use-cases.md) (`UC-108.1`) |
| UC-16.2 | Cấu hình thông tin cửa hàng, CMS trang chủ và chính sách/cookie | Quản trị viên / Khách | Mục tiêu người dùng | Nên có | Vừa | PH-03, HT-06 | Tài, Duy | Đang mở PR #215 (cài đặt shop) và PR #217 (chính sách/cookie) |

## Ghi chú cách dùng

- **Mức**: Mục tiêu người dùng nếu khách làm xong một việc trọn vẹn; Mục tiêu con nếu chỉ là một bước bên trong.
- **Độ ưu tiên**: Phải có, Nên có, Có thì tốt.
- **Mã** `UC-NN.m`: nhóm `NN`, số thứ tự `m` ([AGENTS.md](../../AGENTS.md) bảng hệ mã).
- **Dòng việc**: mã việc `PH-NN` / `HT-NN` đang thực hiện use case đó (`—` là ngoài phạm vi đợt nộp).
