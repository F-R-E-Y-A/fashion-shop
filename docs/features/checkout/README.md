---
title: Checkout — luồng PH-11
updated: 2026-12-22
status: ưu tiên VNPAY sandbox, MoMo để sau
owner: Bảo
---
# Checkout

**Chức năng:** Luồng xác nhận mua, ranh giới giữa giỏ/đơn/kho/thanh toán, dữ liệu cần chuẩn bị và cách nghiệm thu.

## Luồng hiện tại

1. Thành viên chọn địa chỉ thuộc tài khoản; khách không có tài khoản nhập email và địa chỉ ngay tại trang ([mua không cần tài khoản](guest-checkout.md), ADR-236). Địa chỉ phải còn hỗ trợ giao hàng. Preview chỉ đọc sản phẩm được chọn, giá hiện tại, tồn khả dụng và phí ship; chưa giữ hàng ([checkout.service.ts:652](../../../apps/api/src/modules/checkout/checkout.service.ts#L652), [checkout-address.service.ts:58](../../../apps/api/src/modules/users/checkout-address.service.ts#L58)). GHN bật thì cùng lúc tính phí, hệ thống hỏi GHN Preview về người nhận; GHN nói rõ ô sai thì preview và tạo đơn trả 422 `ADDRESS_PHONE_REJECTED`, `ADDRESS_AREA_REJECTED` hoặc `ADDRESS_DETAIL_REJECTED`, kể cả khi còn đơn chờ ([checkout.service.ts:536](../../../apps/api/src/modules/checkout/checkout.service.ts#L536)). Trang thanh toán ẩn đơn dự kiến nên nút đặt bị khoá, hiện nút "Sửa địa chỉ" mở form ngay tại trang ([CheckoutPage.tsx:376](../../../apps/web/src/features/checkout/CheckoutPage.tsx#L376)). GHN không trả lời thì không chặn ([ADR-239](../../LOG.md#adr-239), [Shipping mục 5](../shipping/README.md)).
2. Preview và tạo đơn tính lại voucher từ giỏ hoặc tự áp khuyến mãi phù hợp khi khách không gửi mã. Tiền hàng sau giảm được dùng để báo phí vận chuyển. [checkout.service.ts:330](../../../apps/api/src/modules/checkout/checkout.service.ts#L330), [checkout.service.ts:497](../../../apps/api/src/modules/checkout/checkout.service.ts#L497)
3. Mỗi khách chỉ một đơn trả trước đang chờ thanh toán: còn đơn đó mà gửi giỏ khác thì 409 `PENDING_ORDER_EXISTS`; preview trả `pendingOrder` để web dẫn về đơn đó ([checkout.service.ts:702](../../../apps/api/src/modules/checkout/checkout.service.ts#L702)). Đơn COD chờ shop xác nhận không chặn đơn mới; tới `COD_MAX_PENDING_ORDERS` (mặc định 3) đơn thì COD bị tắt kèm lý do như các chặn COD khác ([checkout.service.ts:421](../../../apps/api/src/modules/checkout/checkout.service.ts#L421), [ADR-040](../../LOG.md#adr-040)). Số lần giao COD thất bại và số đơn COD chờ được đếm riêng theo tài khoản và theo SĐT người nhận trong bản chụp địa chỉ của đơn; bên nào chạm ngưỡng trước thì chặn, câu báo nói rõ là tài khoản hay SĐT. Tạo tài khoản mới mà giao về cùng SĐT không lách được ([checkout.service.ts:412](../../../apps/api/src/modules/checkout/checkout.service.ts#L412), [ADR-236](../../LOG.md#adr-236), đề xuất). Đọc SĐT bằng bộ lọc JSON trên `orders.shipping_address_snapshot`, không thêm cột vào bảng của module `orders` (CONTRIBUTING luật 2); hai phép đếm đều lọc trước theo cột `status` đã có chỉ mục (suy luận, chưa EXPLAIN, xem `ND-30`). Gửi lại đúng giỏ của một đơn đang chờ (online hoặc COD) với key mới thì trả lại đơn đó, không tạo đơn trùng. Đơn chờ đang giữ đơn vị cuối thì giỏ thấy hết hàng; preview khi đó trả 409 `PENDING_ORDER_EXISTS` kèm mã đơn thay vì bảo khách chọn lại giỏ ([checkout.service.ts:668](../../../apps/api/src/modules/checkout/checkout.service.ts#L668)). Chọn VNPAY/MoMo đã cấu hình rồi xác nhận: đọc lại quote; fingerprint đổi trả 409 `QUOTE_CHANGED`. Cùng SQL transaction tạo snapshot đơn, payment intent và giữ hàng 15 phút; link cổng hết hạn sau 12 phút, 3 phút còn lại để chờ IPN/query ([payments.service.ts:45](../../../apps/api/src/modules/payments/payments.service.ts#L45)). VNPAY ký URL local; MoMo gọi HTTP sau commit, lưu request trước để retry giữ nguyên reference. Key lặp cùng nội dung trả lại đúng đơn cũ, kể cả đơn đã hủy; key đã gắn với cổng, địa chỉ hay giỏ khác trả 409 `IDEMPOTENCY_PAYLOAD_MISMATCH`; không đổi cổng trên đơn đang chờ ([checkout.service.ts:259](../../../apps/api/src/modules/checkout/checkout.service.ts#L259), [launchLatest:154](../../../apps/api/src/modules/payments/payments.service.ts#L154)). Web giữ key trong sessionStorage theo tài khoản, fingerprint và cổng; key trả về đơn đã hủy (hủy ở tab khác) hoặc dính 409 đó thì web bỏ key; đơn đã thanh toán hay đang xử lý thì dẫn tới đơn đó, không gửi lại, gửi lại đúng một lần bằng key mới ([CheckoutPage.tsx:201](../../../apps/web/src/features/checkout/CheckoutPage.tsx#L201), [ADR-232](LOG.md#adr-232)).
4. IPN/query đã được adapter xác thực, khớp merchant/reference/amount mới ghi nhận tiền; browser return chỉ tìm đơn thuộc tài khoản, hoặc đơn khách có mã truy cập. Hold còn hạn: trừ kho, ghi SALE, xác nhận đơn và chỉ trừ lượng mua khỏi giỏ. MoMo 9000 chưa phải thành công cuối ([settlement.service.ts:71](../../../apps/api/src/modules/checkout/settlement.service.ts#L71)).
5. Hủy/hết hạn nhả hold, giữ giỏ và chọn lại các món của đơn: lúc giữ hàng, đọc giỏ thấy hết hàng nên đã bỏ chọn ([cart.service.ts:125](../../../apps/api/src/modules/cart/cart.service.ts#L125)). Thử lại không gia hạn deadline; attempt chưa rõ kết quả được dùng lại. Nhận tiền sau khi nhả hàng hoặc thanh toán hai lần chuyển `PAYMENT_REVIEW`, không trừ kho thêm ([settlement.service.ts:106](../../../apps/api/src/modules/checkout/settlement.service.ts#L106), [settlement.service.ts:70](../../../apps/api/src/modules/checkout/settlement.service.ts#L70)).

Đơn đặt bằng tài khoản dùng ngưỡng freeship thành viên; trang cảm ơn của đơn khách mời lưu đơn vào tài khoản ([quyền lợi thành viên](member-benefits.md)).

Hình dạng HTTP thật ở Swagger `/api/docs`, sinh từ [DTO response](../../../apps/api/src/modules/checkout/dto/checkout.response.ts). Web ở [checkout/index.ts](../../../apps/web/src/features/checkout/index.ts). `/thanh-toan`, `/thanh-toan/ket-qua`, `/don-hang/:id` và `/tra-cuu-don` nằm ngoài `RequireAuth` để khách không có tài khoản vẫn đặt và xem được đơn ([ADR-236](../../LOG.md#adr-236), [routes.tsx:164](../../../apps/web/src/app/routes.tsx#L164)); danh sách đơn `/tai-khoan/don-hang` vẫn cần đăng nhập ([routes.tsx:169](../../../apps/web/src/app/routes.tsx#L169)). Ba trang theo khung trang giỏ: xác nhận (`/thanh-toan`), kết quả đơn (`/don-hang/:id`, `/thanh-toan/ket-qua`) và danh sách đơn là tab `/tai-khoan/don-hang`, 10 đơn một trang, đổi trang bằng `?trang=` và lọc nhóm trạng thái bằng `?tab=` (`all | pending | shipping | delivered | cancelled`, [checkout.controller.ts:116](../../../apps/api/src/modules/checkout/checkout.controller.ts#L116), [use-order-history.ts:11](../../../apps/web/src/features/checkout/use-order-history.ts#L11), [ADR-198](LOG.md#adr-198)); `/don-hang` chuyển hướng về tab đó. Đơn đã tiêu thụ khỏi giỏ (`DELIVERED`, `REFUNDED`, `PARTIALLY_REFUNDED` hoặc `CANCELLED` sau bước xác nhận) có nút `Mua lại` thêm lại các biến thể còn bán vào giỏ rồi chuyển sang `/gio-hang` kèm thông báo nếu có món hết hàng/ngừng bán; đơn hủy trước bước xác nhận vẫn giữ nút `Đặt lại từ giỏ hàng` ([OrderPage.tsx:152](../../../apps/web/src/features/checkout/OrderPage.tsx#L152)). Đồng hồ trang đơn dùng `role="timer"` để trình đọc màn hình không đọc mỗi giây. Đổi địa chỉ hay cổng xoá lỗi của lần đặt trước; preview mới bỏ hoặc tắt cổng đang chọn thì trang quay về cổng dùng được ([CheckoutPage.tsx:237](../../../apps/web/src/features/checkout/CheckoutPage.tsx#L237)). Đối soát ngầm khi quay về từ cổng chạy bằng mutation riêng; lỗi của nó chỉ hiện khi đơn còn `PENDING_PAYMENT` ([OrderPage.tsx:146](../../../apps/web/src/features/checkout/OrderPage.tsx#L146)). Trang đơn có mục "Tiến trình đơn hàng" dựng từ `history` của `GET /api/orders/:id` ([OrderTimeline.tsx](../../../apps/web/src/features/checkout/OrderTimeline.tsx)); trạng thái đơn và trạng thái vận chuyển giữ hai trục riêng ([ADR-122](LOG.md#adr-122)).

## Điều hướng quản trị — Issue #61, đã merge PR #62

URL Orders dùng codec [order-list-query.ts:18](../../../apps/web/src/features/checkout/admin/order-list-query.ts#L18)
cho tab/q/page đã chuẩn hóa; chỉ query sau canonical. Link chi tiết mang query và dựng đường về danh sách nội bộ,
không dùng return URL tùy ý. Back/Forward đồng bộ draft; trang sau rỗng có link phục hồi, không tự redirect theo total.
Không đổi API, CSS, tiền/kho hoặc mutation. [Đặc tả điều hướng UC-12.1 đề xuất](../orders/use-cases.md),
[quyết định ADR-043](LOG.md#adr-043); Issue #61 tách từ develop `8fe405e`, đã tích hợp shell từ develop `63d9798`.

## Phân chia trách nhiệm

### Bảo vệ phiên của màn quản trị — Issue #57, đã merge PR #58

- `/admin/orders` và chi tiết dùng cùng `useAdminForbidden` với Users qua public index Account;
  403 dọn các resource admin của actor, ẩn dữ liệu khách và ngừng query. Không thay guard backend.
- Query truyền AbortSignal; cache đặt dưới gốc phiên. Đổi tab/q không dùng dòng của tập cũ làm placeholder.
  Đổi epoch tạo lại observer và trạng thái cục bộ, kể cả đăng nhập lại cùng actor.
- [AdminOrderDetailPage.tsx:63](../../../apps/web/src/features/checkout/admin/AdminOrderDetailPage.tsx#L63)
  kiểm epoch/thế hệ quyền ở callback, hủy GET cũ trước khi đọc lại sau POST; không tự retry mutation.
  Chờ POST tối đa 15 giây; timeout/mạng/5xx là kết quả chưa rõ. Nếu GET đối chiếu chưa thành công thì
  chặn thao tác tiếp và cho kiểm lại bằng GET. Không giữ ledger cũ trong hộp sau kết quả không rõ.
- Hồi quy tại [admin-order-races.test.tsx](../../../apps/web/src/features/checkout/admin/admin-order-races.test.tsx)
  và [admin-order-session.test.tsx](../../../apps/web/src/features/checkout/admin/admin-order-session.test.tsx);
  hợp đồng phiên theo UC-01.4/AC6–AC7 và bảo vệ admin dùng chung UC-02.1/AC6, AC8.
  Mã use case quản trị đơn: UC-12.1 phần nghiệp vụ và UC-12.2 ở [use-cases.md](use-cases.md), phần điều hướng UC-12.1 ở [orders/use-cases.md](../orders/use-cases.md).

### Ranh giới ghi dữ liệu

| Module | Sở hữu việc ghi |
|---|---|
| Cart | Selection và tiêu thụ đúng lượng đã mua |
| Orders | Đơn, dòng hàng, lịch sử trạng thái |
| Inventory | Reservation, số lượng kho, StockMovement |
| Payments | Payment, transaction của gateway, claim query |
| Users / Shipping | Đọc địa chỉ có ownership / tính quote ship |
| Checkout | Điều phối transaction qua các public service; không ghi trực tiếp bảng module khác |

Quyết định liên module: [ADR-032](../../LOG.md#adr-032), [ADR-034](../../LOG.md#adr-034). Hợp đồng: [Orders](../../../apps/api/src/modules/orders/README.md), [Payments](../../../apps/api/src/modules/payments/README.md), [Inventory](../../../apps/api/src/modules/inventory/README.md), [Shipping](../../../apps/api/src/modules/shipping/README.md).

## Dữ liệu và cấu hình cần dùng

- Một migration [PH-11](../../../apps/api/prisma/migrations/20261018090000_ph11_checkout_payment/migration.sql) mở rộng bảng sẵn có: deadline, idempotency, reference, URL, query claim và liên kết SALE với đơn. Không tạo hệ bảng checkout khác.
- Sức tải: `DATABASE_POOL_MAX` (mặc định 10 kết nối mỗi API process; tổng mọi instance phải nhỏ hơn `max_connections`) và `DATABASE_POOL_TIMEOUT_MS` (mặc định 10000 ms, quá hạn thì báo lỗi thay vì treo) ở [env.ts](../../../apps/api/src/infra/config/env.ts). Tạo đơn tối đa 10 lần, tạo lượt thanh toán 20 lần mỗi phút mỗi tài khoản, vượt trả 429 kèm `Retry-After`; Redis lỗi thì cho qua ([checkout-rate-limit.service.ts](../../../apps/api/src/modules/checkout/checkout-rate-limit.service.ts)).
- `npm run db:deploy -w apps/api`, `npm run db:generate`, `npm run db:seed`: triển khai schema và biểu phí cho xã đang hoạt động. Seed không ghi đè rate đã được chỉnh ([shipping.seed.ts](../../../apps/api/prisma/seed/shipping.seed.ts)).
- Tồn thật do chủ kho nạp theo variant bằng `npm run stock:import -w apps/api -- --file=<csv> [--dry-run]` (CSV `sku,quantity`). Không có Inventory thì hiển thị chưa cập nhật tồn; không cho checkout. Không tự suy ra tồn từ sản phẩm crawl. Test dùng fixture riêng, tuyệt đối không chạy suite resetDatabase trên DB ứng dụng.
- Chưa có key: preview được, cổng chưa cấu hình bị vô hiệu hoá; cưỡng ép tạo payment trả 503 và rollback. MoMo đã cấu hình nhưng HTTP timeout: giữ đơn PENDING và hold để query/retry; không coi timeout là chưa thu tiền ([momo.adapter.ts:50](../../../apps/api/src/modules/payments/momo.adapter.ts#L50), [payments.service.ts:154](../../../apps/api/src/modules/payments/payments.service.ts#L154)). [Cấp key và tunnel](../payments/setup.md).

## Nghiệm thu và giới hạn

Tải SKU hot: `npm run test:load -w apps/api` (tham số `LOAD_USERS`, `LOAD_STOCK`, `LOAD_RAMP_MS`, chỉ trên DB test). Số đo và giới hạn hiện tại ở [LOG](LOG.md): đúng đắn giữ ở 1000 khách, độ trễ chưa đạt mục tiêu.

[HTTP VNPAY](../../../apps/api/test/checkout-payment.http.spec.ts) kiểm tranh món cuối, callback lặp, ownership, rollback, retry/expiry và query. [HTTP tranh món cuối](../../../apps/api/test/checkout-stock-race.http.spec.ts) kiểm người sau nhận `OUT_OF_STOCK` có tên món (BR7 UC-07.1). [HTTP MoMo](../../../apps/api/test/checkout-momo.http.spec.ts) thêm commit trước network, init timeout/replay, 9000, IPN sai, query thiếu IPN và tiền muộn. [Web tests](../../../apps/web/src/features/checkout/checkout.test.tsx) kiểm chọn gateway, promo trống và không tin return URL. Lệnh/output thật lưu trong nhật ký ngoài kho; có test không đồng nghĩa đã chạy.

Worker chỉ hoạt động khi API đang chạy; khởi động lại quét deadline từ DB. Mỗi tick 30 giây lấy từng lô 50 đơn quá hạn rồi 50 payment cần đối soát cho tới khi hết việc hoặc hết 20 giây; mục lỗi chỉ ghi log id và để tick sau, không chặn mục khác ([settlement.service.ts](../../../apps/api/src/modules/checkout/settlement.service.ts)). Nhiều instance chạy cùng an toàn nhờ khoá đơn và claim payment, chỉ tốn việc trùng. Query tự động xét payment trong 24 giờ; claim theo interval từng cổng: VNPAY 305 giây, MoMo 60 giây. Worker chờ interval trước query đầu, trang return chủ động yêu cầu đối soát ngay nếu attempt chưa query. Query lỗi đường truyền chỉ lùi 30 giây ([settlement.service.ts:126](../../../apps/api/src/modules/checkout/settlement.service.ts#L126)): nghiệm thu 19/10 gặp kết nối đầu tới QueryDR sandbox lỗi sau khoảng 10 giây trong khi lần sau trả kết quả trong 237 ms. Đơn cũ hơn cần đối soát vận hành ([settlement.service.ts:106](../../../apps/api/src/modules/checkout/settlement.service.ts#L106), [payments.service.ts:116](../../../apps/api/src/modules/payments/payments.service.ts#L116), [OrderPage.tsx:146](../../../apps/web/src/features/checkout/OrderPage.tsx#L146)).

Theo phạm vi mới của Bảo, hiện cấu hình VNPAY; checkout ẩn MoMo khi chưa có key. VNPAY PAY/OTP/return và QueryDR có chữ ký đã được nghiệm thu trên HTTPS với DB riêng; IPN thử bằng replay payload hợp lệ, chưa xác minh VNPAY chủ động gọi IPN đã đăng ký. MoMo chưa nghiệm thu cổng thật. Ngày 19/10 chạy trọn luồng trên app với DB clone riêng: khách vãng lai thêm hàng → đăng nhập gộp giỏ → thêm địa chỉ → checkout 79.000đ → VNPAY NCB/OTP → worker QueryDR → `CONFIRMED`, tồn 5→4, một SALE, giỏ trừ đúng món. Tồn nạp bằng `stock:import`.

`PAYMENT_REVIEW` yêu cầu khách không thanh toán lại, liên hệ shop kèm mã đơn; ADMIN hoàn trên màn `/admin/orders` ([payments/README.md](../payments/README.md)), chưa tự động hoàn. Khách tự hủy đơn online đã trả khi shop chưa bấm "Bắt đầu xử lý": hàng về kho, hoàn tiền tự động ([ADR-038](../../LOG.md#adr-038)); từ `PROCESSING` trở đi khách liên hệ shop. SOAP không thuộc luồng cơ bản này.

## Giao diện quản trị — Issue #59, đã merge PR #60

AdminKit áp dụng panel/bảng trắng và nhãn trạng thái; chi tiết đặt sản phẩm/thanh toán/lịch sử bên trái, giao hàng/thao tác bên phải.
Chỉ di chuyển JSX và đổi CSS: actions, ledger, tiền/kho/COD/refund, request và vòng đời phiên giữ nguyên.
Dialog dùng lại ConfirmDialog; URL/Back của Orders nằm trong Issue #61/PR #62, đã ghép trên shell.
PR #58 đã merge tại `8fe405e`, PR #60 được Duy approve và merge tại `63d9798`.
PR #62 đã được approve và gộp tại `59098da`; Issue #61 đã đóng. Kết quả CI và QA gắn với commit/patch trong kho docs, không thay nghiệm thu cổng thanh toán thật.
