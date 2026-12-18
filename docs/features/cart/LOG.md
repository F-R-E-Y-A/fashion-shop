---
title: Giỏ hàng — nhật ký đối chiếu
updated: 2026-10-04
status: đang dùng
owner: Duy
---
# Giỏ hàng — nhật ký

**Chức năng:** Ghi mốc tích hợp PH-02 và bằng chứng hiện trạng khi bổ sung bản đồ tài liệu.

## 2026-10-04 · Đối chiếu báo cáo tuần 3

`gh pr list -R F-R-E-Y-A/fashion-shop --state all --json number,state,mergedAt,mergeCommit` xác nhận PR #15 đã gộp ngày 02/10. Lịch sử local `git log develop` ghi `262ac81`; GitHub PR ghi `ff22f9e` của lịch sử trước khi sửa. Không dùng SHA cũ đó làm mốc code hiện tại.

Controller đã dùng `CurrentUser` và `OptionalAuthGuard` (`apps/api/src/modules/cart/cart.controller.ts:14`, `:27`); route `/gio-hang` đã có (`apps/web/src/app/routes.tsx:48`). Thêm README để tránh gọi tài liệu tồn kho là tài liệu giỏ. Mục này ghi hiện trạng, không tạo quyết định kiến trúc hoặc tự chốt ADR.

## 2026-10-12 · P0 ownership, pha CRUD được phê duyệt

Baseline `34339262c1928d1c2e1b1aa6aed691696c87e114`: helper tạo giỏ lưu đồng thời principal và token khách, còn lookup khách chỉ theo token. Token guest giữ ở frontend cả khi gửi Bearer (`apps/web/src/features/cart/api/cart.api.ts:23`), nên request đầu của tài khoản có thể tạo mixed row hoặc va unique với giỏ guest đã có.

