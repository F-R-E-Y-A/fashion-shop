---
title: Tồn kho — đặc tả UC-13.1 tới UC-13.4
updated: 2026-12-07
status: đang dùng
owner: Tài, Duy
---
# UC-13.1 — Xem tồn kho theo biến thể

**Chức năng:** Quy định lát quản trị chỉ đọc theo mô hình M2 (Issue81) và tiêu chí báo khi có hàng theo biến thể (UC-13.4).

## Phạm vi và nguồn

Giữ mã UC-13.1 được dẫn tại [README](README.md), thích nghi từ [đặc tả cũ](../../shared/uc-ph13-ton-kho.md).
Tài chốt chỉ xem tồn và lịch sử. Chưa thay thế các mục nghiệp vụ ngoài lát này của đặc tả cũ;
Duy cần review việc chuẩn hóa. Không thêm STAFF, ngưỡng sắp hết, vị trí kho, điều chỉnh/nhập kho,
search/filter/export/bulk hoặc dữ liệu không có trong schema. Không thêm migration hay seed tồn giả.

## Luồng

ADMIN mở `/admin/inventory?page=N`, đọc SKU/tên sản phẩm/màu/cỡ/tồn vật lý/đang giữ/khả dụng.
Danh sách gồm cả biến thể ngừng bán. Bấm biến thể mở `/admin/inventory/:id?returnPage=N&page=M`;
M là trang lịch sử, N là trang danh sách khi quay lại. Các giá trị trang chỉ nhận số nguyên1..100000.
Mỗi trang mặc định12, API hỗ trợ pageSize1..60. Danh sách theo sku/id tăng;
lịch sử theo createdAt/id giảm. Trang vượt phạm vi hiện rỗng và đường về trang trước.

Dữ liệu là snapshot tại asOf, tải lại bằng nút và mỗi30giây khi không lỗi.
Lịch sử chỉ có loại/chênh lệch/thời điểm, không suy ngược số dư hoặc người thao tác.
StockMovement ghi thay đổi tồn vật lý; giữ/nhả reservation không tự sinh StockMovement.

## Tiêu chí chấp nhận đề xuất

- **AC1** (âm) ADMIN guard ngoài layout và API ADMIN; guest401, CUSTOMER403, UUID/query sai400,
  biến thể thiếu404. Auth trước validation. API no-store và DTO allowlist, không PII/reservation chi tiết.
- **AC2** (biên) Tồn vật lý lấy Inventory; thiếu bản ghi trả null, khác0.
  Đang giữ là tổng reservation releasedAt=null và expiresAt>asOf.
  Khả dụng=max(0,tồn vật lý-đang giữ), null nếu thiếu tồn. Các số trong cùng snapshot RepeatableRead;
  đọc không ghi DB hoặc nhả hold, không tự loại biến thể ẩn.
- **AC3** (thuận, biên) Lịch sử chỉ của variant được chọn, phân trang ổn định kể cả cùng timestamp;
  tổng và dòng cùng snapshot. Không có biến động hiện rỗng, không tạo lịch sử giả.
