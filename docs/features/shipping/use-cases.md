---
title: Đóng gói và giao vận chuyển — vận đơn GHN
updated: 2026-12-13
status: đang dùng
owner: Duy
---
# Giao vận

**Chức năng:** Tiêu chí chấp nhận UC-12.2 cho vận đơn GHN: tạo, đồng bộ, in nhãn, poll, production, huỷ, giao lại, hoàn hàng, đối soát thu hộ.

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
- **AC14** (thuận, âm) Vận đơn GHN thật đã giao: hệ thống so tiền thu hộ GHN báo với số shop cần thu (COD đang chờ hoặc đã thu; đơn trả trước là 0). Lệch tiền, GHN đã thu mà shop chưa ghi, hoặc shop ghi đã thu quá `COD_RECORDED_GRACE_HOURS` (mặc định 24) mà GHN chưa thu thì vào tab `Đang lệch` kèm lý do; GHN báo đã chuyển tiền thì tính là đã thu dù thiếu cờ đã thu. Admin `Hỏi lại GHN` từng dòng, GHN lỗi thì hiện câu của máy chủ; hỏi lại vận đơn chưa giao, đã hoàn về hoặc của đơn đã huỷ trả 409, không gọi GHN và không ghi dòng ([ADR-204](LOG.md#adr-204))
- **AC15** (thuận, biên) Khớp tiền: GHN đã chuyển tiền (hoặc thu hộ 0 cho đơn trả trước) là `Đã khớp`, đã thu chưa chuyển là `Chờ GHN chuyển tiền`, chưa thu là `Chờ thu`. Lượt chạy sau mỗi lần poll GHN chỉ hỏi vận đơn chưa có dòng hoặc dòng `Chờ thu`, `Chờ GHN chuyển tiền`, `Đang lệch` đã kiểm cách đây quá `COD_RECHECK_HOURS` (mặc định 6); bỏ vận đơn mô phỏng, đơn đã huỷ, dòng đã khớp hay đã xử lý
- **AC16** (thuận, âm) Admin `Đánh dấu đã xử lý` dòng đang lệch, ghi chú bắt buộc (cắt khoảng trắng hai đầu; rỗng hoặc toàn khoảng trắng trả 400): chỉ lưu ghi chú, người và lúc xử lý; không đổi tiền, sổ thanh toán hay trạng thái đơn. Admin hỏi lại GHN mà vẫn lệch thì giữ `Đã xử lý`, khớp hẳn thì sang `Đã khớp`; dòng không lệch trả 409. Máy chủ trả 403 khi hỏi lại hoặc đánh dấu (vừa mất vai ADMIN) thì trang đóng khu quản trị
- **AC17** (âm) Tạo vận đơn GHN bị GHN từ chối số, xã hay địa chỉ của người nhận: 422 mã `ADDRESS_*_REJECTED` với câu cho admin nói việc cần làm, không có mã GHN, chữ "Sandbox" hay lệnh `npm`; nguyên văn GHN nằm trong khối gập "Chi tiết kỹ thuật"; bản ghi giữ chỗ được dọn. Xã chưa có mã GHN: lệnh đồng bộ chuyển sang khối đó ([ADR-239](https://github.com/F-R-E-Y-A/fashion-shop/pull/250)). Nút "Tạo vận đơn GHN" (chế độ `AUTO`) cũng 422, không rơi về vận đơn mô phỏng; GHN lỗi máy chủ thì `AUTO` vẫn dự phòng

### Kiểm thử
- Đơn vị: [ghn.carrier.spec.ts](../../../apps/api/src/modules/shipping/ghn.carrier.spec.ts) (AC4–AC7), [ghn-area-sync.spec.ts](../../../apps/api/src/modules/shipping/ghn-area-sync.spec.ts) (AC7)
- HTTP với DI và CSDL thật: [shipping-ghn.http.spec.ts](../../../apps/api/test/shipping-ghn.http.spec.ts) (AC4–AC13); đơn vị [shipping.service.spec.ts](../../../apps/api/src/modules/shipping/shipping.service.spec.ts) (AC12); web [admin-orders.test.tsx](../../../apps/web/src/features/checkout/admin/admin-orders.test.tsx) (AC11, AC13)
- Kiểm địa chỉ với GHN: đơn vị [ghn-rejection.spec.ts](../../../apps/api/src/modules/shipping/ghn-rejection.spec.ts), [ghn-preview.spec.ts](../../../apps/api/src/modules/shipping/ghn-preview.spec.ts), [destination.service.spec.ts](../../../apps/api/src/modules/shipping/destination.service.spec.ts); HTTP [ghn-address-check.http.spec.ts](../../../apps/api/test/ghn-address-check.http.spec.ts) (AC17); web [ErrorDetail.test.tsx](../../../apps/web/src/features/checkout/admin/ErrorDetail.test.tsx) (AC17)
- Đối soát thu hộ: đơn vị [cod-reconciliation.spec.ts](../../../apps/api/src/modules/shipping/cod-reconciliation.spec.ts) (AC14–AC16) và [cod-reconciliation.dto.spec.ts](../../../apps/api/src/modules/shipping/cod-reconciliation.dto.spec.ts) (AC16), HTTP [shipping-cod-reconciliation.http.spec.ts](../../../apps/api/test/shipping-cod-reconciliation.http.spec.ts) (AC14–AC16), web [cod-reconciliation.test.tsx](../../../apps/web/src/features/checkout/admin/cod-reconciliation.test.tsx) (AC14, AC16)
