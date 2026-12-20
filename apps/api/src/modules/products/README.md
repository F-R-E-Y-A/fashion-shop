---
title: Hợp đồng module products
updated: 2026-12-18
status: đang dùng; trạng thái admin chờ review
owner: Bảo
---
# Phân hệ `products` — module mẫu

**Chức năng:** Giữ cửa công bố và luật import/đọc Catalog cho các phân hệ gọi ProductsService.

**Chủ sở hữu:** Bảo · **Dòng việc:** PH-01 (Issue #6) · **Bảng:** `categories`, `brands`, `colors`, `sizes`, `products`, `product_variants`, `product_images`, `occasions`, `product_occasions`, `looks`, `look_items` trong `prisma/schema/catalog.prisma`, mô hình M2 cài ở PR #11, từ điển ở [erd.md](../../../../../docs/features/products/erd.md); thêm `recently_viewed` (cùng tệp lược đồ, từ điển ở [data-model.md](../../../../../docs/shared/data-model.md)) · **Tài liệu feature:** [docs/features/products/](../../../../../docs/features/products/README.md)

Đây là module MẪU. Làm phân hệ mới thì chép cả thư mục này, đổi tên, giữ đúng bốn tầng:

| Tệp | Vai trò | Luật |
|---|---|---|
| `dto/*.query.ts`, `dto/*.response.ts` | Hình dạng vào và ra, có chú thích Swagger | Không import Prisma |
| `*.controller.ts` | Nhận HTTP, kiểm dữ liệu vào, gọi service | Không import Prisma, không có logic |
| `*.service.ts` | Nghiệp vụ, truy vấn qua `PrismaService` | Chỉ ghi bảng mình sở hữu |
| `index.ts` | Cửa duy nhất cho phân hệ khác | Xuất service và kiểu, không xuất controller |
| `*.service.spec.ts` | Kiểm thử đơn vị, Prisma giả | Tên bài ghi `UC-NN.m/ACk` |

## Hợp đồng công bố

Phân hệ khác lấy dữ liệu sản phẩm bằng cách tiêm `ProductsService` (import từ `./index.js`), không tự truy vấn bảng của Bảo. Đây là **nguồn duy nhất** về chữ ký các hàm dưới đây.

| Hàm | Ai gọi | Trạng thái |
|---|---|---|
| `list(query)` | Đường dẫn `GET /api/products` | **Đã cài** `sort`, `featured`, danh mục con ở `bee54a0` |
| `findBySlug(slug)` | Đường dẫn `GET /api/products/:slug` | **Đã cài** ảnh và biến thể ở `bee54a0` |
| `related(slug, limit)` | Đường dẫn `GET /api/products/:slug/related` | **Đã cài** ở `bee54a0` |
| `getVariantForCart(variantId)` | Duy, giỏ hàng (PH-02) | **Đã cài** ở `c7811ea`; `null` khi không có biến thể |
| `getVariantsForCart(variantIds)` | Duy, trang giỏ hàng nhiều dòng | **Đã cài** ở `c7811ea`; một truy vấn, giữ thứ tự đầu vào và bỏ ID không có |
| `getVariantsForAlert(variantIds)` | Notifications, báo khi có hàng (UC-13.4) | Cài trên nhánh `task/l4-return-visits`, chưa gộp ([ADR-194](../../../../../docs/features/inventory/LOG.md#adr-194)). Một truy vấn như `getVariantsForCart`, thêm mã màu và mã cỡ để dựng liên kết đúng biến thể; không giữ thứ tự đầu vào, bỏ ID không có |
| `importProducts(rows)` | Tài, nạp dữ liệu thật (HT-03, PH-03) | **Đã cài** ở [b2c8de0](https://github.com/F-R-E-Y-A/fashion-shop/commit/b2c8de0), kiểm dữ liệu bổ sung ở [eb8cc61](https://github.com/F-R-E-Y-A/fashion-shop/commit/eb8cc61) |
| `storefrontProductId(slug)` | Bảo, đánh giá (`reviews`) | Cài trên nhánh `feature/ph-01-reviews`, chưa commit. Sản phẩm ẩn hoặc không có thì 404 như trang chi tiết |
| `updateRatingSummary(productId, tx, compute)` | Bảo, đánh giá (`reviews`) | Cài trên nhánh `feature/ph-01-reviews`, chưa commit. Khoá dòng sản phẩm rồi mới gọi `compute`, ghi `rating_average`, `rating_count` bằng SQL thô nên `updated_at` không đổi; trigger vẫn tăng `catalog_revision` ([products.service.ts:690](products.service.ts#L690), [ADR-054](../../../../../docs/features/reviews/LOG.md#adr-054)) |
| `visibleProductIds(ids)` | Bảo, đánh giá (`reviews`) | Đề xuất trên nhánh `task/ph-03-product-no-hard-delete` ([ADR-123](../../../../../docs/features/reviews/LOG.md#adr-123)). Một truy vấn; trả tập id đang mở trên cửa hàng theo `storefrontProductWhere`, id ẩn hay không có thì vắng |
| `visibleProductSlugs(slugs)` | Bảo, trang đơn (`checkout`) | Đề xuất trên cùng nhánh. Như trên nhưng theo `slug` (không đổi sau khi tạo), vì dòng đơn chỉ giữ bản chụp |
| `suggestionContext(productIds)` | Duy, gợi ý mua thêm trong giỏ (`cart`, [ADR-219](../../../../../docs/features/cart/LOG.md#adr-219)) | Đề xuất trên nhánh `task/storefront-v21`, chưa commit. Danh mục gốc và đối tượng của từng sản phẩm, kể cả sản phẩm đang ẩn |
| `suggestionPool({excludeProductIds, excludeRootSlugs, audiences, perRoot})` | Duy, gợi ý mua thêm (`cart`) | Đề xuất trên cùng nhánh. Mỗi danh mục gốc còn lại tối đa `perRoot` món đang hiện, mới nhất trước, kèm `stockStatus`; `audiences` rỗng là không lọc, có thì nhận thêm món `unisex` và món chưa gán đối tượng. Luật xếp hạng nằm ở Cart |
| `LooksService.companionsOf(productIds)` | Duy, gợi ý mua thêm (`cart`) | Đề xuất trên cùng nhánh ([ADR-217](../../../../../docs/features/products/LOG.md#adr-217)). Món khác trong các bộ phối đang hiện có chứa sản phẩm đã cho, theo thứ tự bộ rồi thứ tự món, kèm `stockStatus`, danh mục gốc và đối tượng |

```ts
/** Du lieu mot bien the de hien trong gio. Hinh dang hen trong Issue #6 va #7, cong them productSlug. */
export interface VariantForCart {
  variantId: string;
  productId: string;
  productSlug: string; // de gio hang dan nguoc ve trang chi tiet
  name: string; // ten san pham
  variantLabel: string; // "M / Đen"; bo phan mac dinh: mu co FREE ra "Đen", bien the mac dinh ra ""
  price: string; // gia dang ban, chuoi Decimal; salePrice neu co, khong thi listPrice
  categorySlug?: string; // danh muc la de bao gia uu dai
  parentCategorySlug?: string; // danh muc cha neu co
  imageUrl: string | null; // anh cua mau do, khong co thi anh dai dien
  isActive: boolean; // false khi san pham hoac bien the ngung ban: gio hang bao "het ban"
  productAvailable?: boolean; // true khi trang /san-pham/:slug van mo tren cua hang (khop storefrontProductWhere)
}

getVariantForCart(variantId: string, transaction?: Prisma.TransactionClient): Promise<VariantForCart | null>;
getVariantsForCart(variantIds: string[], transaction?: Prisma.TransactionClient): Promise<VariantForCart[]>;

/** VariantForCart kem ma mau va ma co de dung lien ket mo dung bien the tren trang san pham. */
export interface VariantForAlert extends VariantForCart {
  colorCode: string; // "den"; mau "mac-dinh" khong len URL
  sizeCode: string; // "M"; co "FREE" khong len URL
}

getVariantsForAlert(variantIds: string[]): Promise<VariantForAlert[]>;

/** Mot san pham Tai nap tu staging (HT-03). Chay lai bao nhieu lan cung khong sinh ban trung. */
export interface ImportProductRow {
  sourceKey: string; // `${source}:${sourceProductId}` cua raw_product_records; tra lai nguyen trong ket qua
  name: string;
  categorySlug: string; // danh muc LA co san (CATEGORIES trong prisma/seed/catalog.seed.ts); khong tu tao
  brand?: { slug: string; name: string }; // chua co thi tao, co roi thi giu nguyen
  description?: string;
  material?: string;
  careInstructions?: string;
  attributes?: Record<string, unknown>; // thuoc tinh phu, khong loc
  images: { url: string; alt?: string; colorCode?: string }[]; // thu tu mang la sort_order, anh dau la anh dai dien
  variants: ImportVariantRow[]; // it nhat mot
}

export interface ImportVariantRow {
  sku: string; // khoa khop bien the; on dinh theo (san pham nguon, mau, co)
  color?: { code: string; name: string; hex?: string }; // bo trong la mau mac-dinh; ma chua co thi tao, co roi thi giu nguyen
  sizeCode?: string; // bo trong la co FREE; phai co san trong bang sizes
  listPrice: string; // chuoi Decimal, > 0
  salePrice?: string; // > 0 va < listPrice
}

export type ImportFailReason =
  | 'NO_VARIANT' // variants rong
  | 'INVALID_PRICE' // listPrice <= 0, hoac salePrice khong nam trong (0, listPrice)
  | 'DUPLICATE_COLOR_SIZE' // hai bien the cung mau cung co
  | 'CATEGORY_NOT_FOUND' // khong co danh muc slug nay, hoac danh muc khong phai la
  | 'SIZE_NOT_FOUND'
  | 'SKU_CONFLICT'; // SKU trung trong dong, hoac cac SKU thuoc tu hai san pham tro len

export type ImportRowResult =
  | { sourceKey: string; status: 'created' | 'updated'; productId: string; slug: string }
  | { sourceKey: string; status: 'failed'; reason: ImportFailReason; detail: string };

importProducts(rows: ImportProductRow[]): Promise<ImportRowResult[]>; // cung thu tu voi rows
```

Luật của `importProducts`, theo mô hình M2 ([erd.md](../../../../../docs/features/products/erd.md) luật 5, 6):

| # | Luật | Vì sao |
|---|---|---|
| 1 | **Nhận ra sản phẩm qua `sku`**: không `sku` nào của dòng có sẵn thì tạo sản phẩm mới; có và cùng thuộc một sản phẩm thì cập nhật sản phẩm đó; thuộc từ hai sản phẩm trở lên hoặc lặp SKU ngay trong dòng thì `SKU_CONFLICT`. Tài sinh `sku` ổn định từ nguồn, ví dụ `<SOURCE>-<sourceProductId>-<MAU>-<CO>` | Tên sản phẩm đổi giữa hai lần chạy vẫn nhận ra, mà không phải thêm cột nguồn vào bảng của Bảo |
| 2 | **`slug` sinh một lần khi tạo**: `slugify(name)` + `-` + 6 ký tự đầu của `sha1(sourceKey)`; cập nhật không đổi `slug` | Hai sản phẩm trùng tên không đụng nhau; đường dẫn cũ không gãy khi tên đổi |
| 3 | Cập nhật ghi đè tên, mô tả, danh mục, thương hiệu, giá. Biến thể có trong dòng thì bật `is_active = true`; biến thể vắng thì tắt, **không xoá**. Product có ảnh thì bật trừ khi adminDisabled; import giữ manual hold, statusVersion chỉ tăng khi hold/cờ đổi. price_from tính lại | Giỏ/đơn trỏ biến thể; import không ghi đè quyết định ngừng bán của admin. Bảo review thay đổi hợp đồng này ở Issue #65 |
| 4 | Ảnh ghi theo `(product_id, sort_order)` bằng thứ tự mảng, ảnh thừa bị xoá. `colorCode` không thuộc màu của dòng được lưu thành ảnh chung (`colorId = null`). Khi sản phẩm đã được admin chỉnh sửa bộ ảnh (`imagesManagedByAdmin = true`), import giữ nguyên bộ ảnh và thứ tự của admin (kể cả khi nguồn rỗng) và tính trạng thái bán theo số ảnh thực tế còn lại | Ảnh không ai khác trỏ vào; bảo vệ bộ ảnh đã được admin sắp xếp/tải lên qua các lần nạp lại ([ADR-109](../../../../../docs/features/products/LOG.md#adr-109)) |
| 5 | Danh mục và cỡ là **danh sách đóng**: không có thì dòng lỗi, không tự tạo. Thương hiệu và màu là **danh sách mở**: chưa có thì tạo, có rồi giữ nguyên tên | Danh mục có cây, cỡ có thứ tự: tự tạo sẽ lệch menu và nút cỡ. Một dòng nạp không được sửa tên màu mà sản phẩm khác đang dùng |
| 6 | **Mỗi dòng một giao dịch**; dòng lỗi không kéo dòng khác. Hàm không ghi bảng `staging` | Tài đánh dấu `IMPORTED` cho dòng `created`, `updated` trong giao dịch của mình. Nếu chết giữa hai bước thì chạy lại: luật 1 làm lần sau thành cập nhật, không sinh bản trùng |
| 7 | **Mã của shop ở cửa nạp** ([ADR-216](../../../../../docs/LOG.md#adr-216)): `toShopCodes` đổi SKU `YODY-` thành `FRY-`, mã màu `yody-x` thành `x` trước luật 1. Sản phẩm mới nhận `styleNumber = max + 1`. `fit` và dịp mặc tính theo `enrichment.ts` (CRAWL rồi RULE), trừ trường có danh dấu `fit`/`occasions` trong `admin_content_fields` | Tệp nguồn giữ mã YODY để còn đối chiếu; DB, API và giao diện chỉ thấy mã của shop |

Đổi chữ ký một hàm đã công bố thì báo ở buổi chốt Thứ Tư và ghi một mục vào `docs/features/products/LOG.md`.

PH-11 bổ sung transaction tuỳ chọn cho hai hàm đọc biến thể: Cart truyền transaction đang giữ khoá owner để đọc Catalog, ghi giỏ và dựng phản hồi cùng giao dịch; không truyền thì giữ cách gọi cũ. Lỗi truy vấn được truyền về caller, không tạo sản phẩm hay giá giả. Xem [ADR-031](../../../../../docs/LOG.md#adr-031).

Catalog đọc tồn khả dụng qua cửa `inventory/index.ts`. Danh sách, tìm kiếm, gợi ý, sản phẩm liên quan và chi tiết nhận trạng thái tồn; chi tiết có tồn từng biến thể. Thiếu bản ghi Inventory nghĩa là chưa biết tồn, không đồng nghĩa hết hàng. Tìm kiếm và gợi ý không đọc tồn của cả catalog ở mỗi lượt: lọc cỡ và đếm facet hỏi `getOutOfStockVariantIds()`, trạng thái tồn trên thẻ chỉ đọc cho sản phẩm của trang ([ADR-235](../../../../../docs/features/products/LOG.md#adr-235)). SSE chỉ gửi revision công khai; Swagger là nguồn hình dạng HTTP.

## Làm giàu catalog V2.1 (ADR-216)

| Tệp | Vai trò |
|---|---|
| `enrichment.ts` | Hàm thuần: luật `fit` và dịp mặc, bảng luật trùng [ADR-216](../../../../../docs/LOG.md#adr-216) |
| `import/catalog-codes.ts` | Hàm thuần: đổi SKU, mã màu, `attributes.colors`, `attributes.demoPriceSkus` sang mã của shop |
| `import/catalog-normalize.ts` | Hàm thuần: kế hoạch chuẩn hoá trên ảnh chụp DB (đổi mã, gộp màu, số hiệu, dáng, dịp) và thống kê |
| `style-number.ts` | `nextStyleNumber(tx)`: khoá tư vấn theo giao dịch rồi `max + 1` |
| `product-occasions.ts` | Thay dịp của một sản phẩm; danh sách dịp đang bật |
| `../../../scripts/normalize-catalog.ts` | `npm run catalog:normalize -w apps/api` chạy thử; thêm `-- --apply --confirm-db <tên DB>` để ghi trong một giao dịch |

Cửa hàng chỉ thấy `styleNumber`, `fit`, `occasions: {code,name}[]`, `images[].kind`; nguồn (`CRAWL`, `RULE`, `ADMIN`) chỉ lộ ở API quản trị. Bộ lọc `occasions`, `fits` nhận khoá URL (`cong-so`) hoặc mã bảng (`CONG_SO`).

## Bộ phối và trang chủ (ADR-217, ADR-218)

| Tệp | Vai trò |
|---|---|
| `looks/look-seed.ts` | Hàm thuần: luật ghép bộ phối từ sản phẩm thật, bảng luật ở [ADR-217](../../../../../docs/features/products/LOG.md#adr-217) |
| `looks/looks.service.ts` | Đọc công khai (bộ đang bật, mọi món còn bán), `companionsOf` cho Cart |
| `looks/admin-looks.service.ts` | Quản trị: tạo, sửa có CAS, tắt mềm; sửa là chuyển nguồn sang `ADMIN` |
| `home/home.service.ts` | `GET /home`: gom cấu hình trang chủ, số liệu, ô dịp, ô danh mục, bộ phối, khối sản phẩm; cache theo `catalog_revision_seq` + `updatedAt` cài đặt, 60 giây |
| `occasions.service.ts` | Dịp đang bật; đăng ký làm nguồn dịp cho `settings` lúc khởi động để kiểm ô dịp mà `settings` không import ngược `products` |
| `../../../scripts/seed-looks.ts` | `npm run looks:seed -w apps/api` chạy thử; thêm `-- --apply --confirm-db <tên DB>` để ghi; bỏ qua bộ `ADMIN` |

Ảnh danh mục quản trị nhận `imageUrl` hoặc `imageKey` (phiếu ảnh quản trị của sản phẩm, kiểm qua `uploads`); seed và script nạp lại không ghi hai cột ảnh.

## Tìm kiếm, lọc và gợi ý (PH-01 đợt 2)

Thư mục `search/` chứa toàn bộ phần tìm kiếm. **`CatalogSearchService` và mọi thứ trong `search/` không phải hợp đồng công bố**: `index.ts` không xuất chúng, phân hệ khác không được gọi. Lý do và số đo: [ADR-019](../../../../../docs/features/products/LOG.md#adr-019).

| Tệp | Vai trò |
|---|---|
| `normalize-vi.ts`, `color-family.ts`, `price-buckets.ts`, `dictionary.ts`, `typo-correction.ts`, `vi-syllable.ts`, `parse-query.ts`, `catalog-engine.ts`, `audience.ts` | Hàm thuần: đọc câu, sửa từ gõ sai, họ màu, mốc giá, từ điển, lọc và xếp hạng. Mỗi tệp có `.spec.ts`; `golden-queries.json` là 47 câu mẫu |
| `uses-search-engine.ts` | Hàm thuần: query có tham số nào cần đường tìm kiếm không |
| `catalog-search.service.ts` | Nạp sản phẩm hiển thị, chạy bộ máy, dựng `interpretation`, `relaxed`, `unmatched`, `related`, `facets`; ghi `search_query_logs` không chờ |
| `search-dictionary.service.ts` | Đọc từ điển mở rộng từ `search_configurations`, nhớ tạm 60 giây |
| `suggest-rate-limit.service.ts` | 60 lần mỗi phút mỗi IP; Redis lỗi thì cho qua |
| `search.controller.ts` | `GET /api/search/suggest` |

`GET /api/products` chọn đường theo `usesSearchEngine(query)` ([products.controller.ts:38](products.controller.ts#L38)): có `search` hoặc một tham số lọc thì đi qua `CatalogSearchService`, không thì giữ đường liệt kê cũ của `ProductsService`.

### Từ điển mở rộng `synonyms.v1`

Thêm dịp mặc mà không sửa mã: chèn một dòng vào `search_configurations` với `configuration_key = 'synonyms.v1'`. Từ điển đọc lại sau tối đa 60 giây (hoặc `SearchDictionaryService.invalidate()` trong kiểm thử). JSON sai hình dạng thì dùng từ điển trong mã và cảnh báo một lần.

```json
{
  "occasions": [
    {
      "value": "dam-cuoi",
      "label": "Dịp: đám cưới",
      "triggers": ["đám cưới", "dam cuoi"],
      "terms": ["lụa", "linen"]
    }
  ]
}
```

- `triggers`: cụm khách gõ (có dấu hay không dấu) để nhận ra dịp; `label` hiện trong chip "Đã hiểu".
- `terms`: các từ cần thấy trong tên, danh mục, màu hoặc mô tả sản phẩm; một dịp là HOẶC giữa các `terms`.
- Kiểm thử: [catalog-search.http.spec.ts](../../../test/catalog-search.http.spec.ts) bài "dip mac them trong search_configurations".


## Đã xem gần đây — nội bộ module

`RecentlyViewedService` và `recently-viewed.controller.ts` không xuất qua `index.ts`: phân hệ khác không đọc hay ghi `recently_viewed`. Service lấy `productId` bằng `storefrontProductId(slug)` nên sản phẩm ẩn trả 404 như trang chi tiết, lọc danh sách bằng `storefrontProductWhere()` và lấy tồn qua `InventoryService` như mọi thẻ sản phẩm. Lý do và giới hạn: [ADR-117](../../../../../docs/features/products/LOG.md#adr-117).

Mỗi lần ghi chạy thêm một câu `DELETE` riêng, sau câu ghi, giữ `RECENTLY_VIEWED_KEEP` (50) dòng mới nhất của khách; câu này đếm trên bảng, không theo điều kiện hiển thị. `clear()` xoá mọi dòng của khách, kể cả của sản phẩm đang ẩn. Lý do: [ADR-193](../../../../../docs/features/products/LOG.md#adr-193).

## Đọc quản trị — Issue #63

AdminProductsService là nội bộ module, không xuất qua index. Controller riêng kiểm ADMIN qua
AuthModule, đọc cả dữ liệu ẩn và trả DTO allowlist; Swagger `admin-products` giữ hợp đồng HTTP.
Không dùng CatalogSearchService hoặc nới storefrontProductWhere cho admin. Không đổi chữ ký
ProductsService/importProducts hoặc thêm quyền ghi cho phân hệ khác. Lát đọc không ghi DB.

Issue #65 bổ sung trạng thái admin qua service nội bộ; chữ ký importProducts giữ nguyên.
Import và mutation khóa cùng hàng Product trước đọc hold/ảnh và ghi, version phát hiện cả đổi qua lại.
Không ghi bảng giỏ/đơn/kho; không tự hủy checkout đã đọc Catalog trước thời điểm ngừng bán.
Public DTO không chứa manual hold/version; API quản trị lấy hình dạng từ Swagger, không xuất qua index.
Đợt 3 ([ADR-109](../../../../../docs/features/products/LOG.md#adr-109)) bổ sung quản trị bộ ảnh qua `UploadsModule` (cửa `uploads/index.ts`): cấp phiếu `product` riêng cho ADMIN và lưu nguyên tử bộ ảnh có thứ tự với CAS `imagesVersion`, giữ asset từng gắn để bảo toàn snapshot đơn cũ.
