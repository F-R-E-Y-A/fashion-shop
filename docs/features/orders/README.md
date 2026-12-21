---
title: Orders — snapshot và vòng đời thanh toán
updated: 2026-12-21
status: phục vụ checkout PH-11, chưa có quản trị giao vận
owner: Duy
---
# Đơn hàng

**Chức năng:** Phạm vi ghi đơn hàng, snapshot và trạng thái trước/sau thanh toán.

OrdersService sở hữu Order, OrderItem, OrderStatusHistory; public contract ở [README module](../../../apps/api/src/modules/orders/README.md). Đơn tạo bằng checkout có snapshot địa chỉ, tên/biến thể/giá và tiền ship; không đọc lại giá hiện tại để sửa đơn đã tạo ([orders.service.ts:379](../../../apps/api/src/modules/orders/orders.service.ts#L379)).

| Trạng thái | Ý nghĩa của luồng PH-11 |
|---|---|
| PENDING_PAYMENT | Chờ cổng xác nhận; deadline cố định |
| CONFIRMED | Có tiền và đã chốt kho bằng hold hợp lệ |
| CANCELLED | Hủy hoặc hết hạn; giữ dòng hàng trong giỏ |
| PAYMENT_REVIEW | Có tiền nhưng hold không còn hợp lệ hoặc trả nhiều lần; cần shop xử lý. Thu thừa trên đơn đã chốt hàng: hoàn xong khoản thừa thì đơn trở lại trạng thái trước đó ([payments LOG#adr-165](../payments/LOG.md#adr-165)) |
| PENDING_CONFIRMATION | COD chờ shop gọi xác nhận; giữ hàng 3 ngày |
| PROCESSING | Shop đang chuẩn bị/giao; COD đã chốt kho, chưa thu tiền; khách hết tự hủy |
| DELIVERED | Đã giao; COD ghi tiền mặt lúc này |
| PARTIALLY_REFUNDED, REFUNDED | Theo tổng sổ hoàn của thanh toán |

Xem đơn/danh sách và các thao tác trong [Checkout](../checkout/README.md), Swagger `/api/docs`. Mọi endpoint khách kiểm principal, trừ đơn của khách không tài khoản: các đơn này có `user_id` trống, mở bằng mã truy cập riêng của checkout ([mua không cần tài khoản](../checkout/guest-checkout.md)) và gắn vào tài khoản qua `attachGuestOrders` khi email đã xác minh. Không có endpoint khách tự đặt trạng thái paid. Danh sách đơn của khách phân trang theo `Page<T>`, mới nhất trước, trùng thời điểm tạo thì theo `id` ([orders.service.ts:238](../../../apps/api/src/modules/orders/orders.service.ts#L238), [ADR-198](../checkout/LOG.md#adr-198)). ADMIN xem mọi đơn và bấm các bước tay ở `/admin/orders` ([ADR-038](../../LOG.md#adr-038)); bảng bước thêm `PENDING_CONFIRMATION → PROCESSING`, `PROCESSING → DELIVERED/CANCELLED`, `SHIPPED → CANCELLED`, `CONFIRMED → CANCELLED`, `CANCELLED → (PARTIALLY_)REFUNDED` ([orders.service.ts:90](../../../apps/api/src/modules/orders/orders.service.ts#L90)) — Duy cần duyệt. Chưa nối hãng vận chuyển: `SHIPPED` chưa ai ghi.

[Nhật ký](LOG.md) · [ADR-032](../../LOG.md#adr-032).


## Điều hướng quản trị — Issue #61

[Đặc tả phần điều hướng UC-12.1](use-cases.md) đang đề xuất, chờ Duy thống nhất mã/AC với PR #26.
URL/Back/Forward/chi tiết và phục hồi trang rỗng được kiểm trong Checkout web; không thêm nghiệp vụ giao vận
hay đổi quyền ghi OrdersService. Nhánh điều hướng đã tích hợp develop `63d9798` có shell #60;
PR #62 đã được approve và gộp tại `59098da`; Issue #61 đã đóng. README Checkout giữ trạng thái triển khai; minh chứng ở kho docs.

## Vận hành đơn hàng hằng ngày — PH-03 (Issue #197, ADR-212)

- **Lọc theo khoảng ngày (giờ VN) & trạng thái:** `GET /api/admin/orders` hỗ trợ thêm `from`, `to` (`YYYY-MM-DD`, tối đa 366 ngày, `from <= to`), đồng bộ URL tại `/admin/orders`.
- **Xuất CSV chuẩn Excel:** `GET /api/admin/orders/export` xuất tối đa 5.000 đơn khớp bộ lọc dưới định dạng UTF-8 BOM (`\uFEFF`) + CRLF + chống tiêm công thức CSV.
- **Ghi chú nội bộ & in phiếu:** `PATCH /api/admin/orders/:id/internal-note` lưu `orders.internal_note` (tối đa 2.000 ký tự, ghi `AuditLog`, không lộ trên API khách và ẩn khỏi bản in); trang `/admin/orders/:id` có nút **In phiếu giao hàng** (`@media print` ẩn khung quản trị, hiển thị SKU từng món). Chi tiết quyết định tại [ADR-212](LOG.md#adr-212).