- **AC4** (thuận, âm) URL/back giữ trang, tải/lỗi/rỗng và cập nhật rõ ràng; tiếng Việt,
  Espresso/Ivory/Copper, font/token hiện có, desktop bảng/mobile360 có nhãn và thao tác bàn phím.
  Trạng thái null ghi “Chưa có dữ liệu”; trang chi tiết có nút mở hộp thoại `ConfirmDialog` **Nhập / Điều chỉnh tồn** (hỗ trợ vòng Tab, Escape, trả focus và xử lý mất quyền 403 qua `markForbidden`, [ADR-060](LOG.md#adr-060)).
- **AC5** (âm) Query thuộc actor và cache phiên, authenticatedRequest + AbortSignal + guardQuery;
  logout/đổi epoch/403 hủy hoặc vô hiệu hóa response cũ, không phục hồi dữ liệu. Không tự retry4xx;
  polling dừng khi có lỗi, nút Thử lại là hành động chủ động.

API thật do Swagger `/api/docs` sinh từ controller/DTO; không chép hợp đồng đã cài sang tài liệu.

## Kiểm thử và giới hạn

Unit: AdminInventoryService tính null/giữ/khả dụng, snapshot và thứ tự.
HTTP: auth/validation/no-store/allowlist, giữ hết hạn/đã nhả, tồn0/null, biến thể ẩn, lịch sử/phân trang.
Web: URL, trạng thái, signal/bearer, logout/403 với GET muộn.
E2E: đăng nhập admin, danh sách/chi tiết/back tại1280/360, reduced-motion và hình học cột mobile.
Zoom200%, screen reader và rollout môi trường cần kiểm riêng; test tự động không thay nghiệm thu tay.

## Endpoint cảnh báo tồn thấp chỉ đọc (Issue #92 — đề xuất bổ sung, chờ Duy/Bảo duyệt mã UC)

Endpoint `GET /api/admin/inventory/low-stock`:
- Nhận query `threshold` (1..100, mặc định 5), `limit` (1..10, mặc định 5).
- Lọc điều kiện `GREATEST(0, i.quantity_on_hand - COALESCE(r.reserved, 0)) <= threshold` trước khi phân trang `LIMIT`.
- Trả về `{ items, total, threshold, asOf }` với thứ tự sắp xếp ổn định `availableQuantity ASC, sku ASC, id ASC`.
- Biến thể không có bản ghi tồn kho (`null`) bị loại trừ; biến thể có khả dụng = 0 và biến thể ngừng bán được giữ lại.
- Chạy trong giao dịch `RepeatableRead` ở cùng mốc thời gian `asOf`.

## UC-13.4 — Báo khi có hàng theo biến thể (#77, đề xuất)

Thay mục PH-13.4 của [đặc tả cũ](../../shared/uc-ph13-ton-kho.md) bằng cách đã cài; chỗ lệch và lý do ở [ADR-194](LOG.md#adr-194), chờ Duy và Tài duyệt.

Khách đã đăng nhập chọn trên trang sản phẩm một màu và cỡ có khả dụng bằng 0. Nút mua đổi thành **Báo khi có hàng**,
bấm xong thành **Hủy báo có hàng**. Khách vãng lai thấy liên kết **Đăng nhập để nhận báo có hàng**, đăng nhập xong về đúng biến thể.
Worker quét mỗi 5 giây nhưng chỉ làm việc khi revision tồn kho đổi ([ADR-037](../../LOG.md#adr-037)) hoặc đã một phút chưa quét.
Revision đổi khi có ghi vào tồn, vào giữ hàng, hoặc khi một lượt giữ hàng hết hạn.

- **AC1** (âm) Guest 401. Chỉ biến thể đang bán, không thì 404. Chỉ biến thể đã xác nhận hết hàng: còn hàng hoặc chưa có dòng tồn
  (vẫn mua được) trả 409 `VARIANT_IN_STOCK`. Trang nhận 409 này hay 404 thì tải lại sản phẩm để về nút mua hoặc ẩn biến thể.
- **AC2** (biên) Gọi `PUT` lặp lại trả 200, không thêm dòng; `DELETE` khi chưa đăng ký vẫn 204. Khách chỉ đọc và hủy đăng ký của mình.
- **AC3** (biên) Mỗi khách chờ tối đa 20 biến thể, vượt trả 409 `BACK_IN_STOCK_LIMIT`; hai yêu cầu song song không lọt quá trần.
- **AC4** (thuận) Có hàng lại, kể cả do nhập kho ở trang admin, thì mỗi đăng ký nhận đúng một thông báo `BACK_IN_STOCK` và một
  email qua outbox, có liên kết `/san-pham/<slug>?color=&size=`; đăng ký bị xoá sau khi gửi.
- **AC5** (biên) Tắt loại "Báo có hàng" trong cài đặt chỉ tắt in-app, email vẫn gửi. Tài khoản không còn `ACTIVE` bị bỏ đăng ký, không nhận gì.
- **AC6** (biên) Biến thể hay sản phẩm ngừng bán thì đăng ký bị hủy trong khoảng một phút, có thông báo in-app, không email.
- **AC7** (biên, đồng thời) Hai tiến trình quét song song vẫn gửi đúng một lần cho mỗi đăng ký.

Kiểm: [back-in-stock.http.spec.ts](../../../apps/api/test/back-in-stock.http.spec.ts) tám ca theo AC1–AC7;
[BackInStockButton.test.tsx](../../../apps/web/src/features/notifications/components/BackInStockButton.test.tsx) và ca UC-13.4 trong
[ProductDetailPage.test.tsx](../../../apps/web/src/features/products/pages/ProductDetailPage.test.tsx). Email kiểm bằng FakeMail, chưa qua Mailpit.
Chưa có trang liệt kê các đăng ký đang chờ ([ND-21](../../TECH_DEBT.md)).
