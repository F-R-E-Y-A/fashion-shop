---
title: Đóng gói và giao vận chuyển — vận đơn GHN
updated: 2026-12-07
status: đang dùng
owner: Duy
---
# Giao vận

**Chức năng:** Tiêu chí chấp nhận UC-12.2 cho vận đơn GHN: tạo từ bảng ánh xạ, đồng bộ, in nhãn, poll, production, huỷ, giao lại, hoàn hàng.

## UC-12.2 · Đóng gói và giao vận chuyển

AC1–AC3 (ghi kết quả giao COD) nằm ở [checkout/use-cases.md](../checkout/use-cases.md). Các tiêu chí dưới đây nối tiếp cho vận đơn GHN; tên bài kiểm thử mang đúng mã. Cách vận hành lệnh đồng bộ: [README mục 3](README.md).

### Tiêu chí chấp nhận
- **AC4** (thuận) Xã của đơn đã có ánh xạ cho host GHN đang cấu hình: vận đơn gửi tên tỉnh, tên phường chuẩn GHN lấy từ bảng, kèm `is_new_to_address: true`; không so tên lúc tạo đơn
- **AC5** (âm) Có cấu hình GHN mà xã chưa có ánh xạ: HTTP 422 nêu tên, mã xã và cách sửa (chạy đồng bộ hoặc hiệu chỉnh tay); không gọi GHN, không rơi về mô phỏng, không để lại vận đơn giữ chỗ; đồng bộ xong tạo lại được
- **AC6** (âm) Snapshot đơn lưu trước khi có mã xã (thiếu `administrativeAreaId`): HTTP 422 hướng dẫn tạo vận đơn mô phỏng; nút mô phỏng vẫn tạo được
- **AC7** (biên) Lệnh đồng bộ chạy lại ra cùng bảng, giữ hiệu chỉnh tay, báo xã không khớp, mơ hồ hay trùng phường; hiệu chỉnh sai, danh mục GHN rỗng hay chạy thử thì không ghi gì
- **AC8** (thuận) Vận đơn GHN thật có mã: admin bấm `In nhãn A5`, nhận trang in GHN với token mới; vận đơn mô phỏng trả 409, không gọi GHN ([ADR-200](LOG.md#adr-200))
- **AC9** (thuận) Poll định kỳ hỏi GHN các vận đơn thật chưa kết thúc và cập nhật trạng thái như đồng bộ tay; GHN lỗi chỉ đếm, không chặn các vận đơn sau; vận đơn mô phỏng và vận đơn GHN đã `cancel` không bị hỏi
- **AC10** (âm) `NODE_ENV=production`: không tạo vận đơn mô phỏng hay nhập tay mã, `AUTO` không rơi về mô phỏng, không cập nhật mô phỏng (409); nút mô phỏng ẩn
- **AC11** (thuận, âm) Đơn `PROCESSING` có vận đơn GHN chưa lấy hàng: admin `Huỷ đơn (huỷ vận đơn GHN)` kèm lý do thì GHN huỷ vận đơn, đơn huỷ, tồn cộng lại, COD chưa thu chuyển `CANCELLED` (không tính bom hàng); GHN từ chối thì 409 kèm lý do GHN, không đổi gì ([ADR-201](LOG.md#adr-201))
- **AC12** (thuận, biên) Đơn trả trước hàng hoàn về shop (`returned`): cộng tồn một lần, trả lượt voucher, đơn `CANCELLED` với tiền vẫn `SUCCEEDED`, hiện ở tab Cần xử lý và còn số hoàn được; đồng bộ lại không cộng tồn lần nữa. Huỷ đơn trả trước theo AC11 cũng vào hàng đợi này
- **AC13** (thuận, âm) Vận đơn GHN `storing` hoặc `waiting_to_return`: admin yêu cầu giao lại; `delivery_fail`, `storing`, `waiting_to_return`: yêu cầu hoàn về shop. Lệnh không hợp trạng thái GHN hiện tại trả 409 và không gọi GHN

### Kiểm thử
- Đơn vị: [ghn.carrier.spec.ts](../../../apps/api/src/modules/shipping/ghn.carrier.spec.ts) (AC4–AC7), [ghn-area-sync.spec.ts](../../../apps/api/src/modules/shipping/ghn-area-sync.spec.ts) (AC7)
- HTTP với DI và CSDL thật: [shipping-ghn.http.spec.ts](../../../apps/api/test/shipping-ghn.http.spec.ts) (AC4–AC13); đơn vị [shipping.service.spec.ts](../../../apps/api/src/modules/shipping/shipping.service.spec.ts) (AC12); web [admin-orders.test.tsx](../../../apps/web/src/features/checkout/admin/admin-orders.test.tsx) (AC11, AC13)
