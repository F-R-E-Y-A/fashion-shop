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
