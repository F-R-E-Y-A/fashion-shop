---
title: Chuẩn giao diện chung
updated: 2026-12-31
status: đang dùng, cửa hàng theo chuẩn V2.1 (đề xuất, ADR-215); khu quản trị theo chuẩn đồng nhất (đề xuất, ADR-247)
owner: Bảo
---
# Chuẩn giao diện chung

**Chức năng:** Những gì mọi trang của mọi feature phải theo: token, CSS đặt ở đâu, thành phần dùng chung, trạng thái, giá, ảnh, bố cục hẹp, tiếp cận.

Chuẩn này là **sàn**, không phải trần. Feature ghi phần riêng của mình trong README của feature, không chép lại phần ở đây.

## Token: một nguồn

Màu, bo góc và phông nằm ở biến CSS trong khối `:root` đầu [styles.css](../../apps/web/src/styles.css#L1): `--ink`, `--muted`, `--line`, `--line-strong`, `--bg`, `--surface`, `--accent`, `--sale`, `--danger`, bốn mức bo `--radius*`, ba phông `--font-*`, thang tít `--d1`…`--d4`; nền trạng thái `--danger-soft`, `--success`/`--success-soft` và nền thẻ trắng `--paper` (thêm 20/10 cho trang đơn, chờ Bảo duyệt). Trang trạng thái đứng riêng (404, chờ phiên) dùng lớp chung `.page-state`. Dùng `var(--ink)`, **không gõ mã màu trực tiếp** trong tệp CSS của feature. Cần màu mới thì thêm biến vào `styles.css` trong pull request của mình và nhắn Bảo duyệt, vì tệp đó của chung.

Hệ màu **theo bộ nhận diện F.R.E.Y.A. (04/10)**: palette Espresso/Ivory/Copper/Sand/Stone. Phông của **cửa hàng** đổi theo chuẩn V2.1 ([LOG#adr-215](../LOG.md#adr-215), đề xuất): tít Big Shoulders Display, chữ đọc Lexend, nhãn Space Mono. **Khu quản trị dùng thống nhất** một phông chữ giao diện `Be Vietnam Pro` và `--font-admin-mono` cho mã/SKU/UUID (chỉ giữ `Playfair Display` cho tên thương hiệu `F.R.E.Y.A.` trên logo) bằng cách khai lại biến ở gốc [AdminLayout.module.css](../../apps/web/src/app/AdminLayout.module.css#L2) ([LOG#adr-247](../LOG.md#adr-247), đề xuất). Tên, khẩu hiệu và asset logo lấy từ `core/brand.ts` và `public/images/brand/freya/`; quy tắc dùng logo ở bản bàn giao `work/branding/freya-brand-kit-v1/BRAND_GUIDE.md` (canvas PNG có margin, hiển thị qua `rasterLogoViewBox` trong `asset-manifest.json`).

## CSS đặt ở đâu

| Loại | Đặt ở | Ai sửa |
|---|---|---|
| Token, reset, khung cửa hàng | `apps/web/src/styles.css` | Bảo |
| Khung quản trị (thanh bên Espresso, vùng nội dung) | `apps/web/src/app/AdminLayout.module.css` | Bảo |
| Trang quản trị dùng chung (bảng, panel, nút, ô nhập, nhãn, thông báo), lấy bằng `composes` | `apps/web/src/ui/AdminKit.module.css` ([LOG#adr-039](../LOG.md#adr-039), đề xuất) | Bảo |
| Trang cửa hàng dùng chung (nút, ô nhập, ô chọn, nhãn mono, tít, lớp nổi), lấy bằng `composes` | `apps/web/src/ui/StoreKit.module.css` ([LOG#adr-215](../LOG.md#adr-215), đề xuất) | Bảo |
| Kiểu của thành phần dùng chung | `apps/web/src/ui/<Tên>.module.css`, cạnh thành phần | Bảo |
| Kiểu riêng của một feature | `apps/web/src/features/<x>/**/<Tên>.module.css`, cạnh thành phần dùng nó | Chủ feature |

Kiểu mới viết bằng **CSS Modules**: `import styles from './ProductCard.module.css'` rồi `className={styles.card}`. Vite tự đổi tên class theo tệp nên hai feature không thể đè class của nhau, không cần nhớ quy ước tiền tố. `vite/client` đã khai kiểu cho `*.module.css` ([vite-env.d.ts:1](../../apps/web/src/vite-env.d.ts#L1)), không phải cài gì thêm. Các class cũ trong `styles.css` (`.card`, `.grid`, `.detail`) để yên tới khi PH-01 chuyển trang sản phẩm sang module. Lý do và phương án đã cân nhắc: [LOG#adr-009](../LOG.md#adr-009).

## Chuẩn V2.1 của cửa hàng

Một câu: **tít và nhãn nói giọng tạp chí (in hoa, hẹp, đậm; nhãn mono), thứ để chạm thì mềm (bo tròn, Lexend), ảnh thì cạnh thẳng.** Bản mẫu đã duyệt 12/12 nằm ngoài kho mã, ở `work/freya-redesign-lab/phase2/v2b/`.

| Thứ | Luật | Lấy từ |
|---|---|---|
| Tít `h1`, `h2` | Big Shoulders Display 800, in hoa, dòng 0.96; cỡ theo `--d1` (hero), `--d2` (khu vực), `--d3` (tít trang), `--d4` (khối nhỏ) | `pageTitle`, `sectionTitle`, `blockTitle` |
| Nhãn, số đếm, đường dẫn vụn, đầu cột | Space Mono 11px, in hoa, giãn 0.06em, thường màu `--muted` | `mono`, `monoMuted`, `tag` |
| Chữ đọc | Lexend 300, nhấn bằng 500; không in hoa cả câu ở chữ đọc | `:root` |
| Nút | Bo tròn `--radius-btn`, cao 52px (nhỏ 40px), chữ thường 500. Chính nền `--ink`, phụ viền mực, mua trên thanh dính nền `--accent` | `btn`, `btnLine`, `btnAccent`, `btnSmall`, `iconBtn` |
| Ô nhập | Cao 48px, bo `--radius-field`, nền `--paper`, viền `--line`; lỗi viền `--danger` | `label`, `field`, `fieldError` |
| Ô chọn (cỡ, bộ lọc, gợi ý) | Viên thuốc cao 36px; đang chọn nền `--ink` | `chip`, `chipOn` |
| Ảnh sản phẩm trong lưới và ảnh khổ lớn | Cạnh thẳng (`--radius` là 0), lưới sát nhau cách 2px, tỉ lệ `3 / 4` | — |
| Lớp nổi (ngăn kéo, hộp thoại, menu, thẻ tóm tắt) | Bo `--radius-layer`, nền `--paper`, viền `--line` và bóng mềm; ảnh thu nhỏ bên trong bo `--radius-thumb` | `layer`, `panel` |
| Ngăn khu vực | Đường kẻ mực 1px `--line-strong` giữa các khu lớn, `--line` giữa các dòng | `rule` |
| Màu | Nền `--bg`, khối phụ `--surface`, dải tối `--espresso`. `--accent` chỉ cho hành động mua, liên kết khi rê và tiêu điểm; giá giảm `--sale` | `styles.css` |
| Điểm gãy | 768px (hai cột), 1024px (header đủ menu, hết thanh điều hướng đáy), 1280px (cột phụ) | — |
| Danh sách sản phẩm | Tìm và lọc là một thanh dính dưới header (Lọc, ô tìm trong danh sách, Nữ/Nam, sắp xếp); bộ lọc mở thành lớp nổi ở mọi bề rộng, không có cột lọc cố định; bộ lọc đang áp hiện thành chip gỡ được | `features/products/filters` |

Khung cửa hàng ([StoreLayout](../../apps/web/src/app/StoreLayout.tsx)) lo header chia ô, chân trang, thanh điều hướng đáy dưới 1024px và nút về đầu trang ([ui/BackToTop.tsx](../../apps/web/src/ui/BackToTop.tsx)); trang không tự dựng lại. Thanh dính đáy của trang cộng `var(--bottom-nav-h)` và `var(--safe-b)` vào `bottom`; trang có thanh mua dính thì đặt `--float-offset` để nút về đầu trang né.

Ba điều kỹ thuật cần biết khi viết kiểu cho cửa hàng:

- `StoreKit` nằm trong lớp tầng `@layer storekit`, khai thứ tự ở đầu [styles.css](../../apps/web/src/styles.css) (`@layer base, storekit;`). Kiểu viết trong module của trang luôn thắng kiểu lấy bằng `composes`, không cần tăng độ ưu tiên selector. `composes` chỉ đặt trên selector một lớp đơn (`.x { composes: … }`), không đặt trong selector lồng.
- `<button>` chưa có lớp riêng (ví dụ "Thử lại" của `ErrorNote`) và nút xác nhận của `ConfirmDialog` lấy màu từ `--btn-bg`: mực ở cửa hàng, `--accent` ở khu quản trị (khai lại trong [AdminLayout.module.css](../../apps/web/src/app/AdminLayout.module.css) cùng các biến cũ khác).
- `Pager` dùng lớp toàn cục `.pager`; [StoreLayout.module.css](../../apps/web/src/app/StoreLayout.module.css) tạo kiểu V2.1 cho nó bằng `:where(.shell)` để module của trang ghi đè được và khu quản trị không đổi.

## Thành phần dùng chung đang có

| Thành phần | Tệp | Dùng khi |
|---|---|---|
| `Loading`, `ErrorNote`, `Empty` | [ui/Feedback.tsx](../../apps/web/src/ui/Feedback.tsx) | Ba trạng thái của mọi trang tải dữ liệu |
| `Pager` | [ui/Pager.tsx](../../apps/web/src/ui/Pager.tsx) | Mọi danh sách có phân trang |
| `Combobox` | [ui/Combobox.tsx](../../apps/web/src/ui/Combobox.tsx) | Chọn một mục trong danh sách dài (tỉnh, xã): gõ không dấu để lọc, danh sách mở dưới ô và tự cuộn. Danh sách ngắn thì dùng `<select>` |
| `ConfirmDialog` | [ui/ConfirmDialog.tsx](../../apps/web/src/ui/ConfirmDialog.tsx) | Thao tác khó đảo ngược cần xác nhận (khóa tài khoản, hoàn tiền) |
| `classifyRequestError`, `shouldRetryRequest`, `requestErrorText` | [core/request-errors.ts](../../apps/web/src/core/request-errors.ts) | Chọn câu báo theo nhóm lỗi thay vì in `error.message`; POST lỗi 5xx là "chưa xác định kết quả". `requestErrorText` đổi lỗi đường truyền (mất mạng, hết giờ chờ, không tới được máy chủ) thành câu tiếng Việt, giữ nguyên câu của máy chủ ([LOG#adr-115](../LOG.md#adr-115)) |
| `OfflineNotice` | [ui/OfflineNotice.tsx](../../apps/web/src/ui/OfflineNotice.tsx) | Băng báo mất mạng, đặt một lần ở `StoreLayout`; trang không tự dựng lại |
| `formatPrice`, `formatDateTime` | [core/format.ts](../../apps/web/src/core/format.ts) | Hiện tiền và ngày giờ |

Thành phần nào hai feature trở lên cần thì đưa vào `ui/`; một feature cần thì để trong feature đó.

## Bảy luật mọi trang phải theo

1. **Ba trạng thái đủ mặt:** đang tải, lỗi, không có dữ liệu. Thiếu một là người duyệt trả lại ([code.md](code.md) luật 2). Lỗi khi **đọc** thì kèm nút thử lại tại chỗ; lỗi đường truyền khi **ghi** là "chưa rõ kết quả": cho đọc lại trạng thái, không mời bấm lại ([LOG#adr-115](../LOG.md#adr-115)).
2. **Tiền là chuỗi từ máy chủ, hiện bằng `formatPrice`.** Có giá khuyến mãi thì gạch giá niêm yết và làm nổi giá bán; không tự làm tròn hay tính lại giá ở giao diện.
3. **Ảnh có khung tỉ lệ cố định** (sản phẩm `3 / 4`, xem `.card__image`) để trang không xê dịch khi ảnh tải xong; ảnh dưới màn hình đầu dùng `loading="lazy"`; mọi ảnh có `alt` mô tả.
4. **Bố cục hẹp từ 360 px**, không tràn ngang. Điểm gãy của cửa hàng theo bảng chuẩn V2.1 ở trên; tệp chưa chuyển còn dùng `720px` hoặc `880px`.
5. **Tiếp cận cơ bản:** thẻ tương tác là `button` hoặc `a` thật, không gắn `onClick` vào `div`; trường nhập có nhãn; trạng thái tải có `role="status"`, lỗi có `role="alert"` như `Feedback.tsx` đã làm.
6. **Chữ trên giao diện tiếng Việt có dấu**; tên biến và tệp tiếng Anh ([code.md](code.md)).
7. **Đường dẫn trang tiếng Việt không dấu, nối gạch ngang**, khai ở `app/routes.tsx` và chỉ ở đó: `/san-pham/:slug`, `/danh-muc/:slug`, `/gio-hang`, `/dang-nhap`. Ngoại lệ đề xuất: khu quản trị dùng `/admin/*`, chữ trên trang vẫn tiếng Việt, mọi trang nằm sau `RequireAdmin` ([LOG#adr-027](../LOG.md#adr-027)).

## Phản hồi thao tác quản trị

`ActionFeedback` trong `ui/` hiển thị banner trong nội dung trang. Thành công dùng
`role="status"`, không giành focus, tự đóng sau 5 giây và có nút đóng. Timer tạm dừng
khi hover hoặc focus, tiếp tục thời gian còn lại khi cả hai kết thúc; mỗi thông báo
mới có định danh riêng và caller truyền phạm vi phiên. Thay callback không reset timer.

Lỗi/cảnh báo dùng `role="alert"`, không tự đóng. Cảnh báo chưa xác định có nút đối chiếu
không cho đóng mất đường xử lý. Đóng banner chỉ đổi phần trình bày, không xóa marker,
mở khóa mutation hoặc thay cache. Validation và trang mất quyền giữ cơ chế riêng.

Áp dụng tại Users, Products, Vouchers và danh sách/chi tiết Promotions; Categories
được tích hợp riêng sau đợt UI Danh mục. `ConfirmDialog` trả focus về nút mở; nếu nút
đã bị gỡ khỏi DOM thì dùng vị trí dự phòng. Không thêm dependency hoặc đổi token.

## Chưa có, sẽ có

| Thứ | Khi nào | Ai |
|---|---|---|
| Hệ màu, thang chữ, khoảng cách | PH-01, tuần này, đề xuất trong [features/products/LOG.md](../features/products/LOG.md) | Bảo |
| Khung ảnh xám khi tải (skeleton) dùng chung | Khi trang thứ hai cần | Bảo |
| Kiểm tra độ tương phản tự động | Chưa xếp lịch | — |

## Giao diện admin — Chuẩn đồng nhất (đề xuất, ADR-247)

Khung [AdminLayout](../../apps/web/src/app/AdminLayout.tsx) và [AdminNavigation](../../apps/web/src/app/AdminNavigation.tsx) giữ thanh bên Espresso, thanh đỉnh dính (`position: sticky`), breadcrumb đầy đủ cho trang con và cập nhật `document.title` theo trang. Toàn khu quản trị tuân theo các luật sau ([LOG#adr-247](../LOG.md#adr-247), đề xuất):

- **Phông chữ & khóa rò kiểu:** dùng duy nhất `Be Vietnam Pro` cho tiêu đề (`h1` 26px/600, `h2` 15px/600), nội dung, bảng và nút; `--font-admin-mono` cho mã đơn, SKU, UUID; chỉ giữ `Playfair Display` cho tên thương hiệu `F.R.E.Y.A.` trên logo. Khóa quy tắc `.shell :where(h1, h2)` để `@layer base` của cửa hàng không tràn vào trang quản trị.
- **Màu, bo góc & điểm gãy:** bảng màu ấm thống nhất (`--ink: #1e140c`, `--muted: #6f655c`, `--line: #e0d6c9`, `--paper`, `--bg`, `--accent`, `--danger`/`--danger-soft`, `--success`/`--success-soft`); tuyệt đối không dùng biến CSS chưa khai báo hoặc mã màu Tailwind rời; bo góc đồng nhất `--radius: 2px`; mỗi màn hình có tối đa một CTA chính dùng `--accent`; điểm gãy chuẩn `1100px` và `720px`, nút tương tác trên mobile đạt `min-height: 44px`.
- **Thanh bên & hộp thoại:** bỏ dấu chấm màu nhóm, bỏ số đếm tĩnh, bỏ nhãn lặp `Tổng quan`; mỗi mục có biểu tượng phân biệt, có nút `Đăng xuất` ở chân thanh bên và drawer; mọi hộp thoại quản trị (kể cả `CsvImportDialog`) hỗ trợ `Escape`, bấm nền ngoài, khóa cuộn và trả focus, đồng thời khóa thao tác đóng khi đang gửi dữ liệu.
- **5 quy tắc ngôn ngữ tiếng Việt quản trị:**
  1. Không trộn Anh–Việt trùng nghĩa: dùng `Mã giảm giá`, `Đường dẫn`, `Bản tổng hợp`, `Trạng thái` (thay cho `voucher`/`Mã code`, `slug` trên nhãn form, `snapshot`, `Cờ hoạt động`).
  2. Không lộ mã hệ thống hay tên enum trong câu văn giao diện (`(ADMIN)`, `(STAFF)`, `(ACTIVE)`, `(DELIVERED)`, `TOTP`, `CMS`, `Dry-run`, `eyebrow`, `JsonB`).
  3. Đồng nhất động từ nút: nút tạo mới dùng `+ Tạo <đối tượng>`, nút xóa bộ lọc dùng `Đặt lại`.
  4. Thống nhất chính tả `Ngừng` (không trộn `Ngưng` và `Ngừng`).
  5. Không viết câu giải thích kiến trúc (*"mà không cần sửa mã nguồn"*, *"máy chủ không xóa hẳn"*) và không để tên thương hiệu/dữ liệu mẫu bên thứ ba.

Pager/Feedback chung chỉ được chỉnh hình thức qua selector nằm dưới gốc `.page` của [AdminKit](../../apps/web/src/ui/AdminKit.module.css); không đổi CSS hay hành vi của cửa hàng V2.1. Quyết định trước đó: [ADR-042](../LOG.md#adr-042).
