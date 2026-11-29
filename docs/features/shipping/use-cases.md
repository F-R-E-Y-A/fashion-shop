---
title: Đóng gói và giao vận chuyển — vận đơn GHN
updated: 2026-11-29
status: đang dùng
owner: Duy
---
# Giao vận

**Chức năng:** Tiêu chí chấp nhận UC-12.2 cho vận đơn GHN: tạo từ bảng ánh xạ, chặn địa chỉ thiếu mã, đồng bộ an toàn, in nhãn, poll, production.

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

### Kiểm thử
- Đơn vị: [ghn.carrier.spec.ts](../../../apps/api/src/modules/shipping/ghn.carrier.spec.ts) (AC4–AC7), [ghn-area-sync.spec.ts](../../../apps/api/src/modules/shipping/ghn-area-sync.spec.ts) (AC7)
- HTTP với DI và CSDL thật: [shipping-ghn.http.spec.ts](../../../apps/api/test/shipping-ghn.http.spec.ts) (AC4–AC10)