Pha này ưu tiên principal, giỏ account mới không lưu guest token, lookup guest chỉ lấy giỏ vô chủ. Token nằm trên mixed row bị từ chối 409, không repair hay thay đổi dữ liệu legacy; kiểm tra lại ownership khi gặp P2002 tránh trả lỗi unique thô. Header Authorization rỗng cũng phải xác thực để không downgrade sang guest. Mã và bài regression nằm ở các đường dẫn ghi trong [README](README.md#p0-ownership--phạm-vi-crud).

Merge giữ nguyên theo phạm vi phê duyệt. Lọc nguồn ownership, transaction, concurrency, idempotency và luật số lượng cần thiết kế riêng trước khi triển khai; rủi ro frontend tự gọi merge và đề xuất repair legacy được ghi trong README. Mục này ghi lý do thay đổi trong pha đã duyệt, không tự chốt quyết định cho pha merge hoặc repair.


## 2026-10-17 · Hoàn tất bản sửa ownership và atomic merge, chờ review

Người dùng yêu cầu hoàn tất bugfix trên nhánh hiện tại sau khi kiểm tra. Baseline vẫn là `34339262c1928d1c2e1b1aa6aed691696c87e114`; phần CRUD chưa commit của pha trước được giữ và nối tiếp. Không tự repair dữ liệu legacy hoặc thay schema.

Merge cũ tìm nguồn chỉ theo token, ghi từng dòng rồi xoá nguồn ngoài transaction: có thể lấy giỏ legacy của tài khoản khác, tự xoá giỏ mình, gộp dở dang hoặc cộng hai lần. Chỉ bọc merge trong transaction chưa đủ khi guest CRUD chạy đồng thời. Bản sửa dùng khoá advisory theo owner cho toàn bộ đường Cart; merge lấy khoá nguồn và đích theo thứ tự cố định, rồi đọc/ghi/xoá và tạo snapshot cùng transaction ReadCommitted. Retry unique/deadlock bắt đầu transaction mới, tránh truy vấn vào transaction PostgreSQL đã abort. Token legacy bị từ chối 409 trước ghi; tổng số lượng vượt PostgreSQL Int cũng rollback thay vì cắt bớt (`apps/api/src/modules/cart/cart-transaction.ts:20`, `cart.service.ts:202`).

Kiểm thử PostgreSQL mới tách Cart/JWT khỏi Redis/SMTP để kiểm chứng trực tiếp các race, rollback và ownership mà không cần chạy toàn bộ Auth. Môi trường kiểm thử cục bộ là một cluster PostgreSQL 18.4 tạm trong `/tmp`, cổng riêng, database mới `cart_merge_bugfix_test`, áp 8 migration hiện có; dừng và dọn cluster sau kiểm thử. Database phát triển/test có sẵn không được sử dụng. Kết quả cụ thể ghi sau khi chạy vòng kiểm cuối.

Giới hạn idempotency theo nguồn và request guest đến sau merge được ghi rõ trong [README](README.md#gộp-giỏ-nguyên-tử--bản-sửa-chờ-review). Không có schema/tombstone để đánh dấu token đã tiêu thụ vĩnh viễn; chưa nghiệm thu browser Auth–Cart, Redis/SMTP hoặc suite HTTP toàn ứng dụng. Đây là nhật ký implementation theo phạm vi được yêu cầu, không tự chốt ADR.


Kiểm cuối ngày 17/10, trên working tree chưa commit từ baseline trên: `npm run check` PASS (API 311, web 253, crawler 50 pass và 1 skip có sẵn; lint 0 lỗi, 6 warning cũ). `npm run test:http -w apps/api -- cart-merge.http.spec.ts` với URL trỏ tới cluster tạm vừa tạo PASS 12/12, không skip; đây là suite Cart/JWT/PostgreSQL, không phải AuthService/Redis/SMTP tích hợp. `node tools/docs/lint.mjs docs/features/cart` và `git diff --check` PASS. Không stage, commit, push hoặc thay dữ liệu đang sử dụng. Nguồn chuẩn UC/AC Cart chưa có trong local (index vẫn là khuôn), nên tên bài regression dùng dòng việc PH-02, chưa tự gán mã AC.

## 2026-10-18 · PH-11 giỏ động, chưa giữ hàng; khuyến mãi để trống

**Loại:** thay đổi mã · **Phạm vi:** Cart–Catalog–Inventory và web · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518` (đã gộp PR #40).

Giỏ dùng giá Catalog và tồn khả dụng Inventory trong transaction hiện có, bỏ fallback mock/299000. Dòng hết hàng/ngừng bán được giữ và lưu bỏ chọn, restock không tự chọn; thiếu tồn giữ nguyên quantity và chặn tính tiền dòng đó. Tính tổng các dòng đã chọn, đủ điều kiện; discount bằng 0. Gộp giỏ giữ trạng thái chọn của guest trên dòng mới, giữ các khoá ownership đã có ([cart.service.ts:67](../../../apps/api/src/modules/cart/cart.service.ts#L67), [merge:204](../../../apps/api/src/modules/cart/cart.service.ts#L204)).

Bảo chọn SSE và yêu cầu chờ module khuyến mãi của Duy. Frontend có checkbox, thông báo tồn, promo trống và nút thêm vào giỏ trên trang sản phẩm. Cart không ghi reservation, checkout/payment chưa triển khai. Quyết định và giới hạn ở [ADR-031](../../LOG.md#adr-031); bài PostgreSQL [cart-live.http.spec.ts](../../../apps/api/test/cart-live.http.spec.ts) kiểm cả rollback khi đọc Catalog lỗi sau ghi giỏ.

## 2026-11-14 · Đổi màu/cỡ ngay trong giỏ, gộp dòng nếu đã có

**Loại:** thay đổi mã · **Phạm vi:** Cart API và web, `ui/VariantPicker` · **Commit:** [a948638](https://github.com/F-R-E-Y-A/fashion-shop/commit/a948638) (API), [6afda5d](https://github.com/F-R-E-Y-A/fashion-shop/commit/6afda5d) (HTTP test), web điền khi gộp

Trước đây dòng giỏ chỉ sửa được số lượng và trạng thái chọn; muốn đổi cỡ phải xoá dòng rồi vào lại trang sản phẩm. Khảo sát 41 phiếu (câu 4.2): 18/38 người gặp món, màu hoặc cỡ đã hết khi quay lại giỏ. `PATCH /cart/items/:variantId` nhận thêm `toVariantId`, chạy trong `cartTransaction` có khoá giỏ. Gộp vào dòng có sẵn và kiểm tồn trên tổng theo cùng luật `addItem`. Dòng kết quả luôn được chọn, vì trường hợp chính là dòng cũ hết hàng đã bị tự bỏ chọn. Gửi kèm `quantity` hoặc `isSelected` thì 400.

Web tải biến thể bằng `getProductDetail` của products chỉ khi khách mở bảng chọn. Bảng chọn nằm ở `ui/` vì chỉ nhận dữ liệu qua props, dùng lại được cho luồng đổi hàng sau này. Lộ ra khi làm: `updateItem` đổi số lượng mà không kiểm tồn ([cart.service.ts](../../../apps/api/src/modules/cart/cart.service.ts) `updateItem`); hàm mới không lặp lại, chỗ cũ để Duy quyết.

Bằng chứng: `npm run check` exit 0 (API 620, web 652; log ngoài kho). Bốn bài HTTP mới trong [cart.http.spec.ts](../../../apps/api/test/cart.http.spec.ts) chưa chạy ở máy, chạy ở CI khi PR vào `develop`.


<a id="adr-161"></a>

## 2026-11-25 · ADR-161 — Ghi nhận giá theo dòng giỏ và xác nhận lại khi đổi giá

**Loại:** quyết định · **Phạm vi:** Cart, Catalog, Checkout · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

Giỏ đọc giá bán hiện tại và so với giá đã ghi nhận. Giá đổi khiến dòng bị bỏ chọn và chờ khách xác nhận giá mới. [cart.service.ts:160](../../../apps/api/src/modules/cart/cart.service.ts#L160)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
| --- | --- | --- | --- |
| A. Nhớ giá ở trình duyệt | Không cần migration | Mất mốc khi đổi thiết bị, tab hoặc phiên | Có |
| **B. Ghi giá đã xác nhận trên dòng giỏ** | Cùng trạng thái qua các tab, áp dụng được ở checkout | Thêm cột và backfill | Có |

**Chọn B.** Backfill dùng giá hiện tại lúc migration. Giá đổi tiếp giữa lúc hiển thị và lúc xác nhận trả xung đột. Khách chọn lại sau khi xác nhận.

### Kết quả mong đợi → thực tế

Mong đợi: kiểm thay đổi giá, chọn lại và thao tác hàng loạt trong `cart-live.http.spec.ts`.
Thực tế: xem báo cáo nghiệm thu lane L11.

### Điều kiện xem lại

Khi sản phẩm có nhiều loại giá theo khách hoặc khi quy định xác nhận giá đổi.

<a id="adr-219"></a>
## 2026-12-13 · ADR-219 — Giỏ gợi ý mua thêm: món cùng bộ phối trước, rồi món danh mục gốc khác cùng đối tượng

**Loại:** quyết định · **Phạm vi:** `cart` (chủ module là Duy, PH-02), đọc `products` qua `index.ts` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bản mẫu V2.1 có khối "mua thêm" trong giỏ; API giỏ chưa có gì tương ứng ([ADR-215](../../LOG.md#adr-215), phần "khác bản mẫu").
- Chưa có dữ liệu mua kèm đủ để xếp hạng (DB cục bộ 13/12: 16 dòng `order_items`, theo [ADR-216](../../LOG.md#adr-216)); có bộ phối ghép từ dữ liệu thật ([ADR-217](../products/LOG.md#adr-217)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Mua kèm theo lịch sử đơn | Đúng nghĩa "người khác cũng mua" | Không đủ đơn; phải đọc bảng đơn của module khác | Được |
| **B. Luật: món cùng bộ phối, rồi món ở danh mục gốc giỏ chưa có, cùng đối tượng (chọn)** | Chạy ngay, giải thích được, không ghi gì | Gợi ý đơn giản | Được |
| Không làm gì | — | Khối trong giỏ trống | — |

**Chọn B.** `GET /cart/suggestions?limit=` (mặc định 4, tối đa 12), nhận diện giỏ như các endpoint giỏ khác (JWT hoặc `x-guest-token`, thiếu thì 400). Luật ([cart-suggestions.ts:49](../../../apps/api/src/modules/cart/cart-suggestions.ts#L49)): (1) món cùng bộ phối với món trong giỏ, theo thứ tự bộ rồi thứ tự món; (2) món ở danh mục gốc giỏ chưa có (giỏ có áo thì quần, phụ kiện), mới nhất trước, xen kẽ từng danh mục gốc; chỉ nhận món cùng đối tượng cụ thể của giỏ (`nu`/`nam`), món `unisex` hay chưa gán đối tượng hợp mọi giỏ, giỏ chỉ có món `unisex` thì không lọc. Cả hai nhóm bỏ món đã trong giỏ, món hết hàng (tồn chưa biết thì giữ) và món lặp. Giỏ trống trả `[]`. Endpoint chỉ đọc, không khoá chủ giỏ, không sửa dòng giỏ. Dữ liệu sản phẩm và bộ phối lấy qua `ProductsService.suggestionContext`, `ProductsService.suggestionPool` và `LooksService.companionsOf`; controller và service mới đặt cạnh, không sửa `cart.controller.ts`, `cart.service.ts`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude: nhóm (1) không lọc đối tượng vì bộ phối đã cùng đối tượng lúc ghép; bộ quản trị soạn có thể trộn | Giữ; xem lại nếu quản trị soạn bộ trộn đối tượng |
| Người phản biện | Duy (chủ `cart`): có muốn giữ endpoint trong `cart` hay chuyển sang `products` | [TBD — hỏi Duy] |

**Kết luận:** giỏ có gợi ý mua thêm từ luật đơn giản, không đụng luồng ghi của giỏ.
**Bằng chứng:** nhánh cục bộ `task/storefront-v21`, chưa commit, 13/12: [cart-suggestions.spec.ts](../../../apps/api/src/modules/cart/cart-suggestions.spec.ts) 7 bài; [cart-suggestions.http.spec.ts](../../../apps/api/test/cart-suggestions.http.spec.ts) 3 bài (400, giỏ trống, thứ tự ưu tiên, lọc đối tượng, giỏ theo JWT) đạt; `cart.http.spec.ts`, `cart-live`, `cart-merge`, `cart-alerts` chạy lại đạt.

### Kết quả mong đợi → thực tế
Mong đợi: giỏ có áo sơ mi nữ No.37 trên DB cục bộ gợi ý quần trong bộ `cong-so-nu-01` trước, rồi quần nữ khác.
Thực tế (13/12, `curl` giỏ khách cục bộ): `jeans-cotton-nu-ong-suong-cuc-sau-54e79f` (cùng bộ), rồi ba quần short nữ; không có phụ kiện vì cả 3 phụ kiện đều đồ nam.

### Điều kiện xem lại
Đủ đơn hàng để xếp theo mua kèm; quản trị muốn ghim gợi ý; Duy muốn dời endpoint.

## 2026-12-13 · Giỏ xếp món mới thêm lên đầu, thêm vào giỏ có thông báo nổi

**Loại:** thay đổi mã · **Phạm vi:** `cart` API (`readCart`) và web (`AddToCartButton`, `CartAddedToast`), `core/ui-events.ts`, khung `StoreLayout` · **Commit:** (chưa commit, nhánh cục bộ `task/storefront-v21`)

Bảo thử tay ngày 13/12 và nêu hai chỗ: giỏ hiện món cũ nhất trên cùng, thêm vào giỏ không có thông báo nào ngoài dòng chữ nhỏ cạnh nút mua. Nguyên nhân thứ nhất: `readCart` gọi `cartItem.findMany` không có `orderBy`, PostgreSQL trả theo thứ tự vật lý, thường là thứ tự chèn. Nay sắp `createdAt` giảm dần, `id` giảm dần làm khoá phụ. Thêm lại món đã có vẫn `upsert` cộng số lượng nên dòng giữ chỗ. Thông báo nổi đặt một lần ở khung cửa hàng và nghe sự kiện từ `core`, để `cart` không phải import `app`. Dòng `role="status"` cạnh nút mua giữ nguyên cho trình đọc màn hình; thông báo nổi không có `role` để khỏi đọc hai lần. Chủ module là Duy: [TBD — hỏi Duy] xem lại thứ tự này có hợp với cách gộp giỏ khách (dòng gộp mang `createdAt` của lúc gộp).

| Chỉ số (đo bằng lệnh nào) | Trước | Sau |
|---|---|---|
| Thứ tự `GET /api/cart` sau khi thêm a, b, c (`cart.http.spec.ts`, ca "UC-05.2 mon moi them nam dau gio") | không định nghĩa | `[c, b, a]`; thêm lại a: `[c, b, a×2]` |
| Thông báo khi thêm ở trang sản phẩm (thử tay, `localhost:5174`) | chỉ dòng chữ cạnh nút | thông báo nổi góc phải dưới header (máy tính), trên thanh đáy (điện thoại) |

Bằng chứng (13/12, chưa commit): `npx vitest run --project http test/cart.http.spec.ts` trong `apps/api` → 19/19 đạt; tám tệp HTTP giỏ và thanh toán khác → 105/105 đạt; web `npx vitest run src/features/cart src/features/products/pages/ProductDetailPage.test.tsx src/app src/features/account` → 342/342 đạt (thêm [CartAddedToast.test.tsx](../../../apps/web/src/features/cart/components/CartAddedToast.test.tsx), 6 bài). Tài liệu đã sửa theo: [README.md](README.md).


<a id="adr-225"></a>
## 2026-12-18 · ADR-225 — Giá đổi trong giỏ chỉ báo cho khách, không bỏ chọn hay chặn mua

**Loại:** quyết định · **Phạm vi:** khách; Cart (`readCart`, xác nhận giá), Checkout (`quote`), web giỏ và trang thanh toán · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Theo [ADR-161](#adr-161), giá bán khác `acknowledgedPrice` thì dòng giỏ bị bỏ chọn, `canCheckout = false`, món rơi xuống nhóm "Món chưa thể mua"; khách bấm "Xác nhận giá mới" rồi phải tự chọn lại. Giá **giảm** cũng bị chặn như giá tăng.
- `quote` trả 409 `QUOTE_CHANGED` khi còn món có `previousPrice`, tức chặn lần hai cho cùng mục đích.
- Chốt chặn ở bước tạo đơn đã có: `fingerprint` báo giá băm giá từng món ([checkout.service.ts:432](../../../apps/api/src/modules/checkout/checkout.service.ts#L432)); giá đổi giữa lúc báo giá và lúc đặt thì tạo đơn trả `QUOTE_CHANGED` (UC-07.1/AC3).
- Khảo sát KS-01 câu 4.2: 24/41 người gặp giá hoặc ưu đãi đổi khi quay lại giỏ. Nỗi đau là đổi giá **mà không được báo**, không phải thiếu bước xác nhận (suy luận).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ ADR-161 | Khách không thể đặt khi chưa bấm xác nhận | Giảm giá cũng thêm thao tác; món bị bỏ chọn dễ bị quên, mất đơn | — |
| **B. Báo, không chặn (chọn)** | Giảm giá hiện nhãn "Vừa giảm từ …"; tăng giá cảnh báo đỏ; món giữ trạng thái chọn; tiền luôn theo giá hiện tại; trang thanh toán hiện lại thay đổi | Khách lướt nhanh có thể không đọc cảnh báo tăng giá trong giỏ | Có: chỉ đổi điều kiện `unselect`, `canCheckout` |
| C. Chỉ chặn khi giá tăng | An toàn hơn B với giá tăng | Vẫn bỏ chọn món; trùng với chốt fingerprint | Có |

**Chọn B** vì khách vẫn thấy giá mới ở ba chỗ (dòng giỏ, tổng tiền, trang thanh toán) trước khi trả tiền, và giá đổi sau khi xem báo giá vẫn bị fingerprint chặn. Trade-off chấp nhận: cảnh báo tăng giá là thông tin, không phải bước bắt buộc.

`acknowledgedPrice` giữ nghĩa "giá khách thấy lần cuối": vẫn là mốc cho nhãn giảm/tăng và cho thông báo giảm giá ([ADR-195](../notifications/LOG.md#adr-195)). Nút "Đã hiểu" ghi mốc mới, không đổi trạng thái chọn. API thêm `priceChange: 'UP' | 'DOWN'` cạnh `previousPrice` ở giỏ và báo giá.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo, 18/12: lưu giá "đã chấp nhận" khi khách mới bỏ vào giỏ có căn cứ gì; tự chặn mua khi đổi giá là nghiệp vụ tệ | Đổi tên nghĩa thành "giá đã thấy"; bỏ chặn |
| AI gợi ý | Claude Opus 5.5: bảng ba tình huống giảm/tăng/đặt hàng; dựa vào fingerprint làm chốt cuối | giữ |
| Người phản biện | Duy (chủ `cart`) | [TBD — hỏi Duy] |

**Kết luận:** giá đổi được báo rõ theo chiều tăng/giảm nhưng không làm mất món khỏi lựa chọn.
**Bằng chứng:** nhánh `task/ph-02-cart-price-change`, chưa commit: [cart-live.http.spec.ts](../../../apps/api/test/cart-live.http.spec.ts) ca UC-05.1/AC3; [CartPage.test.tsx](../../../apps/web/src/features/cart/pages/CartPage.test.tsx) hai ca đổi giá.

### Kết quả mong đợi → thực tế
Mong đợi: trên staging, đổi giá một món đang chọn thì giỏ vẫn giữ chọn, hiện nhãn đúng chiều; trang thanh toán đặt được; đổi giá lần nữa sau khi mở trang thanh toán thì đặt hàng trả `QUOTE_CHANGED`.
Thực tế: (điền sau khi thử trên staging).

### Điều kiện xem lại
Có khiếu nại khách không thấy giá tăng; quy định pháp lý buộc khách xác nhận giá đổi.

<a id="adr-226"></a>
## 2026-12-18 · ADR-226 — Gợi ý mua thêm có nhóm 3 dự phòng: hết món ở danh mục khác thì gợi ý món cùng danh mục giỏ đã có

**Loại:** quyết định · **Phạm vi:** khách; module cart, products · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Luật [ADR-219](#adr-219) chỉ có hai nhóm: món cùng bộ phối, rồi món ở danh mục gốc giỏ **chưa** có (`apps/api/src/modules/cart/cart-suggestions.ts`). Giỏ đã có áo và quần thì nhóm 2 chỉ còn phụ kiện; staging có 3 phụ kiện (đếm ngày 14/12).
- Danh sách rỗng thì khối ẩn (`apps/web/src/features/cart/components/CartSuggestions.tsx:18`). Bảo thấy 18/12 trên staging: giỏ áo crop + short nữ, khối biến mất trong khi nhãn freeship và mã GIAM50K vẫn giục mua thêm.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ nạp thêm phụ kiện | Không sửa mã | Giỏ đủ ba danh mục vẫn rỗng | Dễ |
| **B. Nhóm 3 dự phòng (chọn)** | Còn món còn hàng cùng đối tượng là còn gợi ý | Có thể gợi ý món cùng loại với món trong giỏ | Dễ: bỏ vòng nhóm 3 |
| C. B kèm xếp theo giá gần số tiền còn thiếu cho freeship/mã | Đúng mục đích kích cầu | API phải biết ngưỡng freeship, mã giảm giá; làm sau | Dễ |

**Chọn B.** Nhóm 3 chỉ lấp chỗ trống sau nhóm 1, 2; cùng luật đối tượng, bỏ món hết hàng và món đã trong giỏ, xen kẽ từng danh mục gốc. `suggestionPool` lấy cả danh mục gốc giỏ đã có (`excludeRootSlugs: []`). Web không đổi: khoá truy vấn theo tập sản phẩm trong giỏ nên thêm món là tải gợi ý mới. Song song, Bảo sẽ nạp thêm khoảng 20 phụ kiện lên staging (việc dữ liệu, không thuộc ADR này).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Opus 5.5: nhóm 3 dự phòng, để C sau | giữ |

**Bằng chứng:** `npx vitest run src/modules/cart/cart-suggestions.spec.ts` (thư mục `apps/api`) → 9/9 đạt, gồm 2 test mới cho nhóm 3.
