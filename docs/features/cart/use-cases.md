---
title: UC-05 Giỏ hàng — đặc tả use case
updated: 2026-12-31
status: đang dùng
owner: Duy
---
# UC-05 · Giỏ hàng

**Chức năng:** Khách xem giỏ, thêm sản phẩm, cập nhật số lượng, xóa dòng và hợp nhất giỏ khi đăng nhập: luồng, luật và tiêu chí chấp nhận.

| | |
|---|---|
| **Người viết đặc tả** | Phan Ngọc Duy (PH-02) |
| **Người sở hữu mã** | Phan Ngọc Duy, module `apps/api/src/modules/cart` và `apps/web/src/features/cart` |
| **Dòng việc** | **PH-02** làm toàn bộ UC-05.1 đến UC-05.5 |
| **Tác nhân chính** | Khách vãng lai, Khách hàng |
| **Dữ liệu** | Bảng `carts`, `cart_items` trong `orders.prisma` |

---

## UC-05.1 · Xem giỏ hàng

### Câu chuyện người dùng
Là một **khách hàng**, tôi muốn **xem danh sách các sản phẩm đã chọn mua**, để **biết tổng số lượng và tạm tính số tiền cần thanh toán**.

### Điều kiện trước
- Khách vãng lai có `x-guest-token` hoặc Khách hàng có Bearer access token.

### Điều kiện sau
- Trả về danh sách chi tiết các dòng trong giỏ, tổng số món và tổng tiền tạm tính.

### Luồng chính
| Bước | Tác nhân làm | Hệ thống đáp |
|---|---|---|
| 1 | Bấm vào biểu tượng Giỏ hàng trên thanh menu | Gửi yêu cầu lấy thông tin giỏ hàng |
| 2 | | Đọc các dòng giỏ hàng từ CSDL, nạp giá và ảnh sản phẩm |
| 3 | | Trả về thông tin giỏ hàng và hiển thị trên màn hình `/gio-hang` |

### Luồng phụ và ngoại lệ
| Mã | Tình huống | Hệ thống xử lý |
|---|---|---|
| E1 | Thiếu cả guest token lẫn token đăng nhập | Trả 400 `Thieu dinh danh gio hang.` |
| E2 | Giỏ hàng trống | Trả về danh sách rỗng `items: []`, `total: '0.00'`, `itemCount: 0` |

