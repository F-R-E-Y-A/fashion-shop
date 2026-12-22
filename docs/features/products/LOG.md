---
title: Khám phá sản phẩm — nhật ký quyết định và thay đổi
updated: 2026-12-05
status: đang dùng
owner: Bảo
---
# Khám phá sản phẩm — nhật ký (chỉ thêm vào cuối)

Quyết định và thay đổi đáng nhớ của feature `products`, mới nhất ở cuối. Khuôn: [LOG-entry.md](../../shared/templates/LOG-entry.md). Quyết định chạm cả nhóm ở [docs/LOG.md](../../LOG.md).

---

## 2026-09-13 · Module mẫu `products` dựng làm khuôn cho cả nhóm

**Loại:** thay đổi mã · **Phạm vi:** `modules/products`, `features/products` · **Commit:** [060abea](https://github.com/F-R-E-Y-A/fashion-shop/commit/060abea), [c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/commit/c9a015a)

Hai bảng `categories`, `products`, hai đường dẫn liệt kê và xem một sản phẩm, trang danh sách và trang chi tiết tối giản, bốn bài đơn vị và năm bài HTTP. Dựng để hai bạn chép khuôn bốn tầng, **không phải mô hình thật**: giá nằm trên sản phẩm, chưa có biến thể và ảnh. PH-01 viết lại theo sơ đồ quan hệ thực thể của feature.

---

<a id="adr-007"></a>
## 2026-09-25 · ADR-007 — Biến thể là đơn vị bán; màu, cỡ, thương hiệu là bảng tra cứu

**Loại:** quyết định · **Phạm vi:** `catalog.prisma`, sơ đồ [erd.md](erd.md); ảnh hưởng giỏ hàng và tồn kho (Duy), nạp dữ liệu và sơ đồ tổng (Tài) · **Trạng thái:** đã chốt (Bảo, 25/09, [xem mục M2](#m2-trong-pr-11)) · **Người quyết:** Bảo · **Commit:** [f39ae11](https://github.com/F-R-E-Y-A/fashion-shop/commit/f39ae11) (PR #11)

### Hiện trạng

- Bảo chốt hướng ngày 24/09: sửa ERD và use case cho chuẩn trước, rồi viết lại mã. Module `products` hiện là bản demo hai bảng, giá và ảnh nằm trên sản phẩm ([catalog.prisma](../../../apps/api/prisma/schema/catalog.prisma)), nên mô hình không bị ràng buộc bởi mã cũ.
- Ba nguồn nói về mô hình, theo hai kiểu:
  - Issue #6 (PH-01) và #7 (PH-02): *biến thể theo cỡ và màu, mỗi biến thể một giá và một mã hàng*; dòng giỏ hàng trỏ khoá ngoại sang biến thể; hợp đồng `getVariantForCart(variantId)`. Ví dụ trong [orders.prisma](../../../apps/api/prisma/schema/orders.prisma) khoá tồn kho theo `variantId`.
  - Đặc tả UC-03 của Duy trong pull request #9 (chưa gộp) dùng **ba tầng**: sản phẩm → biến thể theo màu → `SKUS` theo cỡ, cộng bảng `COLORS`, `SIZES`, `BRANDS`. Bảng kế hoạch nhóm chỉ ghi "sản phẩm, biến thể, danh mục"; không tệp kế hoạch nào có `SKUS`.
- Nếu cỡ và màu là **cột chữ** trên biến thể thì có ba chỗ hỏng: nút cỡ sắp theo chữ ra `L, M, S, XL` (UC-03.4 cần `S, M, L, XL`); "Đen", "đen", "Black" thành ba màu khi lọc (UC-03.3/BR2 lọc theo mã màu); thương hiệu gõ tự do thì không lọc được, mà dữ liệu thật của Tài có từ 10 thương hiệu trở lên (kế hoạch, E4).

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Hai tầng, cỡ và màu là cột chữ | Ít bảng nhất | Ba chỗ hỏng ở trên | Được |
| B. Ba tầng như đặc tả của Duy: biến thể theo màu, `skus` theo cỡ | Ảnh gắn tự nhiên vào biến thể màu | Hai cấp để chọn một món hàng; giỏ, tồn kho, đơn phải trỏ vào `sku`; Duy đang viết giỏ theo `variantId` | Khó khi đã có đơn |
| **C. Hai tầng, cộng bảng tra cứu `colors`, `sizes`, `brands` (chọn)** | Một mã biến thể mang giá, hợp đồng với Duy không đổi; thứ tự cỡ, ô màu, bộ lọc đều đúng; ERD chuẩn hoá, không lặp dữ liệu màu và cỡ | Thêm ba bảng nhỏ; nạp dữ liệu phải quy tên màu, cỡ, thương hiệu ra mã | Được: gộp lại thành cột chữ là một migration |

**Chọn C.** Lấy phần đúng của B (màu, cỡ, thương hiệu là thực thể riêng; ảnh theo màu qua `product_images.color_id`) mà không đổi đơn vị bán. Bảng `skus` trong đặc tả của Duy chính là `product_variants` ở đây. Sơ đồ, cột, ràng buộc, chỉ mục ở [erd.md](erd.md); `products.price_from` giữ giá bán thấp nhất để sắp xếp theo giá, chỉ service `products` ghi.

Giá bán của một biến thể = `sale_price` nếu có, không thì `list_price`; ràng buộc `CHECK` bảo đảm `sale_price < list_price` (UC-03.1/BR2, UC-03.4/BR4). Tồn kho không nằm ở đây: bảng của Duy khoá theo `variant_id`.

### Kết quả mong đợi → thực tế

Mong đợi: bảy bảng như [erd.md](erd.md); `npm run db:drift -w apps/api` trả 0; `GET /api/products/<slug>` trả ít nhất hai cỡ và hai màu cho một sản phẩm mẫu, nút cỡ đúng thứ tự `sort_order`; `getVariantForCart` đúng hình dạng Issue #7 hẹn; `importProducts` chạy hai lần không sinh màu, cỡ, thương hiệu trùng.
Thực tế: (điền khi PH-01 gộp).

### Điều kiện xem lại

Khi một loại hàng cần thuộc tính biến thể khác màu và cỡ (ví dụ độ dài quần), xem có cần bảng thuộc tính tổng quát.

---

<a id="adr-008"></a>
## 2026-09-25 · ADR-008 — API của PH-01 đi theo quy ước chung: đường dẫn phẳng, hình dạng `Page`, `camelCase`

**Loại:** quyết định · **Phạm vi:** đường dẫn `/api/products`, `/api/categories` · **Trạng thái:** đã chốt · **Người quyết:** Bảo · **Commit:** (điền khi PH-01 cài đặt)

### Hiện trạng

Bảng *Hợp đồng API* trong đặc tả UC-03 của Duy (pull request #9) viết trước khi có quy ước: `GET /api/categories/:slug/products`, trả `{ data, meta }`, trường `snake_case`, `?limit`, lỗi `422 query_too_short`. Mã và quy ước đã có từ 19/09: một đường dẫn liệt kê có bộ lọc bằng tham số, trả `{ items, total, page, pageSize, totalPages }` qua `toPage()` ([page.response.ts:18-31](../../../apps/api/src/common/pagination/page.response.ts#L18)), trường `camelCase`, dữ liệu vào sai trả 400 ([shared/api.md](../../shared/api.md)). Bài HTTP hiện có đã kiểm `?categorySlug=ao`.

### Phương án

| Phương án | Được gì | Mất gì |
|---|---|---|
| **A. Theo quy ước: `GET /api/products?categorySlug=&sort=&featured=`; danh mục riêng ở `GET /api/categories/:slug` (chọn)** | Một đường dẫn liệt kê dùng cho trang chủ, trang danh mục và tìm kiếm sau này; giao diện chỉ học một hình dạng; khớp mã và bài kiểm thử đang có | Đặc tả phải chỉnh theo; đã chỉnh trong [use-cases.md](use-cases.md) |
| B. Theo đặc tả gốc: đường dẫn lồng, `{ data, meta }`, `snake_case` | Đúng chữ đặc tả | Hai hình dạng phân trang trong một hệ thống; phá quy ước ba người đã chép |

**Chọn A.** Luồng, luật và tiêu chí chấp nhận của đặc tả giữ nguyên; chỉ hình dạng đổi. Ba hệ quả cho tiêu chí:

- **UC-03.1/AC5** (danh mục không tồn tại trả 404) kiểm ở `GET /api/categories/:slug`. Liệt kê với `categorySlug` lạ trả danh sách rỗng, vì bộ lọc không khớp gì không phải là lỗi.
- **UC-03.1/AC3** đổi tên trường sang `camelCase`; điểm đánh giá trung bình để sau, khi feature đánh giá của Tài có hàm công bố.
- **UC-03.2/E2** (từ khoá quá ngắn) trả **400** chứ không phải 422, vì đó là dữ liệu vào sai hình dạng chứ không phải phạm luật nghiệp vụ.

### Kết quả mong đợi → thực tế

Mong đợi: Swagger `/api/docs` có đủ các đường dẫn ở mục API của [README](README.md); bài HTTP mang tên `UC-03.x/ACk` xanh. Cài xong đường dẫn nào thì xoá dòng đó khỏi mục API trong README.
Thực tế: (điền khi PH-01 gộp).

### Điều kiện xem lại

Nếu tìm kiếm (UC-03.2) chuyển sang Meilisearch và cần hình dạng kết quả riêng, như điểm liên quan hay đoạn tô sáng.

---

## 2026-09-25 · Hồ sơ phản biện ADR-007 và ADR-008

**Loại:** phản biện, bổ sung · **Phạm vi:** [ADR-007](#adr-007), [ADR-008](#adr-008) · **Công cụ AI:** Claude Code (Opus 5.5)

### ADR-007 — mô hình danh mục

| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Bảo, 24/09: mã hiện có chỉ là bản demo; sửa ERD và use case cho chuẩn rồi viết lại mã; tận dụng ý hay trong PR #9 của Duy | Mô hình quyết bằng ERD, không bằng mã cũ |
| AI gợi ý lần đầu | Hai tầng, cỡ và màu là **cột chữ** trên biến thể (bản nháp 24/09, không đẩy lên GitHub) | Bỏ |
| AI sai | H-13: bản nháp đó bỏ sót ba chỗ: nút cỡ sắp theo chữ ra `L, M, S, XL`; một màu gõ nhiều kiểu thành nhiều màu khi lọc; thương hiệu chữ tự do không lọc được | AI tự bắt khi dựng từ điển dữ liệu cho ERD |
| Ý của Duy (PR #9) | Ba tầng: biến thể theo màu, `SKUS` theo cỡ, bảng `COLORS`, `SIZES`, `BRANDS` | Giữ ý màu, cỡ, thương hiệu là thực thể riêng; bỏ tầng `SKUS` để đơn vị bán vẫn là biến thể |
| Ý của Tài (PR #11) | Hai tầng, `size` và `color` là chữ cho phép null, một cột `price`; ràng buộc duy nhất viết tay `NULLS NOT DISTINCT` | Làm CI chặng 4 đỏ vì Prisma không mô tả được ràng buộc đó; màu, cỡ là khoá ngoại bắt buộc như ADR-007 thì dùng `@@unique` thường, hết lệch |

**Kết luận:** đề xuất phương án C của ADR-007, chờ Bảo chốt. **Bằng chứng:** [erd.md:159 @3206aa0](https://github.com/F-R-E-Y-A/fashion-shop/blob/3206aa0/docs/features/products/erd.md#L159) (`sizes.sort_order`), [uc-ph03:12 @fe21833](https://github.com/F-R-E-Y-A/fashion-shop/blob/fe21833/docs/ba/uc-ph03-kham-pha-san-pham.md#L12) (mô hình của Duy), [catalog.prisma:42 @be97e0e](https://github.com/F-R-E-Y-A/fashion-shop/blob/be97e0e/apps/api/prisma/schema/catalog.prisma#L42) (mô hình của Tài); log CI chặng 4 của PR #11: `Removed unique index on columns (product_id, size, color)`.

### ADR-008 — hình dạng API

| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo: mã hiện có chỉ là demo, viết lại cũng được | AI tách hai loại: bảng, service, trang của `products` là demo và viết lại tự do; quy ước `Page`, khuôn lỗi, trả 400 khi dữ liệu vào sai là **nền tảng** hai bạn đang chép, đổi thì phải có ADR |
| AI gợi ý | Không tạo `/api/products/search` mà dùng tham số `search` đã có của đường dẫn liệt kê | Giữ |
| AI (suy luận) | Nếu khai `/api/products/search` sau `@Get(':slug')` thì chữ `search` bị hiểu là một slug, theo thứ tự khớp đường dẫn của Express | Chưa chạy thử; lý do chính vẫn là tránh hai đường liệt kê |

**Kết luận:** đề xuất theo quy ước chung, chờ Bảo chốt. **Bằng chứng:** [list-products.query.ts:15 @58f45e9](https://github.com/F-R-E-Y-A/fashion-shop/blob/58f45e9/apps/api/src/modules/products/dto/list-products.query.ts#L15), [products.controller.ts:29 @58f45e9](https://github.com/F-R-E-Y-A/fashion-shop/blob/58f45e9/apps/api/src/modules/products/products.controller.ts#L29), [use-cases.md:103 @3206aa0](https://github.com/F-R-E-Y-A/fashion-shop/blob/3206aa0/docs/features/products/use-cases.md#L103).

---

<a id="m2-trong-pr-11"></a>
## 2026-09-25 · ADR-007 chốt theo mô hình M2, cài ngay trong PR #11 của Tài

**Loại:** thay đổi mã, dữ liệu · **Phạm vi:** `catalog.prisma`, migration `ht02_final_baseline`, seed, module `products`; hợp đồng `importProducts` · **Commit:** [f39ae11](https://github.com/F-R-E-Y-A/fashion-shop/commit/f39ae11) trên nhánh `feature/ht-02-erd` (PR #11) · **Công cụ AI:** Claude Code (Opus 5.5)

CI chặng 4 của PR #11 đỏ vì SQL viết tay tạo ràng buộc `UNIQUE NULLS NOT DISTINCT` trên `(product_id, size, color)`, còn lược đồ Prisma không khai, nên `db:drift` báo lệch. Bảo chốt **M2**: phương án C của [ADR-007](#adr-007) cộng một luật, **mọi sản phẩm có ít nhất một biến thể; sản phẩm không phân loại dùng cỡ `FREE`, màu `mac-dinh`**. Vì màu và cỡ thành khoá ngoại bắt buộc, ràng buộc duy nhất của biến thể là `@@unique` thường, Prisma mô tả được, hết lệch. Cài luôn trong PR của Tài thay vì vá tạm rồi làm lại ở PH-01.

Làm trong `f39ae11`: bảy bảng M2; đoạn Prisma của migration sinh lại bằng `prisma migrate diff` từ lược đồ sau `init`, khối viết tay của Tài giữ nguyên trừ phần danh mục (bỏ `NULLS NOT DISTINCT`, thêm bảy `CHECK`); seed có cây danh mục, bảng màu, bảng cỡ, thương hiệu, một sản phẩm dùng biến thể mặc định; module demo đọc giá từ `price_from`. Hợp đồng `importProducts` viết lại theo M2 ở [README của module](../../../apps/api/src/modules/products/README.md), trả lời năm câu Tài hỏi.

| Kiểm (lệnh) | Trước (`4cb8cda`) | Sau (`f39ae11`) |
|---|---|---|
| CI chặng 4, `npm run db:drift -w apps/api` | đỏ ở bản gốc của Tài: `Removed unique index on columns (product_id, size, color)` | `No difference detected.` |
| CI chặng 4, `test/products.http.spec.ts` | — | `Tests 9 passed (9)` |
| CI sáu chặng | — | xanh cả sáu, [run 36095557851](https://github.com/F-R-E-Y-A/fashion-shop/actions/runs/36095557851) |

Máy nào đã có dữ liệu thì chạy `npm exec -w apps/api -- prisma migrate reset`, vì cột mới `products.price_from` bắt buộc.

### Phản biện

| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo: "CI lệch là kiểm tra gì, có phải Prisma của Tài và bảng của tôi lệch nhau?" | AI: không phải lệch giữa hai người mà giữa SQL viết tay và `.prisma` trong cùng PR. Chặng 4 chạy migration vào CSDL trắng rồi so với lược đồ; ràng buộc chỉ có trong SQL thì Prisma coi là thừa |
| Người đưa phương án | Bảo đưa ba hướng: (1) khai bù `@@unique` có `map` trùng tên; (2A) cỡ, màu mặc định thay cho null; (2B) tách bảng theo ADR-007 | Chọn 2B, lấy ý của 2A |
| AI phân tích hướng 1 | Che được lệch nhưng Prisma 7 không có tham số `NULLS NOT DISTINCT` cho `@@unique`, nên lược đồ nói một đằng, CSDL làm một nẻo; màu, cỡ vẫn là chữ nên ba chỗ hỏng của ADR-007 còn nguyên | Bỏ |
| AI phân tích hướng 2A | Giá trị mặc định là ý đúng, nhưng nên là **hàng trong bảng tra cứu** (`FREE`, `mac-dinh`), không phải chuỗi rỗng trên cột chữ; giống cách Shopify tạo biến thể "Default Title" | Thành luật 5 của [erd.md](erd.md) |
| AI sai | H-15: sau khi Bảo chốt M2, AI hiểu là để M2 cho PH-01 làm sau, đẩy bản vá tạm [`4cb8cda`](https://github.com/F-R-E-Y-A/fashion-shop/commit/4cb8cda) (hướng 1) cho CI xanh | Bảo chặn: "tôi muốn làm hoàn thiện phương án theo M2 luôn, không phải làm tạm để CI xanh". `f39ae11` thay bản vá |
| AI tự bắt | Khi ghép tệp migration bằng script, chuỗi thay thế của `String.replace` chứa `$'` (lấy từ biểu thức `^#[0-9A-Fa-f]{6}$'`), JavaScript hiểu là "phần sau chỗ khớp" nên chèn lặp nội dung | Khôi phục tệp, ghép bằng `split` và `join`; kiểm mỗi ràng buộc xuất hiện đúng một lần trước khi commit |

**Kết luận:** ADR-007 **đã chốt** theo M2 (Bảo, 25/09). Dòng Trạng thái của ADR-007 do agent sửa theo lời chốt của Bảo trong phiên làm việc. Tầng dữ liệu của PH-01 xong trước hạn; service, API, giao diện vẫn theo [README](README.md).

**Bằng chứng:** màu, cỡ bắt buộc [catalog.prisma:101-102](https://github.com/F-R-E-Y-A/fashion-shop/blob/f39ae11/apps/api/prisma/schema/catalog.prisma#L101-L102) · ràng buộc thường [catalog.prisma:121](https://github.com/F-R-E-Y-A/fashion-shop/blob/f39ae11/apps/api/prisma/schema/catalog.prisma#L121) · khối `CHECK` viết tay của danh mục (bảy mới, một của Tài cho ảnh) [migration.sql:1151-1182](https://github.com/F-R-E-Y-A/fashion-shop/blob/f39ae11/apps/api/prisma/migrations/20260924184146_ht02_final_baseline/migration.sql#L1151-L1182) · biến thể mặc định trong seed [catalog.seed.ts:184-185](https://github.com/F-R-E-Y-A/fashion-shop/blob/f39ae11/apps/api/prisma/seed/catalog.seed.ts#L184-L185).

## 2026-09-26 · Đồng bộ nền dữ liệu và chia task PH-01

**Loại:** thay đổi quy trình · **Phạm vi:** nhánh `feature/ph-01-product-catalog`, kế hoạch trong [README](README.md) · **Commit:** [38eaac2](https://github.com/F-R-E-Y-A/fashion-shop/commit/38eaac2) · **Công cụ AI:** Codex

PR #11 của Tài đã mang mô hình M2 vào `develop`; PR #13 thêm collector và staging, chưa nạp vào Catalog. Bảo yêu cầu review và gộp PR #13, đồng bộ PH-01 rồi chia việc để triển khai. PR #13 được duyệt, gộp bằng merge commit [f4c1f13](https://github.com/F-R-E-Y-A/fashion-shop/commit/f4c1f13). Khi gộp `develop` vào PH-01, xung đột ở `docs/shared/data-model.md` được giải bằng bản HT-02 đã điền và lời mở đầu cập nhật theo lược đồ Prisma thật.

Chia việc thành các nhánh `task/` theo [quy ước git](../../shared/git.md): hợp đồng giỏ hàng trước vì Duy đang chờ; tiếp đó nạp Catalog, API và giao diện. ADR-008 vẫn là `đề xuất`; việc mở rộng API chờ Bảo chốt hình dạng.

## 2026-09-26 · Hợp đồng đọc biến thể cho giỏ hàng

**Loại:** thay đổi mã · **Phạm vi:** `ProductsService`, cửa `index.ts`, hợp đồng module · **Commit:** [c7811ea](https://github.com/F-R-E-Y-A/fashion-shop/commit/c7811ea) · **Công cụ AI:** Codex

Giỏ hàng của Duy cần biết cả biến thể đã ngừng bán để hiện trạng thái thay vì coi nó là ID không tồn tại. Vì vậy hàm đọc không lọc `isActive`; kết quả trả `isActive: false` khi sản phẩm hoặc biến thể ngừng bán, và chỉ trả `null` cho ID không có. Hàm nhiều ID dùng một lần `findMany`, sau đó sắp theo thứ tự đầu vào để giao diện giỏ giữ đúng thứ tự. Giá dùng `salePrice` nếu có, ảnh ưu tiên màu đang chọn rồi ảnh chung; cỡ `FREE` và màu `mac-dinh` không hiện trong nhãn.

**Bằng chứng mã:** [products.service.ts:90](https://github.com/F-R-E-Y-A/fashion-shop/blob/c7811ea/apps/api/src/modules/products/products.service.ts#L90) · [products.service.ts:108](https://github.com/F-R-E-Y-A/fashion-shop/blob/c7811ea/apps/api/src/modules/products/products.service.ts#L108) · [index.ts:9](https://github.com/F-R-E-Y-A/fashion-shop/blob/c7811ea/apps/api/src/modules/products/index.ts#L9).

## 2026-09-27 · Cài `importProducts` theo hợp đồng M2

**Loại:** thay đổi mã · **Phạm vi:** `ProductsService`, kiểu công bố, kiểm dữ liệu và test Postgres · **Commit:** [b2c8de0](https://github.com/F-R-E-Y-A/fashion-shop/commit/b2c8de0), [eb8cc61](https://github.com/F-R-E-Y-A/fashion-shop/commit/eb8cc61)

Mỗi dòng nạp chạy trong một transaction; SKU xác định sản phẩm để chạy lại mà không sinh bản trùng. Khi cập nhật, biến thể vắng mặt được tắt thay vì xoá để giỏ và đơn còn tham chiếu; ảnh đồng bộ theo thứ tự mảng. Bổ sung chặn SKU lặp trong một dòng và dùng SQL `NULL` cho `attributes` vắng mặt; ảnh mang `colorCode` không khớp biến thể thành ảnh chung.

Bằng chứng trên `eb8cc61`: `npm run check` exit 0 (API unit 17/17, web 3/3, crawler 47 pass, 1 skip); `npm run test:http` exit 0 (17/17); `git diff --cached --check` trước commit fix exit 0. Chữ ký công bố cho Tài giữ nguyên ở [README module](../../../apps/api/src/modules/products/README.md).

## 2026-09-27 · Hoàn thiện API khám phá sản phẩm

**Loại:** thay đổi mã · **Phạm vi:** seed, danh mục, danh sách, chi tiết và liên quan · **Commit:** [bee54a0](https://github.com/F-R-E-Y-A/fashion-shop/commit/bee54a0) · **Công cụ AI:** Codex

Danh sách lọc cả danh mục con, sắp xếp ổn định theo giá hoặc ngày tạo và có bộ lọc nổi bật. Chi tiết trả ảnh, màu, cỡ, giá từng biến thể; danh mục có cây và đường dẫn phân cấp. Slug đi qua DTO để trả 400 khi sai khuôn. Seed tăng lên 20 sản phẩm cho bản xem trước; ảnh sản phẩm trong seed vẫn là ảnh mẫu.

**Bằng chứng:** `npm run check` exit 0 (API unit 18/18, web 3/3, crawler 47 pass, 1 skip); `npm run test:http` exit 0 (29/29); `npm run db:drift -w apps/api` báo `No difference detected.`

## 2026-09-27 · Làm sạch dữ liệu crawl, bỏ sản phẩm seed và sửa UX trước nghiệm thu

**Loại:** thay đổi mã và dữ liệu · **Phạm vi:** normalizer, Catalog local, runtime seed, storefront · **Commit:** chưa tạo; nhánh `task/catalog-data-ux` đang có thay đổi chưa commit.

Chuẩn hóa mô tả từ HTML sang text bằng parse5; khi mô tả chính quá ngắn, chọn mô tả nguồn hợp lệ dài ít nhất 80 ký tự thay vì tự viết nội dung ([normalizer](../../../tools/crawler/src/normalization/normalize-product.ts#L49), [parser](../../../tools/crawler/src/normalization/html-description.ts#L1)). Ảnh được lọc theo màu nguồn; trên sản phẩm có ảnh từ host `cdn.nhanh.vn`, cả trang local lẫn trang sản phẩm YODY gốc trả `ERR_NAME_NOT_RESOLVED` qua kiểm tra Network. Lệnh refresh local bỏ 4 URL không truy cập được, giữ nguyên raw/candidate và đặt product không còn ảnh hợp lệ thành inactive ([refresh script](../../../apps/api/scripts/refresh-approved-catalog.ts#L19), [ProductsService](../../../apps/api/src/modules/products/products.service.ts#L185)). Vì vậy sản phẩm source ID 14382 không có ảnh dùng được và API detail trả 404; không thay bằng ảnh của sản phẩm khác.

Sản phẩm giả được chuyển sang test fixtures, runtime seed chỉ upsert danh mục và bảng tra cứu ([catalog seed](../../../apps/api/prisma/seed/catalog.seed.ts#L51)). Script cleanup đã sao lưu, quét khóa ngoại và xóa 20 product, 97 variant, 54 ảnh seed; không phát hiện tham chiếu ngoài và không xóa taxonomy. Sau đó đã chạy lại seed runtime; số sản phẩm seed vẫn bằng 0. Dữ liệu local sau refresh: 90 product crawl đã import, 339 variant, 1.199 ảnh, 87 product active; staging có 90 candidate APPROVED/IMPORTED. Lệnh API list trả total=87. Phép đo trực tiếp PostgreSQL dùng node pg COUNT trên products, product_variants, product_images, SKU SEED-*, products.is_active và staging candidate status; kết quả `{"products":90,"variants":339,"images":1199,"seedproducts":0,"activeproducts":87,"importedcandidates":90}`. `npm run db:seed -w apps/api` chạy lại vẫn cho `{"products":90,"variants":339,"images":1199,"seedproducts":0,"activeproducts":87}`.

Backup trước khi xóa seed: `../work/backups/ph01-seed-products-2026-09-27T09-58-11.171Z.json`, SHA-256 `730B146A277B9005C6D3E52FDD55E49F5652C0D9325612D4605E6295038415C2`. Backup Catalog trước refresh cuối: `../work/backups/ph01-approved-catalog-2026-09-27T10-16-38.936Z.json`, SHA-256 `46ED88581BB685925B6E25753EAC03B6A937CE422A1B6D173562DE116D2DF365`. Backup đầu trước lần refresh đầu cũng còn nguyên: SHA-256 `04C467CFBDDBAF13E3FFBD5F1970387EAD4B5DF051CFB25770B7CCB04D3F49CE`. Các file nằm ngoài repository trong `../work/backups/`.

Web chuyển lên đầu khi điều hướng mới và phục hồi vị trí khi Back; gallery có toàn bộ ảnh, nút trái/phải và phím mũi tên; lựa chọn màu chỉ hiện nếu có ảnh chung hoặc ảnh khớp màu. Header dùng grid ba vùng; hero đặt ảnh bằng object-fit contain để giữ gương mặt trong khung ([scroll manager](../../../apps/web/src/app/ScrollManager.tsx#L4), [gallery](../../../apps/web/src/features/products/pages/ProductDetailPage.tsx#L99), [header](../../../apps/web/src/app/StoreLayout.module.css#L10), hero (`HeroSection.tsx`, đã thay bằng `home/HeroSearch.tsx` ở ADR-020)). Preview đã kiểm bằng mắt tại trang chủ, danh mục Áo và chi tiết Bambo; Bảo chưa duyệt cuối cùng.

**Kiểm chứng:** `npm run check` exit 0; 5 dòng cuối: `ℹ fail 0` / `ℹ cancelled 0` / `ℹ skipped 1` / `ℹ todo 0` / `ℹ duration_ms 584.7232`. `npm run test:http` exit 0, 57/57; 5 dòng cuối: `(Use node --trace-deprecation ...)` / `Test Files 4 passed (4)` / `Tests 57 passed (57)` / `Start at 17:27:33` / `Duration 99.39s`. `npm run db:drift -w apps/api` → `No difference detected.`; `npm run build -w apps/web` exit 0 (cảnh báo bundle JS lớn hơn 500 kB); `node tools/docs/lint.mjs docs/features/products` → 4 tệp đạt; `git diff --check` exit 0.

### Quyết định cần Bảo chốt

<a id="adr-018"></a>
## 2026-09-27 · ADR-018 — Chỉ đưa product và lựa chọn màu có ảnh dùng được lên storefront

**Loại:** quyết định · **Phạm vi:** API Catalog và product detail web · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** chưa tạo

### Hiện trạng

API không đưa product thiếu ảnh vào danh sách; service đặt product inactive khi import row không còn ảnh ([ProductsService:185](../../../apps/api/src/modules/products/products.service.ts#L185)). Web chỉ đưa color có ảnh dùng chung hoặc ảnh được gắn đúng màu vào bộ chọn ([variants.ts:26](../../../apps/web/src/features/products/lib/variants.ts#L26)). Sau refresh, product source ID 14382 có 0 ảnh dùng được; API detail cho slug áo sơ mi Kẻ Tăm trả 404. Host ảnh gốc `cdn.nhanh.vn` không phân giải DNS cả ở local storefront lẫn trang nguồn YODY.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Ẩn product không ảnh dùng được và không cho chọn màu thiếu ảnh khớp/chung | Không còn panel ảnh rỗng hoặc ảnh sai màu | 3 product và một số lựa chọn màu tạm không hiện | Có; sửa nguồn ảnh rồi refresh lại từ candidate |
| B. Giữ toàn bộ product/màu, thay ảnh thiếu bằng placeholder | Giữ số lượng danh mục | Người mua không xem được ảnh gốc; placeholder không giải quyết nguồn ảnh | Có |
| Không đổi | Không phát sinh công việc | Lỗi ảnh trống và lựa chọn sai tiếp tục xuất hiện | Có |

**Chọn A để thử nghiệm trên local** theo yêu cầu chỉ trưng bày dữ liệu thật và tránh trình bày ảnh/màu sai. Đây là đề xuất để Bảo chốt; nếu `cdn.nhanh.vn` hoạt động lại, bỏ host khỏi danh sách lọc rồi refresh và kiểm lại sản phẩm source ID 14382.

### Kết quả mong đợi → thực tế

Mong đợi: product không ảnh dùng được không xuất hiện; lựa chọn màu khớp ảnh; runtime seed không tạo lại sản phẩm giả. Thực tế ngày 27/09: API list total 87, product seed 0, product active 87 trên 90 product đã import; Bambo detail có ảnh và 3 lựa chọn màu có thumbnail; API detail Kẻ Tăm trả 404. Chờ Bảo duyệt thiết kế trước PR.

### Điều kiện xem lại

Mở lại khi YODY/CDN cung cấp URL ảnh khác, DNS `cdn.nhanh.vn` khôi phục, hoặc Bảo muốn giữ product không ảnh với trạng thái placeholder riêng.

## 2026-09-27 · Đồng bộ ảnh ba danh mục với hero và làm lại bộ sắp xếp

**Loại:** thay đổi giao diện · **Phạm vi:** home category tiles, category sort · **Commit:** chưa tạo; nhánh `task/catalog-data-ux`.

Bảo chỉ rõ ảnh tham chiếu: Áo là chân dung người mẫu đã duyệt ở hero, Quần là phần quần của cùng bộ trang phục, Phụ kiện là túi xách trong bối cảnh cùng chiến dịch. Ba ảnh được sinh riêng từ hero và ảnh bố cục tham chiếu, lưu PNG gốc ở `../work/assets/home/`, xuất WebP `category-{ao,quan,phu-kien}.webp` vào `apps/web/public/images/home/`. Ảnh sản phẩm trong lưới vẫn lấy từ dữ liệu crawl; chỉ ba ảnh điều hướng danh mục dùng chiến dịch tĩnh. `CategoryTiles` không còn gọi API sản phẩm để chọn ảnh đầu tiên (`CategoryTiles.tsx` (đã thay bằng `home/CategoryBento.tsx` ở ADR-020)).

Bộ sắp xếp giữ `select` để dùng bàn phím và giữ URL query đang có; thêm nhãn hiển thị, khung, mũi tên và trạng thái hover/focus theo màu trang ([SortSelect.tsx](../../../apps/web/src/features/products/components/SortSelect.tsx), `Catalog.module.css` (đã tách theo từng thành phần và xoá ở ADR-020)). Preview tại `http://localhost:5174/` và `/danh-muc/phu-kien` đã được chụp và xem; Bảo cần duyệt giao diện cuối trước commit, PR và đóng Issue #6.

**Kiểm chứng:** WebP có kích thước 1000 × 1250 theo Pillow; kích thước byte lần lượt 52.080, 91.204, 95.646 (`python` mở và lưu WebP, output lưu trong phiên). `npm run test -w apps/web -- CategoryPage.test.tsx` exit 0, 2/2; `npm run check` exit 0 trên HEAD `0548ae9`, 5 dòng cuối `ℹ fail 0` / `ℹ cancelled 0` / `ℹ skipped 1` / `ℹ todo 0` / `ℹ duration_ms 588.0596`.

Sau khi chỉnh khoảng cách ba ô còn 6px, chạy lại `npm.cmd run check` exit 0 trên HEAD `0548ae9`; 5 dòng cuối `ℹ fail 0` / `ℹ cancelled 0` / `ℹ skipped 1` / `ℹ todo 0` / `ℹ duration_ms 561.7604`. `npm.cmd run build -w apps/web` exit 0, `✓ built in 712ms`; còn cảnh báo chunk JS >500 kB từ Vite. Đã xem thêm trang chủ ở viewport desktop sau chỉnh khoảng cách.

## 2026-09-27 · Bảo duyệt giao diện PH-01, chuẩn bị PR

**Loại:** nghiệm thu giao diện · **Phạm vi:** PH-01 · **Commit:** `44d361b`, merge vào nhánh feature tại `4f07243`.

Bảo xác nhận đã duyệt giao diện. Phần làm sạch Catalog và UX được commit trên `task/catalog-data-ux`, rồi gộp vào `feature/ph-01-product-catalog` theo quy ước nhánh. Mở PR từ nhánh feature vào `develop` để CI và người khác review trước khi merge; `Closes #6` đặt trong mô tả PR để Issue chỉ đóng sau khi gộp. Trạng thái ADR-018 vẫn là đề xuất.

## 2026-09-28 · Đính chính mã ADR khi đồng bộ `develop`

**Loại:** đính chính · **Phạm vi:** ADR của Catalog.

Trong khi PR #17 chờ review, các PR xác thực đã dùng ADR-010 đến ADR-017 trên `develop`. Mục Catalog từng ghi ADR-010 ở nhánh feature bị trùng; đổi anchor và tiêu đề thành ADR-018 theo dãy chung, giữ nguyên nội dung và trạng thái đề xuất. Đây là sửa mã tham chiếu để lint tài liệu nhận một ADR duy nhất, không phải quyết định mới.

<a id="adr-019"></a>
## 2026-09-30 · ADR-019 — Tìm kiếm hiểu tiếng Việt bằng luật và từ điển, lọc và xếp hạng trong API

**Loại:** quyết định · **Phạm vi:** `products` (API, web), bảng `products` thêm cột `audience`, `search_configurations` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** [1ff623b](https://github.com/F-R-E-Y-A/fashion-shop/commit/1ff623b), [3458884](https://github.com/F-R-E-Y-A/fashion-shop/commit/3458884), [e8805da](https://github.com/F-R-E-Y-A/fashion-shop/commit/e8805da), [ba72168](https://github.com/F-R-E-Y-A/fashion-shop/commit/ba72168), [6055b18](https://github.com/F-R-E-Y-A/fashion-shop/commit/6055b18) (nhánh local, chưa push)

### Hiện trạng

Trước đợt này ô tìm kiếm chỉ so cả câu với tên sản phẩm: `name: { contains: search, mode: 'insensitive' }` ([products.service.ts:231](../../../apps/api/src/modules/products/products.service.ts#L231)). Khách gõ thiếu dấu, thêm màu hay thêm ngân sách là không ra gì. Không có bộ lọc giá, màu, cỡ, đối tượng; đối tượng nam/nữ chỉ nằm trong chuỗi slug nguồn ở `attributes` (suy luận từ cách import, đã kiểm ở migration backfill: 22 nam, 65 nữ trên 87 sản phẩm). Catalog thật ngày 30/09: 87 sản phẩm hiển thị, 0 sản phẩm có thương hiệu.

Đo ngày 30/09 trên API local: cột "Trước" là số sản phẩm có tên chứa nguyên câu (không phân biệt hoa thường, như `ILIKE`), cột "Sau" là `total` của `GET /api/products?search=`.

| Khách gõ | Trước (`ILIKE` trên tên) | Sau | Cửa hàng hiểu thành |
|---|---|---|---|
| `ao so mi` | 0 | 23 | Áo sơ mi |
| `polo nữ trắng dưới 100k` | 0 | 8 | Dưới 100.000 ₫ · Kiểu polo · Nữ · Màu trắng |
| `áo mát` | 0 | 55 | Áo · Dịp: ngày hè |
| `đồ đi biển mát mẻ` | 0 | 63 | Dịp: ngày hè |
| `sơ mi trắng đi làm` | 0 | 10 | Áo sơ mi · Màu trắng · Dịp: công sở |
| `quần tây nữ ống rộng` | 1 | 2 | Quần tây · Nữ · “ống rộng” |
| `somi nữ` | 0 | 16 | Áo sơ mi · Nữ |

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Luật và từ điển tiếng Việt, lọc và xếp hạng trong API (chọn)** | Hiểu có dấu và không dấu, giải thích được mỗi ý ("Đã hiểu"), chạy trong tiến trình, không thêm hạ tầng; kiểm thử được bằng bộ 47 câu mẫu | Từ điển phải nuôi; câu ngoài từ điển chỉ tìm theo chữ; lọc trong bộ nhớ không mở rộng vô hạn | Có; giữ nguyên hợp đồng API, thay bên trong |
| B. `pg_trgm`/`tsvector`, hoặc vector `pgvector` | Xếp hạng theo độ giống, chịu lỗi gõ tốt hơn, đẩy lọc xuống SQL | Cần extension, tạo chỉ mục và đồng bộ; embedding cần mô hình; khó giải thích vì sao ra kết quả | Có, nhưng thêm hạ tầng |
| C. Nhờ mô hình ngôn ngữ đọc ý định | Hiểu câu tự do | Chi phí và độ trễ mỗi lần gõ, kết quả không lặp lại được, cần khoá API và kiểm soát dữ liệu gửi đi | Có |
| Không đổi | Không tốn công | Bảng trên: hầu hết câu tự nhiên ra trang trống | Có |

Sáu tiêu chí (kết luận là **suy luận**, chỉ số đo nằm ở hai mục trên):

| Tiêu chí | A | B | C |
|---|---|---|---|
| Hiểu câu tiếng Việt không dấu | ✅ có luật riêng | ❌ trigram chỉ gần đúng chữ | ✅ |
| Giải thích được kết quả | ✅ từng ý là một chip, bỏ được | ❌ | ❌ |
| Độ trễ mỗi lần gõ | ✅ trong tiến trình, p95 80–90 ms | ✅ | ❌ |
| Thêm hạ tầng hoặc chi phí | ✅ không | ❌ extension, chỉ mục | ❌ khoá API, phí theo lượt |
| Kiểm thử lặp lại được | ✅ bộ 47 câu | ✅ | ❌ |
| Mở rộng quá vài nghìn sản phẩm | ❌ | ✅ | ✅ |

**Chọn A** vì Catalog hiện 87 sản phẩm và khách cần một ô tìm kiếm hiểu được câu như nhắn tin, nhìn thấy nó hiểu gì và sửa được. Trade-off chấp nhận: lọc và xếp hạng chạy trong bộ nhớ của API trên toàn bộ sản phẩm hiển thị; khi Catalog lớn lên phải chuyển sang B.

### Hành vi

1. **Đọc câu theo năm bước**: giá ("dưới 100k", "từ 200 đến 500 nghìn") → cỡ ("size M", "cỡ 32" chỉ là cỡ khi không có đơn vị tiền) → cụm trong từ điển (danh mục, đối tượng, họ màu, kiểu dáng, dịp mặc), cụm dài trước → từ bỏ qua ("cho", "đi") → chữ còn lại là từ khoá tự do. Mỗi ý lưu vị trí các từ đã sinh ra nó để giao diện bỏ đúng ý đó khỏi câu.
2. **Có dấu so bản có dấu**: gõ "mát" không khớp "mắt chim". Cụm một từ dễ nhầm khi bỏ dấu ("đỏ", "tím", "mát") đánh dấu `accentOnly`: chỉ nhận khi khách gõ có dấu. Gõ không dấu thì so bản không dấu.
3. **Xếp hạng**: khớp đầu từ trong tên (3 điểm), trong văn bản gồm tên, danh mục, màu và mô tả đã bỏ HTML (1 điểm), gõ sai một hai chữ (0,6). Các nhóm ý là VÀ, các từ trong một nhóm là HOẶC.
4. **Nới truy vấn** khi không có kết quả: bỏ từ khoá tự do → bỏ dịp mặc và kiểu dáng → bỏ màu → bỏ cỡ → bỏ khoảng giá, dừng ở bước đầu tiên có kết quả và ghi tên các bước vào `relaxed`. Khi không còn ràng buộc nào mà vẫn rỗng thì trả rỗng, không trả cả Catalog ([catalog-engine.ts:291-361](../../../apps/api/src/modules/products/search/catalog-engine.ts#L291)).
5. **Tham số tường minh thắng ý trong câu** (`audience`, `minPrice`, `maxPrice`, `sort`). Số đếm mỗi nhóm bộ lọc tính trên các sản phẩm qua mọi bộ lọc trừ chính nhóm đó.

### Hợp đồng

- `GET /api/products` thêm `categories`, `audience`, `colors`, `sizes`, `minPrice`, `maxPrice`, `facets`, `sort=relevance`, `log`. Có `search` hay bất kỳ tham số nào ở trên thì controller chuyển sang `CatalogSearchService` ([products.controller.ts:38](../../../apps/api/src/modules/products/products.controller.ts#L38)); không thì giữ đường liệt kê cũ.
- Phản hồi có thêm `hoverImageUrl`, `colorSwatches`, `colorCount` trên mỗi sản phẩm; khi có `search` thêm `interpretation` (chip kèm `tokens`) và `relaxed`; khi `facets=true` thêm `facets` dạng mảng.
- `GET /api/search/suggest?q=` trả tối đa 5 sản phẩm, 3 danh mục, 4 câu gợi ý; giới hạn 60 lần mỗi phút mỗi IP, khoá Redis chỉ chứa HMAC của IP. **Khi Redis lỗi thì cho qua**: đây là API chỉ đọc, chặn cả ô tìm kiếm vì sự cố hạ tầng gây hại hơn mở cửa ([suggest-rate-limit.service.ts](../../../apps/api/src/modules/products/search/suggest-rate-limit.service.ts)). Khác cửa xác thực của Auth, nơi mở cửa có thể bị lạm dụng để gửi thư.
- Từ điển mở rộng đọc từ `search_configurations` khoá `synonyms.v1`, nhớ tạm 60 giây; sai hình dạng hay DB lỗi thì dùng từ điển trong mã và chỉ cảnh báo một lần ([search-dictionary.service.ts](../../../apps/api/src/modules/products/search/search-dictionary.service.ts)).
- `log=false` để các thẻ cố định trên trang chủ không ghi vào `search_query_logs`.

### Lệch so với đặc tả

- UC-03.3/BR2 ghi lọc màu theo `colors.code`; thực tế lọc theo **họ màu** (15 họ). Dữ liệu nguồn có hàng chục tên màu khác nhau, lọc theo mã sẽ cho hàng chục ô màu na ná nhau.
- UC-03.3/AC3 ghi cỡ "còn hàng theo hàm đọc tồn kho của Duy"; **chưa xét tồn kho**, lọc theo biến thể đang bán. Ghi ở [TECH_DEBT ND-14](../../TECH_DEBT.md).
- Thêm `sort=relevance`; đặc tả chỉ có ba kiểu sắp xếp.
- Thương hiệu chưa có nhóm lọc vì 0 sản phẩm có `brand_id`.

### Kết quả mong đợi → thực tế

Mong đợi: bảng "Trước / Sau" ở trên đúng trên dữ liệu thật; bộ 47 câu mẫu xanh; p95 của `GET /api/products?search=&facets=true` dưới 150 ms; các bài kiểm thử HTTP xanh.

Thực tế ngày 30/09: cột "Sau" đo trên API local như bảng; `node work/ph01-search/check.mjs` → `49/49 phép kiểm đúng, 87 sản phẩm`; `npm run test -w apps/api` → `Tests 221 passed (221)`; `npm run test:http` → `Test Files 7 passed (7)`, `Tests 209 passed (209)`, exit 0; `node work/ph01-search/bench-api.mjs http://localhost:3001 200` hai lần → `p50 54,3 ms · p95 90,3 ms` và `p50 53,4 ms · p95 80,0 ms`, đo khi bộ kiểm thử HTTP đang chạy song song nên là số cận trên. Khớp.

### Điều kiện xem lại

Chuyển sang B (kèm ADR mới) khi trên 15% câu tìm trong hai tuần không có kết quả theo `search_query_logs`, hoặc Catalog vượt vài nghìn sản phẩm (khi đó cũng đẩy lọc xuống SQL). Xem lại `accentOnly` khi thêm nhóm hàng mới có từ dễ nhầm dấu.

<a id="adr-020"></a>
## 2026-09-30 · ADR-020 — Token giao diện bản 1 và mỗi thành phần một tệp CSS

**Loại:** quyết định · **Phạm vi:** `apps/web` (`styles.css`, `ui/Layout.module.css`, `features/products`) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** [8d88342](https://github.com/F-R-E-Y-A/fashion-shop/commit/8d88342), [95449d3](https://github.com/F-R-E-Y-A/fashion-shop/commit/95449d3) (nhánh local, chưa push)

### Hiện trạng

Trước đợt này `Catalog.module.css` có 347 dòng và 50 lớp, dùng chung cho 13 tệp, trái tinh thần [ADR-009](../../LOG.md#adr-009) (kiểu riêng của feature nằm trong CSS Modules, mỗi thành phần một tệp; `wc -l` đo ngày 30/09). Khung `container` và `section` gõ tay `1200px` và `clamp(16px, 4vw, 56px)` ở nhiều nơi; hiện còn ở [StoreLayout.module.css:11](../../../apps/web/src/app/StoreLayout.module.css#L11), [StoreLayout.module.css:83](../../../apps/web/src/app/StoreLayout.module.css#L83), [ProductDetailPage.module.css:2](../../../apps/web/src/features/products/pages/ProductDetailPage.module.css#L2). Màu và chữ đã có biến trong [styles.css](../../../apps/web/src/styles.css) nhưng chưa có thang chữ, khoảng cách khung, hay đường cong chuyển động.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ số gõ tay trong từng CSS | Không đổi gì | Đổi khung phải sửa từng nơi, dễ lệch | Có |
| **B. Thêm biến vào `:root` và `ui/Layout.module.css` (chọn)** | Một nguồn cho khung, thang chữ, chuyển động; thành phần mới dùng chung `container`, `section`, `eyebrow` | Thêm 13 biến mới cần nhớ | Có |
| C. Thêm thư viện token hay Tailwind | Nhiều tiện ích | Thêm thư viện, đổi cách viết CSS của cả nhóm | Khó |

**Chọn B.** Thêm vào [styles.css:16-29](../../../apps/web/src/styles.css#L16): `--amber-glow`, `--stone`, `--on-dark-muted`, `--ink-2`, thang chữ `--s-1` đến `--s5`, `--gutter`, `--container`, `--ease`. `ui/Layout.module.css` xuất qua `@/ui` với `container`, `section`, `eyebrow`, `plainButton` (`styles.css` tô mọi `<button>` màu accent nên nút phụ phải reset). Mỗi thành phần cũ phải sửa được chuyển kiểu sang `<Tên>.module.css` riêng; thành phần bị thay thì xoá cùng lớp của nó. Trade-off chấp nhận: hai tệp của người khác (`StoreLayout`, `ProductDetailPage`) còn số gõ tay, đổi khi tái cấu trúc thư mục ngày 01/10.

### Kết quả mong đợi → thực tế

Mong đợi: `Catalog.module.css` nhỏ dưới 150 dòng, không lớp nào không có người dùng; không tệp `.tsx` mới trong `components/`; trang chủ đo Lighthouse trên máy: Accessibility ≥ 95, CLS < 0,1.

Thực tế ngày 30/09: `Catalog.module.css` **xoá hẳn** (0 dòng), thay bằng bảy tệp CSS mỗi thành phần một tệp, tổng 259 dòng (`wc -l apps/web/src/features/products/components/*.css`); `components/` không có tệp `.tsx` mới; Lighthouse di động trên bản build: Accessibility 100, Best Practices 96, SEO 92 (đã thêm `robots.txt`); vết trace trên máy: LCP 871 ms, CLS 0,04, không giả lập mạng. Điểm Performance của Lighthouse **chưa đo** vì công cụ chỉ trả ba nhóm còn lại. Khớp.

### Điều kiện xem lại

Khi nhóm chốt tên và nhận diện thương hiệu (đổi màu, chữ), hoặc khi cần chế độ tối.

## 2026-10-04 · Đối chiếu trạng thái tích hợp cho báo cáo tuần 3

PR #28 đã gộp ngày 03/10 vào `develop@ee46445`; Issue #23 đã đóng. `gh pr list --state all --json number,state,mergedAt,mergeCommit` và `gh issue view 23 --json state,closedAt` xác nhận ngày 04/10. Mục ADR-019/020 ngày 30/09 ghi “local, chưa push” là mốc lịch sử, không phải trạng thái hôm nay; không đổi dòng Trạng thái ADR.

`npm.cmd run check` tại `33f323c` ngày 04/10 exit 0: API 259 pass, web 136 pass, crawler 50 pass/1 skip; năm dòng stdout cuối: `ℹ fail 0` / `ℹ cancelled 0` / `ℹ skipped 1` / `ℹ todo 0` / `ℹ duration_ms 592.0993`. CI PR #28 tại `1809122` thành công sáu gate, HTTP 281 pass; lệnh và output ở kho hồ sơ `minh-chung/2026-W40-doi-chieu.md` (chưa push ở thời điểm viết).

PR #31 (`33f323c`) sửa header/hero/chữ có CI SUCCESS, còn OPEN. Bộ FREYA mới là gói bàn giao trong workspace, `apps/web/src/core/brand.ts:2` còn THỜI TRANG. README được sửa theo trạng thái này; không coi asset bàn giao là đã tích hợp.

### Bổ sung cuối phiên 04/10 — working tree nhận diện thay đổi

Sau mốc check baseline, đọc lại `core/brand.ts:2`, `:5` thấy F.R.E.Y.A. và slogan mới; `StoreLayout.tsx:18`, `:108` đã tham chiếu PNG trong resource. HEAD vẫn `33f323c`, các thay đổi web này chưa commit. Câu THỜI TRANG ở mục trên là trạng thái lúc đọc đầu phiên; không dùng kết quả check trước đó để xác nhận bản tích hợp nhận diện mới. Phiên tổng hợp chỉ cập nhật báo cáo, không sửa hoặc revert source web phát sinh.

## 2026-10-11 · The san pham dung anh cua ho mau dang loc

Khach loc `colors=xanh-duong` nhung the hien anh mac dinh cua san pham (vi du Ao Polo Nu Pima: anh sort 0-4 la Hong, anh Xanh duong bat dau sort 5) nen thay "loc xanh duong ma ra ao vang, ao hong". Thuat toan loc dung san: moi ket qua deu co bien the thuoc ho mau do (kiem tra DB 11/10). Nguyen nhan la `storefront.ts` luon lay `images[0]`/`images[1]`, khong biet bo loc dang chon mau nao.

Sua: `storefrontProductInclude.images` kem ten mau va nho lay 12 anh; `toProductResponse` nhan `preferFamily` — khi bo loc chon dung MOT ho mau (ca mau do query understanding chi ra qua `interpretation.colorFamilies`), anh chinh va anh re chuot lay tu anh cua ho mau do, khong co thi ve anh mac dinh. `preferredFamilyOf` chi nhan dung mot gia tri hop le, hai ho tro len khong doan thay nguoi dung. Chi ap dung tren duong tim kiem/loc (catalog-search); danh sach thuong giu nhu cu.

## 2026-10-18 · PH-11 dùng hợp đồng Catalog trong transaction giỏ và cập nhật qua SSE

**Loại:** thay đổi mã · **Phạm vi:** Products–Cart–Inventory · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

Hai hàm public đọc biến thể nhận thêm transaction tuỳ chọn để Cart không phải đọc bằng connection riêng sau commit; caller cũ không truyền tham số vẫn tương thích ([products.service.ts:343](../../../apps/api/src/modules/products/products.service.ts#L343)). Giá list/sale hiện tại được dùng cả ở thẻ sản phẩm và bộ máy tìm kiếm. Catalog đọc tồn qua Inventory; chưa ghép điều kiện tồn vào bộ lọc cỡ ND-14.

Trang chi tiết đã gọi Cart khi chọn được biến thể. SSE chỉ gửi revision để frontend tải lại các query đang mở; background refetch kết quả tìm kiếm không ghi thêm lượt tìm của khách. Phương án và trade-off ở [ADR-031](../../LOG.md#adr-031). Không tích hợp PR #41 hoặc giả lập tồn kho trên database cửa hàng.


<a id="adr-044"></a>
## ADR-044 · API catalog quản trị chỉ đọc độc lập điều kiện storefront

**Trạng thái:** đề xuất · **Ngày:** 2026-11-03 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Issue #63 cần xem sản phẩm/biến thể/danh mục ẩn. API công khai lọc theo điều kiện hiển thị;
nới cùng API sẽ làm lộ dữ liệu ẩn. Actor MVP là ADMIN hiện có, không thêm STAFF từ bản nháp use case.

**Phương án:** controller/service/DTO admin riêng trong module products, RequireRoles ở class,
import AuthModule qua public index. Select allowlist, Decimal thành chuỗi; query tên HOẶC SKU dùng
relation some để không trùng product. Escape LIKE wildcard và count/rows trong snapshot RepeatableRead.
Giới hạn page 100000 để chặn skip quá lớn; pageSize tối đa 60 theo chuẩn.

**Đánh đổi:** thêm hai DTO đọc và một luồng truy vấn riêng phải duy trì, nhưng public catalog/import
không đổi hợp đồng. Không lấy stock/KPI hoặc ghi log tìm kiếm storefront; không thêm migration/index
khi chưa có số đo. Frontend dùng session cache/403 chung, không tạo cơ chế phiên riêng.

**Thực tế:** mã và test ở nhánh `feature/ph-03-admin-catalog`, tích hợp develop `63d9798` sau PR #60;
trạng thái review và kiểm chứng theo [Issue #63](https://github.com/F-R-E-Y-A/fashion-shop/issues/63).
Menu Sản phẩm dùng AdminNavigation, breadcrumb nhận cả danh sách/chi tiết; giữ test shell và bổ sung
kiểm tra route catalog. Người khác review và CI xanh trước khi coi hoàn thành; không tự chốt ADR.

<a id="adr-048"></a>
## 2026-11-06 · ADR-048 — Tìm kiếm lai: luật và từ điển giữ lọc, mô hình embedding đa ngôn ngữ chạy trong API gộp hạng

**Loại:** quyết định · **Phạm vi:** PH-01, `apps/api/src/modules/products/search`; cấu hình triển khai · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** [`1ba02da`](https://github.com/F-R-E-Y-A/fashion-shop/commit/1ba02da), bộ đánh giá [`e6d020e`](https://github.com/F-R-E-Y-A/fashion-shop/commit/e6d020e)

### Hiện trạng
- Search chỉ hiểu câu bằng luật và từ điển ([ADR-019](#adr-019)); README ghi "chưa cài embedding hoặc LLM runtime". GVHD yêu cầu áp dụng xử lý ngôn ngữ tự nhiên; biên bản gặp GVHD gợi ý mô hình đa ngôn ngữ chạy local (`bge-m3`, `multilingual-e5`), hybrid bằng RRF và đánh giá bằng Recall@k, MRR (`tlcn-docs/tien-do/DanBaiHopGVHD.md`, mục 6.1–6.2).
- Đo thử ngày 06/11 trên 87 sản phẩm đang bán, 12 câu, transformers.js 4.3.2 bản q8. Mỗi câu gồm nhúng câu và cosine với 87 sản phẩm:
  - `multilingual-e5-small`: p95 7,5 ms, RSS thêm khoảng 500 MB, nạp 6,6 s;
  - `multilingual-e5-base`: p95 15 ms;
  - `bge-m3`: p95 63,5 ms, RSS khoảng 1,1 GB.

  Trên mẫu này hai mô hình lớn cho kết quả đầu kém hơn `e5-small` (trượt "dây nịt", "áo giữ ấm mùa đông").
- Trên cùng 12 câu, luật và mô hình đều đúng 7/12 kết quả đầu, nhưng đúng ở các câu khác nhau. Mô hình thắng ở câu theo ý định: "áo giữ ấm mùa đông" ra áo phao. Luật thắng ở ràng buộc: "polo nữ trắng dưới 100k" lọc đúng giá và màu; "váy dự tiệc" trả 0 là đúng vì cửa hàng không bán váy, còn mô hình vẫn trả quần với điểm gần bằng câu đúng. Bảng chấm do Claude Code đọc kết quả, chưa phải bộ đánh giá.
- Staging Render dùng gói `free` ([render.yaml](../../../render.yaml)), 512 MB. API đang chạy chiếm 150 MB, cộng mô hình thì vượt giới hạn (suy luận từ số đo).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ luật (ADR-019) | Không thêm gì | Câu theo ý định và từ đồng nghĩa ngoài từ điển không ra; không đáp ứng yêu cầu NLP của GVHD | — |
| **B. Lai: luật lọc và giữ cửa "0 kết quả"; `e5-small` chạy trong API gộp hạng bằng RRF; vector giữ trong bộ nhớ (chọn)** | Hiểu ý định và đồng nghĩa; giữ chip "Đã hiểu", lọc giá, màu, cỡ; không gửi dữ liệu ra ngoài, không khoá API; tắt được bằng `SEARCH_SEMANTIC=off` | Thêm khoảng 500 MB RAM và khoảng 7 s nạp khi bật; image API nặng thêm vì có ONNX Runtime; vài câu tụt nhẹ (Thực tế) | Được: đặt `off`, hoặc gỡ `search/semantic/` |
| C. Như B nhưng lưu vector trong pgvector | Đúng kế hoạch nhóm; chịu được hàng chục nghìn sản phẩm | Đổi image Postgres ở compose, CI và CSDL dev của Duy, Tài; 87 vector so trong bộ nhớ dưới 1 ms nên chưa cần | Được, tốn công |
| D. Gọi API embedding bên ngoài | Nhẹ máy, chất lượng cao | Khoá API, phí theo lượt, gửi câu khách ra ngoài, CI phải giả lập | Được |

**Chọn B** vì catalog có 87 sản phẩm, cần giữ phần giải thích được của ADR-019 và chạy được trên máy demo không cần mạng. Trade-off chấp nhận: Render Free giữ `off` ([ND-17](../../TECH_DEBT.md)); pgvector để khi catalog lớn.

### Hành vi
1. `SEARCH_SEMANTIC=off|local`, mặc định `off`; máy dev, CI và Render Free không nạp mô hình. Bộ nhúng là provider `EMBEDDER`; thư viện chỉ được nạp bằng dynamic import khi bật `local`.
2. Bật `local` thì API nhúng catalog ở nền khi khởi động. Vector gắn với băm của mô hình và văn bản, nên sản phẩm đổi tên hay mô tả thì lần nạp sau tự tính lại.
3. Cách gộp hạng chỉ chạy khi có câu hỏi, sắp theo liên quan và luật có kết quả. Gộp bằng RRF giữa hạng luật (hạng dày, bỏ thưởng "nổi bật") và hạng cosine, K = 60.
4. Ứng viên chỉ do ngữ nghĩa thêm vào phải thoả ba điều kiện: qua mọi bộ lọc cấu trúc, cosine không kém sản phẩm giống nhất quá 0,03, và tối đa 12 sản phẩm. Ứng viên nhận hạng luật ngay sau mức khớp thấp nhất. Facet đếm cả ứng viên này.
5. Mọi lỗi đều quay về chỉ luật: chưa nhúng xong, mô hình lỗi, hay quá `SEARCH_SEMANTIC_TIMEOUT_MS` (mặc định 300 ms). Phản hồi có `ranking: hybrid|rules`. Gợi ý (`/api/search/suggest`) vẫn chỉ dùng luật.

### Kết quả mong đợi → thực tế
Mong đợi: `npm run search:eval -w apps/api` trên bộ 29 câu có nhãn (`scripts/search-eval/cases.json`). Nhóm câu theo ý định có Recall@10 và MRR của cách lai không thấp hơn chỉ luật, nhóm câu luật không giảm, câu âm không thêm kết quả, độ trễ thêm dưới 20 ms (UC-03.2/AC10).
Thực tế: `npm run search:eval -w apps/api` tại [`fc27ef1`](https://github.com/F-R-E-Y-A/fashion-shop/commit/fc27ef1), cây sạch, CSDL local 87 sản phẩm. Tệp đầy đủ: `tlcn-docs/minh-chung/danh-gia-tim-kiem-2026-11-06.md`. Mỗi ô ghi chỉ luật → lai.
- Nhóm ý định (18 câu): Recall@10 0,59 → 0,68; MRR 0,61 → 0,87; nDCG@10 0,56 → 0,71. Tăng rõ ở "áo thấm mồ hôi mặc mùa hè", "quần áo đi làm công sở cho nữ", "đồ mặc ở nhà thoải mái" (Recall 0 → 0,33–0,50, MRR 0 → 1).
- Nhóm luật (7 câu): Recall@10 1,00 → 1,00; MRR 0,93 → 1,00; nDCG@10 0,96 → 1,00.
- Câu âm: "váy dự tiệc", "mũ lưỡi trai" vẫn trả 0. "giày thể thao" (42 → 43) và "túi xách nữ" (65 → 65) đã sai sẵn ở luật vì khớp "thể thao", "nữ"; lai không làm tệ hơn đáng kể.
- Tụt: "áo đi tiệc nữ điệu đà" Recall 0,29 → 0; "quần rộng rãi cho nữ" 1 → 0,89; "quần âu nữ" 1 → 0,88.
- Độ trễ `CatalogSearchService.list`, 116 lượt mỗi cách: p50 119,8 → 125,0 ms, p95 150,6 → 159,3 ms, thêm dưới 20 ms. Nạp mô hình và nhúng catalog 14,6 s.
- Đạt UC-03.2/AC10 theo trung bình nhóm; riêng ba câu trên tụt. Thiên lệch: nhãn do Claude Code gán trước khi chạy, nhưng cách xếp ứng viên ngữ nghĩa được chọn sau lượt chạy đầu trên chính bộ câu này.

### Điều kiện xem lại
- Catalog vượt vài nghìn sản phẩm, hoặc cần lọc vector trong SQL: chuyển sang pgvector.
- Staging chuyển sang Azure có từ 1 GB RAM trở lên: bật `local` ở đó.
- Bộ đánh giá có thêm câu mà cách lai làm tụt rõ: xem lại `extraMargin` hoặc trọng số RRF.

<a id="adr-049"></a>
## ADR-049 · Giữ ngừng bán thủ công qua import và kiểm phiên bản

**Trạng thái:** đề xuất · **Ngày:** 2026-11-08 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Tài chốt giữ dữ liệu và giữ quyết định ngừng bán qua mọi lần import ngày04/11,
Issue #65. Import hiện tính cờ theo ảnh; chỉ đặt isActive=false sẽ bị lần import có ảnh bật lại.

**Phương án:** thêm adminDisabled=false/statusVersion=0 trong một migration, giữ isActive cũ.
Admin PATCH gửi mục tiêu/expectedVersion; import và admin khóa cùng hàng Product rồi đọc lại hold/ảnh.
Version chỉ tăng khi hold/cờ đổi, phát hiện ABA và không tạo xung đột vì import lặp dữ liệu khác.
No-op admin không ghi updatedAt/revision vô cớ. Trigger SSE hiện có tiếp tục báo Catalog đổi.
Bật lại tính cờ theo ảnh, không tự bật category/variant/chọn giỏ hoặc sửa đơn/payment/inventory.

**Đánh đổi:** schema thêm hai cột và import cần review; đổi trạng thái phải chờ writer cùng hàng.
Không khóa toàn Catalog, không đổi chữ ký importProducts hoặc tạo event bus/polling/thư viện mới.
Checkout đã đọc trước khi ngừng bán có thể tiếp tục theo hợp đồng hiện có; lần đọc sau bị chặn.
Cache web bỏ tập danh sách cũ, chỉ tải query active, giữ actor/epoch/403 và không nhận version cũ hơn.

**Thực tế:** triển khai tại feature/ph-03-admin-product-status, đang đồng bộ develop131480e vào PR71.
Đổi số đề xuất từ045 sang049 để tránh trùng ADR045 đã gộp;048 đã dùng ở PR70. Nghiệp vụ giữ nguyên.
Chỉ migration/HTTP trên DB test riêng. Tài hoãn nâng DB phát triển; không tự áp migration vào đó.
Unit/HTTP/web và minh chứng được định danh ở kho docs; Bảo/người hiểu Cart/Checkout review trước tích hợp.

<a id="adr-052"></a>
## ADR-052 · Giữ từng trường nội dung quản trị qua import

**Trạng thái:** đề xuất · **Ngày:** 2026-11-10 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Issue77 mở sửa tên, mô tả, chất liệu và hướng dẫn bảo quản. Tài giao agent
khuyến nghị chính sách import. Ghi đè toàn bộ khi import sẽ làm mất nội dung đã biên tập;
đóng băng toàn sản phẩm lại ngăn các trường chưa sửa cập nhật từ nguồn.

**Phương án:** bảo vệ từng trường có thay đổi hiệu lực bởi admin, kể cả giá trị null.
Trường chưa được bảo vệ tiếp tục theo nguồn. contentVersion tách statusVersion; admin và
import khóa cùng hàng trước đọc/ghi. CAS chặn phiên bản cũ và ABA; no-op không tăng version
hoặc bảo vệ thêm trường. Chỉ nội dung hiệu lực đổi mới tăng version khi import.
UI giữ snapshot, ghép ba bản khi409; trường cùng thay đổi khác nhau cần chọn giá trị rõ ràng,
không chỉ nâng version rồi gửi cả draft cũ. Phần gõ thêm khi GET đang chờ phải được giữ.

**Đánh đổi:** thêm hai cột và một migration; writer cùng sản phẩm phải chờ khóa hàng.
MVP không có thao tác gỡ bảo vệ để quay về nguồn; việc đó cần Issue/use case riêng.
Không đổi slug, giá, trạng thái bán, kho hoặc snapshot đơn cũ. Một request sửa gửi đủ bốn
trường; việc gỡ vai vẫn do backend kiểm, trạng thái frontend không thay kiểm quyền.

**Thực tế:** mã/test tại task/admin-product-edit, UC-04.2/AC19–28; regression độc lập bắt
hai lỗi409/403 và lỗi draft khi GET chậm, đã bổ sung test chính thức. Migration chỉ áp DB
test riêng của Issue77; chưa rollout DB phát triển. Kế hoạch, log và giới hạn nghiệm thu
ở kho docs. Triển khai không tự đổi quyết định sang đã chốt; người hiểu Catalog/Import review.

<a id="adr-053"></a>
## ADR-053 · Quản lý ẩn hiện danh mục bằng CAS qua updatedAt và khóa hàng

**Trạng thái:** đề xuất · **Ngày:** 2026-11-10 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Issue #79 yêu cầu quản trị viên có thể xem cây/chi tiết danh mục và bật/tắt hiển thị (`isActive`). Cần cơ chế kiểm soát tương tranh lạc quan (CAS) ngăn ghi đè mà không cần thêm migration hay cột phiên bản mới vào schema hiện tại.

**Phương án:**
1. Dùng `updatedAt` với định dạng ISO 8601 mili-giây chuẩn (`expectedUpdatedAt`) làm token CAS.
2. Thực hiện khóa hàng `SELECT id, is_active, updated_at FROM categories WHERE id = $1 FOR UPDATE`.
3. Kiểm tra CAS token trước no-op: Nếu token không khớp DB, lập tức trả 409 Conflict kể cả khi mục tiêu `isActive` trùng với hiện tại.
4. Cập nhật tăng đơn điệu: `updated_at = GREATEST(NOW(), updated_at + INTERVAL '1 millisecond')` với `WHERE id = $1 AND updated_at = $2::timestamptz`. Kiểm tra affected rows = 1.
5. No-op (khi CAS hợp lệ và `isActive` không đổi): không gọi UPDATE, không tăng timestamp, không bump revision.
6. Ngữ nghĩa cha–con: Ẩn cha làm nhánh con không hiển thị hiệu lực trên Storefront (`parentHidden: true`), nhưng giữ nguyên cờ `isActive` của con trong DB.
7. Bảo vệ writer (seed): loại bỏ `isActive: true` khi update danh mục đã có trong seed; chỉ update khi metadata (`name`, `sortOrder`, `parentId`) thực sự đổi để không làm hỏng token CAS.

**Đánh đổi:** Không thêm cột mới hay migration, giảm rủi ro thay đổi schema DB; yêu cầu client gửi đúng định dạng timestamp mili-giây và xử lý 409 bằng cách tải lại trạng thái mới nhất rồi xác nhận lại.

<a id="adr-207"></a>
## ADR-207 · Tạo, sửa, đổi cha danh mục hai cấp với khóa dùng chung và idempotency client UUID

**Trạng thái:** đề xuất · **Ngày:** 2026-11-14 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Issue #120 (Đợt 1 Quản trị danh mục) mở rộng UC-04.1 để admin tạo danh mục (mặc định ẩn), sửa tên/thứ tự/danh mục cha trong cây tối đa hai cấp, đồng thời bảo vệ dữ liệu admin trước `seedCatalog` và ngăn xung đột cây hai cấp / sản phẩm trực tiếp khi chạy đồng thời với `importProducts`.

**Phương án:**
1. `POST /api/admin/categories` bắt buộc `id` (UUID v4 do client sinh), mặc định `isActive = false`, tự sinh `slug` nếu bỏ trống, và xử lý `P2002`/`23505` ngoài transaction đã thất bại.
2. `PATCH /api/admin/categories/:id` dùng `expectedUpdatedAt` CAS (kiểm trước no-op), giữ `slug` bất biến, và ghi nhận trường đã sửa vào `adminManagedFields` (`String[] @default([])`) qua 1 migration để `seedCatalog` bảo lưu.
3. Giao thức khóa dùng chung (`ReadCommitted`, `ORDER BY id ASC FOR UPDATE`) giữa Admin `POST`/`PATCH`, `importOne`, và `seedCatalog`; đọc lại sau khóa và retry toàn bộ transaction mới tối đa 3 lần khi gặp `P2034`, `40P01`, `40001` hoặc `CategoryLockSetChangedError`.
4. UI giữ `uncertainCreate` (UUID + payload) qua điều hướng; nếu `GET` đối chiếu trả `404`, giữ marker và chỉ cho phép gửi lại bằng đúng UUID cũ.

**Đánh đổi:** Thêm cột `admin_managed_fields` qua một migration và yêu cầu writer cùng danh mục chờ khóa theo thứ tự ID; chưa hỗ trợ xóa cứng danh mục ở đợt này.

---

<a id="adr-061"></a>
## ADR-061 · Quản trị biến thể sản phẩm, SKU và giá với CAS và bảo vệ import

**Trạng thái:** đề xuất · **Ngày:** 2026-11-14 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Issue #127 (Đợt 2 Quản trị sản phẩm: Biến thể & Giá) mở rộng UC-04.3 để admin thêm biến thể mới (từ màu/cỡ có sẵn), sửa giá niêm yết/giá bán, bật/ngừng bán biến thể; tính toán lại `priceFrom` tức thời; bảo vệ dữ liệu admin quản lý trước crawler `importProducts`; đồng thời bảo vệ toàn vẹn: chặn tắt biến thể cuối cùng khi sản phẩm đang mở bán, và chặn mở bán sản phẩm khi có 0 biến thể hoạt động.

**Phương án:**
1. Thêm `isCustom Boolean @default(false)` và `adminManagedFields String[] @default([])` vào `ProductVariant` qua 1 migration duy nhất (`20261114140000_ph03_admin_variant_fields`).
2. `POST /api/admin/products/:id/variants`: bắt buộc client sinh UUID v4 (`id`); bắt buộc chọn màu/cỡ có sẵn từ baseline database; SKU bất biến sau tạo, kiểm tra duy nhất toàn cục và tổ hợp `(productId, colorId, sizeId)` duy nhất; gán `isCustom: true` và `adminManagedFields: ['listPrice', 'salePrice', 'isActive']`. Hỗ trợ replay idempotent (cùng id + cùng payload = 200/201, cùng id + khác payload = 409 `IDEMPOTENCY_PAYLOAD_MISMATCH`).
3. `PATCH /api/admin/products/:id/variants/:variantId`: CAS token `expectedUpdatedAt` so sánh chính xác ISO timestamp; xử lý No-op (không bump `updatedAt` khi dữ liệu không đổi); ghi nhận trường thay đổi vào `adminManagedFields`.
4. Giao thức khóa phân cấp: khóa Product cha (`lockProductStatus`) trước khi khóa/thao tác Variant trong cả Admin API và `importProducts`, triệt tiêu hoàn toàn nguy cơ deadlock (40P01).
5. Tính lại `priceFrom` của sản phẩm cha ngay trong transaction từ `min(activeVariants.salePrice ?? listPrice)`. Khi 0 biến thể active, fallback giá nhỏ nhất của tất cả biến thể hoặc giá vừa cập nhật, giữ cột `priceFrom` NOT NULL hợp lệ.
6. Hợp đồng tồn kho với Inventory: Giữ `UNKNOWN` (`null`), không tự động tạo bản ghi `Inventory(0)`.
7. Bảo vệ hai chiều mở bán:
   - Chặn tắt biến thể cuối cùng khi sản phẩm đang bán: `422 LAST_ACTIVE_VARIANT_BLOCKED` (hướng dẫn admin ngừng bán sản phẩm trước).
   - Chặn mở bán sản phẩm khi có 0 biến thể active: `422 NO_ACTIVE_VARIANTS_FOR_ACTIVE_PRODUCT`.
8. Bảo vệ Import: bảo toàn `adminManagedFields` và `isCustom`; khi cặp giá hợp nhất xung đột (`effectiveSalePrice > effectiveListPrice`), giữ nguyên cả cặp giá hiện có trong DB và ghi `logger.warn`; biến thể vắng mặt chỉ bị vô hiệu hóa nếu `isCustom: false` và `isActive` không nằm trong `adminManagedFields`.
9. Frontend: Giữ uncertain marker qua điều hướng route trong cùng phiên (`actorId`, `sessionEpoch`, `productId`, `variantId`); khóa tạo mới theo tài nguyên `new`; giải phóng marker chỉ bằng chứng thực máy chủ; guard chống late response / 403.

**Đánh đổi:** Thêm 2 cột vào `product_variants` qua 1 migration; admin chỉ được chọn màu và cỡ có sẵn, không tự tạo màu/cỡ tự do; không hỗ trợ xóa cứng biến thể (chỉ chuyển `isActive = false`).

---

<a id="adr-109"></a>
## ADR-109 · Quản trị bộ ảnh sản phẩm với ticket `product`, CAS `imagesVersion` và bảo vệ import

**Trạng thái:** đề xuất · **Ngày:** 2026-11-19 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Đợt 3 của PH-03 mở quản trị bộ ảnh sản phẩm hiện có tại `/admin/products/:id` (tải ảnh mới, sửa mô tả thay thế `alt`, đưa ảnh lên đầu làm ảnh đại diện, đổi thứ tự và gỡ ảnh). Cần đảm bảo ba quyết định nghiệp vụ:
1. Cấp phiếu tải ảnh mục đích `product` ở đường riêng có kiểm vai `ADMIN`, trong khi đường khách hàng `/api/uploads/tickets` giữ nguyên chỉ cho `review` và `return`.
2. Giới hạn 8 ảnh mỗi sản phẩm khi tải thêm ảnh mới (bộ ảnh legacy >8 ảnh vẫn sửa `alt`, sắp xếp và gỡ được); lưu nguyên tử toàn bộ thứ tự với CAS phiên bản riêng mà không đụng ràng buộc unique `(product_id, sort_order)` hay `sort_order >= 0`.
3. Từ lần chỉnh sửa thực tế đầu tiên của admin, toàn bộ thành phần và thứ tự bộ ảnh do admin quản lý qua các lần `importProducts` tiếp theo (kể cả khi nguồn không trả ảnh); gỡ ảnh khỏi catalog giữ nguyên asset từng gắn để không làm hỏng URL ảnh đã chụp trong snapshot đơn hàng cũ.

**Phương án:**
1. Thêm `imagesVersion Int @default(0)` và `imagesManagedByAdmin Boolean @default(false)` vào bảng `products` qua một migration duy nhất (`20261119140000_ph03_admin_product_media`), kèm ràng buộc `CHECK (images_version >= 0)`.
2. Bổ sung `PRODUCT_MEDIA_ROOT = 'freya/products'` trong `UploadsService` (cho phép `ticket(userId, 'product')` và `resolveMedia(userId, 'product', keys)`), nhưng giữ `UPLOAD_PURPOSES = ['review', 'return']` ở DTO khách hàng `/api/uploads/tickets`. Mở endpoint quản trị `POST /api/admin/products/upload-tickets` sau `@RequireRoles(RoleCode.ADMIN)` trong `AdminProductsController`.
3. Mở `PUT /api/admin/products/:id/images` nhận `{ items, expectedVersion }`, trong đó mỗi phần tử là ảnh hiện hữu (`{ id, alt }`) hoặc ảnh mới (`{ id, key, alt }` với `id` UUID v4 do client sinh để đối chiếu kết quả bất đồng bộ).
4. Dưới khóa dòng `lockProductStatus(tx, productId)` (`SELECT ... FOR UPDATE`):
   - Kiểm tra CAS `before.imagesVersion === input.expectedVersion` trước no-op; lệch trả `409 Conflict`.
   - Kiểm tra mọi `id` ảnh cũ thuộc sản phẩm, không trùng `id`/`key`, giới hạn 8 ảnh khi có ảnh mới (`422 IMAGE_LIMIT_EXCEEDED`), và chặn gỡ hết ảnh khi `product.isActive = true` (`422 LAST_IMAGE_OF_ACTIVE_PRODUCT`).
   - Nếu không có ảnh mới và danh sách `(id, alt)` giữ nguyên thứ tự thì trả kết quả no-op (không ghi DB, không tăng `imagesVersion`, không đổi `imagesManagedByAdmin`).
   - Khi có thay đổi: gọi `UploadsService.resolveMedia(actorId, 'product', newKeys)` trước/trong luồng, nhận phiếu `UploadsService.attach(actorId, newKeys, tx)` trong cùng transaction, xóa ảnh bị gỡ khỏi `product_images` (không gọi `UploadsService.release`), dịch tạm `sort_order` của các ảnh giữ lại bằng `+ 1000` rồi cập nhật về `0..N-1` để tránh va chạm unique `(product_id, sort_order)` và `CHECK (sort_order >= 0)`, tạo các ảnh mới với `colorId = null`, đặt `imagesManagedByAdmin = true` và tăng `imagesVersion`.
5. Trong `ProductsService.importOne`: đọc `imagesManagedByAdmin` và `imagesVersion` sau `lockProductStatus`. Khi `imagesManagedByAdmin = true`, bỏ qua ghi đè `product_images` từ nguồn và tính `hasImages` theo số ảnh thực tế đang có trong DB để quyết định `isActive`. Khi `imagesManagedByAdmin = false`, chỉ ghi `product_images` và tăng `imagesVersion` nếu bộ ảnh nguồn thực sự khác bộ ảnh hiện có trong DB.
6. Giao diện Web (`/admin/products/:id`): dùng CSS Modules, AdminKit, `ActionFeedback`; hỗ trợ nút di chuyển lên/xuống/đưa lên đầu/gỡ ảnh có nhãn bàn phím rõ ràng; vẫn thao tác được ảnh hiện có khi kho tắt; cô lập draft và marker `uncertain` theo `actorId`, `sessionEpoch`, `accessGeneration` và `productId`; đối chiếu `GET` theo danh sách `id` ổn định, thứ tự, `alt` và `imagesVersion` mà không tự động gửi lại.

**Đánh đổi:** Thêm 2 cột vào `products` qua 1 migration; giữ asset đã từng gắn vào sản phẩm trên kho trong MVP để bảo toàn tuyệt đối snapshot đơn hàng cũ (việc dọn vật lý ảnh sản phẩm đã gỡ cần hợp đồng kiểm tra tham chiếu `order_items.product_snapshot` ở đợt riêng). Phạm vi `catalog.prisma`, import và Uploads chờ Bảo review.

---

<a id="adr-110"></a>
## ADR-110 · Tạo sản phẩm từ quản trị với `isCustom`, dấu vết `createPayloadHash` và điều kiện công bố riêng

**Trạng thái:** đề xuất · **Ngày:** 2026-11-20 · **Người đề xuất:** Tài (AI hỗ trợ).

**Bối cảnh:** Đợt 4 của PH-03 mở luồng tạo sản phẩm mới hoàn chỉnh từ `/admin/products/new` (chọn danh mục lá, thương hiệu, khai báo ≥1 biến thể và 0–8 ảnh tùy chọn). Cần giải quyết bốn vấn đề trước khi cài đặt:
1. Sau timeout/gửi lại cùng client UUID `id`, dữ liệu sản phẩm có thể đã bị chỉnh sửa hoặc phiếu ảnh đã được gắn; đồng thời hai request cùng UUID có thể chạy song song.
2. Bước gắn ảnh ban đầu phải giữ đúng giới hạn 1 giờ của mục đích `product` trong Đợt 3, không dùng giới hạn mặc định khác.
3. Storefront công khai lọc sản phẩm theo cả trạng thái danh mục lá và danh mục cha; sản phẩm mới tạo tay cần tránh trạng thái API báo mở bán thành công nhưng khách không thấy vì chưa có ảnh hoặc danh mục đang ẩn, đồng thời không làm thay đổi hành vi hiện có của sản phẩm import (`AC14`).
4. Client cần phân biệt được `GET /api/admin/products/:id` trả `200` do đúng yêu cầu tạo ban đầu đã thành công hay do UUID vô tình khớp bản ghi khác.

**Phương án:**
1. Bổ sung `isCustom Boolean @default(false)` và `createPayloadHash String? @db.Char(64)` trên `products` qua một migration duy nhất (`20261120010000_ph03_admin_product_create`), trả `isCustom` và `createPayloadHash` trong `AdminProductDetail`.
2. Trong `POST /api/admin/products`, lấy khóa transaction `pg_advisory_xact_lock` trên `product-create:<id>` và khóa cấu trúc danh mục dùng chung với luồng danh mục; kiểm tra `products.findUnique({ where: { id } })` **trước** khi gọi `UploadsService.resolveMedia`: khớp `createPayloadHash` (SHA-256 JSON chuẩn hóa) → trả lại bản ghi hiện tại; khác hash → `409 IDEMPOTENCY_PAYLOAD_MISMATCH`.
3. Gọi `UploadsService.attach(actorId, imageKeys, tx, { purpose: 'product' })` để áp đúng hạn ticket 1 giờ khi gắn ảnh ban đầu; rollback toàn bộ nếu bất kỳ ảnh nào sai chủ/sai mục đích/hết hạn.
4. Giữ `isActive = false`, `adminDisabled = true` khi tạo mới và tính `priceFrom` từ biến thể đang hoạt động trong transaction. Chỉ sản phẩm tạo tay (`isCustom = true`) khi chuyển sang công bố (`adminDisabled: false`) mới khóa `Category` trước `Product` và kiểm thêm ảnh (`422 NO_IMAGES_FOR_ACTIVE_PRODUCT`) cùng trạng thái bật của danh mục lá & danh mục cha (`422 CATEGORY_HIDDEN_FOR_ACTIVE_PRODUCT`).
5. Trong `ProductsService.importOne`, bỏ qua/báo xung đột khi gặp SKU của sản phẩm `isCustom = true`; không ghi bất kỳ dòng nào vào bảng `inventory` (duy trì trạng thái `UNKNOWN` qua `InventoryService`).
6. Trên Web, `uncertainCreate` đối chiếu `GET /api/admin/products/:id` theo **cả UUID và `createPayloadHash`** trước khi xác nhận tạo thành công; nếu lệch hash thì hiển thị cảnh báo xung đột UUID kèm nút cấp UUID mới thay vì điều hướng nhầm.

**Đánh đổi:** Thêm 2 cột trên `products`; `slug` giữ bất biến sau tạo ở đợt này và CRUD thương hiệu/màu/cỡ tiếp tục dùng dữ liệu seed sẵn. Phạm vi `catalog.prisma`, import, Uploads chờ Bảo review và hợp đồng tồn kho `UNKNOWN` chờ Duy xác nhận.

---

<a id="adr-121"></a>
## 2026-11-22 · ADR-121 — Sản phẩm và biến thể không xoá cứng; gỡ khỏi cửa hàng là ngừng bán, khoá ngoại `RESTRICT` là chốt chặn cuối

**Loại:** quyết định · **Phạm vi:** products (quản trị), checkout, returns, reviews, inventory · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Không có route hay đường chạy nào của ứng dụng xoá sản phẩm, biến thể: `grep -rn "@Delete(" apps/api/src/modules` chỉ ra cart, promotions, reviews, addresses; `apps/api/src` không gọi `product.delete` hay `productVariant.delete`. Ngoại lệ duy nhất là script dọn seed [cleanup-ph01-seed-products.mjs:188](../../../tools/db/cleanup-ph01-seed-products.mjs#L188), mặc định chạy thử, chỉ ghi khi có `--apply --confirm-db fashion_shop` (CSDL cục bộ).
- Gỡ khỏi cửa hàng đã có: ngừng bán đặt `adminDisabled` và tắt `isActive` ([admin-products.service.ts:962](../../../apps/api/src/modules/products/admin-products.service.ts#L962)), theo [UC-04.2/AC12, AC14](use-cases-admin-status.md).
- Đơn giữ đơn giá và bản chụp lúc mua; tiền hoàn tính từ đơn giá dòng đơn ([return-policy.ts:73](../../../apps/api/src/modules/returns/return-policy.ts#L73)), không đọc giá hiện tại.
- Khoá ngoại tới `products`/`product_variants` (đọc `pg_constraint` trên CSDL test đã migrate): `CASCADE` chỉ ở `wishlists` và `recently_viewed` ([catalog.prisma:210](../../../apps/api/prisma/schema/catalog.prisma#L210), [:224](../../../apps/api/prisma/schema/catalog.prisma#L224)); còn lại `RESTRICT`: biến thể, ảnh, đánh giá, `return_items.replacement_variant_id`, kho, `stock_movements`, giữ chỗ, giỏ, `order_items`.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Thêm API xoá cứng, chặn khi còn tham chiếu | Xoá được sản phẩm nhập nhầm chưa ai mua | Phải kiểm đủ chín bảng tham chiếu và nhớ kiểm bảng mới; mất lịch sử kho, đánh giá | Không, dữ liệu mất |
| B. Xoá mềm bằng cột `deletedAt` | Ẩn hẳn khỏi danh sách quản trị | Trạng thái thứ ba cạnh ngừng bán; mọi truy vấn phải lọc thêm | Được |
| **C. Chỉ ngừng bán, không có API xoá (chọn)** | Dùng lại AC12, AC14 đã có test; đơn, trả hàng, đánh giá, báo cáo luôn còn sản phẩm để trỏ tới | Sản phẩm nhập nhầm nằm lại trong quản trị, lọc theo trạng thái | Được, thêm API sau nếu cần |
| Không làm gì | Như C | Không có test khoá: thêm route `DELETE` hay đổi `onDelete` sang `CASCADE` không ai bắt | Được |

**Chọn C** vì đơn và trả hàng đã là bản chụp, chỉ cần sản phẩm còn tồn tại để kho, đánh giá và báo cáo trỏ tới; ngừng bán đã chặn bán mới. Trade-off chấp nhận: không dọn được sản phẩm nhập nhầm trong MVP.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Bảo, 22/11, khi xem góp ý "chặn xoá sản phẩm đã có trong đơn": chốt "chỉ ẩn như Tài hiện tại" | Chọn C |
| AI sai | Claude (Opus 5.5) từng nói chỉ `wishlists` xoá theo, và gán quyết định "chỉ ẩn" cho [ADR-044](#adr-044); `pg_constraint` cho thấy `recently_viewed` cũng `CASCADE`, ADR-044 là API đọc catalog quản trị | Claude tự bắt khi viết test AC63 |

**Kết luận:** gỡ sản phẩm là ngừng bán; CSDL chặn xoá thẳng khi đã có lịch sử.
**Bằng chứng:** `UC-04.2/AC63` ở [admin-product-status.http.spec.ts](../../../apps/api/test/admin-product-status.http.spec.ts), `UC-14.2/AC14` ở [returns.http.spec.ts](../../../apps/api/test/returns.http.spec.ts); link theo mã commit điền khi đẩy.

### Kết quả mong đợi → thực tế
Mong đợi: hai spec trên xanh ở mọi pull request chạm products hay returns; AC63 đỏ nếu có route `DELETE` sản phẩm hoặc bảng lịch sử đổi sang `CASCADE`.
Thực tế: 22/11, nhánh `task/ph-03-product-no-hard-delete` từ develop `a1ce291`, `npx vitest run --project http test/admin-product-status.http.spec.ts test/returns.http.spec.ts` → 36/36 passed.

### Điều kiện xem lại
Cần dọn sản phẩm nhập nhầm chưa từng vào đơn hay kho; hoặc thêm bảng mới tham chiếu sản phẩm (phải chọn `RESTRICT` hay `CASCADE`, AC63 sẽ báo).

## 2026-11-22 · Đơn và đánh giá bỏ link tới sản phẩm đã ngừng bán

**Loại:** thay đổi mã · **Phạm vi:** `products` (hàm đọc), `checkout` và `reviews` (API, web) · **Commit:** (điền khi gộp)

Hệ quả của [ADR-121](#adr-121): sản phẩm không bị xoá mà ngừng bán, trang chi tiết trả 404, nên link `/san-pham/<slug>` ở trang đơn, trang "Đánh giá của tôi" và hàng chờ quản trị dẫn tới trang lỗi. API gắn `productAvailable` cho dòng đơn ở các đường dẫn của khách (không ở đường dẫn quản trị) và `product.available` cho đánh giá, cùng luật `storefrontProductWhere`; web chỉ gắn link khi cờ là `true`, còn lại hiện tên trong bản chụp kèm "Đã ngừng bán". Tách khỏi `CheckoutService.view()` vì hàm đó đồng bộ và chạy trong giao dịch; mỗi phản hồi thêm một truy vấn cho cả lô. Chưa sửa link ở giỏ hàng và trang thanh toán vì hai nơi đó đọc sản phẩm sống, đã có luật riêng.

Bằng chứng: `npx vitest run --project http test/checkout-payment.http.spec.ts test/reviews.http.spec.ts test/admin-reviews.http.spec.ts` (apps/api) → 3 tệp, 57 bài qua, gồm `UC-07.3/AC9`, `UC-11.1/AC14`. Web: `npx vitest run src/features/checkout/checkout.test.tsx src/features/reviews` → 4 tệp, 63 bài qua. Tài liệu đã sửa theo: [checkout use-cases](../checkout/use-cases.md), [reviews use-cases](../reviews/use-cases.md), README module products và checkout.

<a id="adr-126"></a>
## 2026-11-22 · ADR-126 — Thư viện ảnh trang chi tiết dùng khung lớn cộng dải ảnh cong kéo được, thay hàng thumbnail

**Loại:** quyết định · **Phạm vi:** web, `apps/web/src/features/products/detail/` (mới) và `pages/ProductDetailPage.*`; không đổi API, không đổi luật chọn ảnh theo màu · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

- Ngày 21/11 Bảo bỏ mẫu "thử đồ" cho trang chủ và yêu cầu áp nó vào phần xem ảnh biến thể ở cột trái `/san-pham/:slug`.
- Gallery cũ ở nền `363148c` gồm khung ảnh và hàng thumbnail. Ở 1366×768, khung cao 553px nên hàng thumbnail rơi xuống dưới mép màn hình đầu. Số đo lấy bằng `getBoundingClientRect` trong Chrome DevTools.
- Bản thử nằm ở worktree `wt/fs-home-tryon`, nhánh `task/ph-01-home-tryon`, chưa commit. Engine `useArcGallery` ghi `transform` qua ref trong vòng `requestAnimationFrame`. Dải ảnh là đường cong tuyến tính, không khép thành vòng. Cột dưới 420px chỉ hiện hai ảnh mỗi bên (`apps/web/src/features/products/detail/useArcGallery.ts:164`).

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ hàng thumbnail, chỉ thu khung cho vừa màn hình | Ít mã, ít rủi ro | Không đạt yêu cầu của Bảo | Có |
| **B. Khung lớn cộng dải ảnh cong (chọn)** | Kéo, vuốt, lăn ngang và phím mũi tên đều đổi ảnh. Đổi màu thì về ảnh đầu, có hiệu ứng mở. Khung và dải ảnh cùng nằm trong màn hình đầu | Thêm khoảng 1.500 dòng (engine 391 dòng). jsdom không đo được chuyển động nên phải kiểm bằng trình duyệt | Có: gỡ thư mục `detail/` và khôi phục khối gallery cũ trong `ProductDetailPage` |
| Không làm gì | Không tốn công | Như A | Có |

**Chọn B** vì đây là yêu cầu trực tiếp của Bảo và đo được lợi ích bố cục: khung 553 → 468px, dải ảnh nằm trọn trong 768px chiều cao. Trade-off chấp nhận:

- Dải ảnh tuyến tính nên khi đang xem ảnh đầu thì nửa trái trống.
- Chuyển động chỉ kiểm bằng tay trên trình duyệt.

### Phản biện

| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Bảo: mẫu không hợp trang chủ, chuyển sang cột ảnh trang chi tiết và tối ưu theo không gian cột | giữ |
| AI gợi ý | Claude Opus 5.5 đề xuất dải tuyến tính thay vòng tròn của mẫu gốc: sản phẩm có 2–8 ảnh, nếu khép vòng thì ảnh cuối lật sang cạnh ảnh đầu, gây rối | giữ |
| AI gợi ý | Claude Opus 5.5 đề xuất chặn chiều cao khung ở tỉ lệ 3:4 theo bề rộng cột (`133.34cqi`). Không chặn thì ở 768×1024 cột 326px cho khung cao 724px | giữ |

**Kết luận:** bản thử chạy được trên dữ liệu thật ở bốn cỡ màn hình và `npm run check` xanh; chờ Bảo duyệt giao diện.
**Bằng chứng:** commit chưa đẩy nên chưa có link theo mã; điền khi đẩy. Chỗ chính trong mã:

- chiều cao khung ở `apps/web/src/features/products/detail/ArcGallery.module.css:30`;
- bỏ lớp ảnh cũ khi hiệu ứng xong ở `apps/web/src/features/products/detail/GalleryShot.tsx:78`;
- kéo xong không mở nhầm Lightbox ở `apps/web/src/features/products/detail/useArcGallery.ts:298`.

`npm run check` ngày 22/11 thoát mã 0: web 66 tệp và 837 test đạt, API 78 tệp và 757 test đạt.

| Chỉ số (DevTools, `getBoundingClientRect`) | Trước | Sau |
|---|---|---|
| Khung ảnh ở 1366×768 | cao 553px | cao 468px, đỉnh ở y 141 |
| Dải ảnh ở 1366×768 | dưới mép màn hình đầu | y 621–749 |
| Khung ở 768×1024 (cột 326px) | — | 326×435 (trước khi chặn 3:4 là 326×724) |
| Khung ở 360×740 (cảm ứng) | — | 328×429; ẩn ảnh thứ ba mỗi bên |

### Kết quả mong đợi → thực tế

Mong đợi: Bảo xem trên local và quyết giữ hay bỏ trước khi gộp vào `feature/ph-01-product-catalog`.

Thực tế, kiểm ngày 22/11 qua proxy chỉ đọc tới API staging:

- kéo chậm 192px đổi ảnh 01 → 03 và không mở Lightbox;
- vuốt nhanh 70px quay về 01;
- lăn dọc vẫn cuộn trang, lăn ngang đổi một ảnh;
- bấm khung mở Lightbox đúng ảnh đang xem.

Ba lỗi lộ ra khi kiểm và đã sửa:

- **Vệt sẫm ở mép dưới khung sau khi đổi màu.** Lớp ảnh cũ nằm dưới ảnh mới, và khung đặt ở toạ độ lẻ nên mép ảnh mới bị khử răng cưa, để lộ một hàng điểm ảnh của ảnh cũ. Đã sửa bằng cách bỏ lớp ảnh cũ khi hiệu ứng mở xong.
- **Thẻ ảnh nổi lên trên header dính khi cuộn.** Engine đặt `z-index` thẻ tới 100, còn header chỉ có 40. Đã sửa bằng `isolation: isolate` trên gallery.
- **Đổi màu vẫn chạy hiệu ứng quét khi người dùng chọn giảm chuyển động.** Luật `.reveal[data-move='swap']` nặng hơn `.reveal` trong khối `prefers-reduced-motion`. Đã sửa bằng `.reveal[data-move] { animation: none }`. Kiểm bằng cách ép khối đó qua CSSOM, vì DevTools MCP không giả lập được media này.

### Điều kiện xem lại

Mở lại quyết định khi gặp một trong ba trường hợp:

- Bảo không duyệt giao diện;
- có sản phẩm hơn 8 ảnh một màu (bộ ảnh legacy theo [ADR-109](#adr-109)) mà dải ảnh khó dùng;
- đo trên điện thoại thật thấy rơi khung khi kéo.

---

<a id="adr-127"></a>
## 2026-11-22 · ADR-127 — Trang chi tiết vừa một màn hình: dải ảnh dọc khép vòng cạnh khung, cột mua gọn có chọn số lượng

**Loại:** quyết định · **Phạm vi:** web, `features/products/detail/`, `pages/ProductDetailPage.*`, thêm prop `quantity` cho `features/cart/components/AddToCartButton.tsx`; không đổi API, giá, tồn kho, giỏ hàng, checkout · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

- Ngày 22/11 Bảo hỏi dải ảnh khép vòng được không, vì đang xem ảnh đầu thì nửa trái trống (trade-off đã nhận ở [ADR-126](#adr-126)). Bảo nêu thêm điều muốn đổi từ lâu: một màn hình không xem trọn được ảnh và phần mua, phải cuộn lên xuống. Đặc tả kèm theo: desktop hai cột, gallery cao vừa viewport, thumbnail dọc 56–72px, màn hình đầu thấy trọn ảnh, giá, màu, cỡ và nút mua; mobile một cột; không scroll snap, không hai vùng cuộn, không dùng `overflow: hidden` hay `transform: scale` để giấu tràn.
- Bản đang chạy trên Vercel (`fashion-shop-phi-three.vercel.app`), cùng sản phẩm `quan-tay-nu-lung-cao-baggy-thoi-trang-7a6bbd`, ở 1280×585: ảnh chính 517×689 từ y 141 tới 830, hụt 245px dưới mép; hàng thumbnail ở y 575–675, nằm ngoài màn hình đầu. Đo bằng `getBoundingClientRect` trong DevTools.
- Bản ADR-126 đặt dải ảnh ngang dưới khung và tính chiều cao khung từ `100dvh` trừ một hằng số đoán.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ dải ngang dưới khung, chỉ thu khung | Ít đổi | Dải ảnh ăn chiều cao nên khung ở 1280×585 còn khoảng 300px (suy luận) | Có |
| **B. Desktop: dải dọc 72px trái khung, khung cao bằng phần màn hình còn lại đo thật; khép vòng từ 3 ảnh; cột mua gọn (chọn)** | Ảnh, điều khiển, giá, màu, cỡ và nút mua cùng nằm trong màn hình đầu từ 1280×585; dải không trống hai đầu | Engine thêm trục dọc và vòng; jsdom không đo được bố cục nên phải kiểm trên trình duyệt | Có: bỏ khối `@media (min-width: 900px)` trong `ArcGallery.module.css` là về dải ngang |
| C. Cột mua dính (sticky) cạnh gallery cao | Kiểu nhiều shop dùng | Cột mua thấp hơn cột ảnh nên dính không có tác dụng; gần với hai vùng cuộn mà đặc tả cấm | Có |

**Chọn B** vì đáp đúng đặc tả và đo được ở bảy cỡ màn hình, gồm cỡ tương đương zoom 200%. Trade-off chấp nhận:

- Sản phẩm 3–4 ảnh chỉ hiện 1–2 thẻ mỗi bên: thẻ mờ hẳn trước đường nối ở lệch `count/2`, để không thấy thẻ nhảy từ mép này sang mép kia.
- Sản phẩm 2 ảnh vẫn tuyến tính, vì khép vòng thì một thẻ nằm ở cả hai bên.
- Bộ chọn số lượng nhớ số đã chọn. Đổi sang biến thể tồn ít thì hiện và gửi số đã hạ; đổi lại biến thể tồn nhiều thì hiện lại số cũ.
- Bảng cỡ và dòng giao hàng ngắn trong đặc tả chưa có trong mã nên chưa thêm.
- Mô tả, chất liệu, bảo quản chuyển xuống mục "Chi tiết sản phẩm" dưới vùng mua.
- Trong thành phần gallery vẫn có cắt cục bộ: `.track` dùng `overflow: clip` làm cửa sổ của dải ảnh; `.frame` và thẻ ảnh dùng `overflow: hidden` để giữ góc bo và hiệu ứng phóng nhẹ khi rê chuột; thẻ dùng `scale()` để tạo chiều sâu. Không chỗ nào dùng để giấu nội dung trang bị tràn, và trang không có tràn ngang ở cả bảy cỡ.
- Phím mũi tên trên gallery là ←/→ ở cả dải dọc; ↑/↓ để nguyên cho cuộn trang.

### Phản biện

| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Bảo: muốn khép vòng và muốn một màn hình xem trọn ảnh cùng phần mua, áp dụng dần cho các trang khác | giữ; các trang khác chờ Bảo quyết phạm vi |
| AI gợi ý | Claude Opus 5.5: đo chiều cao breadcrumb bằng `ResizeObserver` (`--crumb-h`) thay hằng số, vì tên dài làm breadcrumb xuống dòng | giữ |
| AI gợi ý | Claude Opus 5.5: dải dọc cao thì giãn bước thẻ tới 1,5 lần cạnh thẻ (`railStep`). Ở 1440×900, dải 729px trước khi giãn trống hai đầu | giữ |
| AI gợi ý | Claude Opus 5.5: không làm cột mua dính (phương án C) | giữ |
| AI gợi ý | Claude Opus 5.5: nút tăng, giảm số lượng dùng `aria-disabled` thay `disabled`, vì bấm Enter tới mức tồn thì nút `disabled` làm focus rơi về `body` | giữ |

**Kết luận:** bố cục đạt các số đo trong đặc tả trên dữ liệu thật; chờ Bảo duyệt giao diện.
**Bằng chứng:** chưa commit nên chưa có link theo mã; chỗ chính trong mã:

- vòng: `apps/web/src/features/products/detail/arc-math.ts:26` (`LOOP_MIN`), `:35` (`wrapOffset`), `:52` (`loopReach`); chọn ảnh theo đường ngắn nhất ở `useArcGallery.ts:431`;
- trục dọc nhận từ hình dạng dải ở `useArcGallery.ts:258`; bước thẻ ở `arc-math.ts:76`;
- chiều cao khung `--fit-h` ở `pages/ProductDetailPage.module.css:5`, đo breadcrumb ở `ProductDetailPage.tsx:32`, khung desktop ở `detail/ArcGallery.module.css:348`;
- số lượng ở `ProductDetailPage.tsx:125` và `:249`, gửi đi ở `cart/components/AddToCartButton.tsx:16`.

`npm run check` ngày 22/11 sau khi đặt lên `develop` (`a50358e`) thoát mã 0: lint 0 lỗi (9 cảnh báo `no-console` có sẵn ở `apps/api/scripts`), Prettier đạt, API 81 tệp và 803 test đạt, web 66 tệp và 873 test đạt.

| Chỉ số (DevTools, `getBoundingClientRect`) | Trước (bản Vercel) | Sau |
|---|---|---|
| 1280×585: ảnh chính | 517×689, đáy y 830 | 330×440, y 121–561 |
| 1280×585: ảnh nhỏ | hàng ngang y 575–675 | dải dọc x 140–212, y 121–561 |
| 1280×585: nút Thêm vào giỏ | y 535–570 | y 463–512 |
| 1280×640 · 1366×768 · 1440×900: khung | — | 371×495 · 467×623 · 547×729, đều trong màn hình |
| 390×844 · 360×740 (một cột, cảm ứng) | — | khung 358×477 · 328×429, dải ngang dưới khung |
| 683×384 (tương đương zoom 200%) | — | một cột, khung 613×223 |
| Tràn ngang (`scrollWidth` so với `clientWidth`) ở cả bảy cỡ | — | bằng nhau |

### Kết quả mong đợi → thực tế

Mong đợi: Bảo xem trên local rồi quyết giữ hay bỏ, cùng lúc với ADR-126.

Thực tế, kiểm ngày 22/11 qua proxy chỉ đọc tới API staging (`STAGING_API_URL`, [staging.md](../platform/staging.md)):

- sản phẩm 6 ảnh: bấm "tiếp" từ 01 tới 06 rồi về 01, "trước" từ 01 về 06; sản phẩm 8 ảnh: 13 lần bấm đi qua đủ 8 ảnh;
- đổi sang màu Ghi thì ảnh về 01 và URL thành `?color=yody-ghi`; chọn M thì URL thêm `size=M`, mã hàng `YODY-QAN4801-GHI-M`, hiện "Còn 6 sản phẩm";
- Lightbox: Enter trên nút phóng to thì mở, mũi tên phải sang 2/6, Esc đóng và focus về nút phóng to, gallery đứng ở 02/06;
- tên dài nhất (53 ký tự) xuống 2 dòng ở 32px; sản phẩm 1 ảnh ẩn dải và nút chuyển;
- bàn phím ở 1280×585: thứ tự Tab theo thứ tự đọc (breadcrumb, gallery, phóng to, trước, tiếp, màu, cỡ, số lượng, nút giỏ); focus gallery rồi ← từ 01 sang 06, → về 01; Enter 7 lần trên nút tăng dừng ở 6 ("Còn 6 sản phẩm") và focus ở lại nút. Ảnh `v2-focus-gallery.png`, `v2-focus-quantity.png` trong thư mục review;
- đổi sang màu không có cỡ đang chọn thì bỏ chọn cỡ, không tự nhảy cỡ: test mới trong `ProductDetailPage.test.tsx`; cho logic tự chọn cỡ đầu thì test đỏ, khôi phục thì xanh.

Chưa kiểm:

- thêm vào giỏ trên trình duyệt, vì proxy chặn POST; chỉ có test `ProductDetailPage.test.tsx` kiểm body `{ variantId: 'v1', quantity: 2 }`;
- điện thoại thật và trình đọc màn hình.

### Điều kiện xem lại

- Bảo không duyệt giao diện;
- thêm bảng cỡ hoặc dòng giao hàng làm nút mua rơi khỏi màn hình đầu ở 1280×585;
- người dùng laptop cảm ứng thấy dải dọc khó kéo.

---

<a id="adr-117"></a>
## 2026-11-21 · ADR-117 — "Đã xem gần đây" lưu ở máy chủ trong bảng `recently_viewed`, chỉ cho người đã đăng nhập

**Loại:** quyết định · **Phạm vi:** trang chi tiết sản phẩm (web), module `products` (API), bảng `recently_viewed` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bảng `recently_viewed` có từ migration nền ([migration.sql:215](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/prisma/migrations/20260924184146_ht02_final_baseline/migration.sql#L215)), khoá duy nhất `(user_id, product_id)` ở dòng 789 cùng tệp, model ở [catalog.prisma:217](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/prisma/schema/catalog.prisma#L217). Tại `363148c` không có mã nào đọc hay ghi bảng này: `git grep -n -i "recentlyViewed\|recently_viewed" 363148c -- apps/api/src apps/web/src apps/api/test | grep -v src/generated | wc -l` → `0`.
- Tài liệu trả lời khác: "lưu ở trình duyệt, không cần bảng" ([use-cases.md:239](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/docs/features/products/use-cases.md#L239), [README.md:193](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/docs/features/products/README.md#L193)). Câu trả lời đó chưa được cài (lệnh `git grep` trên cũng không thấy mã phía web).
- `GET /api/products/:slug` là đường công khai, không có guard ([products.controller.ts:59](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/src/modules/products/products.controller.ts#L59)). Web coi mọi query là còn mới trong 30 giây ([queryClient.ts:21](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/core/queryClient.ts#L21)), nên mở lại một sản phẩm trong 30 giây không gọi lại đường này.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Lưu ở trình duyệt (`localStorage`), câu trả lời cũ | Không thêm API; khách vãng lai cũng có | Không theo tài khoản qua thiết bị; máy dùng chung để lại lịch sử cho người sau; phải lưu bản chụp thẻ sản phẩm (giá và ảnh cũ, sản phẩm đã ẩn vẫn hiện) hoặc thêm một đường đọc theo danh sách slug; bảng có sẵn tiếp tục bỏ không | Có |
| **B. Lưu ở máy chủ, chỉ người đã đăng nhập; ghi bằng một lời gọi riêng (chọn)** | Dùng bảng và khoá duy nhất có sẵn, không cần migration; theo tài khoản qua thiết bị; danh sách đi qua cùng bộ lọc hiển thị và tồn kho như mọi thẻ sản phẩm | Khách vãng lai không có mục này; mỗi lần mở trang chi tiết thêm hai lời gọi có đăng nhập | Có: gỡ controller và component, không phân hệ nào khác đọc bảng |
| C. Ghi ngay trong `GET /api/products/:slug` khi có token | Không thêm lời gọi | Đường GET công khai có tác dụng phụ và phải đọc token tuỳ chọn; mở lại trong 30 giây không gọi GET nên sót lượt xem; bot và tải trước cũng thành lượt xem | Có |
| Không làm gì | Không tốn công | Bảng bỏ không; phần "đã xem gần đây" của UC-03.4 tiếp tục treo | — |

**Chọn B** vì bảng và khoá duy nhất đã có, danh sách luôn theo giá, tồn và trạng thái hiển thị hiện tại, và lượt xem chỉ được ghi khi giao diện thật sự mở trang. Trade-off chấp nhận: khách vãng lai không có mục này; chưa giới hạn tần suất ghi.

Cách cài, phần là quyết định chứ không phải hình dạng (hình dạng ở Swagger `/api/docs`):
1. Ghi bằng một câu `INSERT … ON CONFLICT (user_id, product_id) DO UPDATE` ([recently-viewed.service.ts](../../../apps/api/src/modules/products/recently-viewed.service.ts)): nhiều tab cùng mở một sản phẩm vẫn một dòng, không cần khoá hay đọc trước. Sản phẩm ẩn hoặc không có trả 404 qua `storefrontProductId`, không ghi.
2. Danh sách lọc `storefrontProductWhere()` ngay trong `where`, nên giới hạn đếm trên sản phẩm còn hiện: sản phẩm đã ẩn không chiếm chỗ.
3. Web ([RecentlyViewed.tsx](../../../apps/web/src/features/products/components/RecentlyViewed.tsx)) ghi xong mới tải danh sách, xin dư một sản phẩm để bù cho sản phẩm đang mở, hiện tối đa 4. Ghi lỗi thì bỏ qua; đang tải, lỗi hoặc rỗng thì không hiện mục. Khoá cache nằm dưới `sessionQueryKeys` nên đổi phiên thì dữ liệu bị xoá cùng dữ liệu riêng khác.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Chưa có; Bảo chưa xem đề xuất này | chờ |
| AI gợi ý | Claude Fable 5.2: đổi câu trả lời cũ sang lưu ở máy chủ; tách lời gọi ghi khỏi GET chi tiết | chờ Bảo |
| AI sai | Claude Fable 5.2: bài kiểm web bản đầu vẫn xanh 6 trên 6 khi bỏ điều kiện "ghi xong mới tải" (`enabled: true`), vì react-query dùng lại lần tải đang chạy. Chưa có mã `H-NN` | Tự bắt bằng kiểm đỏ; bài AC7 đổi sang lời gọi ghi treo, kiểm đỏ lại ra 1 trượt, 5 đạt |
| Người phản biện | Chưa có | — |

**Kết luận:** Đề xuất lưu "đã xem gần đây" ở máy chủ cho người đã đăng nhập; chờ Bảo chốt vì đổi câu trả lời đã ghi trong đặc tả.
**Bằng chứng:** [recently-viewed.http.spec.ts](../../../apps/api/test/recently-viewed.http.spec.ts) · [recently-viewed.service.spec.ts](../../../apps/api/src/modules/products/recently-viewed.service.spec.ts) · [RecentlyViewed.test.tsx](../../../apps/web/src/features/products/components/RecentlyViewed.test.tsx) · các lệnh ở mục dưới.

### Kết quả mong đợi → thực tế
Mong đợi: các bài kiểm UC-03.4/AC8–AC10 xanh và `npm run check` exit 0 trước khi mở pull request; trên staging, người đã đăng nhập mở hai sản phẩm liên tiếp thì thấy sản phẩm trước trong mục "Đã xem gần đây".
Thực tế: 2026-11-21, chưa commit, đo trên `363148c` cộng thay đổi này. `npm exec -w apps/api -- vitest run --project unit src/modules/products/recently-viewed.service.spec.ts` → `Tests 3 passed (3)`. `npm exec -w apps/api -- vitest run --project http test/recently-viewed.http.spec.ts` trên database kiểm thử riêng → `Tests 7 passed (7)`. `npm exec -w apps/web -- vitest run` trên ba tệp `RecentlyViewed.test.tsx`, `ProductDetailPage.test.tsx`, `ProductDetailPage.recently-viewed.test.tsx` → `Tests 16 passed (16)`. Kiểm đỏ: bỏ bộ lọc hiển thị và đổi sang `DO NOTHING` thì 2 trên 7 bài HTTP trượt; bỏ `<RecentlyViewed>` khỏi trang thì bài của trang trượt (1 trượt, 6 đạt trên hai tệp). `npm run check` → `check exit 0` (API `Tests 760 passed (760)`, web `Tests 826 passed (826)`). `npm exec -w apps/api -- vitest run --project http` toàn bộ trên database kiểm thử riêng → `Test Files 46 passed (46)`, `Tests 720 passed (720)`. Chưa xem trên trình duyệt thật, chưa kiểm trên staging.
Thực tế: 2026-11-27, áp lên `76e7791` ở nhánh local `task/l4-return-visits`; số tiêu chí dời thành AC8–AC10 vì UC-03.4/AC7 đã có. Trong `apps/api`: `npx vitest run src/modules/products/recently-viewed.service.spec.ts test/recently-viewed.http.spec.ts` → `Tests 10 passed (10)`. Trong `apps/web`: `npx vitest run` trên ba tệp kể trên → `Tests 20 passed (20)`.

### Điều kiện xem lại
- Cần mục này cho khách vãng lai: thêm lưu ở trình duyệt và hợp nhất khi đăng nhập.
- Chưa giới hạn tần suất `POST /api/recently-viewed`. Mỗi dòng là một cặp người và sản phẩm, nên một tài khoản không tạo được nhiều dòng hơn số sản phẩm của Catalog; nếu log cho thấy bị gọi dồn thì thêm giới hạn như `search/suggest-rate-limit.service.ts`.
- Không dọn dòng cũ và không có chỉ mục `(user_id, viewed_at)`: xem lại khi Catalog vượt vài nghìn sản phẩm hoặc truy vấn danh sách chậm.
- Yêu thích (model `Wishlist`) không làm cùng mục này: kế hoạch production 26/11 bỏ trang yêu thích riêng, giỏ đóng vai danh sách lưu món. Làm lại yêu thích thì quyết định riêng.

---

<a id="adr-193"></a>
## 2026-11-27 · ADR-193 — "Đã xem gần đây" giữ tối đa 50 lượt xem mỗi khách, cắt ngay khi ghi; khách tự xoá được cả lịch sử

**Loại:** quyết định · **Phạm vi:** module `products` (API), mục "Đã xem gần đây" trên trang chi tiết (web), bảng `recently_viewed` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

Bổ sung cho [ADR-117](#adr-117), không thay nó: lưu ở máy chủ, chỉ cho người đã đăng nhập vẫn theo ADR-117.

### Hiện trạng
- Mỗi khách có một dòng cho mỗi sản phẩm từng xem, không có trần và không có đường dọn. Tại `1a4b550`, `record()` chỉ có một câu `INSERT … ON CONFLICT`: `git show 1a4b550:apps/api/src/modules/products/recently-viewed.service.ts | grep -c executeRaw` → `1`. Số dòng của một khách chỉ bị chặn bởi số sản phẩm của Catalog; ADR-117 đã ghi điều này ở "Điều kiện xem lại".
- Màn hình chỉ cần vài dòng mới nhất: `limit` của `GET /api/recently-viewed` tối đa 12 (`apps/api/src/modules/products/dto/recently-viewed.query.ts:10`), web xin 5 để hiện 4 (`apps/web/src/features/products/components/RecentlyViewed.tsx:75`).
- Khách không xoá được lịch sử của mình: controller tại `1a4b550` chỉ có `@Get()` (dòng 41) và `@Post()` (dòng 52).
- Kế hoạch production đợt 2 (Bảo duyệt 27/11) đặt đúng hai việc: giữ tối đa 50 mục mỗi khách, xoá bớt khi ghi; thêm xoá lịch sử xem cả ở API và trên web. Giới hạn tần suất để cho #128 ở đợt 3.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Job dọn định kỳ: xoá dòng ngoài 50 dòng mới nhất, hoặc cũ hơn N ngày | Lượt xem không tốn thêm câu lệnh nào | Thêm một job phải lên lịch và theo dõi; giữa hai lần dọn bảng vẫn phình; giữ theo ngày thì khách xem nhiều trong một ngày vẫn không bị chặn | Có |
| **B. Cắt khi ghi: sau câu ghi, xoá các dòng của chính khách đó nằm ngoài 50 dòng mới nhất (chọn)** | Không cần job; sau mỗi lần ghi khách còn tối đa 50 dòng; câu xoá chỉ đọc dòng của một khách, đi theo phần đầu `user_id` của khoá duy nhất `(user_id, product_id)` | Mỗi lượt xem thêm một câu `DELETE`; hai lượt ghi cùng lúc của một khách có thể để dư một dòng tới lần ghi sau (suy luận, chưa đo) | Có: bỏ câu thứ hai |
| Không làm gì | Không tốn công | Bảng tăng theo số khách nhân số sản phẩm đã xem; khách không xoá được lịch sử | — |

**Chọn B** vì trần có hiệu lực ngay ở mỗi lần ghi và không thêm thành phần phải vận hành; 50 dòng hơn bốn lần `limit` lớn nhất API cho đọc (12), đủ chỗ cho dòng của sản phẩm đã ẩn. Trade-off chấp nhận: thêm một câu SQL mỗi lượt xem; không có trang xem toàn bộ lịch sử; chỉ xoá được toàn bộ, chưa xoá từng món.

Cách cài, phần là quyết định chứ không phải hình dạng (hình dạng ở Swagger `/api/docs`):
1. Câu cắt là câu riêng chạy sau câu ghi, không gộp với câu ghi trong một `WITH`: các câu sửa dữ liệu trong một `WITH` của PostgreSQL dùng chung một snapshot, nên câu xoá sẽ không thấy dòng vừa ghi.
2. Trần đếm trên bảng, gồm cả dòng của sản phẩm đang ẩn, nên không đổi khi sản phẩm bị ẩn hay mở bán lại. Danh sách vẫn lọc sản phẩm ẩn khi đọc như ADR-117. Hệ quả: khách xem nhiều sản phẩm về sau bị ẩn sẽ thấy ít thẻ hơn.
3. Xoá lịch sử xoá mọi dòng của người gọi theo `user_id`, kể cả dòng của sản phẩm đang ẩn, để mở bán lại không làm nó hiện lại; lịch sử đã trống vẫn trả 204.
4. Web: nút "XÓA LỊCH SỬ" nằm cạnh tiêu đề mục (`SectionHeader` thêm chỗ `action`) và mở `ConfirmDialog` trước khi gọi xoá, theo dòng 37 của [shared/design.md](../../shared/design.md): thao tác khó đảo ngược cần xác nhận. Xoá xong thì đặt danh sách rỗng ngay rồi tải lại; xoá lỗi thì giữ mục và báo lỗi tại chỗ.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Chưa có; Bảo mới duyệt việc trong kế hoạch, chưa xem đề xuất này | chờ |
| AI gợi ý | Claude Opus 5.5: cắt khi ghi thay cho job dọn; trần đếm cả dòng của sản phẩm đang ẩn; chỉ xoá toàn bộ; hỏi xác nhận trước khi xoá | chờ Bảo |
| AI sai | Claude Opus 5.5 đếm sản phẩm của fixture bằng `grep -c "slug:"` ra 25 (lệnh đếm cả khai báo kiểu và các dòng `connect: { slug }`; thật ra 20), nên bài HTTP AC11 bản đầu trượt `expected [...] to have a length of 50 but got 45`. Chưa có mã `H-NN` | Tự bắt bằng bài kiểm; số sản phẩm thêm vào nay tính từ `SLUGS.length` |
| Người phản biện | Chưa có | — |

**Kết luận:** Đề xuất giữ tối đa 50 lượt xem mỗi khách bằng cách cắt ngay khi ghi, và cho khách xoá toàn bộ lịch sử sau một bước xác nhận; chờ Bảo chốt.
**Bằng chứng:** [recently-viewed.service.ts](../../../apps/api/src/modules/products/recently-viewed.service.ts) · [recently-viewed.controller.ts](../../../apps/api/src/modules/products/recently-viewed.controller.ts) · [recently-viewed.http.spec.ts](../../../apps/api/test/recently-viewed.http.spec.ts) · [RecentlyViewed.test.tsx](../../../apps/web/src/features/products/components/RecentlyViewed.test.tsx) · các lệnh ở mục dưới. Nhánh còn ở local, đẩy lên mới đổi sang link theo mã commit.

### Kết quả mong đợi → thực tế
Mong đợi: các bài UC-03.4/AC11–AC12 (unit, HTTP, web) xanh; `npm run check`, `npm run test:http` và E2E xanh trên `task/dot1-integration` sau khi gộp nhánh L4; trên staging, khách xem quá 50 sản phẩm chỉ còn 50 dòng, bấm "Xóa lịch sử" rồi xác nhận thì mục biến mất và tải lại trang không hiện lại.
Thực tế: 2026-11-27, đo trước khi commit, trên `1a4b550` cộng thay đổi này ở nhánh local `task/l4-return-visits`. Trong `apps/api`: `npx vitest run src/modules/products/recently-viewed.service.spec.ts` → `Tests 5 passed (5)`; `npx vitest run --project http test/recently-viewed.http.spec.ts` → `Tests 10 passed (10)`. Trong `apps/web`: `npx vitest run src/features/products src/app` → `Test Files 34 passed (34)`, `Tests 393 passed (393)`. Kiểm đỏ: bỏ câu cắt thì bài HTTP AC11 trượt (`expected 51 to be 50`; 1 trượt, 9 đạt); bỏ lần tải lại sau khi xoá thì bài web AC12 trượt (1 trượt, 8 đạt). `npm run typecheck -w apps/api` và `-w apps/web` exit 0; `npx eslint` và `npx prettier --check` trên các tệp đổi không báo gì. Chưa chạy `npm run check` toàn kho, chưa xem trên trình duyệt thật, chưa kiểm trên staging.

### Điều kiện xem lại
- Cần trang xem toàn bộ lịch sử hoặc gợi ý dựa trên lịch sử dài: nâng con số 50 hoặc chuyển sang giữ theo thời gian.
- Khách cần bỏ từng món: thêm đường xoá một sản phẩm khỏi lịch sử.
- Log cho thấy `POST /api/recently-viewed` bị gọi dồn: thêm giới hạn tần suất theo #128 (đợt 3).
- Danh sách hoặc câu cắt chậm khi đo trên dữ liệu thật: thêm chỉ mục `(user_id, viewed_at)` như ADR-117 đã nêu.
<a id="adr-155"></a>
## 2026-11-25 · ADR-155 — Catalog FREYA chọn theo ma trận biến thể và hạn mức

**Loại:** quyết định · **Phạm vi:** Catalog FREYA, dữ liệu cho bảng cỡ và vận chuyển · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền sau khi gộp)

### Hiện trạng

Run YODY có giá gốc và giá bán cùng là 49.000₫ trên nhiều SKU. [Script chọn](../../../tools/crawler/src/curation/select.ts) đọc trạng thái biến thể, loại ma trận thiếu màu × cỡ và kiểm ít nhất hai URL ảnh riêng trên mỗi màu. [Product.attributes](../../../apps/api/prisma/schema/catalog.prisma#L79) lưu được phom, hệ cỡ và cân nặng ước lượng.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| Giữ toàn bộ biến thể nguồn | Nhiều nhóm hàng | Ma trận thiếu và giá demo khó kiểm | Có |
| **Chọn theo hạn mức và xuất dữ liệu riêng** | Tái lập theo seed, kiểm từng màu và SKU | Số mẫu phụ kiện ít, lệ thuộc danh mục lá hiện có | Có |
| Chỉ seed hàng giả | Tách hoàn toàn khỏi dữ liệu bên ngoài | Ít đặc trưng thực tế để kiểm tìm kiếm và cỡ | Có |

**Chọn phương án theo hạn mức.** Giữ giá VND hợp lệ. Khi giá hiệu dụng thiếu hoặc dưới sàn, dùng giá demo của danh mục, đánh dấu SKU đã thay và bỏ giá so sánh. Cân nặng lấy theo danh mục. Không suy ra phom hoặc thành phần khi thiếu căn cứ.

### Kết quả mong đợi → thực tế

Mong đợi: đủ 300 dòng, mỗi màu đủ cỡ và ảnh, lệnh nạp chạy lại giữ SKU. Kiểm bằng bài `UC-03.1/AC6`, `UC-03.4/AC7` và SHA-256 từ [lệnh dựng catalog](../../../tools/crawler/src/curate-cli.ts).

Thực tế: lệnh dựng từ `full-20261120` xuất 300 sản phẩm, 3.515 biến thể và 5.313 URL ảnh. Lệnh `npm run catalog:curated -w apps/api -- --apply --confirm-db fashion_shop_l9` kiểm lại đủ các bản ghi trên DB lane. Bài HTTP kiểm thêm việc nạp lại giữ ID SKU và ảnh đúng màu.

04/12/2026: nguồn không có số tồn nên lần nạp đầu đặt 20 chiếc mỗi biến thể; không có bước này thì không mua được món nào. Nạp trên DB trống ra 300 sản phẩm, 3.515 biến thể, sản phẩm nào cũng còn hàng. Danh sách có bộ lọc trả lời trung vị 58 ms, p95 109 ms trên máy dev (20 lượt `curl`, `facets=true`), số đo `ND-28` đang chờ. Bản cào gốc `full-20261120` đã mất ngày 28/11, không dựng lại được cùng catalog.

### Điều kiện xem lại

Khi có giá bán đã duyệt, cân nặng đã đo hoặc danh mục FREYA mở rộng.

<a id="adr-156"></a>
## 2026-11-25 · ADR-156 — Catalog học thuật giữ liên kết ảnh nguồn trong thời gian chờ xác nhận quyền

**Loại:** quyết định · **Phạm vi:** dữ liệu và ảnh Catalog FREYA (#91, #93) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền sau khi gộp)

### Hiện trạng

Tệp biên tập `content.jsonl` chứa tên và mô tả viết lại theo ID. [Lệnh dựng](../../../tools/crawler/src/curate-cli.ts) giữ URL sản phẩm và URL ảnh kèm mã màu. Nhóm chưa có xác nhận quyền sử dụng ảnh, tác phẩm trên sản phẩm hoặc dữ liệu nguồn ngoài phạm vi đồ án.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **Hotlink trong demo học thuật** | Review được màu và ảnh nguồn, chưa cần kho ảnh | CDN có thể đổi hoặc gỡ ảnh, quyền vẫn cần xác nhận | Có |
| Dùng ảnh do nhóm sở hữu hoặc được cấp phép ngay | Kiểm soát được nguồn và quyền | Cần chuẩn bị ảnh tương ứng từng màu | Có |

**Chọn hotlink cho demo học thuật.** Khi có xác nhận quyền, dùng Cloudinary cho ảnh được phép. Thay các ảnh còn lại bằng ảnh nhóm sở hữu hoặc đã được cấp phép. [ND-29](../../TECH_DEBT.md)

Bảo chốt ngày 03/12/2026: ảnh là link tới YODY kèm nguồn, không lưu ảnh vào repo. Ngày 04/12/2026 Bảo chốt thêm: dữ liệu sản phẩm (`catalog.jsonl`, `content.jsonl`) cũng không vào Git mà nạp thẳng vào DB staging; hàng cũ trên staging chuyển sang ngừng bán.

### Kết quả mong đợi → thực tế

Mong đợi: mỗi ảnh giữ liên kết đến sản phẩm và màu để Tài đối chiếu. Bảo ghi lại xác nhận quyền hoặc duyệt bộ thay thế trước khi công bố rộng rãi hoặc thương mại hóa.

Thực tế: catalog phát hành cho máy local giữ các URL và mã màu. [Bài kiểm bộ dữ liệu](../../../tools/crawler/test/curation.test.ts) kiểm cấu trúc và nguồn URL offline. Tình trạng cấp quyền còn chờ Bảo.

### Điều kiện xem lại

Khi YODY đổi URL, khi nhóm có quyết định về quyền sử dụng hoặc trước khi mở catalog ra ngoài phạm vi đồ án.

<a id="adr-175"></a>
## 2026-11-28 · ADR-175 — Từ điển tìm kiếm lấy danh mục từ bảng `categories` và alias admin nhập; màu lạ xếp họ theo mã hex

**Loại:** quyết định · **Phạm vi:** module `products` (API tìm kiếm, admin danh mục, migration `20261128120000_category_search_aliases`) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

Bổ sung cho [ADR-019](#adr-019): bộ máy luật và từ điển vẫn chạy trong RAM; chỉ đổi nguồn của hai chiều dữ liệu.

### Hiện trạng
- Danh mục viết tay trong `dictionary.ts` (10 dòng `add('category', …)`); thêm danh mục ở admin mà không sửa mã thì khách không tìm ra được bằng tên.
- Màu chỉ xếp họ theo tên (`color-family.ts`): màu tên lạ như "Hoàng hôn" rơi vào `khac` dù biến thể có mã hex.

### Quyết định
1. Cột `categories.search_aliases TEXT[] NOT NULL DEFAULT '{}'`; migration backfill alias của cây danh mục seed để DB đã chạy không mất cách gọi cũ ("sơ mi", "áo phông", "nón"…). Admin sửa alias ở `PATCH /api/admin/categories/:id` (`searchAliases`, tối đa 32, tối đa 80 ký tự, không trùng không phân biệt hoa thường).
2. `SearchDictionaryService` đọc danh mục đang hiện (`visibleCategory`) cùng cấu hình `synonyms.v1`; mỗi danh mục sinh cụm từ từ tên, slug và alias. Tên và alias có gạch ngang vào từ điển theo hai cách viết: liền gạch ("t-shirt", một từ như câu khách gõ) và tách rời ("t shirt"); slug chỉ lấy bản tách rời. Bản không dấu bị bỏ khi cùng danh mục đã có bản có dấu của nó, vì mục có dấu khớp cả khi khách gõ không dấu. `DEFAULT_CATEGORY_SEARCH` (`search/default-category-search.ts`) chỉ còn là dữ liệu seed, nguồn backfill và từ điển dự phòng khi DB lỗi.
3. Nạp lại: controller admin danh mục gọi `invalidate()` sau khi tạo, sửa, ẩn hoặc hiện; thay đổi từ đường khác chờ TTL 60 giây.
4. Họ màu: `colorFamily(tên, hex)`; tên đã biết thắng hex; tên lạ có hex hợp lệ thì lấy họ có hex đại diện gần nhất (khoảng cách RGB); không hex hợp lệ thì `khac`. Dùng ở lọc, đếm facet và chọn ảnh theo họ màu.
5. Còn viết tay: kiểu dáng, dịp mặc (sửa qua màn admin của #108).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Chưa có; Bảo mới duyệt việc trong kế hoạch | chờ |
| AI gợi ý | Claude Sonnet 5.5 soát bản nháp Codex: giữ cột alias và hex; chuyển dữ liệu mặc định từ JSON ngoài `src` vào mã, thêm backfill migration, đặt cột NOT NULL, nạp lại từ điển ngay khi admin đổi | chờ Bảo |
| AI sai | Bản nháp Codex nạp JSON từ `prisma/seed/` vào `dictionary.ts` (đường dẫn ngoài `src`, sẽ gãy khi build) và không backfill nên DB đã chạy mất alias cũ; đã sửa trước khi commit. Chưa có mã `H-NN` | Đã sửa |
| Người phản biện | Tài (review PR #212, 03/12): alias có gạch ngang ("t-shirt") bị cắt thành hai từ trong khi câu khách gõ giữ gạch, nên gõ "t-shirt" không còn ra `ao-thun` như trên `develop`; alias có dấu bị loại khi bản không dấu đứng trước ("somi" trước "sơmi", hoặc admin nhập cả "ao gio" lẫn "áo gió") nên gõ có dấu không ra; ô alias ở màn sửa danh mục không đánh dấu bản nháp nên dữ liệu nền làm mới thì mất chữ đang gõ | nhận cả ba. [dictionary.ts:289](../../../apps/api/src/modules/products/search/dictionary.ts#L289): tên và alias vào từ điển theo cả hai cách viết; [dictionary.ts:298](../../../apps/api/src/modules/products/search/dictionary.ts#L298): chỉ bỏ bản không dấu khi có bản có dấu. [AdminCategoryDetailPage.tsx:677](../../../apps/web/src/features/products/admin/AdminCategoryDetailPage.tsx#L677) đánh dấu bản nháp khi gõ alias; ô alias khoá khi lần lưu chưa rõ kết quả ([AdminCategoryDetailPage.tsx:674](../../../apps/web/src/features/products/admin/AdminCategoryDetailPage.tsx#L674)), cùng điều kiện PR #214 đổi cho các ô còn lại. Trước khi sửa, các ca mới đều đỏ: `dictionary.spec.ts` (`expected [] to deeply equal [ 'ao-thun' ]`, `[ 'ao-so-mi' ]`, `[ 'ao-khoac' ]`), `catalog-search.http.spec.ts` (`wind-breaker: expected []`), `admin-categories.test.tsx` (ô alias bị ghi đè). Hai ghi chú nhỏ cũng đã làm: lỗi của `searchAliases` báo bằng tiếng Việt ([update-category.dto.ts:20](../../../apps/api/src/modules/products/dto/update-category.dto.ts#L20)); khoá thuộc tính trên URL dài quá 40 ký tự bị bỏ như API ([catalog-params.ts:42](../../../apps/web/src/features/products/lib/catalog-params.ts#L42)) |

**Kết luận:** Đề xuất lấy danh mục và alias từ DB, xếp màu lạ theo hex, nạp lại từ điển khi admin đổi danh mục; chờ Bảo chốt.
**Bằng chứng:** [dictionary.ts](../../../apps/api/src/modules/products/search/dictionary.ts) · [search-dictionary.service.ts](../../../apps/api/src/modules/products/search/search-dictionary.service.ts) · [color-family.ts](../../../apps/api/src/modules/products/search/color-family.ts) · [dictionary.spec.ts](../../../apps/api/src/modules/products/search/dictionary.spec.ts) · [catalog-search.http.spec.ts](../../../apps/api/test/catalog-search.http.spec.ts) (UC-03.2/AC11, AC12). Ngày 03/12, sau khi gộp nhánh của PR #211 (đã có `develop`) và sửa theo review (DB `fs_pr212_test`): `npm run test:http -w apps/api -- catalog-search admin-categories` → `Test Files 2 passed (2)`, `Tests 73 passed (73)` · `npm run check` → API `Tests 900 passed (900)`, web `Tests 982 passed (982)`; `npm run build` và `npm run db:drift -w apps/api` thoát 0.

### Điều kiện xem lại
- Alias cần phân loại theo ngữ cảnh hoặc đa ngôn ngữ: chuyển sang bảng alias riêng.
- Tên danh mục đổi thường xuyên từ nhiều tiến trình API: thay TTL bằng sự kiện (Redis pub/sub).

<a id="adr-176"></a>
## 2026-11-28 · ADR-176 — Facet và văn bản nhúng thêm chất liệu, phom, dịp mặc, kiểu dáng từ dữ liệu có sẵn

**Loại:** quyết định · **Phạm vi:** module `products` (API tìm kiếm, bộ lọc web; không migration) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

Nối tiếp [ADR-175](#adr-175) và [ADR-019](#adr-019): vẫn tính trong RAM, hàm thuần, không dùng LLM.

### Hiện trạng
`Product.attributes` (JSONB, #92) đã có `materials`, `fit`, `occasions`, `style` cho catalog curated nhưng tìm kiếm không đọc; cột `Product.material` do admin nhập cũng không vào facet hay văn bản nhúng (`semantic-index.service.ts`).

### Quyết định
1. `search/product-attributes.ts` gom bốn nhóm: chất liệu = tách `material` (theo `, ; / +`, bỏ phần trăm) hợp `attributes.materials`; phom = `fit`; dịp mặc = `occasions`; kiểu dáng = `style` (chưa lấy `styleDetails`). Khoá viết thường, không dấu, nối bằng gạch ngang; dữ liệu sai kiểu thì bỏ qua từng trường.
2. Tham số mới `materials`, `fits`, `occasions`, `styles` (CSV, mỗi khoá `^[a-z0-9-]+$`, tối đa 15); facet trả mảng `{value, label, count}` cùng tên, rỗng khi không có dữ liệu.
3. Văn bản nhúng thêm bốn dòng "Chất liệu / Phom / Dịp mặc / Kiểu dáng"; chất liệu và phom thêm vào văn bản của bộ luật. Vector cache theo hash nên chỉ sản phẩm có thuộc tính bị nhúng lại.
4. Web thêm `AttributeFilterGroups` dưới các nhóm cũ, chip bộ lọc và URL mang bốn tham số mới; nhóm rỗng không vẽ.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Chưa có | chờ |
| AI gợi ý | Claude Sonnet 5.5: chỉ dùng dữ liệu đã chuẩn hoá và cột admin nhập, không suy luận thêm | chờ Bảo |
| AI sai | Chưa có. Lưu ý khi viết test: "denim" là từ khoá kiểu dáng trong từ điển nên "áo denim" hiểu thành danh mục jeans, không khớp theo chất liệu | — |
| Người phản biện | Chưa có | — |

**Kết luận:** Đề xuất đưa bốn thuộc tính có sẵn vào lọc, facet và nhúng; chờ Bảo chốt.
**Bằng chứng:** [product-attributes.ts](../../../apps/api/src/modules/products/search/product-attributes.ts) · [product-attributes.spec.ts](../../../apps/api/src/modules/products/search/product-attributes.spec.ts) · [catalog-search.http.spec.ts](../../../apps/api/test/catalog-search.http.spec.ts) (UC-03.2/AC13).

### Điều kiện xem lại
- Admin cần nhập phom, dịp mặc, kiểu dáng riêng: thêm vào màn sửa sản phẩm (#108) và đọc ở `toAttrs`.
- Cần lọc theo `styleDetails` (tay dài, họa tiết): thêm nhóm thứ năm.
- Nhãn chất liệu trùng nghĩa khác chính tả ("Cotton", "Coton"): thêm bảng chuẩn hoá.

<a id="adr-177"></a>
## 2026-11-29 · ADR-177 — Đo chất lượng tìm kiếm bằng bộ 80 câu nhãn theo slug, tách dev/test; nhãn nháp tới khi Bảo duyệt

**Loại:** quyết định · **Phạm vi:** `apps/api/scripts/search-eval/` và `apps/api/src/modules/products/search/eval/` (công cụ đo, không đổi hành vi lúc chạy) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bộ cũ `apps/api/scripts/search-eval/cases.json` chỉ có hạng kỳ vọng thô, không tính được Recall, MRR, nDCG và không tách bộ hiệu chỉnh khỏi bộ báo cáo (suy luận từ `run.ts`).
- Chế độ lai hiện là luật rồi xếp lại bằng ngữ nghĩa; `ranking` trả `hybrid` khi ngữ nghĩa thực sự gộp ([ADR-048](#adr-048)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Mở rộng `cases.json` | Một bộ | Trộn dev/test, nhãn không có mức 1/2 | Được |
| **B. Bộ mới `bo-cau-v2.json` (50 dev, 30 test), nhãn 0–2 theo slug, lệnh `search:eval:v2`** | Ba chỉ số chuẩn, ba chế độ, p95; lệnh cũ giữ nguyên | Nhãn nháp cần người duyệt | Được |
| Không làm gì | Không tốn công | Không có số để chỉnh ngưỡng | — |

**Chọn B.** Nhãn sinh bằng luật từ dữ liệu có cấu trúc (danh mục, đối tượng, giá, màu biến thể), độc lập với engine tìm kiếm, mọi câu `status: "nhap"`. Trade-off chấp nhận: nhãn nháp có thể lệch ý Bảo; nhãn rộng (tới 63 sản phẩm một câu) nên Recall@10 chia cho min(liên quan, 10).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Chưa có | chờ |
| AI gợi ý | Claude Sonnet 5.5: chỉ chỉnh trên dev, test chỉ để báo | giữ |
| AI sai | Chưa có | — |
| Người phản biện | Chưa có | — |

**Kết luận:** Đề xuất dùng bộ v2 làm thước đo; chờ Bảo duyệt `duyet-nhan.md`.
**Bằng chứng:** `npm run search:eval:v2 -w apps/api` → số liệu trong thân commit của việc 100; [scoring.spec.ts](../../../apps/api/src/modules/products/search/eval/scoring.spec.ts) 9 test xanh.

<a id="adr-217"></a>
## 2026-12-13 · ADR-217 — Bộ phối là dữ liệu của products, ghép ban đầu bằng luật (`RULE`) để quản trị soạn lại; xoá là tắt mềm

**Loại:** quyết định · **Phạm vi:** `products` (bộ phối công khai và quản trị, script ghép); `cart` đọc bạn đồng bộ qua `index.ts` ([ADR-219](../cart/LOG.md#adr-219)) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bảng `looks`, `look_items` có từ [ADR-216](../../LOG.md#adr-216) (`catalog.prisma`, cột `source`, `CHECK` cho `audience`), chưa có service hay endpoint; DB cục bộ ngày 13/12 có 0 bộ.
- Catalog thật không có dữ liệu "phối cùng": nguồn YODY không ghi món nào đi với món nào (suy luận từ `products.attributes`, không có khoá tương ứng). Bộ phối ban đầu chỉ có thể suy ra từ danh mục gốc, đối tượng và dịp mặc.
- DB cục bộ 13/12: 300 món (nữ 148, nam 152); mọi cặp dịp × đối tượng có ít nhất một áo và một quần; phụ kiện chỉ 3 món, đều đồ nam.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ quản trị tạo tay | Không có bộ máy ghép | Trang chủ và trang sản phẩm trống tới khi có người soạn | Được |
| **B. Script ghép theo luật tạo tối đa 8 bộ `source = RULE`; quản trị sửa thì bộ thành `ADMIN` và script không đụng nữa (chọn)** | Có dữ liệu thật ngay, mọi bộ đều truy được về luật | Bộ do máy ghép chưa đẹp, cần người soạn lại | Được: xoá bộ `RULE` |
| C. Ghép lúc đọc, không lưu | Không cần bảng | Không sửa được, không ổn định giữa các lần gọi | Được |

**Chọn B.** Luật ([look-seed.ts:56](../../../apps/api/src/modules/products/looks/look-seed.ts#L56)): mỗi bộ một áo + một quần (+ một phụ kiện nếu có), cùng đối tượng (`nu`/`nam`) và cùng dịp của bộ; lần lượt từng cặp dịp (thứ tự bảng `occasions`) × đối tượng, mỗi vòng một bộ; ưu tiên món còn hàng rồi số hiệu nhỏ; mỗi món chỉ vào một bộ. Tên bộ chỉ là dịp + đối tượng + số (`Công sở · Nữ 01`), không có câu chuyện, ghi chú hay ảnh bìa. **Bộ do luật ghép chỉ là điểm khởi đầu; quản trị nên soạn lại.** Script `npm run looks:seed -w apps/api` ([seed-looks.ts](../../../apps/api/scripts/seed-looks.ts)) chạy thử mặc định, ghi cần `--apply --confirm-db <tên DB>`, chặn DB ở xa bằng `targetOf` như script nạp catalog; chạy lại được: tạo bộ chưa có, cập nhật bộ `RULE` lệch kế hoạch, bỏ qua bộ `ADMIN`, xoá bộ `RULE` không còn trong kế hoạch.

Đọc công khai ([looks.service.ts:61](../../../apps/api/src/modules/products/looks/looks.service.ts#L61)): chỉ bộ đang bật mà **mọi** món còn bán (sản phẩm hiện, danh mục hiện); món hết hàng vẫn hiện với `available = false` (màu của bộ hết hàng thì cũng `false`; tồn chưa biết coi là còn, cùng luật bộ lọc tìm kiếm). Lọc `audience` nhận cả bộ `unisex` và bộ chưa gán đối tượng; `occasion` nhận `CONG_SO` hay `cong-so`. Ảnh bìa trống thì lấy ảnh món đầu.

Quản trị dùng chung quyền `ADMIN` của catalog; sửa có `expectedUpdatedAt` (409 `LOOK_CONFLICT`), gửi `items` là thay cả danh sách. **Xoá là tắt mềm** (`isActive = false`, nguồn `ADMIN`) vì kho chưa xoá cứng danh mục hay sản phẩm nào, và dòng còn lại chặn script tạo lại bộ quản trị đã bỏ ([admin-looks.service.ts:164](../../../apps/api/src/modules/products/looks/admin-looks.service.ts#L164)).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude: phụ kiện chỉ có đồ nam nên bộ nữ không có phụ kiện; không ghép món `unisex` vào bộ để giữ đúng "cùng đối tượng" | Giữ; xem lại khi có phụ kiện nữ |
| Người phản biện | Chưa có | [TBD — hỏi Bảo] |

**Kết luận:** bộ phối có dữ liệu thật ngay từ luật, ghi rõ nguồn, và quản trị giành quyền ngay khi sửa.
**Bằng chứng:** nhánh cục bộ `task/storefront-v21`, chưa commit, 13/12: [look-seed.spec.ts](../../../apps/api/src/modules/products/looks/look-seed.spec.ts) 6 bài; [looks.http.spec.ts](../../../apps/api/test/looks.http.spec.ts) 5 bài (401/403, lọc, `available`, ẩn món, 422/409, tắt mềm) đạt.

### Kết quả mong đợi → thực tế
Mong đợi: `npm run looks:seed -w apps/api -- --apply --confirm-db fashion_shop` tạo 8 bộ; chạy lại thì mọi bộ `unchanged`.
Thực tế (13/12, DB cục bộ `fashion_shop`): tạo 8 bộ `cong-so-nu-01`, `cong-so-nam-01`, `hang-ngay-nu-01`, `hang-ngay-nam-01` (kèm mũ No.188), `the-thao-nu-01`, `the-thao-nam-01` (kèm mũ No.187), `du-lich-nu-01`, `du-lich-nam-01`; chạy thử lần hai: 8 `unchanged`, 0 tạo, 0 xoá. Staging chưa chạy.

### Điều kiện xem lại
Có dữ liệu "phối cùng" từ nguồn hay từ đơn hàng (mua kèm); quản trị cần nhiều hơn 6 món một bộ; nhóm muốn xoá cứng bộ phối.

<a id="adr-221"></a>
## 2026-12-13 · ADR-221 — Hero lặp video "dải vải kết thành chữ R" phủ đúng ô biểu tượng, nghỉ ở biểu tượng thật giữa hai vòng, có nút tạm dừng

**Loại:** quyết định · **Phạm vi:** `products/home` (hero trang chủ), tệp tĩnh `apps/web/public/videos/hero` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Ô biểu tượng hero là một khối tô `--ink` cắt bằng mask `symbol-espresso.png`, tỉ lệ 879/995 ([ADR-215](../../LOG.md#adr-215)). Bảo muốn hero kể nghĩa biểu tượng: hai gương mặt nhìn về hai phía, nối bằng một dải vải, thành chữ R.
- Video Bảo tạo bằng AI, `FREYA-1440x1440.mp4`, đo bằng `ffprobe`: H.264 1440×1440, 24 hình/giây, 192 khung, 8,0 s, không tiếng, 7,1 MB.
- Đo độ sáng góc khung (`ffmpeg … crop,scale=1:1,format=gray`): khung 0–43 là cảnh trời tối (độ sáng 11/255), khung 44–66 chuyển dần, từ khung 67 trở đi nền ngà sáng (252), từ khung 104 trắng hẳn (255).
- Đo sai khác giữa hai khung liền nhau: biểu tượng đứng yên từ khung 146, rồi giật ở khung 158–160.
- So khung bao biểu tượng ở khung 152 với `endframe-1x1-trang.png`: video lệch phải 28,5 px và nhỏ hơn 0,8% (1009×1143 so với 1018×1152).
- Khung đầu của đoạn đã cắt là dải vải vàng uốn ngang tràn hai mép; khung cuối là biểu tượng nâu đậm. Lặp nối thẳng (`loop`) thì mỗi vòng hình nhảy từ chữ R sang dải vải (xem tấm ghép khung 0, 6, 12, 24, 48, 101 của `hero-v1-720.mp4`).
- Nguồn video (công cụ, gói, điều khoản dùng thương mại): [TBD — Bảo điền].

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ cả 8 s, kể cả cảnh trời tối | Đủ ý tưởng gốc | Lộ ô vuông tối giữa hero nền ngà; muốn giữ phải làm lại hero nền tối toàn khổ | Được |
| B. Cắt khung 67–156, chạy một lần mỗi phiên rồi đứng yên | Ít xao nhãng nhất | Bảo bác (13/12): người vào trang sau lần đầu chỉ thấy hình tĩnh, hero mất điểm nhấn | Được |
| C. Cắt như B, lặp nối thẳng bằng thuộc tính `loop` | Đơn giản nhất | Mỗi 4,25 s hình nhảy từ chữ R sang dải vải; chuyển động không ngừng qua 5 s mà không có cách dừng thì trượt WCAG 2.2.2 | Được |
| **D. Cắt như B, lặp có nhịp: phát hết, hoà tan sang biểu tượng thật, nghỉ 3 s rồi hoà tan vào vòng mới; nút tạm dừng nhớ lựa chọn (chọn)** | Hero luôn sống; chỗ nối giấu trong hai lần hoà tan; mỗi vòng biểu tượng thật đứng yên đủ lâu để đọc ra thương hiệu; người cần yên tĩnh dừng được | Thêm một nút nhỏ trên hero; máy vẫn giải mã video khoảng 60% thời gian hero hiện trên màn | Được: bỏ thành phần là về biểu tượng tĩnh |
| E. Lottie hoặc ảnh động | Không cần thẻ `<video>` | Lottie phải dựng lại hoạt hình bằng tay và thêm thư viện; ảnh động nặng hơn nhiều so với VP9 (suy luận) | Được |

**Chọn D.** Tệp được xử lý thế này (lệnh ở cuối mục):
1. Cắt khung 67–156.
2. Kéo điểm trắng 0,96 về 1 để nền thành trắng tuyệt đối.
3. Phóng 1452 px, đệm trắng rồi cắt 1440 tại (35, 5), cho biểu tượng cao 80% khung và nằm giữa như khung kết.
4. Giữ khung cuối thêm 0,5 s.

Kết quả: 4,25 s, ra 4 tệp `hero-v1-{1080,720}.{webm,mp4}`.

Cách gắn ([HeroEmblem.tsx](../../../apps/web/src/features/products/home/HeroEmblem.tsx), dùng ở [HeroSearch.tsx:67](../../../apps/web/src/features/products/home/HeroSearch.tsx#L67)):
- Ô `.emblem` chỉ còn giữ chỗ. Lớp tô mask, video và nút nằm bên trong. Video vuông, cao bằng 125% ô (bằng ô chia 0,8), đặt giữa, `mix-blend-mode: multiply`, mép mờ dần 7%.
- `.cover` có `isolation: isolate` và nền `--bg`, để phép hoà luôn tính trên đúng màu nền.
- Chỉ chạy khi quản trị chưa đặt ảnh hero, trình duyệt có `matchMedia`, không bật giảm chuyển động, không tiết kiệm dữ liệu và mạng không phải `2g`. Không thoả thì không có video lẫn nút.
- Màn từ 768 px dùng bản 1080, hẹp hơn dùng bản 720; WebM trước, MP4 sau.
- Một vòng: `playing` (video phủ biểu tượng) → `ended` → `resting` (video mờ đi 600 ms, biểu tượng thật hiện lên) → sau `HERO_VIDEO_REST_MS` = 3000 ms đặt `currentTime = 0` và phát lại. Một vòng khoảng 7,25 s.
- Nút tròn 36 px (44 px trên màn cảm ứng), kiểu nút về đầu trang, đặt ngang mép dưới bên phải khung biểu tượng. Nhãn "Tạm dừng chuyển động biểu tượng" / "Phát chuyển động biểu tượng". Bấm dừng thì ghi `localStorage` `freya:hero-motion-paused`; lần vào sau không tải trước video (`preload="none"`).
- Tab ẩn, hoặc hero cuộn khuất (`IntersectionObserver`): tạm ngưng ở biểu tượng thật; hiện lại thì chạy từ đầu.
- Lần phát đầu quá 1200 ms chưa chạy, lỗi tệp, trình duyệt từ chối phát, hoặc đứng hình quá 2 s: bỏ hẳn video và nút, hiện biểu tượng tĩnh. `AbortError` do tạm dừng giữa lúc `play()` chưa xong thì không tính là lỗi.
- Trình đọc màn hình nghe như cũ (`role="img"` và chữ thay thế giữ nguyên), video `aria-hidden`.
- Tệp chỉ xuất component và hằng số; xuất thêm hàm thường làm Fast Refresh của Vite nạp lại cả cây, có lần làm trang dev có hai bản `AuthProvider` (lỗi "useAuth phai duoc dung ben trong AuthProvider", 13/12).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude Code (Opus 5.5, 13/12): cắt cảnh trời tối và cú giật vì hero nền ngà; giữ cảnh tối thì phải đổi hero sang nền tối toàn khổ | Chờ Bảo xác nhận |
| Bảo | "Video hero thì phải lặp lại liên tục chứ sao có mỗi lần đầu mở web vậy" (13/12), bác phương án B | Nhận: chuyển sang lặp |
| AI nêu | Không lặp nối thẳng: chỗ nhảy hình lộ rõ; thêm nhịp nghỉ để biểu tượng thật được nhìn thấy, và nút tạm dừng vì chuyển động tự chạy quá 5 s cần cách dừng (WCAG 2.2.2) | Bảo chọn "Giữ 3 giây" (13/12) cho nhịp nghỉ; vị trí nút chưa xác nhận |
| Người phản biện | Chưa có | [TBD — hỏi Bảo] |

**Kết luận:** hero lặp video liền với nền, mỗi vòng kết đúng vào biểu tượng thật và nghỉ ở đó; người xem dừng được; mọi trường hợp không chạy được đều về biểu tượng tĩnh như trước.
**Bằng chứng:** nhánh cục bộ `task/storefront-v21`, chưa commit, 13/12:
- [HeroEmblem.test.tsx](../../../apps/web/src/features/products/home/HeroEmblem.test.tsx): 12 bài, cộng `HomePage.test.tsx` 18 bài, xanh (`npx vitest run …`).
- [home-hero.spec.ts](../../../apps/web/e2e/home-hero.spec.ts): 1 bài Playwright xanh (21,0 s): thấy `playing → resting → playing`, bấm dừng thì video `paused`, tải lại vẫn dừng, bấm phát thì chạy; bật giảm chuyển động thì không có video và nút.
- Đo trên trình duyệt (dev, 1440×900, `MutationObserver` trên `data-phase`): `playing` 5292 ms → `resting` 9547 ms → `playing` 12550 ms, tức phát 4,25 s, nghỉ 3,0 s.
- Sau 36,5 s (khoảng 5 vòng), `performance.getEntriesByType('resource')` chỉ có một lần tải `hero-v1-720.webm`, 323 KB: vòng sau phát lại từ bộ nhớ, không tải thêm.
- Màn 375 px: đáy nút cách đỉnh tít 20 px.
- Khung bao biểu tượng ở khung cuối bản 1080 và ở khung kết thu về 1080 đều là `[158, 108, 920, 971]`. Trên trang (1440×900), chồng khung cuối lên biểu tượng thật ở độ mờ 50% không thấy viền lệch.
- Nền 8 điểm của các khung đầu đo được 253–255.

| Chỉ số (đo bằng lệnh nào) | Trước | Sau |
|---|---|---|
| Tệp video tải ở trang chủ (`ls -l public/videos/hero`) | 0 | 1 tệp: 331 KB (720 WebM) hoặc 566 KB (1080 WebM); MP4 830/412 KB |
| Phần tử LCP ở máy dev, màn 403 px (`PerformanceObserver largest-contentful-paint`, đo với bản chạy một lần) | chữ tiêu đề, 184 ms | video, 200 ms |

Lệnh: `ffmpeg -i FREYA-1440x1440.mp4 -an -vf "trim=start_frame=67:end_frame=157,setpts=PTS-STARTPTS,colorlevels=rimax=0.96:gimax=0.96:bimax=0.96,scale=1452:1452:flags=lanczos,pad=1520:1520:0:0:white,crop=1440:1440:35:5,tpad=stop_mode=clone:stop_duration=0.5,scale=S:S:flags=lanczos,format=yuv420p"`, sau đó:
- MP4: `-c:v libx264 -preset slow -crf 21 -profile:v high -movflags +faststart`
- WebM: `-c:v libvpx-vp9 -b:v 0 -crf 32 -row-mt 1 -deadline good -cpu-used 2`

`S` là 1080 hoặc 720. Tệp gốc giữ ngoài kho.

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp, Lighthouse di động trên staging cho LCP tăng không quá 200 ms so với bản trước; trang chủ chỉ tải một tệp video dù lặp bao nhiêu vòng.
Thực tế: (điền sau khi đo trên staging).

### Điều kiện xem lại
LCP trên staging tăng quá 200 ms; người dùng phàn nàn xao nhãng hoặc nóng máy; có bản video mới (đổi tên `hero-v2-*`); quản trị cần bật/tắt video; hero đổi bố cục hay đổi màu nền.

<a id="adr-223"></a>
## 2026-12-14 · ADR-223 — Luật tìm kiếm trả rỗng cho loại hàng shop chưa bán, hiểu câu mùa lạnh và xếp sản phẩm có tên màu lên trước

**Loại:** quyết định · **Phạm vi:** `products/search` (bộ máy luật, từ điển, phản hồi `GET /api/products?search=` và `/api/search/suggest`), trang `/tim-kiem` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** [2e2c986](https://github.com/F-R-E-Y-A/fashion-shop/commit/2e2c986)

### Hiện trạng
- Staging để `SEARCH_SEMANTIC=off` ([ND-17](../../TECH_DEBT.md)); chế độ `local` nạp mô hình trong API, cộng khoảng 500 MB RSS ([ADR-048](LOG.md#adr-048)), không vừa gói Render miễn phí 512 MB. Vì vậy buổi demo trên staging chỉ có luật.
- Hết kết quả thì bộ máy nới, bước đầu là "bỏ từ khoá tự do" ([catalog-engine.ts:483](https://github.com/F-R-E-Y-A/fashion-shop/blob/b366f9e/apps/api/src/modules/products/search/catalog-engine.ts#L483)). Tên loại hàng shop không bán ("túi", "giày", "vest") là từ tự do, bị bỏ trước, nên câu còn lại chỉ là đối tượng hay danh mục: "túi xách nữ" trả 148 sản phẩm nữ, "áo dài truyền thống" trả 186 áo, "giày thể thao nam" trả 3.
- Từ điển không có cụm "giữ ấm", "mùa đông": "áo giữ ấm mùa đông" thành bốn từ tự do và trả 0 ở bộ đo. "bay tee" không về "baby tee"; "jogger" chỉ khớp 1 tên sản phẩm, bỏ sót "ống bo gấu".
- "tím than" đã về họ màu navy ([dictionary.ts:88](https://github.com/F-R-E-Y-A/fashion-shop/blob/b366f9e/apps/api/src/modules/products/search/dictionary.ts#L88)) nhưng lọc theo họ màu thì sản phẩm chỉ có một biến thể navy đứng ngang sản phẩm có "Tím Than" trong tên.
- Số đo: `npm run search:eval:v2 -w apps/api -- --modes=rules --set=all`, DB cục bộ 300 sản phẩm, commit `b366f9e`, nhãn còn nháp ([duyet-nhan.md](../../../apps/api/scripts/search-eval/duyet-nhan.md)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Bật ngữ nghĩa trên staging (nâng gói Render hay gọi dịch vụ nhúng ngoài) | Câu ý định tốt hơn mà không viết thêm luật | Tốn tiền hoặc thêm khoá API; ngữ nghĩa không sửa được lỗi nới vì luật trả rỗng thì không gộp hạng ([UC-03.2/AC8](use-cases.md)) | Được |
| **B. Sửa luật (chọn)** | Chạy trên mọi môi trường kể cả `off`; sửa đúng chỗ sai là bước nới | Danh sách loại hàng và từ đồng nghĩa phải giữ tay | Được: bỏ một tệp và vài dòng từ điển |
| Không làm gì | Không tốn công | Demo gõ "túi xách" ra áo thun: khách nghĩ tìm kiếm hỏng | Được |

**Chọn B** vì lỗi nằm ở bước nới của luật, bật ngữ nghĩa cũng không chữa. Trade-off chấp nhận: danh sách loại hàng viết tay trong [unavailable-items.ts](../../../apps/api/src/modules/products/search/unavailable-items.ts).

Chi tiết:
- Một loại hàng trong câu chỉ bị coi là "chưa bán" khi **không sản phẩm đang bán nào có cụm đó trong tên hay tên danh mục**. Mô tả không tính, vì mô tả hay viết "phối cùng giày". Shop nhập túi xách thì tự hết chặn, không phải sửa danh sách.
- Có loại chưa bán thì trả rỗng, không nới; phản hồi thêm `unavailable` (danh sách cụm theo cách khách gõ). Trang `/tim-kiem` nói "Cửa hàng chưa bán túi xách." kèm danh mục gốc; ô gợi ý nói "Cửa hàng chưa bán …".
- Cụm dài thắng cụm ngắn ("túi xách" trước "túi"), nên "túi xách" vẫn bị chặn dù có quần "túi ốp". "áo dài tay" không phải "áo dài". Cụm một từ dễ nhầm khi bỏ dấu ("dép"/"đẹp", "ví", "đầm") chỉ nhận khi gõ có dấu.
- Dịp mới `mua-lanh` (mùa đông, mùa lạnh, giữ ấm, giữ nhiệt, thu đông…) nối sang nỉ, khoác, măng tô, bomber, len, gió, hoodie; không gồm "tay dài" vì sơ mi tay dài không phải đồ giữ ấm. Kiểu `baby-tee` nhận "bay tee", "babytee". Kiểu `jogger` chỉ bật bằng chữ "jogger" để "quần" còn là danh mục, và khớp thêm "ống bo"; không gồm "bo gấu" vì mô tả áo cũng viết.
- Câu có màu và xếp theo độ liên quan: sản phẩm có tên màu đó trong tên lên trước, phần còn lại giữ thứ tự cũ. Khách chọn sắp theo giá hay mới nhất thì không đảo.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Bảo | Muốn demo tìm kiếm hoàn chỉnh trên staging (14/12) | Mở việc này |
| AI nêu | Claude Code (Opus 5.5, 14/12): xét cả mô tả thì "giày" lọt vì mô tả nhắc giày; chỉ xét tên và danh mục | Giữ |
| AI nêu | Đẩy tên màu lên làm D29 "áo thun trắng nữ" mất một sản phẩm có nhãn khỏi top 10 (R@10 1,000 → 0,900) dù nDCG tăng | Chấp nhận, chờ Bảo |
| Người phản biện | Duy, review [PR #231](https://github.com/F-R-E-Y-A/fashion-shop/pull/231) (14/12): "nhẫn" chặn nhầm câu gõ không dấu "ao so mi khong nhan"; chặn rồi mà `facets` vẫn đếm sản phẩm nhắc loại hàng trong mô tả; "tím", "đỏ" khớp nhầm "cổ tim", "bộ đồ" khi đẩy tên màu lên | Sửa cả ba, có bài kiểm thử AC15, AC17 (16/12) |

**Kết luận:** luật tự nhận loại hàng shop chưa bán và trả rỗng có lời giải thích, thay vì nới ra hàng khác hẳn; thêm từ điển cho câu mùa lạnh và tên kiểu hay gõ sai.
**Bằng chứng:** commit [2e2c986](https://github.com/F-R-E-Y-A/fashion-shop/commit/2e2c986), nhánh `task/ph-01-search-demo`, 14/12: [unavailable-items.ts](https://github.com/F-R-E-Y-A/fashion-shop/blob/2e2c986/apps/api/src/modules/products/search/unavailable-items.ts), bước chặn trước khi nới [catalog-engine.ts:498](https://github.com/F-R-E-Y-A/fashion-shop/blob/2e2c986/apps/api/src/modules/products/search/catalog-engine.ts#L498). `npx vitest run src/modules/products/search/` (apps/api) → 13 tệp, 209 bài xanh; bài mới gắn `UC-03.2/AC15`–`AC17` ở `catalog-engine.spec.ts`, `unavailable-items.spec.ts`. Web: `SearchPage.test.tsx`, `overlay-groups.test.ts` thêm bài AC15.

| Chỉ số (`npm run search:eval:v2 -w apps/api -- --modes=rules --set=all`, DB cục bộ 300 sản phẩm, nhãn nháp) | Trước (`b366f9e`) | Sau |
|---|---|---|
| Dev 45 câu có nhãn: Recall@10 / MRR / nDCG@10 | 0,843 / 0,855 / 0,783 | 0,887 / 0,919 / 0,855 |
| Dev: câu âm trả 0 | 3/5 | 5/5 |
| Test 27 câu có nhãn (không hiệu chỉnh): Recall@10 / MRR / nDCG@10 | 0,862 / 0,860 / 0,781 | 0,862 / 0,860 / 0,801 |
| Test: câu âm trả 0 | 1/3 | 3/3 |
| p95 nóng, dev (dao động 33–36 ms giữa các lần chạy) | 34,9 ms | 33,3 ms |

Câu đổi nhiều nhất (dev, R@10/MRR): D39 "áo giữ ấm mùa đông" 0/0 → 1,0/1,0; D30 "áo tím than" 0,1/0,14 → 0,6/1,0; D28 "bay tee" 0/0 → 0,33/1,0; D25 "quần jogger" 0,25 → 0,5. Câu âm sửa được: D48 "giày thể thao nam" (3 → 0), D49 "túi xách nữ" (148 → 0), T28 "áo dài truyền thống" (186 → 0), T30 "vest nam công sở" (1 → 0).

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp và Render tự triển khai, gõ trên staging "túi xách nữ", "giày thể thao nam" ra "Cửa hàng chưa bán …" và 0 sản phẩm; "áo giữ ấm mùa đông" ra đồ nỉ, áo khoác ở đầu; "áo tím than" ra sản phẩm có "tím than" trong tên ở đầu.
Thực tế: (điền sau khi kiểm trên staging).

### Điều kiện xem lại
Bảo duyệt xong 80 nhãn và số đo đổi chiều; shop nhập loại hàng mới mà tên không chứa cụm trong danh sách; bật được ngữ nghĩa trên staging; khách than "chưa bán" chặn nhầm hàng đang có.

<a id="adr-230"></a>
## 2026-12-18 · ADR-230 — Sửa từ gõ sai trước khi hiểu câu bằng từ vựng của chính catalog, và không bày cả danh mục khi một cụm trong câu không khớp

**Loại:** quyết định · **Phạm vi:** Bảo (PH-01); bộ máy tìm kiếm `apps/api/src/modules/products/search`, trang `/tim-kiem` và ô gợi ý · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- 25 câu thử trên staging ngày 18/12 (catalog staging và DB cục bộ cùng 300 sản phẩm, 300/300 slug trùng; Claude Code chấm theo 10 kết quả đầu; phiên Claude chuẩn bị báo cáo soát lại theo lời Bảo giao ngày 18/12 và đồng ý, Bảo không tự duyệt từng câu): 12 đúng, 9 đúng một phần, 4 sai. Cả bốn câu sai là gõ sai: "ao khaoc nu" ra 2 sơ mi, "quan jen nam" ra 62 quần xếp theo mới nhất, "thăt lung da" ra 0, "legin tap nu" ra 148 sản phẩm nữ.
- Nguyên nhân ở commit `88cb8c2`: `matchTerm` ([catalog-engine.ts:127](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/api/src/modules/products/search/catalog-engine.ts#L127)) chỉ so gần đúng với chữ trong từng sản phẩm, tính đảo hai chữ là hai lỗi ("khaoc" cách "khoac" 2 nhưng cách "khac" trong mô tả 1), bỏ từ dưới 4 chữ ("jen"), tắt khi từ có dấu ("thăt"), và không so với từ của từ điển nên từ gõ sai không bao giờ thành danh mục hay kiểu dáng.
- Bước nới ([catalog-engine.ts:505](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/api/src/modules/products/search/catalog-engine.ts#L505)) bỏ hết từ khoá tự do; còn danh mục thì trả cả danh mục. "áo hoodie", "áo croptop", "áo đi phỏng vấn" đều ra 186 áo xếp theo mới nhất, kèm một dòng "đã bỏ từ khoá tự do".
- Bảo dặn 18/12: không tự viết thêm từ điển.
- Số đo: `npm run search:eval:v2 -w apps/api -- --modes=rules`, DB cục bộ 300 sản phẩm, commit `88cb8c2`, nhãn nháp của [ADR-177](#adr-177): khớp số của [ADR-223](#adr-223).
- Nhãn bộ 80 câu: ngày 18/12 Claude (phiên chuẩn bị báo cáo) duyệt lại theo lời Bảo giao, Bảo không tự duyệt từng nhãn. So với nhãn nháp: 40 câu giữ nguyên, 40 câu sửa, 538 cặp câu–sản phẩm đổi mức. Nhãn đã duyệt nằm trong [bo-cau-v2.json](../../../apps/api/scripts/search-eval/bo-cau-v2.json) (`status: "ai-duyet"`, người duyệt ghi ở trường `duyet`), bản để đọc ở [duyet-nhan.md](../../../apps/api/scripts/search-eval/duyet-nhan.md). Số đo dưới đây ghi cả hai bộ nhãn; số cũ trong ADR-223 là số theo nhãn nháp.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Nới ngưỡng trong `matchTerm` | Sửa ít dòng | Từ gõ sai vẫn không thành danh mục; so trong từng sản phẩm nên "khaoc" vẫn khớp "khác" của mô tả; không nói được cho khách cửa hàng đã hiểu thành gì | Được |
| **B. Sửa từ ở mức câu, trước bước từ điển (chọn)** | Từ đã sửa đi đúng đường của từ gõ đúng (danh mục, kiểu dáng, màu); báo lại được cho khách; từ vựng lấy từ từ điển và tên sản phẩm đang có, shop nhập hàng mới thì tự có thêm | Thêm hai tệp hàm thuần; vẫn có sửa nhầm (đo bên dưới) | Được: không truyền từ vựng thì câu được hiểu như cũ |
| C. Để ngữ nghĩa gánh lỗi gõ | Không viết luật | Staging đang `SEARCH_SEMANTIC=off`; luật trả rỗng thì ngữ nghĩa không gộp hạng ([UC-03.2/AC8](use-cases.md)) nên "thăt lung da" vẫn rỗng | Được |
| D. Từ điển chính tả hay dịch vụ ngoài | Phủ rộng hơn tên sản phẩm | Tra ngày 18/12 không thấy nguồn mở tiếng Việt nào có từ vựng thời trang dùng được; thêm phụ thuộc và phải giữ tay | Được |
| Không làm gì | Không tốn công | 4/25 câu gõ sai ra kết quả sai | Được |

**Chọn B** vì lỗi nằm ở chỗ từ gõ sai không tới được từ điển; A và C không chữa chỗ đó. Trade-off chấp nhận: một phần nhỏ từ thật ngoài từ vựng bị sửa nhầm, nên giao diện luôn nói đang tìm theo từ nào.

Chi tiết:
- Từ vựng ([typo-correction.ts](../../../apps/api/src/modules/products/search/typo-correction.ts), `buildLexicon`): ứng viên để sửa thành là từ của từ điển (tên và alias danh mục, kiểu dáng, dịp mặc, màu) và từ trong tên sản phẩm, tên danh mục. Từ chỉ có trong mô tả, từ dừng và loại hàng chưa bán chỉ để nhận "từ đã biết", không làm ứng viên. Dựng một lần cho mỗi lần nạp catalog (`lexiconFor`); p95 của cả lượt tìm không đổi (bảng dưới).
- Một từ chỉ bị sửa khi nó không phải từ đã biết, không là phần đầu của một từ đã biết (khách gõ dở "kho", "sơ m") và không phải âm tiết tiếng Việt đúng chính tả ([vi-syllable.ts](../../../apps/api/src/modules/products/search/vi-syllable.ts): phụ âm đầu, vần, luật đặt dấu). Luật cuối tách "khaoc", "jen", "thăt" (không thể là từ thật) khỏi "tiệc", "sọt", "trẻ" (từ thật mà shop không có). Ngoại lệ duy nhất: lẫn hỏi ngã ("nử" thành "nữ") khi bản đổi dấu có trong từ vựng.
- Khoảng cách: thêm, bớt, thay một chữ hay đảo hai chữ kề nhau đều là một lỗi. Từ 3 chữ chỉ nhận gõ thiếu và đảo chữ; 4 đến 6 chữ nhận một lỗi; từ 7 chữ nhận hai lỗi; chữ cái đầu phải đúng; ứng viên từ 6 chữ được so thêm bản gộp chữ lặp ("legin" cách "leging" một lỗi). Bằng nhau thì ưu tiên từ của từ điển, rồi từ có trong nhiều tên sản phẩm hơn.
- Từ gõ có dấu so trên dạng tách dấu: thiếu dấu thanh hay đặt dấu sai nguyên âm là một lỗi ("thăt", "aó"). Không bỏ hẳn dấu rồi khớp, vì "cưới" sẽ thành "cuối", "đám" thành "đậm".
- `matchTerm` giữ nguyên làm lớp thứ hai: từ gõ sai mà vẫn là âm tiết hợp lệ ("thum", "khoat") không bị sửa ở mức câu nhưng vẫn khớp gần đúng trong từng sản phẩm như trước.
- Phản hồi thêm `interpretation.corrections`; chip vẫn giữ chữ khách gõ nên bấm bỏ chip là bỏ đúng chữ đó. Trang `/tim-kiem` và ô gợi ý nói "Đang tìm “khoác” thay cho “khaoc”".
- Nới: bỏ riêng từ khoá không khớp gì trước ("sơ mi nữ dài tây" bỏ "tây", giữ "dài"), cụm không sản phẩm nào khớp ghi vào `unmatched`. Bỏ cụm không khớp mà câu chỉ còn danh mục hay đối tượng thì `items` rỗng và `related` đưa tối đa 8 gợi ý của phần còn lại, kèm tổng số và câu còn lại để khách mở cả danh mục nếu muốn. Nới vì giá, màu hay cỡ ("polo nữ trắng dưới 1k") giữ như cũ.
- Có điểm ngữ nghĩa thì `related` xếp theo độ gần nghĩa nhưng vẫn là gợi ý, không thành kết quả: giữ [UC-03.2/AC8](use-cases.md). Ca kiểm AC5 vì thế đổi câu mẫu sang "áo đi làm"; "áo mặc khi trời mưa" nay là ca kiểm AC19.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Bảo | 18/12: tìm kiếm trên staging chưa tốt, không tự tạo từ điển; duyệt làm phần sửa gõ sai và bước nới | Mở việc này |
| AI nêu | Claude Code (Fable 5.2, 18/12): bản đầu chưa có luật âm tiết sửa nhầm 5/19 từ thật trong các bộ câu của kho ("tiec" thành "tiết", "hoc" thành "hoặc") và 10,0% từ ngoài kho | Thêm luật âm tiết: còn 1/19 và 2,6% |
| AI nêu | Luật âm tiết làm lỗi dấu tổng hợp chỉ còn sửa được 36,6% (trước 72,9%): "quân" là âm tiết hợp lệ nên không thành "quần" | Chấp nhận, chờ Bảo |
| AI sai | Claude Code ghi T20 "đồ đi học cho nữ" mất điểm (Recall@10 1,000 → 0 theo nhãn nháp) vì 47 nhãn nháp là áo thun nữ trùng với danh sách bản cũ bày ra. Chạy lại bản `88cb8c2`: 10 món đầu của bản cũ là 10 quần short nữ, nhãn nháp cho mức 1 | Claude Code bắt khi đo lại bằng nhãn đã duyệt: quần short không tính là đồ đi học, T20 bằng 0 ở cả trước và sau |
| Người phản biện | Claude, phiên chuẩn bị báo cáo, theo lời Bảo giao 18/12: duyệt nhãn 80 câu và soát 10 kết quả đầu của 25 câu; đồng ý 15 / 10 / 0. Sửa một số: kho có 13 sơ mi nam tay ngắn chứ không phải 11, nên "so mj nam tay ngan" ra 8/13 và lẫn một quần short | Ghi nhận; nhãn đã duyệt đưa vào `bo-cau-v2.json` |
| AI nêu | "quan jen nam" sau khi sửa cho đúng kết quả của "quan jean nam", nhưng 3 món đầu vẫn là short jeans: lỗi thứ tự có sẵn, chung với "quần bò nữ" | Để việc xếp hạng sau |
| Người phản biện | [TBD — hỏi Duy khi mở pull request] | |

**Kết luận:** từ gõ sai được sửa ở mức câu bằng từ vựng lấy từ từ điển và tên sản phẩm, có báo lại cho khách; cụm không khớp được gọi tên, và câu chỉ còn danh mục hay đối tượng thì trả gợi ý tách riêng thay vì cả danh mục.
**Bằng chứng:** nhánh `task/ph-01-search-typo-relax` trên `88cb8c2`, chưa commit, ngày 18/12: [typo-correction.ts](../../../apps/api/src/modules/products/search/typo-correction.ts), [vi-syllable.ts](../../../apps/api/src/modules/products/search/vi-syllable.ts), bước sửa trong [parse-query.ts](../../../apps/api/src/modules/products/search/parse-query.ts), bước nới trong [catalog-engine.ts](../../../apps/api/src/modules/products/search/catalog-engine.ts). `npm run check` → thoát mã 0 (API 118 tệp, 1 170 bài; web 109 tệp, 1 184 bài); `npx vitest run --project http test/catalog-search.http.spec.ts` → 48 bài xanh; bài mới gắn `UC-03.2/AC18`, `AC19`, `AC20`, `BR2` ở `typo-correction.spec.ts`, `vi-syllable.spec.ts`, `catalog-engine.spec.ts`, `parse-query.spec.ts`. Web: `SearchPage.test.tsx`, `overlay-groups.test.ts` thêm bài AC18, AC19.

| Chỉ số (`npm run search:eval:v2 -w apps/api -- --modes=rules`, DB cục bộ 300 sản phẩm) | Trước (`88cb8c2`) | Sau |
|---|---|---|
| 25 câu thử ngày 18/12, chấm lại cùng tiêu chí: đúng / một phần / sai | 12 / 9 / 4 | 15 / 10 / 0 |
| Nhãn Claude duyệt 18/12, dev 45 câu có nhãn: Recall@10 / MRR / nDCG@10 | 0,922 / 0,967 / 0,887 | 0,922 / 0,967 / 0,887 |
| Nhãn Claude duyệt 18/12, test 27 câu có nhãn (không hiệu chỉnh) | 0,853 / 0,874 / 0,810 | 0,864 / 0,893 / 0,824 |
| Nhãn nháp, dev 45 câu có nhãn | 0,887 / 0,919 / 0,855 | 0,887 / 0,919 / 0,855 |
| Nhãn nháp, test 27 câu có nhãn | 0,862 / 0,860 / 0,801 | 0,858 / 0,856 / 0,817 |
| Câu âm trả 0: dev, test | 5/5, 3/3 | 5/5, 3/3 |
| p95 nóng: dev, test | 31,2 ms, 34,5 ms | 33,0 ms, 32,9 ms |

Theo nhãn đã duyệt, bộ test đổi ở hai câu: T05 "sơ mi nữ dài tây" Recall@10 0,700 → 1,000 (chỉ bỏ "tây") và T21 MRR 0,111 → 0,100; T20 "đồ đi học cho nữ" bằng 0 ở cả hai bản. Theo nhãn nháp thì đổi ba câu: T05 0,100 → 1,000, T20 1,000 → 0, T21 như trên. Bản `88cb8c2` đo lại bằng nhãn đã duyệt như sau: xuất mã bằng `git archive 88cb8c2`, build, đặt tệp nhãn đã duyệt vào rồi chạy `run-v2.ts --modes=rules`; cùng bản đó chạy với nhãn nháp ra đúng số cũ. Chế độ lai e5-small trên mã sau khi sửa, nhãn đã duyệt (tham khảo, staging đang tắt ngữ nghĩa): dev 0,889 / 0,980 / 0,886, test 0,862 / 0,911 / 0,840. Trong 25 câu: "ao khaoc nu" 2 → 10 áo khoác nữ, "thăt lung da" 0 → 1 thắt lưng, "legin tap nu" 148 → 2 legging tập, "quan jen nam" 62 → 25 quần jeans nam (còn lỗi thứ tự nên tính một phần).

Chọn ngưỡng bằng `npm run search:eval:typo -w apps/api -- --words=<tệp từ ngoài kho>` ([typo-bench.ts](../../../apps/api/scripts/search-eval/typo-bench.ts)), cùng DB và ngày. Lỗi là lỗi tổng hợp trên 522 từ của từ vựng, không phải câu khách thật: số để so các cấu hình với nhau. Từ ngoài kho là 9 624 từ trong tên giá trị thuộc tính tiếng Việt của Shopify product taxonomy (`data/localizations/values/vi.yml`), không đưa vào kho. Mỗi ô lỗi ghi "% sửa đúng / % sửa thành từ khác".

| Cấu hình | Một lỗi, từ 4 chữ | Một lỗi, từ tới 3 chữ | Hai lỗi, từ 7 chữ | Lỗi dấu | Từ thật trong bộ câu bị sửa | Từ thật ngoài kho bị sửa |
|---|---:|---:|---:|---:|---:|---:|
| Không luật âm tiết | 90,1 / 9,9 | 25,6 / 5,5 | 75,5 / 2,7 | 72,9 / 2,9 | 5/19 | 10,0% |
| **Đang dùng** | 87,9 / 8,5 | 18,7 / 3,2 | 80,7 / 2,9 | 36,6 / 0,3 | 1/19 | 2,6% |
| Từ 3 chữ cho thay chữ | 87,9 / 8,5 | 50,8 / 26,6 | 80,7 / 2,9 | 35,8 / 1,1 | 2/19 | 5,6% |
| Tối thiểu 4 chữ | 64,9 / 2,3 | 0 / 0 | 80,7 / 2,9 | 36,8 / 0,0 | 1/19 | 0,8% |
| Hai lỗi từ 6 chữ | 87,9 / 8,5 | 18,7 / 3,2 | 93,3 / 5,2 | 36,6 / 0,3 | 1/19 | 3,4% |
| Hai lỗi từ 8 chữ | 87,9 / 8,5 | 18,7 / 3,2 | 38,8 / 1,5 | 36,6 / 0,3 | 1/19 | 2,5% |
| Không bắt cùng chữ đầu | 87,2 / 9,2 | 18,6 / 3,6 | 80,6 / 3,1 | 36,6 / 0,3 | 1/19 | 3,3% |
| Từ trong mô tả cũng là ứng viên | 83,6 / 12,2 | 18,3 / 4,5 | 80,1 / 2,5 | 36,8 / 0,6 | 1/19 | 3,2% |

Tối thiểu 4 chữ sửa nhầm ít nhất nhưng bỏ "jen"; hai lỗi từ 6 chữ sửa thêm được từ dài nhưng sửa nhầm tăng. Từ thật duy nhất trong bộ câu còn bị sửa là "shot" thành "short".

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp và Render tự triển khai, gõ trên staging "ao khaoc nu" ra 10 áo khoác nữ kèm dòng "Đang tìm “khoác” thay cho “khaoc”"; "thăt lung da" ra thắt lưng da; "áo hoodie" ra "Không tìm thấy “hoodie”" với 0 kết quả và một khối "Gợi ý gần nhất" tối đa 8 áo.
Thực tế: (điền sau khi kiểm trên staging).

### Điều kiện xem lại
Bảo tự soát nhãn và thấy khác bản Claude duyệt; nhật ký `search_query_logs` cho thấy khách gõ từ thật bị sửa nhầm; shop nhập hàng có tên tiếng Anh ngắn làm tăng sửa nhầm; bật ngữ nghĩa trên staging (khi đó xét cho `related` thành kết quả có xếp hạng); cần sửa lỗi thiếu dấu ở âm tiết hợp lệ ("quân áo").

<a id="adr-235"></a>
## 2026-12-18 · ADR-235 — Tìm kiếm chỉ hỏi Inventory danh sách biến thể hết hàng, không đọc tồn của cả catalog ở mỗi lượt

**Loại:** quyết định · **Phạm vi:** Bảo (PH-01) `apps/api/src/modules/products/search`; thêm một hàm đọc vào `apps/api/src/modules/inventory` của Duy · **Trạng thái:** đề xuất · **Người quyết:** Bảo; Duy xem hàm mới của Inventory · **Commit:** (điền khi thi hành)

### Hiện trạng
- Ở commit `88cb8c2`, mỗi lượt `GET /api/products?search=` và mỗi lượt gợi ý khi gõ gọi `withLiveStock` ([catalog-search.service.ts:347](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/api/src/modules/products/search/catalog-search.service.ts#L347)): `getAvailableQuantities` với mã của mọi biến thể trong catalog, tức hai câu lệnh mang danh sách `IN` 3 515 mã, rồi dựng lại 300 sản phẩm trong bộ nhớ.
- Bộ máy chỉ dùng kết quả đó ở hai chỗ: lọc cỡ và đếm facet màu/cỡ, qua cờ `inStock` của biến thể ([catalog-engine.ts:182](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/api/src/modules/products/search/catalog-engine.ts#L182)). Số lượng chỉ cần cho trạng thái tồn trên thẻ của tối đa 20 sản phẩm một trang.
- Đo ngày 18/12 trên M1 Pro, DB cục bộ 300 sản phẩm, chế độ luật, 113 câu × 5 vòng = 565 lượt `list()` với `facets=true`, bọc thời gian từ ngoài bằng một tệp đo tạm không đưa vào kho: cả lượt p50 28,8 ms, p95 53,2 ms; riêng hai câu lệnh tồn kho p50 24,4 ms, p95 42,7 ms, tức 85% một lượt. Lọc, chấm điểm và đếm facet p50 1,7 ms.
- Staging (Render Free 0,1 CPU) ngày 18/12, số của phiên chuẩn bị báo cáo: tìm kiếm trung vị 1 497 ms, 6/10 lượt trên 1 giây; liệt kê bằng SQL trung vị 419 ms. Phần đọc tồn kho chiếm bao nhiêu trên staging thì chưa đo (suy luận: cùng tỉ lệ thì là phần lớn nhất).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Đệm tồn của cả catalog trong bộ nhớ theo thời hạn | Không thêm hàm vào Inventory | Lọc cỡ có thể lệch tồn thật trong thời hạn đệm; lượt đầu sau mỗi hạn vẫn chậm như cũ | Được |
| B. Đệm theo `getAvailabilityRevision()` | Không lệch khi có ghi tồn | Thêm một câu lệnh mỗi lượt để hỏi revision; mọi lần giữ hàng hay nhả hàng đều làm đệm hết hạn và lượt kế tiếp đọc lại cả 3 515 biến thể | Được |
| **C. Hỏi Inventory tập biến thể hết hàng bằng một câu lệnh; tồn của thẻ đọc riêng cho sản phẩm của trang (chọn)** | Không đệm nên không lệch; câu lệnh không mang danh sách mã và thường trả vài dòng; không còn dựng lại 300 sản phẩm khi không có gì hết hàng | Thêm một hàm vào hợp đồng Inventory; một lượt tìm thành ba câu lệnh nhỏ thay cho hai câu lệnh lớn; tập hết hàng và tồn của thẻ đọc ở hai thời điểm cách nhau vài mili giây | Được: trả `withLiveStock` về cách cũ, hàm mới không ai gọi thì xoá |
| Không làm gì | Không đổi mã | Tìm kiếm giữ nguyên phần chậm nhất | |

**Chọn C** vì giữ nguyên luật "lọc cỡ theo tồn khả dụng hiện tại" của UC-03.3/AC3 mà không cần đệm. Trade-off chấp nhận: Catalog phụ thuộc thêm một hàm của Inventory; câu lệnh mới viết bằng SQL thô nên điều kiện giữ hàng còn hiệu lực phải giữ khớp tay với `getAvailableQuantities`, có bài kiểm thử trên DB thật so hai hàm.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Phiên chuẩn bị báo cáo hỏi tìm kiếm chậm ở đâu trước khi chọn giữ bộ máy hay viết lại bằng SQL | Đo từng phần: bộ máy trong bộ nhớ không phải chỗ chậm, đọc tồn kho mới là chỗ chậm |
| AI gợi ý | Claude Code (Fable 5.2): phương án C và câu lệnh gộp | giữ; Bảo đồng ý sửa ngày 18/12 |
| AI sai | Claude Code xoá nhánh "số lượng đã đọc sẵn" của `withProductStock` vì tưởng không còn ai dùng | `tsc` báo `looks.service.ts:188` còn truyền tham số đó; đã trả `stock.ts` về nguyên trạng |

**Kết luận:** tìm kiếm và gợi ý hỏi `getOutOfStockVariantIds()` một lần mỗi lượt để gắn cờ hết hàng; trạng thái tồn trên thẻ đi đường `getStockStatuses` sẵn có cho đúng các sản phẩm được trả về.
**Bằng chứng:** [inventory.service.ts](../../../apps/api/src/modules/inventory/inventory.service.ts) hàm `getOutOfStockVariantIds`; [catalog-search.service.ts](../../../apps/api/src/modules/products/search/catalog-search.service.ts) hàm `withLiveStock`. Cùng máy, cùng DB, cùng bộ 565 lượt, đơn vị ms:

| Chỉ số | Trước p50 | Trước p95 | Sau p50 | Sau p95 |
|---|---:|---:|---:|---:|
| Cả lượt `list()` có facet | 28,8 | 53,2 | 10,1 | 19,0 |
| Câu lệnh tồn của cả catalog | 24,4 | 42,7 | 2,1 | 3,2 |
| Tồn của thẻ trên trang | 0 (dùng lại) | 0 | 4,7 | 8,3 |
| Gắn cờ vào 300 sản phẩm | 0,44 | 0,61 | 0,00 | 0,01 |
| CPU của tiến trình API mỗi lượt | 20,5 | 29,2 | 3,3 | 10,4 |
| Lượt phải nạp lại catalog (40 lượt) | 125,8 | 168,3 | 98,8 | 108,6 |

`npm run search:eval:v2 -w apps/api -- --modes=rules`: kết quả từng câu của 80 câu giống hệt trước khi sửa (so lúc bộ câu còn nhãn nháp), nên Recall@10, MRR, nDCG@10 không đổi; theo nhãn đã duyệt của [ADR-230](#adr-230) là dev 0,922 / 0,967 / 0,887, test 0,864 / 0,893 / 0,824, câu âm 5/5 và 3/3. p95 nóng 33,0 và 32,9 ms xuống 10,0 và 9,1 ms. DB cục bộ lúc đo không có biến thể nào hết hàng; trường hợp có hết hàng do bài `UC-03.3/AC3 Issue #192` trong [catalog-search.http.spec.ts](../../../apps/api/test/catalog-search.http.spec.ts) và bài tồn khả dụng trong [cart-live.http.spec.ts](../../../apps/api/test/cart-live.http.spec.ts) kiểm trên DB thật.

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp và Render triển khai, đo lại 10 lượt tìm trên staging cùng cách phiên chuẩn bị báo cáo đã đo; trung vị giảm rõ so với 1 497 ms. Giảm bao nhiêu thì chưa biết: máy 0,1 CPU và độ trễ tới DB khác máy đo.
Thực tế: (điền sau khi đo trên staging).

### Điều kiện xem lại
Staging vẫn chậm sau khi gộp (khi đó đo phần nạp lại catalog mỗi 30 giây, hiện tốn khoảng 100 ms và 80 ms CPU ở máy đo); Inventory đổi cách tính tồn khả dụng; số biến thể hết hàng lên tới hàng nghìn; tìm kiếm chuyển sang SQL hoặc pgvector.

<a id="adr-228"></a>
## 2026-12-18 · ADR-228 — Danh sách sản phẩm mặc định xếp "Đề xuất": xen kẽ danh mục con, xáo ổn định theo ngày

**Loại:** quyết định · **Phạm vi:** products (bộ máy tìm kiếm `catalog-engine`), trang danh mục và trang tìm kiếm · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

- Trang danh mục gửi `sort=newest` khi khách chưa chọn (`apps/web/src/features/products/pages/CategoryPage.tsx`); bộ máy xếp theo thứ tự nạp `created_at` giảm dần (`apps/api/src/modules/products/search/catalog-engine.ts`, `SORTS.newest`).
- Dữ liệu nạp theo từng lô danh mục nên các món cùng loại có `created_at` sát nhau: trang Nữ/Nam ra một khối quần rồi mới tới áo.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Xáo ngẫu nhiên mỗi lần gọi | Đơn giản | Phân trang lặp hoặc sót món; danh sách nhảy khi bấm lại | Có |
| **B. "Đề xuất": trong mỗi danh mục con xếp nổi bật, bán chạy, mới; rồi lấy luân phiên mỗi danh mục một món; món cùng vòng xáo bằng băm FNV-1a (id + ngày UTC) (chọn)** | Xen kẽ thật; đổi mỗi ngày nhưng ổn định trong ngày nên phân trang đúng; không thêm cột | Danh mục ít món cạn sớm, cuối danh sách còn khối danh mục nhiều món | Có, đổi mặc định về `newest` |
| C. Cột điểm nổi bật cho admin xếp tay | Kiểm soát hoàn toàn | Thêm migration, việc nhập tay | Có |

**Chọn B.** Trade-off chấp nhận: "Mới nhất" vẫn còn trong hộp sắp xếp cho khách muốn xem hàng mới.

### Kết quả mong đợi → thực tế

Mong đợi: `catalog-engine.spec.ts` (mục ADR-228) xanh; trên staging trang Nữ/Nam xen kẽ áo, quần.
Thực tế: 18/12 kiểm thử đơn vị xanh trên máy; chưa xem trên staging.

### Điều kiện xem lại

Có dữ liệu hành vi đủ lớn để xếp theo mức quan tâm thật, hoặc nhóm làm phương án C.

<a id="adr-240"></a>
## 2026-12-21 · ADR-240 — Catalog và trang chủ trong bộ nhớ chỉ nạp lại khi revision đổi; bản cũ trả ngay, nạp lại ở nền

**Loại:** quyết định · **Phạm vi:** products (`CatalogSearchService`, `HomeService`), mọi trang dùng tìm kiếm và `GET /home` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Catalog trong bộ nhớ chỉ dùng lại khi trùng revision **và** chưa quá 30 giây ([catalog-search.service.ts:199, 384 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/products/search/catalog-search.service.ts#L199)). Quá 30 giây thì request phải chờ nạp lại cả catalog dù không ai sửa gì. Hạn này có để chặn bản thiếu dữ liệu: `catalog_revision_seq` là sequence, tăng trước khi giao dịch commit.
- `GET /home` cache 60 giây theo cùng revision ([home.service.ts:25, 100 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/products/home/home.service.ts#L100)); quá hạn thì chờ dựng lại, mà dựng lại gọi catalog nhiều lần.
- Đo staging 21/12 ở 97afcac (`node tools/perf/staging-latency.mjs --pause=35 --rounds=3`): khi ấm trung vị 98–120 ms; lượt đầu sau 35 giây nghỉ 2 983–4 302 ms, lượt ngay sau 89–106 ms. Đây đúng là điều kiện xem lại của [ADR-235](#adr-235).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Kéo hạn lên vài phút | Ít lần chờ hơn | Vẫn có người chờ 3–4 giây; bản thiếu dữ liệu sống lâu hơn | Được |
| **B. Trùng revision thì luôn dùng bản đang có; bản nạp ngay sau khi revision đổi được kiểm lại một lần ở nền sau 30 giây, đã kiểm lại thì vẫn nạp lại ở nền sau 5 phút; vòng đọc revision 10 giây ở nền nạp sẵn bản mới; nạp sẵn khi khởi động; trang chủ quá hạn trả bản cũ, dựng lại ở nền (chọn)** | Không request nào chờ nạp vì hết hạn; admin sửa sản phẩm thì khoảng 10 giây sau bản mới đã nằm sẵn | Một câu `SELECT` revision mỗi 10 giây, một lần nạp ở nền mỗi 5 phút; bản thiếu dữ liệu (rất hiếm) sống tới lần kiểm lại; số đã bán trễ tới 5 phút | Được: hằng số trong `catalog-search.service.ts` |
| C. `LISTEN/NOTIFY` của Postgres sau commit | Biết đổi ngay khi commit | Thêm kết nối giữ mở, trigger mới; Render Free có thể cắt kết nối rảnh | Được |
| Không làm gì | — | Khách đầu tiên sau mỗi quãng vắng chờ 3–4 giây | — |

**Chọn B** vì bỏ được lần chờ mà vẫn giữ lý do của hạn 30 giây: bản nạp sát lúc revision đổi được kiểm lại một lần, chỉ là kiểm ở nền. Trade-off chấp nhận: sau khi kiểm lại thì bản giữ tới khi revision đổi hoặc qua 5 phút (`CATALOG_REFRESH_MS`). Mốc 5 phút có vì số đã bán (`soldCount`, sắp xếp Bán chạy) đọc từ `stock_movements`, bảng không có trigger tăng revision; trước PR này hạn 30 giây làm mới nó, nay chậm nhất 5 phút. Bảng khác mà trigger bỏ sót cũng chỉ trễ tới 5 phút.

Ba chốt chống chồng lượt: vòng đọc nền bỏ lượt khi lượt trước chưa xong (CSDL chậm hơn 10 giây) và bỏ lượt khi không đọc được revision, không nạp catalog không cache như request; chỉ lần nạp hiện hành được ghi cache, lần nạp cho revision cũ xong muộn thì bỏ; trang chủ cũng vậy, và `invalidate()` làm lần dựng đang chạy không ghi vào nữa.

Bài kiểm thử (`NODE_ENV=test`) không bật nạp sẵn và vòng đọc nền, để bài tự điều khiển lúc nạp; `HomeService` trong môi trường test vẫn tắt cache như trước.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5, 20/12): đo trên staging thấy lượt chậm luôn rơi sau 30 giây nghỉ, đề xuất trả bản cũ và nạp nền | giữ |
| Câu hỏi phản biện | Vì sao không bỏ hẳn hạn 30 giây? | Vì sequence tăng trước commit: bỏ hẳn thì bản thiếu dữ liệu có thể sống mãi; kiểm lại một lần là đủ |
| Người duyệt | Duy (review PR #253, 21/12): vòng 10 giây không có cờ chống chồng lượt và gọi `loadCatalog()` không cache khi không đọc được revision; lần nạp/dựng cũ xong sau lần mới thì ghi đè cache; số đã bán không còn tự làm mới | sửa cả ba: cờ `polling`, chỉ lần hiện hành ghi cache, mốc làm mới 5 phút |

**Kết luận:** request không bao giờ chờ nạp catalog chỉ vì hết hạn; chỉ chờ khi revision vừa đổi mà vòng nền chưa kịp nạp.
**Bằng chứng:** sáu bài `ADR-240` trong `catalog-search.service.spec.ts` và năm bài trong `home/home.service.spec.ts`; bốn bài thêm và một bài sửa sau review đều đỏ trên mã trước khi sửa; `npm run check` xanh 21/12 sau review (API 1 227 bài, web 1 217 bài). Chất lượng tìm kiếm không đổi: `npm run search:eval:v2 -w apps/api -- --modes=rules` ra dev 0,922 / 0,967 / 0,887, test 0,864 / 0,893 / 0,824 như [ADR-230](#adr-230).

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp, chạy lại `node tools/perf/staging-latency.mjs`; lượt đầu sau 35 giây nghỉ gần bằng lúc ấm (dưới 300 ms).
Thực tế: (điền sau khi đo trên staging).

### Điều kiện xem lại
Còn lượt chậm sau quãng nghỉ (khi đó xem Render có ngủ hay CPU bị bóp); sắp xếp Bán chạy cần tươi hơn 5 phút; catalog lớn tới mức nạp lại ở nền làm chậm request đang chạy; nhóm thêm bảng catalog mới mà quên trigger revision.

<a id="adr-245"></a>
## 2026-12-21 · ADR-245 — Tìm kiếm xếp hạng bằng BM25F trên chỉ mục ngược trong bộ nhớ, cập nhật từng phần; tham số chọn bằng leo toạ độ trên bộ dev

**Loại:** quyết định · **Phạm vi:** products (`catalog-engine.ts`, `search-index.ts`, `bm25f.ts`, `CatalogSearchService`), mọi đường dùng bộ máy tìm kiếm (`GET /api/products?search=`, gợi ý, chip gợi ý) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Điểm khớp từ là hằng số: 3 nếu từ nằm trong tên, 1 nếu trong văn bản, 0,6 nếu gõ sai một hai chữ; nhóm đồng nghĩa lấy điểm cao nhất; dịp mặc chặn ở 1,5 ([catalog-engine.ts:127–143, 221–238 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/products/search/catalog-engine.ts#L127)). Từ hiếm và từ phổ biến nặng như nhau; nhiều sản phẩm bằng điểm nên thứ tự trong nhóm bằng điểm là "mới nhất".
- Khớp từ bằng `String.includes` trên văn bản của **từng** sản phẩm, mỗi lượt quét cả catalog. Câu loại hàng chưa bán chuẩn hoá lại tên của cả catalog ở mỗi lượt ([unavailable-items.ts:95 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/products/search/unavailable-items.ts#L95)). Đếm facet chạy ở mọi lượt kể cả khi không ai đọc.
- GVHD muốn phần tìm kiếm nói được "AI ở mức thuật toán, không phải LLM"; Bảo chọn làm bậc 1 (BM25F, học tham số) và mức A (cổng chỉ mục, cập nhật từng phần, đo 10k/50k) trước, giữ bộ hiểu câu và từ điển (kế hoạch 20/12).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ điểm cố định, chỉ thêm chỉ mục | Nhanh hơn | Thứ hạng không đổi; không có gì để "học" | Được |
| **B. BM25F (Robertson, Zaragoza, Taylor 2004) trên chỉ mục ngược tự viết; nhóm đồng nghĩa tính như một từ; tham số chọn bằng leo toạ độ trên dev; chỉ mục cập nhật từng phần theo mã băm (chọn)** | Thứ hạng có cơ sở (idf, bão hoà, chuẩn hoá độ dài); giải thích được từng công thức; nhanh hơn 5–30 lần; cổng `SearchIndex` để thay chỉ mục ngoài sau này | Thêm khoảng 400 dòng mã; bộ nhớ chỉ mục 23 MB ở 10k, 108 MB ở 50k sản phẩm | Được: `BM25F_PARAMS` và cổng `SearchIndex` |
| C. PostgreSQL `tsvector` hay `pg_trgm` | Không giữ chỉ mục trong RAM | Không có từ điển tiếng Việt; phải viết lại bộ hiểu câu, nới dần, facet thành SQL; staging chưa bật `pg_trgm` | Khó |
| D. OpenSearch | Chỉ mục chuyên dụng, BM25 sẵn | Thêm một dịch vụ phải trả tiền hoặc tự nuôi; quá cỡ với 300 sản phẩm | Được |

**Chọn B.** Trade-off chấp nhận: chỉ mục nằm trong RAM của từng tiến trình API; nhiều tiến trình thì mỗi tiến trình một bản.

Cách chấm: mỗi nhóm từ (một từ tự do, hay một nhóm đồng nghĩa của từ điển như "thể thao, coolmax, airycool") là **một** từ của BM25F: cộng tf các từ trong nhóm, df là số sản phẩm khớp bất kỳ từ nào (cách `SynonymQuery` của Lucene). Bốn trường: tên, danh mục, thuộc tính (đối tượng, màu, chất liệu, phom), mô tả. Dịp mặc đã gán cho sản phẩm (ADR-216) là một trường ảo cộng vào tf trước khi bão hoà. Sản phẩm chỉ khớp gõ sai một hai chữ (UC-03.2/BR2) nhận tf cố định `typo` và tính chung df với cả nhóm, cùng ý với Lucene trộn df của các từ mở rộng gõ sai (`TopTermsBlendedFreqScoringRewrite`) để từ gần đúng hiếm không được idf cao; điểm gõ sai còn bị kẹp dưới 0,99 lần điểm khớp đúng thấp nhất của nhóm, giữ UC-03.2/AC21 cả khi từ khớp đúng chỉ nằm trong mô tả rất dài. Các nhóm vẫn là VÀ, nên tập sản phẩm khớp, nới dần, chặn hàng chưa bán, câu âm không đổi; chỉ thứ tự đổi.

Chỉ mục: mỗi từ trỏ tới danh sách sản phẩm (slot) kèm tf bốn trường gói 8 bit một trường; hai bảng từ có dấu và không dấu giữ luật UC-03.2/BR2. Từ một chữ khớp đầu từ bằng tìm nhị phân trên bảng từ đã sắp; cụm nhiều chữ lấy ứng viên từ danh sách của chữ đầu rồi đếm lại cụm. Gõ sai quét bảng từ (vài nghìn từ) thay vì quét từng sản phẩm. `sync` băm nội dung từng sản phẩm, chỉ đánh lại sản phẩm mới hay đã sửa, gỡ sản phẩm đã mất; slot của sản phẩm đã gỡ dọn khi quá một phần tư. Service giữ một chỉ mục qua các lần nạp catalog ([ADR-240](#adr-240)); engine trả điểm theo id nên request đang giữ bản catalog cũ vẫn đúng. Chỉ mục chỉ đi tới: mỗi lần nạp catalog mang số thứ tự, chỉ lần bắt đầu sau lần đã đồng bộ mới được đồng bộ; lần nạp cũ xong muộn (xem chốt chồng lượt ở [ADR-240](#adr-240)) dùng chỉ mục mới hơn, vẫn đúng vì engine trả điểm theo id.

Học tham số: leo toạ độ (Metzler và Croft 2007) trên 12 tham số (k1, trọng số và b của bốn trường, gõ sai, dịp mặc, nổi bật), mục tiêu nDCG@10 trung bình của bộ **dev**, chỉ đổi khi tăng ít nhất 0,001 vì 45 câu dev có nhãn là ít. Kết quả: không tham số nào đạt ngưỡng, giữ giá trị mặc định của tài liệu gốc (k1 = 1,2, b = 0,75; tên 3, danh mục 2, thuộc tính và mô tả 1). Độ nhạy (đo lại 22/12 sau bản sửa gõ sai): trọng số tên dao động nhiều nhất (nDCG@10 dev 0,889 tới 0,903 trên lưới 1–12), rồi trọng số danh mục (0,898–0,903) và b của tên (0,899–0,903); chín tham số còn lại dao động dưới 0,002, và không giá trị nào hơn mặc định quá 0,001. Bộ **test** không dùng để chọn.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5, 21/12): BM25F, chỉ mục ngược, leo toạ độ, cổng `SearchIndex`, giữ nguyên tập khớp để chỉ đổi thứ hạng | giữ |
| AI sai | Bản đầu lấy điểm cao nhất giữa các từ đồng nghĩa, mỗi từ một idf riêng. So từng câu với mốc thì "đồ chạy bộ nam" tụt nDCG 0,561 → 0,176, "đồ đi chơi mùa hè nam" 0,708 → 0,586: từ mở rộng hiếm "coolmax" trong tên quần jeans kéo jeans lên đầu nhóm "thể thao" | Claude tự bắt khi so từng câu; sửa thành nhóm đồng nghĩa là một từ; chưa ghi `H-NN` trong sổ lỗi AI ở kho docs |
| Review (Duy, 22/12, trên c8f5692) | Khớp gõ sai lấy idf riêng theo số sản phẩm gõ sai: từ gần đúng hiếm ("pollo"; "thun" khớp "than" trong "tím than") có idf lớn, đứng trên mọi sản phẩm khớp đúng từ phổ biến, trái UC-03.2/AC21. Bài kiểm cũ chỉ có một sản phẩm mỗi bên nên df bằng nhau, không lộ | Sửa: df chung cả nhóm, kẹp điểm gõ sai dưới khớp đúng; thêm hai bài kiểm (5 sản phẩm khớp đúng với 1 gõ sai; khớp đúng chỉ trong mô tả dài), đỏ trên mã cũ. Cùng loại lỗi với dòng "AI sai" ở trên (idf riêng cho từ mở rộng); lần này Claude không tự bắt, Duy bắt khi review. Góp ý nhỏ (trừ ngược thưởng nổi bật có thể lệch 1 ulp, tách hai sản phẩm bằng điểm thành hai mức hạng luật): làm tròn 1e-9 |
| Câu hỏi phản biện | "Học tham số" mà giữ mặc định thì có gọi là học không? | Có chạy tìm kiếm trên dev và đo độ nhạy; kết luận mặc định đã là cực đại địa phương trên dữ liệu này. Dữ liệu lớn hơn (nhãn của Bảo, câu thật từ `search_query_logs`) thì chạy lại cùng lệnh |
| Câu hỏi phản biện | Nhanh hơn có nhờ bỏ đếm facet không? | Một phần: bộ cũ luôn đếm facet. Bảng đo có cột "tìm + facet" của bộ mới để so công bằng |

**Kết luận:** thứ hạng theo BM25F tốt hơn điểm cố định trên cả dev và test, và bộ máy chịu được 50 000 sản phẩm trên một máy; tham số mặc định giữ nguyên sau khi học.

**Bằng chứng** (đo 21/12 trên cây làm việc mà sau đó commit thành [946c95a](https://github.com/F-R-E-Y-A/fashion-shop/commit/946c95a), nền 8c4d596; DB cục bộ 300 sản phẩm; nhãn `ai-duyet`, nhãn test của Bảo chưa có):

| Recall@10 / MRR / nDCG@10, `npm run search:eval:v2 -w apps/api -- --modes=rules` | Dev (45 câu) | Test (27 câu) |
|---|---|---|
| Điểm cố định, mốc 21/12 ở 8c4d596 | 0,922 / 0,967 / 0,887 | 0,864 / 0,893 / 0,824 |
| BM25F, 21/12 | 0,922 / 1,000 / 0,904 | 0,875 / 0,913 / 0,850 |
| BM25F sau bản sửa gõ sai (22/12, nền [c8f5692](https://github.com/F-R-E-Y-A/fashion-shop/commit/c8f5692)) | 0,920 / 1,000 / 0,902 | 0,875 / 0,913 / 0,850 |

Bản sửa gõ sai chỉ đổi hai câu dev: "đồ đi chơi mùa hè nam" 0,967 → 0,862 (ba sơ mi "tím than" trước đứng đầu nhờ khớp gõ sai "thun"; nay các quần short khớp đúng lên trước), "áo phom rộng nữ" 0,898 → 0,916. So với mốc vẫn 17 câu tăng nDCG@10, 7 câu giảm; giảm nhiều nhất "áo thun họa tiết" 0,839 → 0,696, "đồ tập gym nữ" 0,824 → 0,726, "đồ chạy bộ nam" 0,561 → 0,455 (MRR 0,5 → 1). Câu âm vẫn trả 0 kết quả (5/5, 3/3).

| `NODE_OPTIONS=--expose-gc npm run search:scale -w apps/api -- --old-dist=<dist của 8c4d596>`, Apple arm64, Node 26 | 300 | 10 000 | 50 000 |
|---|---|---|---|
| Dựng chỉ mục từ đầu | 18 ms | 392 ms | 2 031 ms |
| Cập nhật khi 1% sản phẩm đổi | 0,8 ms | 25 ms | 114 ms |
| Bộ nhớ chỉ mục | 1 MB | 23 MB | 108 MB |
| Một lượt tìm p50 / p95, bộ mới | 0,1 / 0,8 ms | 1,1 / 22,0 ms | 7,8 / 121,8 ms |
| Như trên, có đếm facet | 0,2 / 1,0 ms | 3,7 / 23,7 ms | 37,6 / 141,5 ms |
| Bộ cũ (luôn đếm facet) | 1,6 / 6,2 ms | 60,0 / 184,9 ms | 260,4 / 1 090,7 ms |

Catalog giả nhân bản 300 sản phẩm thật, đổi tên và giá có định hạt giống; bảng từ chỉ 2 945 từ nên danh sách mỗi từ dài hơn catalog thật cùng cỡ (suy luận: đây là trường hợp xấu cho chỉ mục ngược). Bài kiểm thử: `search-index.spec.ts` (công thức, khớp từ, gõ sai không vượt khớp đúng, nhóm đồng nghĩa, cập nhật từng phần khớp với chỉ mục dựng mới sau 600 lần thêm, sửa, xoá) và ba bài `ADR-245` trong `catalog-engine.spec.ts`. Bản đo đầy đủ: `npm run search:tune -w apps/api`, `npm run search:scale -w apps/api`.

### Kết quả mong đợi → thực tế
Mong đợi: staging (0,1 CPU) trả lượt tìm nhanh hơn trước; đo lại 10 câu demo bằng Chrome sau khi gộp; khi Bảo chấm xong 30 câu test thì chạy lại `search:eval:v2`, ghi số vào đây (bộ test không dùng để học nên không cần chạy lại `search:tune`).
Thực tế: (điền sau khi gộp và có nhãn).

### Mở rộng khi catalog lớn (thiết kế, chưa làm)
- **Mức B, nhật ký thay đổi:** trigger trên các bảng catalog ghi `catalog_changes(product_id, revision)`; service chỉ đọc lại sản phẩm đổi từ revision trước (`WHERE id IN …`) rồi `upsert`/`remove` vào chỉ mục, không nạp lại cả catalog. Làm khi nạp cả catalog trên staging vượt khoảng 1 giây.
- **Mức C, chỉ mục ngoài:** một lớp khác cài `SearchIndex` gọi OpenSearch: bốn trường như trên, bộ lọc bỏ dấu `asciifolding` cho bảng không dấu, truy vấn `combined_fields` (BM25F của Lucene), nhóm đồng nghĩa lấy từ từ điển; đồng bộ qua nhật ký của mức B. Bộ hiểu câu, nới dần, facet giữ ở API. Làm khi chạy nhiều tiến trình API, hoặc khi catalog vượt khoảng 10 000 sản phẩm trên máy 0,1 CPU (suy luận: chậm hơn máy đo khoảng 10 lần, p95 ở 10k sẽ quanh 200 ms).

### Điều kiện xem lại
Nhãn của Bảo hay câu thật cho thứ hạng khác hẳn; bộ nhớ chỉ mục làm API trên Render vượt 512 MB; cần tìm trong thương hiệu hay trường mới (thêm trường vào `indexDocOf` và `FIELDS`).

<a id="adr-246"></a>
## 2026-12-21 · ADR-246 — Sản phẩm liên quan ở trang chi tiết chọn theo cosine TF-IDF, cùng đối tượng, giá gần và MMR, vẫn trong cùng danh mục con

**Loại:** quyết định · **Phạm vi:** products (`GET /api/products/:slug/related`, `similar.ts`, `CatalogSearchService.similar`), trang chi tiết UC-03.4 · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
`related()` lấy `limit` sản phẩm cùng danh mục, mới nhất trước, bằng một truy vấn Prisma ([products.service.ts:578 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/products/products.service.ts#L578)). Polo nữ có thể nhận gợi ý polo nam giá gấp ba.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ "mới nhất" | Không đổi gì | Gợi ý không liên quan tới món đang xem | — |
| **B. Vector TF-IDF trên tên, danh mục, thuộc tính, mô tả (Salton và Buckley 1988); điểm = cosine + 0,1 nếu cùng đối tượng + tối đa 0,1 nếu giá gần; chọn bốn món bằng MMR λ = 0,7 (Carbonell và Goldstein 1998); vẫn trong cùng danh mục con (chọn)** | Gợi ý giống món đang xem mà không trùng nhau; chạy trên catalog đã nạp, không thêm truy vấn | Độ đa dạng giảm nhẹ | Được: hằng `SIMILAR` |
| C. Lọc cộng tác theo đơn hàng | Học từ hành vi mua | Chưa đủ đơn hàng | Được |
| D. Vector nhúng e5 | Gần nghĩa hơn | Mô hình khoảng 500 MB, staging đang tắt (ADR-048) | Được |

**Chọn B.** Giữ luật "cùng danh mục" của UC-03.4 bước 5 và bài HTTP `related cùng danh mục`; danh mục ít hơn `limit` món thì trả ít hơn như trước.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5, 21/12): TF-IDF + MMR thay "mới nhất"; đo bằng chỉ số thay thế vì chưa có nhãn | giữ |
| Câu hỏi phản biện | Chỉ số cosine có thiên vị cách mới không? | Có, vì cách mới tối ưu chính nó; nên báo thêm ba chỉ số độc lập (đối tượng, giá, đa dạng) và ghi rõ là chỉ số thay thế |

**Kết luận:** gợi ý ở trang chi tiết giống món đang xem hơn hẳn, đúng đối tượng và tầm giá, đổi lại độ đa dạng giảm nhẹ.
**Bằng chứng** (`npm run build -w apps/api && npx tsx apps/api/scripts/search-eval/similar-eval.ts`, đo trên mã của [946c95a](https://github.com/F-R-E-Y-A/fashion-shop/commit/946c95a), 300 sản phẩm, 4 gợi ý mỗi sản phẩm):

| Cách | Cosine với món đang xem | Cùng đối tượng | Giá trong ±30% | Độ đa dạng | Cặp gần trùng |
|---|---:|---:|---:|---:|---:|
| Cũ: cùng danh mục, mới nhất | 0,124 | 0,499 | 0,317 | 0,870 | 0 |
| Mới: TF-IDF + MMR | 0,341 | 0,899 | 0,705 | 0,794 | 0 |

Ở 50 000 sản phẩm giả, một lần chọn p95 dưới 45 ms (bảng của ADR-245). Bài kiểm thử: `similar.spec.ts`; `test/products.http.spec.ts` (cùng danh mục, không chứa chính nó) giữ nguyên.

### Kết quả mong đợi → thực tế
Mong đợi: nhìn trên staging, bốn gợi ý của một polo nữ là polo nữ cùng tầm giá, không bốn bản gần như một.
Thực tế: (điền sau khi gộp).

### Điều kiện xem lại
Có đủ đơn hàng để thử lọc cộng tác; bật lại ngữ nghĩa trên staging; khách hay quản trị muốn gợi ý khác danh mục (phối đồ đã có ở ADR-217).
