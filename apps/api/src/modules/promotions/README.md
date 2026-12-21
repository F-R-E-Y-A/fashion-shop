# Promotions Module Contract

Module quản lý Khuyến mãi và Mã giảm giá (`apps/api/src/modules/promotions`).

## Các module khác được gọi hàm nào qua `PromotionsService`

| Hàm | Mục đích | Module gọi |
|---|---|---|
| `validateVoucher(code, subtotal, userId?, items?, { recipientPhone? })` | Kiểm tra tính hợp lệ và tính toán số tiền giảm; mã chào mừng cần `recipientPhone` để chặn mỗi SĐT một lần ([ADR-243](../../../../../docs/features/promotions/LOG.md#adr-243)) | Cart, Checkout (báo giá) |
| `recordVoucherUsage(params, tx?)` | Ghi nhận bất biến lượt dùng voucher trong transaction tạo đơn; `params.recipientPhone` lưu và kiểm lại dưới khoá với mã chào mừng | Checkout (`create`) |
| `welcomeVoucher(db?)` | Mã chào mừng đang chạy (mã, kiểu, giá trị, trần, đơn tối thiểu, hạn) hoặc `null`; chỉ để gửi email, không trả qua API công khai | Notifications (email chào mừng) |
| `releaseVoucherUsage(orderId, tx?)` | Giải phóng lượt dùng khi đơn hàng bị hủy | Checkout (khách huỷ, hết hạn, admin báo giao thất bại), Shipping (vận đơn `RETURNED`) |
| `getAvailableVouchers()` | Lấy danh sách voucher đang active | Storefront, Cart |
| `getActivePromotions()` | Lấy danh sách chiến dịch khuyến mãi | Catalog, Storefront |
