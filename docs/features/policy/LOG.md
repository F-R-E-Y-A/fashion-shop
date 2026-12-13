---
title: Nhật ký quyết định — Chính sách, cookie và quyền dữ liệu cá nhân
updated: 2026-12-04
status: đang dùng
owner: Duy
---
# Nhật ký quyết định — Chính sách, cookie và quyền dữ liệu cá nhân

Ghi theo khuôn [shared/templates/LOG-entry.md](../../shared/templates/LOG-entry.md). Chỉ thêm vào cuối.

<a id="adr-206"></a>
## 2026-12-04 · ADR-206 — Tự xóa tài khoản bằng ẩn danh hóa tại chỗ không cần migration, chặn khi còn đơn hoặc trả hàng mở, và chặn analytics theo đồng ý cookie

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/users`, `apps/api/src/modules/orders`, `apps/web/src/features/policy`, `apps/web/src/features/account` · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** [9c34e93](https://github.com/F-R-E-Y-A/fashion-shop/commit/9c34e93), [80cd743](https://github.com/F-R-E-Y-A/fashion-shop/commit/80cd743)

### Hiện trạng

- Issue #193 (`HT-06`) yêu cầu bốn phần: sáu trang chính sách/liên hệ/FAQ (không có chữ "đổi hàng"/"đổi trả"), banner đồng ý cookie chặn script analytics cho tới khi khách đồng ý (việc 123), và màn hình khách tự xuất dữ liệu JSON hoặc tự xóa tài khoản kèm ẩn danh hóa đơn hàng cũ (việc 90).
- Trong lược đồ hiện tại (`apps/api/prisma/schema/identity.prisma:136,222,370`), ba bảng `RefreshToken`, `Address` và `Review` dùng `onDelete: Restrict` tới `User`; trong khi `UserStatus` đã có giá trị `DISABLED` (`identity.prisma:13`), còn `Order.userId` (`orders.prisma:133`) và `Return.userId` (`identity.prisma:481`) đều cho phép `NULL` (`onDelete: SetNull`).
- [lock-order.md](../../shared/lock-order.md) quy định miền phiên đăng nhập khóa dòng `users` bằng `FOR NO KEY UPDATE` để không tạo xung đột hay deadlock với luồng tạo đơn (`FOR KEY SHARE` khi chèn `orders`).
- Nhánh cài đặt cửa hàng động (Issue #196, PR #215) chưa gộp vào `develop` tại thời điểm cài `HT-06`.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Xóa cứng dòng `users` (sửa FK `Review`/`RefreshToken` qua migration mới) | Bảng `users` không giữ dòng `DISABLED` | Phải tạo migration chạm nhiều bảng `identity.prisma`, dễ xung đột với PR #215; phải xóa hoặc đổi cấu trúc `Review.userId` thành nullable | Khó (đổi lược đồ) |
| **B. Ẩn danh hóa `User` tại chỗ (`status = DISABLED`, `email = deleted-<id>@anonymized.local`, xóa PII, tăng `authVersion`), gọi `OrdersService.anonymizeUserOrders` để giữ đơn hàng đã bỏ PII, chặn `ADMIN` và đơn/trả hàng mở; gom thông tin cửa hàng vào `policy-shop-info.ts` chờ #196 (chọn)** | Không cần migration, không đụng lược đồ, bảo toàn toàn vẹn khóa ngoại và báo cáo doanh thu, giải phóng email cũ để khách đăng ký lại nếu muốn, khớp `FOR NO KEY UPDATE` của `lock-order.md` | Còn một dòng `users` trống PII ở trạng thái `DISABLED` cho mỗi tài khoản đã tự xóa; cần nối `usePublicShopSettings` ở PR tiếp theo sau khi #215 gộp | Có, dễ tách hoặc chuyển nguồn đọc cấu hình |
| Không làm gì | Không mất công | Thiếu quyền dữ liệu (việc 90) và chặn analytics theo cookie (việc 123) trong tiêu chí Issue #193 | — |

**Chọn B** vì giải quyết trọn bộ tiêu chí Issue #193 mà không phát sinh migration hay rủi ro xung đột lược đồ cận hạn nộp. Trade-off chấp nhận: `AccountPrivacyService.deleteMyAccount` trực tiếp dọn các bảng cá nhân không thuộc kế toán (`cart`, `wishlist`, `recentlyViewed`, `userBodyProfile`, `notification`, `notificationPreference`, `searchQueryLog`) trong cùng transaction để bảo đảm tính nguyên tử xóa sạch PII (cần Bảo và Tài duyệt phần chạm bảng liên phân hệ); còn đơn hàng đi qua cửa công khai `OrdersService` (`apps/api/src/modules/orders/index.ts`).

### Phản biện

| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Sai mật khẩu hiện tại khi tự xóa nên trả `401` hay `400`? | Giữ `400 CURRENT_PASSWORD_INVALID` khớp `AuthService.changePassword` (`auth.service.ts:804-814`) để tầng HTTP phía web không hiểu nhầm là hết hạn access token và đá phiên sai lúc |
| Câu hỏi phản biện | Khóa dòng `users` bằng `FOR UPDATE` hay `FOR NO KEY UPDATE`? | Giữ `FOR NO KEY UPDATE` khớp [lock-order.md](../../shared/lock-order.md): không xung đột `FOR KEY SHARE` khi `orders` tham chiếu `users`, tránh deadlock AB-BA với luồng tạo đơn |
| Câu hỏi phản biện | Có nên chặn `HT-06` chờ PR #215 (`#196`) gộp trước không? | Không chờ: tách cấu hình hiển thị ra [policy-shop-info.ts](../../../apps/web/src/features/policy/policy-shop-info.ts) để sau khi #215 gộp chỉ cần thay một điểm đọc duy nhất |

**Kết luận:** Dùng ẩn danh hóa tại chỗ cho tự xóa tài khoản (không migration), khóa `users` bằng `FOR NO KEY UPDATE`, và kiểm soát tải script analytics qua sự kiện đồng ý cookie.
**Bằng chứng:** [account-privacy.service.ts:187](https://github.com/F-R-E-Y-A/fashion-shop/blob/9c34e93/apps/api/src/modules/users/account-privacy.service.ts#L187) · [analytics.ts:1](https://github.com/F-R-E-Y-A/fashion-shop/blob/80cd743/apps/web/src/features/policy/analytics.ts#L1) · `npm run check` → xanh (lint, ranh giới, prettier, typecheck, 963 bài web + toàn bộ unit api/crawler).

### Kết quả mong đợi → thực tế

Mong đợi: `npm run check`, `npm run docs:lint`, bài HTTP `apps/api/test/account-privacy.http.spec.ts` trên Postgres thật và Playwright E2E trên CI đều xanh; không còn chữ "đổi hàng" hay "đổi trả" trong `apps/web/src/`.
Thực tế: (điền sau khi CI xanh trên pull request).

### Điều kiện xem lại

- Khi PR #215 (Issue #196) gộp vào `develop`: thay nguồn đọc tĩnh ở `policy-shop-info.ts` bằng `GET /api/shop-settings`.
- Khi Bảo rà xong câu chữ pháp lý chính thức cho bốn trang chính sách, liên hệ và FAQ.
- Nếu dự án triển khai cổng phân tích thật (GA4/Plausible): cấu hình `VITE_ANALYTICS_SCRIPT_URL` trên môi trường triển khai và kiểm lại trên trình duyệt thật.
