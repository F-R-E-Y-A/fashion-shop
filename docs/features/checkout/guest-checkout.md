---
title: Checkout — mua không cần tài khoản
updated: 2026-12-22
status: PR A2 của phương án A, chờ duyệt
owner: Bảo
---
# Mua không cần tài khoản

**Chức năng:** Khách vãng lai đặt, xem, hủy, thanh toán lại và tra cứu đơn thế nào; đơn gắn vào tài khoản khi nào.

Quyết định: [ADR-236](../../LOG.md#adr-236) (đề xuất ở PR #250). Tiêu chí chấp nhận: UC-07.1/AC23–AC25, AC27, UC-07.3/AC12–AC14, UC-07.4/AC9 ở [use-cases.md](use-cases.md); UC-08.2/AC12–AC13 ở [payments](../payments/use-cases.md).

## Đặt đơn

- Trang `/thanh-toan` không còn nằm sau `RequireAuth`. Đã đăng nhập thì dùng luồng thành viên như cũ; chưa thì dùng trang khách ([CheckoutEntry.tsx](../../../apps/web/src/features/checkout/CheckoutEntry.tsx), [routes.tsx:164](../../../apps/web/src/app/routes.tsx#L164)). Đầu trang có câu báo mua không cần tài khoản kèm link đăng nhập ([GuestCheckoutPage.tsx:186](../../../apps/web/src/features/checkout/GuestCheckoutPage.tsx#L186)).
- Khách nhập email và địa chỉ ngay tại trang bằng form của sổ địa chỉ, không có ô "mặc định". API `POST /api/checkout/guest/preview` và `POST /api/checkout/guest/orders` nhận header `x-guest-token` của giỏ khách, cùng luật với API giỏ ([guest-access.ts:15](../../../apps/api/src/modules/checkout/guest-access.ts#L15)). Địa chỉ qua cùng luật trường với sổ địa chỉ và phải là xã đang giao được, sai thì 422 `INVALID_ADMINISTRATIVE_AREA` ([checkout-address.service.ts:37](../../../apps/api/src/modules/users/checkout-address.service.ts#L37)).
- Báo giá và tạo đơn dùng chung lõi với thành viên. Người mua là `CheckoutBuyer`, chủ giỏ là `CartOwner`: id tài khoản hoặc `{ guestToken }` ([cart-transaction.ts:22](../../../apps/api/src/modules/cart/cart-transaction.ts#L22)). Không truyền `userId: undefined` vì Prisma bỏ điều kiện `undefined` và sẽ khớp giỏ, đơn của người khác. Fingerprint của khách gồm giỏ khách và email; của thành viên giữ khoá `userId` như cũ để đơn đang chờ không đổi fingerprint ([checkout.service.ts:597](../../../apps/api/src/modules/checkout/checkout.service.ts#L597)).
- Ô "Tôi đồng ý xử lý dữ liệu" bắt buộc, không tick sẵn, link Chính sách bảo mật; ô nhận khuyến mãi tách riêng, không tick sẵn ([GuestCheckoutPage.tsx:397](../../../apps/web/src/features/checkout/GuestCheckoutPage.tsx#L397)). API thiếu `dataConsent: true` trả 400. Căn cứ pháp lý (Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15) ghi ở ADR-236 luật 1.
- Mã giảm giá là quyền lợi thành viên: khách gửi `voucherCode` thì 422 `DISCOUNT_INVALID`; web gỡ mã đã áp ở giỏ và mời đăng nhập ([checkout.service.ts:345](../../../apps/api/src/modules/checkout/checkout.service.ts#L345)). Khuyến mãi tự động vẫn áp.
- Chống bom COD đếm theo SĐT người nhận cho cả khách; không có tài khoản thì bỏ phần đếm theo tài khoản ([checkout.service.ts:411](../../../apps/api/src/modules/checkout/checkout.service.ts#L411)). Khách đặt COD cũng xếp hàng ở khoá theo SĐT rồi mới đếm lại, nên hai khách cùng SĐT đặt cùng lúc không vượt trần ([checkout.service.ts:871](../../../apps/api/src/modules/checkout/checkout.service.ts#L871), UC-07.1/AC27). Một đơn trả trước đang chờ cho mỗi giỏ khách, như mỗi tài khoản.
- Địa chỉ bị đơn vị vận chuyển từ chối (`ADDRESS_*_REJECTED`) thì khoá nút đặt, hiện lý do ngay ở khối địa chỉ; bấm "Sửa địa chỉ" mở lại form với đủ dữ liệu đã nhập và lỗi dưới đúng ô (`draft`, `rejection` của [AddressForm.tsx](../../../apps/web/src/features/account/components/AddressForm.tsx)).
- Còn đơn trả trước đang chờ: trang nêu mã đơn và dẫn tới đơn (thẻ còn mã truy cập) hoặc tới tra cứu. Nếu vừa mất phản hồi khi đặt thì nút đổi thành "Gửi lại để mở đơn vừa đặt", dùng lại khoá idempotency nên nhận đúng đơn đó.
- Chưa có giỏ khách mà mở thẳng `/thanh-toan`: báo "Chưa chọn sản phẩm để thanh toán", dẫn về giỏ.
- Giới hạn lượt: 10 lần tạo đơn mỗi phút một giỏ khách và 30 lần một IP ([guest-checkout.controller.ts:83](../../../apps/api/src/modules/checkout/guest-checkout.controller.ts#L83)).

## Dữ liệu

Đơn vẫn nằm ở bảng `orders` của Duy với `user_id` trống, email ở `customer_email`. Migration [20261221100000_ph11_guest_checkout](../../../apps/api/prisma/migrations/20261221100000_ph11_guest_checkout/migration.sql) thêm hai bảng của checkout ở `catalog.prisma` và giá trị `ORDER_LOOKUP` cho `OtpPurpose`:

| Bảng | Giữ gì |
|---|---|
| `guest_orders` | Giỏ khách lúc đặt (tìm đơn chờ, trả món đã mua về đúng giỏ), mốc đồng ý dữ liệu, lựa chọn nhận khuyến mãi, mốc gắn vào tài khoản |
| `guest_order_tokens` | SHA-256 của mã truy cập; `expires_at` trống là mã lúc đặt, có giá trị là mã từ tra cứu OTP |

Mã truy cập là 32 byte ngẫu nhiên dạng base64url, trả đúng một lần trong phản hồi tạo đơn; DB chỉ giữ bản băm ([checkout.service.ts:987](../../../apps/api/src/modules/checkout/checkout.service.ts#L987)). Gửi lại cùng khoá idempotency trả lại đúng đơn kèm một mã mới.

## Xem, hủy, thanh toán lại

- Web giữ mã trong `sessionStorage` của thẻ, không đưa vào URL nào, kể cả URL gửi cổng ([guest-orders.ts:52](../../../apps/web/src/features/checkout/guest-orders.ts#L52)). Trang quay về từ cổng dùng đơn vừa đặt gần nhất.
- `GET /api/guest-orders/:id`, `by-payment/:reference`, `POST :id/cancel`, `:id/payments`, `:id/reconcile` nhận header `x-order-token`. Sai dạng, sai mã, hết hạn, mã của đơn khác hay đơn đã gắn tài khoản đều trả cùng một 404 ([guest-orders.service.ts:57](../../../apps/api/src/modules/checkout/guest-orders.service.ts#L57)).
- Trang đơn dùng chung giao diện với thành viên, khác nguồn dữ liệu ([OrderPage.tsx:53](../../../apps/web/src/features/checkout/OrderPage.tsx#L53)). Khách không có đánh giá, đổi trả, chọn kênh hoàn; trang mời lưu đơn vào tài khoản bằng email đặt hàng ([OrderPage.tsx:410](../../../apps/web/src/features/checkout/OrderPage.tsx#L410), [quyền lợi thành viên](member-benefits.md)). Không có mã trong thẻ thì mời tra cứu. Người đang đăng nhập mở đơn thì hỏi tài khoản trước; tài khoản không có đơn đó (404) mà thẻ còn mã truy cập, ví dụ vừa tra cứu đơn của email khác, thì mở bằng mã đó và không mời tạo tài khoản.
- IPN, vòng quét hết hạn, xác nhận COD và hủy-hoàn của admin tìm chủ đơn bằng `ownerOf`: tài khoản, hoặc giỏ khách lúc đặt ([checkout.service.ts:1040](../../../apps/api/src/modules/checkout/checkout.service.ts#L1040)). Trước A2 vòng quét bỏ qua đơn không có `userId` và IPN trả `UNKNOWN` ([settlement.service.ts:87](../../../apps/api/src/modules/checkout/settlement.service.ts#L87), [settlement.service.ts:206](../../../apps/api/src/modules/checkout/settlement.service.ts#L206)).
- Email xác nhận đơn và email đổi trạng thái của đơn khách dẫn tới `/tra-cuu-don?don=<mã đơn>`, không mang mã truy cập: DB chỉ giữ bản băm nên lúc gửi email không còn mã gốc để gắn ([notifications.service.ts:42](../../../apps/api/src/modules/notifications/notifications.service.ts#L42)). Đây là chỗ A2 làm khác ADR-236 luật 8 ("link xem đơn"), lý do ở [ADR-242](LOG.md#adr-242).

## Tra cứu bằng OTP

1. `POST /api/order-lookup/request { orderCode, email }` luôn trả 202 cùng một câu, đơn có hay không ([guest-orders.service.ts:25](../../../apps/api/src/modules/checkout/guest-orders.service.ts#L25)). Khớp một đơn khách chưa gắn tài khoản thì gửi OTP qua hàng đợi email cùng transaction ([guest-orders.service.ts:92](../../../apps/api/src/modules/checkout/guest-orders.service.ts#L92)).
2. `POST /api/order-lookup/verify { orderCode, email, code }`: đúng mã thì trả mã truy cập 60 phút; sai mã, hết hạn, quá 5 lần hay cặp mã đơn + email không có thật đều trả cùng 422 `LOOKUP_CODE_INVALID` với cùng một câu, vì mã lỗi riêng sẽ lộ cặp nào có thật ([guest-orders.service.ts:114](../../../apps/api/src/modules/checkout/guest-orders.service.ts#L114)).

OTP dùng chung `OtpService` của auth: 6 số, 10 phút, 5 lần thử, 60 giây mới gửi lại, băm HMAC với pepper. Giới hạn thêm: 5 lần xin mã mỗi 15 phút một email, 20 lần một IP; 30 lần nhập mã mỗi 15 phút một IP ([checkout-rate-limit.service.ts:15](../../../apps/api/src/modules/checkout/checkout-rate-limit.service.ts#L15)). Đếm theo email trước khi tìm đơn, nên 429 không lộ đơn có thật. Link "Tra cứu đơn hàng" ở chân trang và trang đăng nhập.

## Gắn đơn vào tài khoản

`POST /api/orders/claim` (cần đăng nhập) gắn mọi đơn khách có cùng email vào tài khoản, chỉ khi email tài khoản đã xác minh; chưa xác minh thì 403 `EMAIL_NOT_VERIFIED` ([guest-orders.service.ts:136](../../../apps/api/src/modules/checkout/guest-orders.service.ts#L136)). Ghi `orders.user_id` qua `OrdersService.attachGuestOrders` của Duy ([orders.service.ts:222](../../../apps/api/src/modules/orders/orders.service.ts#L222)); email đã xác minh đọc qua `CheckoutAddressService.verifiedEmail` của Tài ([checkout-address.service.ts:24](../../../apps/api/src/modules/users/checkout-address.service.ts#L24)). Web gọi một lần mỗi phiên khi mở "Đơn hàng của tôi", trước khi đọc danh sách ([use-order-history.ts:57](../../../apps/web/src/features/checkout/use-order-history.ts#L57)). Tài khoản Zalo không có email thật nên không gắn được.

Kiểm tra quyền sở hữu nội bộ (`ownsOrder`) so giỏ khách, không chặn đơn vừa gắn: IPN hay vòng quét đã đọc chủ trước lúc khách gắn đơn vẫn chốt được. Cửa cho khách (`ownerByToken`) mới từ chối đơn đã gắn.

## Trang cảm ơn

Trang đơn khách mời lưu đơn vào tài khoản, tiêu đề theo chính đơn vừa đặt; đầu trang thanh toán khách liệt kê quyền lợi thành viên. Chi tiết ở [quyền lợi thành viên](member-benefits.md).

## Học gì, tránh gì

So sánh Shopee, Shopify và số đo Baymard kèm nguồn ở ADR-236 mục "So sánh nền tảng". Phần A2 thêm:

- **Học Shopify:** mua không cần tài khoản là mặc định; tài khoản đăng nhập bằng mã 6 số qua email. Ở đây tra cứu đơn cũng dùng mã 6 số qua email, cùng chính sách OTP với đăng ký.
- **Tránh:** gửi link xem đơn mang mã dài hạn qua email; email bị chuyển tiếp là lộ đơn. Ở đây email chỉ dẫn tới tra cứu, mã truy cập từ tra cứu hết hạn sau 60 phút.
- **Cải tiến:** đơn chỉ gắn vào tài khoản khi email đã xác minh, nên đăng ký bằng email của người khác không lấy được đơn của họ.

## Kiểm thử đầu cuối

[guest-checkout.spec.ts](../../../apps/web/e2e/guest-checkout.spec.ts) (E2E-11): khách chưa đăng nhập đặt COD, trình duyệt khác tra cứu lại bằng mã đơn, email và OTP rồi tự hủy, hàng về kho. OTP đọc từ hàng đợi thư của CSDL kiểm thử bằng [emails.ts](../../../apps/api/test/e2e/emails.ts), vì API chạy `NODE_ENV=test` không gửi thư.

## Chưa làm

Admin sửa địa chỉ giao của đơn khách (ND-31); dọn giỏ khi khách đăng nhập trước lúc đơn chốt (ND-32); gắn lại đơn khi lần gắn đầu lỗi (ND-33); khách tự xoá dữ liệu đơn khách; Playwright cho khách trả trước qua cổng.
