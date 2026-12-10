---
title: Orders — nhật ký
updated: 2026-12-04
status: đang dùng
owner: Duy
---
# Orders — nhật ký

**Chức năng:** Ghi thay đổi mô hình và vòng đời đơn.

## 2026-10-18 · PH-11 — snapshot và trạng thái tiền tách biệt khả năng giao hàng

**Loại:** thay đổi mã · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

Giữ Order/Item/History sẵn có; thêm key/fingerprint/deadline và hai trạng thái cần cho luồng trả trước. Cột mới nullable để dữ liệu cũ vẫn hợp lệ. `PAYMENT_REVIEW` không che mất việc đã nhận tiền sau khi đơn hủy/nhả hàng. Đánh đổi và cách điều phối ở [ADR-032](../../LOG.md#adr-032); phạm vi ở [README](README.md).

## 2026-12-04 · PH-03 (#197) — Vận hành đơn hàng, ghi chú nội bộ và xuất CSV chuẩn Excel (`ADR-209`)

<a id="adr-209"></a>
### ADR-209 — Ghi chú nội bộ đơn hàng, xuất CSV UTF-8 BOM chống tiêm công thức và lọc vận hành admin

- **Trạng thái:** đề xuất (chờ duyệt trên PR #197).
- **Bối cảnh:** Quản trị viên cần lọc đơn theo khoảng ngày (giờ Việt Nam) và trạng thái, xuất danh sách đơn và doanh thu ra tệp CSV mở trực tiếp bằng Microsoft Excel tiếng Việt, in phiếu giao hàng gọn sạch và lưu ghi chú nội bộ trên đơn hàng; đồng thời tìm/lọc SKU và xem đầy đủ danh sách tồn thấp phân trang.
- **Quyết định:**
  1. **Cột `orders.internal_note` (`VARCHAR(2000)`, nullable) + chỉ mục `orders(created_at)`:** Migration bổ sung không phá vỡ (`20261204100000_order_internal_note`). `PATCH /api/admin/orders/:id/internal-note` khóa đơn (`pg_advisory_xact_lock`), ghi `AuditLog` (`ORDER_INTERNAL_NOTE_UPDATED`) và chỉ trả `internalNote` trên `AdminOrderResponse` — tuyệt đối không trả trên `GET /api/orders/:id` của khách và ẩn hoàn toàn trong `@media print` của phiếu giao hàng.
  2. **Chuẩn xuất CSV tiếng Việt an toàn (`common/csv/csv.util.ts`):** Mọi endpoint xuất CSV (`GET /api/admin/orders/export`, `GET /api/admin/reports/export`) dùng UTF-8 BOM (`\uFEFF`), xuống dòng CRLF (`\r\n`), bọc RFC 4180, đặt `Cache-Control: no-store`, công khai `Content-Disposition` trong CORS `exposedHeaders`, và trung hòa ký tự đầu công thức (`=`, `+`, `-`, `@`, `\t`, `\r`) ở ô văn bản để chống CSV Formula Injection.
  3. **Lọc ngày theo giờ Việt Nam (`Asia/Ho_Chi_Minh`) & làm mới báo cáo theo yêu cầu:** `from`/`to` kiểm tra lịch chặt (tối đa 366 ngày) và đổi sang biên `[00:00:00+07:00, ngày sau 00:00:00+07:00)`. Thêm `POST /api/admin/reports/refresh` (dùng lại advisory lock `10896001n`), trường `paidOrderCount`/`averageOrderValue` và `GET /api/admin/reports/export` (tự tổng hợp một lần nếu snapshot chưa sẵn sàng; trả `503` nếu tổng hợp thất bại hoặc bị skip lock) để số doanh thu luôn khớp tổng đơn đã thanh toán trong khoảng ngày đã chọn.
  4. **Tìm/lọc SKU và danh sách sắp hết đầy đủ trên `GET /api/admin/inventory`:** Hỗ trợ `q`, `stockStatus` (`low_or_out`, `low_stock`, `out_of_stock`, `in_stock`, `untracked`), `threshold`, `sort` qua truy vấn PostgreSQL tham số hóa trong giao dịch `RepeatableRead`, giữ nguyên hợp đồng `GET /api/admin/inventory/low-stock` (`limit <= 10`) của màn Tổng quan.
- **Hệ quả:** Khớp toàn bộ tiêu chí Issue #197, không phá vỡ hợp đồng cũ, và an toàn mở trực tiếp bằng Excel tiếng Việt.
