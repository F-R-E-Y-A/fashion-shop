---
title: Chính sách, cookie và quyền dữ liệu cá nhân
updated: 2026-12-05
status: đang dùng
owner: Duy
---
# Chính sách, cookie và quyền dữ liệu cá nhân

**Chức năng:** Bản đồ trang chính sách/liên hệ/FAQ, đồng ý cookie chặn analytics và quyền xuất, tự xóa dữ liệu cá nhân của khách (`HT-06`, Issue #193).

| | |
|---|---|
| **Người sở hữu** | Duy · giao diện `apps/web/src/features/policy` và `apps/web/src/features/account/pages/PrivacyPage.tsx` · máy chủ `apps/api/src/modules/users/account-privacy.*` |
| **Dòng việc** | `HT-06` (Sprint S10, [Issue #193](https://github.com/F-R-E-Y-A/fashion-shop/issues/193)) · gồm việc 90 (xuất/tự xóa tài khoản) và việc 123 (banner cookie chặn analytics) |
| **Quyết định** | [ADR-206](LOG.md#adr-206) (đề xuất) |

## Giải quyết việc gì

Khách đọc được đầy đủ chính sách trả hàng, giao hàng, bảo mật, điều khoản, liên hệ và hỏi đáp từ chân trang mà không chứa chữ "đổi hàng" hay "đổi trả" (hệ thống chỉ hỗ trợ trả hàng và hoàn tiền). Khách có quyền từ chối cookie phân tích trước khi bất kỳ script analytics nào được tải, tự xuất toàn bộ dữ liệu cá nhân dạng JSON, hoặc tự xóa tài khoản kèm ẩn danh hóa đơn hàng cũ.

## Đường dẫn giao diện

| Đường dẫn | Màn hình | Ghi chú |
|---|---|---|
| `/chinh-sach/tra-hang` | Chính sách trả hàng và hoàn tiền | Khớp khung 15 ngày và luồng hoàn tiền thực tế |
| `/chinh-sach/giao-hang` | Chính sách giao hàng | Khớp mốc miễn phí ship và khu vực GHN |
| `/chinh-sach/bao-mat` | Chính sách bảo mật và cookie | Có nút mở lại hộp tùy chọn cookie |
| `/chinh-sach/dieu-khoan` | Điều khoản sử dụng | Khung bản nháp chờ rà câu chữ |
| `/lien-he` | Liên hệ cửa hàng | Đọc từ `policy-shop-info.ts` (sẽ nối cài đặt cửa hàng sau #196) |
| `/hoi-dap` | Câu hỏi thường gặp (FAQ) | Accordion nhóm theo đơn hàng, giao hàng, trả hàng, tài khoản |
| `/tai-khoan/quyen-rieng-tu` | Quyền riêng tư & dữ liệu cá nhân | Tab trong `/tai-khoan`: tải JSON, sửa cookie, tự xóa tài khoản |

Chân trang trong [StoreLayout.tsx](../../../apps/web/src/app/StoreLayout.tsx) dẫn đủ sáu trang trên và nút `Tùy chọn cookie` để khách thu hồi hoặc bật lại cookie phân tích bất cứ lúc nào.

## Đồng ý cookie và chặn analytics (việc 123)

- Lựa chọn lưu ở `localStorage` dưới khóa `freya_cookie_consent_v1` ([cookie-consent.ts](../../../apps/web/src/features/policy/cookie-consent.ts)).
- [analytics.ts](../../../apps/web/src/features/policy/analytics.ts) chỉ chèn thẻ `<script data-freya-analytics="true">` khi khách đã bấm `Đồng ý tất cả` **và** biến môi trường `VITE_ANALYTICS_SCRIPT_URL` là URL `http(s)` hợp lệ. Khi khách chọn `Chỉ dùng cookie thiết yếu` hoặc thu hồi về sau, thẻ script bị gỡ khỏi DOM.

## Quyền dữ liệu cá nhân trên API (việc 90)

Hình dạng đầy đủ sinh tự động tại Swagger `/api/docs` (thẻ `users`), cài trong [account-privacy.controller.ts](../../../apps/api/src/modules/users/account-privacy.controller.ts) và [account-privacy.service.ts](../../../apps/api/src/modules/users/account-privacy.service.ts). Cả hai endpoint yêu cầu `AuthGuard` và gắn `Cache-Control: no-store`.

| Endpoint | Hành vi | Mã lỗi chính |
|---|---|---|
| `GET /api/users/me/data-export` | Xuất JSON hồ sơ, sổ địa chỉ, đơn hàng, đánh giá, yêu cầu trả hàng (`hasRefundBankAccount` thay cho chuỗi mã hóa tài khoản ngân hàng), tùy chọn thông báo và số đo cơ thể. Không trả `passwordHash` hay token | `401 UNAUTHORIZED` |
| `POST /api/users/me/delete` | Xác minh mật khẩu hiện tại, khóa dòng `users` (`FOR NO KEY UPDATE`), chặn nếu còn đơn hoặc trả hàng chưa hoàn tất, hoặc shop còn giữ tiền phải hoàn (đơn đã hủy mà lượt thanh toán vẫn `SUCCEEDED`, hay đơn `PARTIALLY_REFUNDED` từng qua `PAYMENT_REVIEW`), ẩn danh hóa đơn hàng qua `OrdersService.anonymizeUserOrders`, xóa PII và đặt `status = DISABLED`, thu hồi refresh token, xóa cookie phiên | `400 CURRENT_PASSWORD_INVALID`, `409 ACTIVE_ORDERS_EXIST`, `409 ACTIVE_RETURNS_EXIST`, `409 REFUND_OUTSTANDING`, `422 CANNOT_DELETE_ADMIN` |

## Kiểm thử

| Phạm vi | Tệp kiểm thử |
|---|---|
| Service xuất JSON, chặn ADMIN, sai mật khẩu, đơn đang mở, ẩn danh hóa | [account-privacy.service.spec.ts](../../../apps/api/src/modules/users/account-privacy.service.spec.ts) |
| HTTP trên Postgres thật: xuất dữ liệu, 400/409/422, xóa tài khoản, chết JWT & refresh token cũ, bảo toàn đơn hàng đã ẩn danh | [account-privacy.http.spec.ts](../../../apps/api/test/account-privacy.http.spec.ts) |
| Giao diện 6 trang chính sách (không có chữ "đổi hàng"/"đổi trả") và cookie/analytics gating | [policy.test.tsx](../../../apps/web/src/features/policy/policy.test.tsx) |
| Giao diện `/tai-khoan/quyen-rieng-tu`: tải JSON, chặn ADMIN, xử lý lỗi, tự xóa và đăng xuất | [PrivacyPage.test.tsx](../../../apps/web/src/features/account/pages/PrivacyPage.test.tsx) |

## Còn mở

- **Nội dung pháp lý là bản nháp kỹ thuật**: câu chữ ở bốn trang chính sách, liên hệ và FAQ chờ Bảo rà chốt trước ngày nộp ([TBD — hỏi Bảo]).
- **Nối thông tin cửa hàng động**: [policy-shop-info.ts](../../../apps/web/src/features/policy/policy-shop-info.ts) đang giữ giá trị mặc định tập trung (địa chỉ, hotline, email, giờ mở cửa, mốc miễn phí giao hàng); sẽ chuyển sang đọc `GET /api/shop-settings` sau khi Issue #196 (PR #215) gộp vào `develop`.
