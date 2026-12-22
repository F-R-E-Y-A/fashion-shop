---
title: Giỏ hàng — bản đồ PH-02
updated: 2026-12-21
status: đang dùng
owner: Duy
---
# Giỏ hàng

**Chức năng:** Trạng thái PH-02, ranh giới với xác thực và sản phẩm, nơi đọc API, giao diện và phần cần nghiệm thu.

| Mục | Hiện trạng |
|---|---|
| Người sở hữu | Duy; `apps/api/src/modules/cart`, `apps/web/src/features/cart`, bảng trong `orders.prisma` |
| Dòng việc | PH-02, [PR #15](https://github.com/F-R-E-Y-A/fashion-shop/pull/15), đã gộp ngày 02/10 |
| Commit tích hợp hiện tại | `262ac81` trong lịch sử `develop`; GitHub PR còn ghi merge SHA cũ `ff22f9e` trước đợt sửa lịch sử |
| Đặc tả | [UC-05 · Giỏ hàng](use-cases.md) |

## Đã cài trong mã

Controller giỏ hỗ trợ đọc giỏ, thêm dòng, sửa số lượng/chọn/đổi phân loại, chọn tất cả, xoá nhiều dòng, xoá một dòng, xoá toàn giỏ và gộp giỏ khách vào tài khoản ([cart.controller.ts:38](../../../apps/api/src/modules/cart/cart.controller.ts#L38), `:47`, `:56`, `:83`, `:92`, `:101`, `:110`, `:121`). Hình dạng thật xem Swagger `/api/docs`, không chép schema phản hồi vào tài liệu.

Gợi ý mua thêm (`GET /cart/suggestions`, [ADR-219](LOG.md#adr-219), đề xuất, nhánh `task/storefront-v21` chưa commit) đặt ở controller và service riêng ([cart-suggestions.controller.ts](../../../apps/api/src/modules/cart/cart-suggestions.controller.ts)), chỉ đọc, cùng luật nhận diện giỏ; Duy chưa phản biện.

Người đăng nhập lấy principal từ `CurrentUser`; khách vãng lai dùng `x-guest-token`. Client không tự truyền `user_id` để nhận diện người đăng nhập ([cart.controller.ts:34](../../../apps/api/src/modules/cart/cart.controller.ts#L34), `:41`, `:42`). Route `/gio-hang` đã nối vào app ([routes.tsx:147](../../../apps/web/src/app/routes.tsx#L147)).

## P0 ownership — phạm vi CRUD

Đọc, thêm, sửa và xoá giỏ dùng principal đã xác thực nếu có; token khách không thay đổi chủ tài khoản. Giỏ tài khoản mới luôn có `guestToken: null`. Lookup khách bắt buộc `userId: null`; token phải dài 1–64 ký tự chữ ASCII, số, `_` hoặc `-`, giữ tương thích UUID của frontend và token opaque cũ theo dạng này ([cart-transaction.ts:9](../../../apps/api/src/modules/cart/cart-transaction.ts#L9), [cart.service.ts:220](../../../apps/api/src/modules/cart/cart.service.ts#L220)). Header Authorization có mặt, kể cả rỗng, phải đi qua AuthGuard; thông tin sai không được hạ xuống guest ([optional-auth.guard.ts:16](../../../apps/api/src/modules/cart/optional-auth.guard.ts#L16)).

Giỏ legacy có cả `userId` và `guestToken` vẫn dùng được qua principal chủ tài khoản. Guest CRUD với token đó trả 409 trước khi đọc dòng hàng hoặc ghi; không tự tách token, xoá hay chuyển chủ giỏ. Lỗi unique được retry bằng transaction mới, vẫn chỉ lookup theo cùng ownership; tối đa ba lần thử rồi trả 409 ([cart-transaction.ts:49](../../../apps/api/src/modules/cart/cart-transaction.ts#L49)). Không có migration hoặc repair trong bản sửa này.

<a id="gộp-giỏ-nguyên-tử--bản-sửa-chờ-review"></a>
## Gộp giỏ nguyên tử — đã gộp PR #40

Nguồn merge chỉ được là giỏ có `userId: null`. Token legacy nằm trên giỏ tài khoản trả 409, kể cả khi đó là chính tài khoản đang đăng nhập; không gộp hay xoá giỏ đó. Token sai định dạng hoặc header rỗng trả 400; thiếu header, nguồn đã bị gộp hoặc không tồn tại thì chỉ trả giỏ tài khoản, không tạo lại giỏ guest ([cart.service.ts:603](../../../apps/api/src/modules/cart/cart.service.ts#L603)).

Gộp theo ý định ([ADR-237](../../LOG.md#adr-237), đề xuất; luật ở [UC-05.5](use-cases.md)). Body `{ intent }` tuỳ chọn, mặc định `browse`:
- `browse`: món trùng lấy số lớn hơn thay vì cộng dồn, số của giỏ khách kẹp theo tồn đọc một lần cho mọi dòng nguồn; không hạ số tài khoản đã có. Lấy số lớn tự nhiên idempotent nên không còn 409 tràn `Int` ([cart.service.ts:658](../../../apps/api/src/modules/cart/cart.service.ts#L658)).
- `checkout`: bỏ chọn cả giỏ tài khoản rồi ghi đúng số lượng và lựa chọn của phiên khách ([cart.service.ts:642](../../../apps/api/src/modules/cart/cart.service.ts#L642)). Phiên khách không chọn món nào thì gộp như `browse`.
- Phản hồi là giỏ tài khoản kèm `merge`: ý định đã áp dụng, số dòng đã gộp, số dòng được chọn, các dòng bị giảm vì tồn.
- Web: `RequireAuth` chuyển khách từ `/thanh-toan` sang đăng nhập thì nhớ `checkout` trong sessionStorage 15 phút ([RequireAuth.tsx:16](../../../apps/web/src/features/account/RequireAuth.tsx#L16)). `AuthProvider` bật `isMergingCart` ngay trong lần render có tài khoản nếu còn giỏ khách, không có giỏ khách thì bỏ ý định còn sót ([AuthProvider.tsx:190](../../../apps/web/src/features/account/AuthProvider.tsx#L190)); effect gộp lấy ý định một lần rồi gửi kèm, gộp xong làm mới giỏ và báo giá thanh toán ([AuthProvider.tsx:314](../../../apps/web/src/features/account/AuthProvider.tsx#L314)). Trang thanh toán chờ `isMergingCart` tắt mới gọi preview ([CheckoutPage.tsx:165](../../../apps/web/src/features/checkout/CheckoutPage.tsx#L165)). Trang giỏ hiện "Đã gộp N món" một lần, kể cả khi kết quả về sau lúc mở trang ([CartPage.tsx:337](../../../apps/web/src/features/cart/pages/CartPage.tsx#L337), `:511`). Đăng xuất hay đổi tài khoản thì xoá thông báo của phiên trước; gộp lỗi sau khi phiên đã đổi không ghi lại ý định. Phần nhớ ý định và kết quả gộp ở [core/cart-merge.ts](../../../apps/web/src/core/cart-merge.ts) như `CART_ADDED_EVENT` (đọc ghi storage không ném khi đầy hay bị chặn), để tài khoản ghi và giỏ đọc mà không thêm import chéo; câu chữ cho khách ở [cart-merge-notice.ts](../../../apps/web/src/features/cart/pages/cart-merge-notice.ts).

Mọi thao tác Cart, gồm đọc/tạo giỏ, CRUD và merge, chạy trong transaction với khoá advisory theo chủ sở hữu. Merge khoá cả guest token và user, theo cùng thứ tự ở mọi request; khoá được băm trước khi truyền vào SQL. `ReadCommitted` bảo đảm truy vấn sau khi chờ khoá thấy commit mới nhất. Đọc nguồn, gộp các dòng, xoá nguồn và tạo snapshot phản hồi cùng transaction; lỗi thì rollback toàn bộ ([cart-transaction.ts:41](../../../apps/api/src/modules/cart/cart-transaction.ts#L41), [cart.service.ts:236](../../../apps/api/src/modules/cart/cart.service.ts#L236), [mergeCarts:603](../../../apps/api/src/modules/cart/cart.service.ts#L603)).

Hai request cùng nguồn không gộp hai lần; hai nguồn cùng tài khoản không tranh tạo giỏ đích. Từ ADR-237 biến thể trùng lấy số lớn hơn nên không còn tràn `Int`; dòng nguồn sai bất biến (số lượng ngoài 1…2.147.483.647) trả 409 và giữ nguyên hai giỏ. Lỗi P2002/P2034 chỉ được retry sau khi transaction cũ rollback, tối đa ba lần thử ([cart.service.ts:603](../../../apps/api/src/modules/cart/cart.service.ts#L603), [cart-transaction.ts:66](../../../apps/api/src/modules/cart/cart-transaction.ts#L66)).

Idempotency áp dụng cho nguồn đã tiêu thụ, không phải một idempotency key vĩnh viễn. Nếu một request guest đến sau merge, nó có thể tạo giỏ guest mới dưới token cũ; retry merge sẽ xử lý nguồn mới đó. Client cần bỏ token sau merge thành công và phối hợp các request đang gửi khi đổi phiên.

### Kiểm thử

- Unit/HTTP với Prisma giả: [ownership unit](../../../apps/api/src/modules/cart/cart.ownership.spec.ts), [ownership HTTP](../../../apps/api/src/modules/cart/cart.ownership.http.spec.ts), [merge unit](../../../apps/api/src/modules/cart/cart.merge.spec.ts). HTTP mock dùng JWT/guard/controller/service thật, không chứng minh khoá PostgreSQL.
- PostgreSQL thật: [cart-merge.http.spec.ts](../../../apps/api/test/cart-merge.http.spec.ts), helper [create-cart-test-app.ts](../../../apps/api/test/helpers/create-cart-test-app.ts). Có CRUD, legacy cùng/khác tài khoản, merge lặp, 8 merge đồng thời, hai tài khoản tranh nguồn, hai nguồn chung đích (lấy số lớn hơn), rollback sau ghi/xoá nguồn, đích ở trần `Int`, kẹp theo tồn, ý định `checkout`, ý định sai 400, guest add đồng thời và validation/401.
- Suite Cart mới chỉ dựng Cart + AuthGuard + JWT + PostgreSQL; không khởi động AuthService, Redis hoặc SMTP. Bài cũ `apps/api/test/cart.http.spec.ts` dùng cả ứng dụng và cần Redis.
- Mọi suite PostgreSQL gọi `resetDatabase()`/TRUNCATE; chỉ chạy trên database test cô lập. Không chạy lên database đang sử dụng.

Đề xuất xử lý legacy ở pha riêng: thống kê metadata cần thiết, backup và duyệt kế hoạch repair. Có thể xoá liên kết guest token trên giỏ tài khoản, giữ `userId`, cart ID và dòng hàng; đây là thay đổi dữ liệu chưa thực hiện. Sau repair mới cân nhắc constraint một loại chủ sở hữu. Client giữ token legacy vẫn nhận 409; việc cấp lại token là phần tiếp theo cần chốt.

## Phối hợp và nghiệm thu

- Xác thực qua cửa `auth/index.ts`; sản phẩm công bố hợp đồng biến thể ở [README module products](../../../apps/api/src/modules/products/README.md).
- Giỏ hàng và [tồn kho](../inventory/README.md) là hai nghiệp vụ khác nhau; PH-11 bổ sung hàm đọc tồn khả dụng, lọc cỡ theo tồn khả dụng đã hoàn tất ở PR #207 (Issue #192).
- Luồng đăng nhập → gộp giỏ → đặt COD và hủy đơn đã có E2E tự động tại [customer-flows.spec.ts](../../../apps/web/e2e/customer-flows.spec.ts#L79).

Lịch sử đối chiếu ở [LOG.md](LOG.md).

## Giỏ tiện lợi L11

- Tiền hàng chỉ tính từ các món đã chọn và đủ tồn, theo giá hiện tại. Món hết hàng được bỏ chọn và đưa vào nhóm **Món chưa thể mua**. Món đổi giá vẫn giữ chọn và hiện nhãn giảm hoặc cảnh báo tăng; nút **Đã hiểu** ghi mốc giá mới ([ADR-225](LOG.md#adr-225)). [cart.service.ts:296](../../../apps/api/src/modules/cart/cart.service.ts#L296)
- **Chọn tất cả** và **Xóa các món đã chọn** ghi trong transaction của đúng chủ giỏ. Khi đổi cỡ, bảng chọn hiện tồn từng cỡ theo màu đang chọn, còn máy chủ kiểm tồn sau khi gộp dòng. [cart.service.ts:548](../../../apps/api/src/modules/cart/cart.service.ts#L548), [cart.service.ts:534](../../../apps/api/src/modules/cart/cart.service.ts#L534), [VariantPicker.tsx:38](../../../apps/web/src/ui/VariantPicker.tsx#L38)
- Giỏ nhận báo giá từ [Promotions](../promotions/README.md). Khi các món đã chọn thay đổi, giỏ tính lại và báo lý do nếu phải gỡ mã. Mã đang dùng đi cùng checkout, nơi máy chủ kiểm tra lại trước khi tạo đơn. [useCartOffers.ts:25](../../../apps/web/src/features/cart/api/useCartOffers.ts#L25), [checkout.service.ts:325](../../../apps/api/src/modules/checkout/checkout.service.ts#L325)
- Gợi ý cỡ cá nhân đã triển khai ở phân hệ [sizing](../sizing/README.md); giỏ L11 hiển thị tồn theo cỡ từ hợp đồng Catalog.
- Khối "Gợi ý mua thêm" nằm dưới danh sách món ([ADR-219](LOG.md#adr-219), đề xuất): gọi `GET /cart/suggestions?limit=4` cùng cách nhận diện như các lời gọi giỏ (khách gửi `x-guest-token`), vẽ bằng `ProductCard` xuất từ `@/features/products` nên có nút thêm nhanh. Khoá truy vấn theo phiên và tập sản phẩm trong giỏ: thêm, bớt món thì tải lại, chọn dòng hay đổi số lượng thì không. Giỏ trống, API trả rỗng hay lỗi thì ẩn cả khối; món đã trong giỏ bị lọc khỏi gợi ý. [CartSuggestions.tsx](../../../apps/web/src/features/cart/components/CartSuggestions.tsx), [useCartSuggestions.ts](../../../apps/web/src/features/cart/api/useCartSuggestions.ts)
- Thẻ tóm tắt có thanh "còn thiếu bao nhiêu để miễn phí giao" (chuẩn V2.1, [ADR-215](../../LOG.md#adr-215); Bảo quyết giữ ngày 12/12). Ngưỡng là `freeShipThreshold` của cài đặt cửa hàng mà `StoreLayout` đã nạp (thành viên dùng `memberFreeShipThreshold`), giỏ không gọi thêm API; chưa có cài đặt thì không hiện thanh. Khách chưa đạt ngưỡng thấy thêm "Đăng nhập để được miễn phí giao hàng từ …" khi ngưỡng thành viên thấp hơn ([CartPage.tsx:358](../../../apps/web/src/features/cart/pages/CartPage.tsx#L358), [quyền lợi thành viên](../checkout/member-benefits.md)). Thanh so với "Tạm tính sau ưu đãi" đang hiện và chỉ để hiển thị; phí giao thật vẫn do máy chủ tính ở bước thanh toán. [CartPage.tsx:70](../../../apps/web/src/features/cart/pages/CartPage.tsx#L70), [shop-settings.service.ts:33](../../../apps/api/src/modules/settings/shop-settings.service.ts#L33)
- Món mới thêm đứng đầu giỏ: snapshot giỏ đọc dòng theo `createdAt` giảm dần, `id` làm khoá phụ ([cart.service.ts:281](../../../apps/api/src/modules/cart/cart.service.ts#L281)); thêm lại món đã có chỉ cộng số lượng, dòng giữ chỗ cũ. Bảo yêu cầu ngày 13/12, xem [LOG](LOG.md).
- Thêm vào giỏ ở trang sản phẩm hiện thông báo nổi (ảnh, tên, phân loại, số lượng, nút "Xem giỏ hàng"), tự ẩn sau 4,5 giây; nút mua phát sự kiện `CART_ADDED_EVENT` ở `core` ([AddToCartButton.tsx:33](../../../apps/web/src/features/cart/components/AddToCartButton.tsx#L33)), khung cửa hàng gắn thông báo một lần ([StoreLayout.tsx:415](../../../apps/web/src/app/StoreLayout.tsx#L415)). Lớp "Thêm nhanh" giữ xác nhận riêng trong lớp nên không phát.
- **Mua ngay** (Issue #246): `POST /api/cart/items` nhận thêm `buyNow: true`; trong cùng giao dịch khóa giỏ, máy chủ kiểm tồn theo đúng số lượng mới chọn rồi bỏ chọn các dòng khác và đặt dòng này được chọn với số lượng tương ứng ([cart.service.ts:384-407](../../../apps/api/src/modules/cart/cart.service.ts#L384-L407)). Đánh đổi có chủ ý: nếu biến thể đã có sẵn trong giỏ, `buyNow: true` **ghi đè** số lượng bằng số lượng khách vừa chọn thay vì cộng dồn và bỏ chọn các dòng khác để phiên thanh toán khớp đúng thao tác "Mua ngay" thay vì kéo theo hàng cũ trong giỏ. Trang chi tiết sản phẩm hiển thị nút `Mua ngay` ngay dưới `Thêm vào giỏ` (ẩn khi biến thể hết hàng), xóa ưu đãi cũ trong `sessionStorage` rồi chuyển thẳng tới `/thanh-toan` ([BuyNowButton.tsx:9](../../../apps/web/src/features/cart/components/BuyNowButton.tsx#L9)).
- **Xác nhận xóa toàn bộ giỏ** (Issue #246): nút `Xóa toàn bộ giỏ` trên `/gio-hang` mở `ConfirmDialog` trước khi gọi `DELETE /api/cart` ([CartPage.tsx:654](../../../apps/web/src/features/cart/pages/CartPage.tsx#L654)).