### Tiêu chí chấp nhận
- [x] **AC1** (thuận) `GET /api/cart` kèm định danh hợp lệ trả 200 kèm danh sách sản phẩm và tổng tiền chính xác
- [x] **AC2** (âm) Không có header định danh trả 400
- [x] **AC3** (biên) Món hết hàng nằm trong nhóm chưa thể mua. Món có giá vừa đổi vẫn giữ trạng thái chọn, tiền tính theo giá mới và dòng giỏ báo giá tăng hoặc giảm từ mức khách thấy lần trước ([ADR-225](LOG.md#adr-225)).

---

## UC-05.2 · Thêm sản phẩm vào giỏ hàng

### Câu chuyện người dùng
Là một **khách hàng**, tôi muốn **thêm một biến thể sản phẩm (màu, cỡ) với số lượng mong muốn vào giỏ**, để **chuẩn bị mua hàng**.

### Điều kiện sau
- Biến thể được thêm mới vào `cart_items` hoặc được cộng dồn số lượng nếu đã tồn tại trước đó.

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Nếu sản phẩm/biến thể đã ngừng bán (`isActive = false`), từ chối không cho thêm |
| BR2 | Cặp `(cart_id, product_variant_id)` luôn là duy nhất trong CSDL; thêm trùng sẽ cộng dồn số lượng |

### Tiêu chí chấp nhận
- [x] **AC1** (thuận) `POST /api/cart/items` với biến thể mới trả 201 và tạo dòng mới trong giỏ
- [x] **AC2** (biên) Thêm trùng biến thể đã có sẽ cộng dồn số lượng vào dòng hiện tại
- [x] **AC3** (âm) Từ chối thêm/tăng số lượng vượt tồn kho khả dụng hoặc thao tác guest CRUD với token legacy thuộc tài khoản khác (409)

---

## UC-05.3 · Cập nhật số lượng và xóa món

### Câu chuyện người dùng
Là một **khách hàng**, tôi muốn **tăng, giảm số lượng hoặc xóa bỏ một sản phẩm trong giỏ**, để **điều chỉnh đơn hàng theo ý muốn**.

### Tiêu chí chấp nhận
- [x] **AC1** (thuận) `PATCH /api/cart/items/:variantId` cập nhật số lượng mới và tính lại tổng tiền
- [x] **AC2** (thuận) `DELETE /api/cart/items/:variantId` xóa hoàn toàn dòng sản phẩm đó khỏi giỏ
- [x] **AC3** (biên) Chọn tất cả chỉ chọn món đủ điều kiện. Xóa nhiều món chỉ xóa các dòng được yêu cầu trong giỏ hiện tại.
- [x] **AC4** (âm) Khi đổi phân loại, khách xem tồn của từng cỡ theo màu đang chọn. Cỡ hết hàng bị khóa. Máy chủ kiểm lại tồn sau khi gộp số lượng và từ chối biến thể khác sản phẩm.
- [x] **AC5** (thuận) Bấm một màu trong bảng đổi phân loại thì ảnh của dòng giỏ đổi ngay theo màu đó; bấm "Huỷ" thì về ảnh cũ, giỏ không đổi.
- [x] **AC6** (thuận) "Thêm món mới" thêm phân loại đang chọn (số lượng 1) thành dòng riêng, dòng đang có giữ nguyên; phân loại đã có trong giỏ thì cộng dồn theo UC-05.2/AC2.
- [x] **AC7** (âm) Khách chưa đăng nhập đang thấy mã giảm giá trong giỏ: giỏ nói rõ mã cần đăng nhập và tiền hàng khi đặt không có tài khoản, trước khi sang trang thanh toán.

---

## UC-05.4 · Xóa toàn bộ giỏ hàng

### Câu chuyện người dùng
Là một **khách hàng**, tôi muốn **xóa toàn bộ sản phẩm trong giỏ chỉ với một thao tác**, để **làm mới giỏ hàng**.

### Tiêu chí chấp nhận
- [x] **AC1** (thuận) `DELETE /api/cart` xóa toàn bộ các dòng thuộc giỏ hàng và trả `{ ok: true }`
- [x] **AC2** (biên) `GET`/`DELETE` với `x-guest-token` mới chưa có giỏ không tạo dòng `Cart` rỗng trong CSDL
- [x] **AC3** (âm) Guest CRUD với token legacy thuộc tài khoản khác bị từ chối 409 và giữ nguyên dữ liệu của chủ tài khoản

---

## UC-05.5 · Hợp nhất giỏ hàng khi đăng nhập

### Câu chuyện người dùng
Là một **khách vãng lai vừa đăng nhập**, tôi muốn **giữ lại các món hàng đã chọn trước khi đăng nhập**, để **không phải tìm và chọn lại từ đầu**.

### Điều kiện trước
- Đã đăng nhập (có Bearer JWT token) và có giỏ hàng khách vãng lai (`x-guest-token`).

### Điều kiện sau
- Các sản phẩm từ giỏ khách được chuyển sang giỏ tài khoản theo ý định lúc đăng nhập ([ADR-237](../../LOG.md#adr-237), đề xuất); giỏ khách cũ được dọn dẹp sạch trong CSDL.
  - `browse` (mặc định): món trùng lấy số lớn hơn, không cộng dồn; số của giỏ khách kẹp theo tồn; không hạ số lượng tài khoản đã có.
  - `checkout` (đăng nhập từ trang thanh toán, kể cả sau Mua ngay): món đang chọn ở phiên khách giữ đúng số lượng phiên khách và là các món duy nhất được chọn; món cũ của tài khoản vẫn trong giỏ nhưng bỏ chọn. Phiên khách không chọn món nào thì gộp như `browse`.

### Tiêu chí chấp nhận
- [x] **AC1** (âm) `POST /api/cart/merge` chưa đăng nhập trả 401 Unauthorized
- [x] **AC2** (thuận) Có token và `x-guest-token` hợp lệ sẽ gộp đầy đủ các món vào giỏ tài khoản và xóa giỏ khách
- [x] **AC3** (biên) Khi giỏ khách có token, trình duyệt gửi token đó lúc gộp. Giỏ tài khoản không tạo token khách mới.
- [x] **AC4** (thuận) `browse`: món trùng lấy số lớn hơn (tài khoản 3, khách 2 thì còn 3), gộp lại không cộng thêm; trang giỏ hiện "Đã gộp N món" một lần
- [x] **AC5** (biên) Số của giỏ khách vượt tồn thì kẹp về tồn và phản hồi kê món bị giảm; món hết hàng hay chưa có dòng tồn giữ số cũ để giỏ hiện lý do
- [x] **AC6** (thuận) `checkout`: khách Mua ngay 1 món rồi đăng nhập ở trang thanh toán thì chỉ món đó được chọn, đúng số lượng; món cũ của tài khoản bỏ chọn nhưng còn trong giỏ. `intent` khác `browse`, `checkout` trả 400
- [x] **AC7** (biên) Trang thanh toán chưa báo giá khi việc gộp còn chạy, gộp xong mới gọi preview; khách mở giỏ trước khi gộp xong vẫn thấy "Đã gộp N món" ngay khi có kết quả
- [x] **AC8** (âm) Đăng xuất hay đổi tài khoản thì thông báo gộp của phiên trước bị xoá; gộp lỗi sau khi phiên đã đổi không ghi lại ý định `checkout`
