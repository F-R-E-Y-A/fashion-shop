---
title: Khám phá sản phẩm và quản trị catalog — đặc tả use case
updated: 2026-12-21
status: đề xuất, chờ Bảo duyệt
owner: Bảo
---
# Khám phá sản phẩm và quản trị catalog

**Chức năng:** Đặc tả khám phá sản phẩm và quản trị catalog, gồm luồng, luật và tiêu chí nghiệm thu.

| | |
|---|---|
| **Người viết đặc tả** | Phan Ngọc Duy (HT-04, 22/09); Bảo chỉnh ngày 24/09 theo [erd.md](erd.md) và [shared/api.md](../../shared/api.md) |
| **Người sở hữu mã** | Nguyễn Ngọc Thái Bảo, module `products` |
| **Dòng việc** | **PH-01** làm UC-03.1, UC-03.2, UC-03.4 và UC-03.3 (sắp xếp và lọc giá, màu, cỡ, đối tượng, danh mục; chưa lọc thương hiệu). UC-03.5 ở đợt fs-dot1 |
| **Tác nhân chính** | Khách vãng lai (Khách hàng thừa kế) |
| **Dữ liệu** | Bảy bảng trong [erd.md](erd.md): `categories`, `brands`, `products`, `product_variants`, `product_images`, `colors`, `sizes` |

Cách đọc: luồng, luật và tiêu chí chấp nhận là **nguồn nghiệp vụ**. Mục *Đường dẫn API* chỉ ghi tên đường dẫn và lỗi; hình dạng vào ra theo quy ước chung, chi tiết đề xuất ở [README](README.md) mục API, cài xong thì Swagger `/api/docs` là nguồn. Lỗi không tìm thấy trả `404` với `code: NOT_FOUND`; dữ liệu vào sai trả `400`. Số `AC` giữ nguyên như bản của Duy để bài kiểm thử và báo cáo trích dẫn không đổi. Mỗi AC mang loại `thuận`, `âm` hoặc `biên`; AC chờ module người khác ghi `chưa giao` ([LOG#adr-047](../../LOG.md#adr-047)). Bài nào kiểm AC nào không ghi tay: `npm run evidence:trace -- --uc UC-03` sinh ma trận từ tên bài.

---

## UC-03.1 · Duyệt danh mục sản phẩm

### Câu chuyện người dùng
Là một **khách vãng lai**, tôi muốn **duyệt sản phẩm theo nhóm (áo, quần, váy đầm…)**, để **khám phá hàng mà không cần biết tên cụ thể**.

### Điều kiện trước
- Có ít nhất một danh mục và một sản phẩm đang bán.

### Điều kiện sau
- Danh sách sản phẩm được hiện, có phân trang. Không đổi dữ liệu.

### Luồng chính
| Bước | Tác nhân làm | Hệ thống đáp |
|---|---|---|
| 1 | Vào trang chủ hoặc chọn một danh mục từ menu | Hiện cây danh mục trên menu |
| 2 | | Trả sản phẩm thuộc danh mục và các danh mục con, mặc định 12 sản phẩm mỗi trang, tối đa 60 ([page.query.ts:24](../../../apps/api/src/common/pagination/page.query.ts#L24)) |
| 3 | | Mỗi sản phẩm hiện: ảnh đại diện, tên, thương hiệu, giá bán thấp nhất; có giảm giá thì kèm giá niêm yết gạch ngang |
| 4 | Chuyển trang | Hiện trang kế; số trang và sắp xếp nằm trên đường dẫn trang |

### Luồng phụ và ngoại lệ
| Mã | Tình huống | Hệ thống xử lý |
|---|---|---|
| E1 | Danh mục không tồn tại hoặc đã ẩn | `GET /api/categories/:slug` trả 404; trang hiện "Không tìm thấy danh mục" |
| E2 | Danh mục không có sản phẩm | Trả danh sách rỗng; trang hiện "Chưa có sản phẩm" |

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Chỉ hiện sản phẩm đang bán, thuộc danh mục đang hiện, và có ít nhất một biến thể đang bán ([erd.md](erd.md) luật dữ liệu 2) |
| BR2 | Giá bán của một biến thể là `sale_price` nếu có, không thì `list_price`. Thẻ sản phẩm hiện giá bán thấp nhất (`price_from`) |
| BR3 | Danh mục cha hiện cả sản phẩm của mọi danh mục con, theo `parent_id` |
| BR4 | Mặc định sắp xếp mới nhất trước |

### Đường dẫn API
| Phương thức | Đường dẫn | Việc | Lỗi |
|---|---|---|---|
| GET | `/api/categories` | Cây danh mục đang hiện | — |
| GET | `/api/categories/:slug` | Một danh mục kèm đường dẫn phân cấp từ gốc | 404 |
| GET | `/api/products?categorySlug=&page=&pageSize=&sort=` | Liệt kê có phân trang; `categorySlug` không khớp trả danh sách rỗng | 400 |

### Dữ liệu
Đọc `categories`, `products`, `product_variants`, `product_images`, `brands`. Không đọc bảng của người khác.

### Tiêu chí chấp nhận
- **AC1** (thuận) `GET /api/products?categorySlug=<cha>` trả cả sản phẩm của danh mục con
- **AC2** (âm) Sản phẩm ngừng bán, hoặc không còn biến thể nào đang bán, không xuất hiện
- **AC3** (thuận) Mỗi phần tử có `id, name, slug, brandName, imageUrl, price, listPrice`; `listPrice` khác `null` chỉ khi đang giảm giá. Điểm đánh giá trung bình **chưa thuộc PH-01**, thêm khi có hàm công bố của feature đánh giá
- **AC4** (biên) Hai trang liền nhau không trùng sản phẩm; `total` khớp số sản phẩm thoả BR1; `page=0`, `page` không phải số, `pageSize` vượt 60 hoặc tham số lạ trả 400
- **AC5** (âm) `GET /api/categories/<slug không có>` trả 404 `NOT_FOUND`
- **AC6** (thuận) Catalog FREYA lấy đúng 300 sản phẩm theo hạn mức danh mục và đối tượng. Các dòng có ma trận màu × cỡ đầy đủ, ảnh theo màu, giá VND hợp lệ và nội dung riêng. Sản phẩm nào cũng có biến thể còn hàng. Cùng snapshot và seed phải xuất lại cùng catalog.
- **AC7** (thuận) Nạp catalog FREYA lên DB đã có hàng: món trùng SKU được cập nhật tại chỗ, hàng nạp từ nguồn khác chuyển sang ngừng bán (không xoá), hàng admin tạo tay giữ nguyên; lệnh in số sản phẩm không còn hàng.

---

## UC-03.2 · Tìm kiếm sản phẩm — PH-01 đợt 2

### Câu chuyện người dùng
Là một **khách vãng lai**, tôi muốn **nhập từ khoá và thấy sản phẩm liên quan**, để **nhanh chóng tìm được thứ mình muốn mua**.

### Luồng chính
| Bước | Tác nhân làm | Hệ thống đáp |
|---|---|---|
| 1 | Nhập từ khoá, nhấn Enter hoặc bấm kính lúp | |
| 2 | | Đọc câu thành danh mục, đối tượng, màu, cỡ, giá, dịp mặc rồi tìm phần chữ còn lại trong tên, danh mục, màu và mô tả ([ADR-019](LOG.md#adr-019)); chưa tìm theo thương hiệu vì 0 sản phẩm có thương hiệu |
| 3 | | Trả sản phẩm khớp, phân trang như UC-03.1, xếp theo độ liên quan BM25F ([ADR-242](LOG.md#adr-242)), kèm các ý đã hiểu để khách bỏ từng ý |
| 4 | Sửa từ khoá | Cập nhật kết quả sau 300 ms ngừng gõ |

### Luồng phụ và ngoại lệ
| Mã | Tình huống | Hệ thống xử lý |
|---|---|---|
| E1 | Không có kết quả | API nới dần phần hiểu từ câu hỏi (bỏ từ khoá không khớp gì trước, rồi các từ khoá còn lại, dịp mặc, màu, cỡ, giá), ghi đã bỏ gì trong `relaxed` và cụm không sản phẩm nào khớp trong `unmatched`; màu, cỡ, khoảng giá khách tự bấm giữ nguyên; hết ràng buộc mà vẫn rỗng thì trả rỗng. Bỏ cụm không khớp mà câu chỉ còn danh mục hay đối tượng thì không trả cả danh mục (AC19). Giao diện gợi ý các danh mục gốc và câu mẫu |
| E2 | Từ khoá dưới 2 ký tự | Trả 400 |
| E3 | Từ khoá quá 120 ký tự | Trả 400 (giới hạn hiện có trong DTO liệt kê) |

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Không phân biệt chữ hoa, chữ thường |
| BR2 | Phạm vi tìm: tên, danh mục, màu và mô tả; có dấu so bản có dấu, không dấu so bản không dấu. Chịu lỗi gõ hai lớp: sửa từ gõ sai trước khi hiểu câu (AC18, ngưỡng theo độ dài ở [ADR-230](LOG.md#adr-230)), rồi so gần đúng một hai chữ trong từng sản phẩm với từ không dấu từ 4 ký tự. Thương hiệu để sau (0 sản phẩm có thương hiệu) |
| BR3 | Chỉ trả sản phẩm thoả UC-03.1/BR1 |

### Đường dẫn API
Dùng chung `GET /api/products?search=`, không tạo `/api/products/search`: tránh hai đường liệt kê, và tránh chữ `search` bị hiểu thành một slug. Gợi ý cho ô tìm kiếm toàn cục: `GET /api/search/suggest?q=` (giới hạn 60 lần mỗi phút mỗi IP, `429` kèm `Retry-After`). Hình dạng phản hồi (`interpretation`, `relaxed`, `unmatched`, `related`, `facets`) theo Swagger `/api/docs`.

### Tiêu chí chấp nhận
- **AC1** (thuận) `?search=áo` trả sản phẩm liên quan
- **AC2** (biên) `search` dưới 2 ký tự trả 400
- **AC3** (âm) Không có kết quả trả `items: []`, `total: 0`
- **AC4** (âm) Sản phẩm ngừng bán không xuất hiện
- **AC5** (thuận) Bật tìm kiếm ngữ nghĩa ([ADR-048](LOG.md#adr-048)): câu theo ý định không chứa tên sản phẩm, như "áo giữ ấm mùa đông", đưa sản phẩm gần nghĩa nhất lên đầu; phản hồi có `ranking: hybrid`
- **AC6** (thuận) Sản phẩm không khớp từ nào nhưng gần nghĩa được thêm vào, chỉ khi qua mọi bộ lọc cấu trúc (danh mục, đối tượng, màu, cỡ, giá); nó vượt được sản phẩm chỉ khớp từ yếu mà xa nghĩa hơn, không vượt sản phẩm khớp từ gần nghĩa bằng hoặc hơn; facet đếm cả các sản phẩm này
- **AC7** (âm) Bộ nhúng lỗi, quá `SEARCH_SEMANTIC_TIMEOUT_MS`, chưa nhúng xong catalog hoặc `SEARCH_SEMANTIC=off` thì trả kết quả theo luật với `ranking: rules`, không trả 5xx
- **AC8** (âm) Câu mà luật trả rỗng (hàng cửa hàng không bán, như "váy dự tiệc") vẫn trả rỗng khi bật ngữ nghĩa
- **AC9** (biên) Sắp theo giá hay mới nhất, hoặc câu chỉ có ràng buộc như "dưới 100k", thì không gộp hạng ngữ nghĩa; mỗi lần thêm tối đa 12 sản phẩm chỉ do ngữ nghĩa
- **AC10** (thuận, tay) Bộ đánh giá `apps/api/scripts/search-eval/cases.json` chạy với mô hình thật: nhóm câu theo ý định có Recall@10 và MRR của cách lai không thấp hơn chỉ luật, nhóm câu luật không giảm; báo cáo kèm lệnh, commit, ngày
- **AC11** (thuận) Tên, slug và alias của danh mục đang hiện (bảng `categories`, alias do admin sửa ở màn danh mục) tìm được sản phẩm, gõ có dấu hay không dấu đều ra; tên và alias có gạch ngang ("t-shirt") ra khi khách gõ liền gạch lẫn tách rời; admin tạo, sửa hay ẩn danh mục thì từ điển nạp lại ngay, nơi khác chậm nhất 60 giây
- **AC12** (biên) Màu có tên lạ và mã hex hợp lệ được xếp vào họ màu gần nhất khi lọc, đếm và chọn ảnh.
- **AC13** (thuận) Lọc theo chất liệu, phom, dịp mặc, kiểu dáng (`materials`, `fits`, `occasions`, `styles`, khoá lấy từ `facets`): một nhóm là HOẶC, các nhóm là VÀ; facet đếm bỏ qua chính nhóm đang chọn; sản phẩm chưa có dữ liệu bị loại khi nhóm đó đang lọc; nhóm không có dữ liệu thì không hiện ở web. Nguồn: cột `material` do admin nhập và `attributes` đã chuẩn hoá ([ADR-176](LOG.md#adr-176))
- **AC14** (thuận) Văn bản nhúng của sản phẩm ghi thêm chất liệu, phom, dịp mặc, kiểu dáng; chất liệu và phom cũng khớp từ khoá luật ("áo lyocell", "slim")
- **AC15** (âm) Câu hỏi loại hàng mà không sản phẩm đang bán nào có trong tên hay danh mục ("túi xách nữ", "giày thể thao nam", "áo dài truyền thống") trả rỗng, không nới, `facets` cũng rỗng; phản hồi có `unavailable` ghi loại hàng theo cách khách gõ, giao diện nói "Cửa hàng chưa bán …" ([ADR-223](LOG.md#adr-223))
- **AC16** (thuận) Câu ý định mùa lạnh ("áo giữ ấm mùa đông") ra đồ nỉ, áo khoác; tên kiểu gõ sai hay gõ tiếng Anh ("bay tee", "jogger") ra đúng kiểu
- **AC17** (thuận) Câu có màu ("áo tím than") đưa sản phẩm có tên màu đó trong tên lên trước khi xếp theo độ liên quan; khách tự chọn cách sắp thì giữ thứ tự khách chọn
- **AC18** (thuận) Từ gõ sai được sửa trước khi hiểu câu, theo từ vựng của từ điển và tên sản phẩm đang bán: đảo hai chữ kề nhau, thiếu, thừa hay sai một chữ ("ao khaoc nu", "quan jen nam", "legin tap nu"), dấu thiếu hay đặt sai, lẫn hỏi ngã ("thăt lung da", "áo nử"); phản hồi ghi `interpretation.corrections`, giao diện nói "Đang tìm “khoác” thay cho “khaoc”". Không sửa chữ đang gõ dở ("kho"), âm tiết tiếng Việt đúng chính tả ("tiệc", "sọt") và loại hàng chưa bán ([ADR-230](LOG.md#adr-230))
- **AC19** (âm) Câu có cụm không sản phẩm nào khớp mà bỏ cụm đó chỉ còn danh mục hay đối tượng ("áo hoodie", "áo đi phỏng vấn", "đồ đi học cho nữ") trả `items: []`, `total: 0`, không nới; `unmatched` ghi cụm đó theo cách khách gõ và `related` đưa tối đa 8 gợi ý của phần còn lại (xếp theo độ gần nghĩa khi bật ngữ nghĩa, không thì theo bán chạy) kèm tổng số và câu còn lại. Giao diện nói "Không tìm thấy “hoodie”" và bày gợi ý ở khối riêng. Không còn danh mục hay đối tượng thì trả rỗng như AC3
- **AC20** (biên) Nới vì giá, màu hay cỡ chứ không vì thiếu hàng ("polo nữ trắng dưới 1k") vẫn trả kết quả kèm `relaxed`, `unmatched` rỗng; câu còn từ khoá khớp được thì chỉ bỏ từ không khớp ("sơ mi nữ dài tây" bỏ "tây", vẫn ra sơ mi dài tay)
- **AC21** (thuận) Xếp theo độ liên quan bằng BM25F trên bốn trường tên, danh mục, thuộc tính, mô tả: từ trong tên đứng trước từ chỉ có trong mô tả, từ hiếm nặng hơn từ phổ biến, nhóm từ đồng nghĩa của từ điển tính như một từ, sản phẩm khớp đúng đứng trước sản phẩm khớp gõ sai; tập sản phẩm khớp không đổi so với AC1–AC20, chỉ thứ tự đổi ([ADR-242](LOG.md#adr-242))

---

## UC-03.3 · Lọc và sắp xếp sản phẩm — PH-01 đợt 2 làm lọc giá, màu, cỡ, đối tượng, danh mục

> **Quan hệ UML:** `<<extend>>` UC-03.1 và UC-03.2

### Câu chuyện người dùng
Là một **khách vãng lai**, tôi muốn **lọc theo giá, màu, cỡ, thương hiệu và sắp xếp**, để **thu hẹp nhanh tới những sản phẩm hợp với mình**.

### Luồng chính
| Bước | Tác nhân làm | Hệ thống đáp |
|---|---|---|
| 1 | Chọn bộ lọc: khoảng giá, màu, cỡ, đối tượng, danh mục (thương hiệu chưa giao) | |
| 2 | Chọn sắp xếp: Liên quan nhất (khi có câu tìm), Mới nhất, Giá tăng dần, Giá giảm dần; Phổ biến nhất (chưa giao) | |
| 3 | | Áp bộ lọc và sắp xếp lên danh sách hiện tại; giữ trên đường dẫn trang |

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Lọc và sắp xếp theo giá dùng `price_from` |
| BR2 | Lọc màu theo **họ màu** (15 họ; xem [ADR-019](LOG.md#adr-019)), cỡ theo `sizes.code`, thương hiệu theo `brands.slug` (chưa giao) |
| BR3 | Nhiều giá trị cùng loại là HOẶC; khác loại là VÀ |
| BR4 | "Phổ biến nhất" xếp theo số lượng bán 30 ngày gần nhất. Số này thuộc bảng đơn hàng của Duy, nên đọc qua hàm Duy công bố, không truy vấn bảng đơn |

### Đường dẫn API
`GET /api/products` có `sort=relevance|newest|price_asc|price_desc`, `minPrice`, `maxPrice`, `colors`, `sizes`, `categories`, `audience` (giá trị cách nhau bằng dấu phẩy) và `facets=true` để nhận số đếm mỗi lựa chọn; `brands` chưa giao.

### Tiêu chí chấp nhận
- **AC1** (biên) `minPrice=100000&maxPrice=500000` chỉ trả sản phẩm có giá trong khoảng
- **AC2** (thuận) `colors=xam,navy` trả sản phẩm có biến thể thuộc một trong hai họ màu
- **AC3** (thuận) `sizes=M` chỉ trả sản phẩm có cỡ M — lọc theo biến thể đang bán, **chưa xét tồn kho** (chờ hàm của Duy, [ND-14](../../TECH_DEBT.md)); bài `UC-03.3/AC3` kiểm phần đã có
- **AC4** (thuận) `sort=price_asc` xếp đúng chiều tăng dần theo giá
- **AC5** (âm) Tham số lọc sai kiểu, sai giá trị hoặc không khai báo trả 400

---

## UC-03.4 · Xem chi tiết sản phẩm

### Câu chuyện người dùng
Là một **khách vãng lai**, tôi muốn **xem đủ ảnh, mô tả, giá, màu và cỡ của một sản phẩm**, để **quyết định có mua không**.

### Điều kiện trước
- Sản phẩm tồn tại và thoả UC-03.1/BR1.

### Điều kiện sau
- Thông tin sản phẩm được hiện; Catalog không đổi. Người đã đăng nhập thì ghi thêm một lượt xem (AC8).

### Luồng chính
| Bước | Tác nhân làm | Hệ thống đáp |
|---|---|---|
| 1 | Nhấn vào một sản phẩm | |
| 2 | | Trả tên, mô tả, chất liệu, hướng dẫn bảo quản, thương hiệu, danh mục và đường dẫn phân cấp |
| 3 | | Trả các màu đang bán, ảnh chung và ảnh theo từng màu |
| 4 | | Trả các biến thể đang bán: màu, cỡ, mã hàng, giá niêm yết, giá khuyến mãi |
| 5 | | Trả sản phẩm tương tự cùng danh mục: giống món đang xem, cùng đối tượng, giá gần, không trùng nhau ([ADR-243](LOG.md#adr-243)) |
| 6 | Chọn màu | Thư viện ảnh lọc theo màu đó; cỡ không có biến thể của màu đó hiện mờ |
| 7 | Chọn cỡ | Giá và mã hàng đổi theo biến thể vừa chọn |

Tồn kho còn, sắp hết, hết theo từng cỡ và tóm tắt đánh giá **chưa thuộc PH-01**: cần hàm công bố của tồn kho (Duy) và đánh giá (Tài).

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Tồn kho hiện ra = khả dụng theo hàm đọc tồn kho của Duy (`on_hand - reserved`), không truy vấn bảng tồn kho — chưa thuộc PH-01 |
| BR2 | Cảnh báo "sắp hết" theo ngưỡng do tồn kho trả về — chưa thuộc PH-01 |
| BR3 | Cỡ không có biến thể đang bán cho màu đã chọn, hoặc hết hàng, vẫn hiện nhưng mờ và không chọn được |
| BR4 | Có `sale_price` thì gạch `list_price` và làm nổi `sale_price` |
| BR5 | Nút cỡ xếp theo `sizes.sort_order`; ô màu vẽ bằng `colors.hex` |
| BR6 | Màu, cỡ đang chọn nằm trên đường dẫn (`?color=&size=`): Back/Forward hiện lại đúng màu, cỡ và ảnh của mục lịch sử đó; sang sản phẩm khác không mang lựa chọn cũ. Mở từ kết quả lọc một họ màu thì chọn màu đầu tiên có họ trùng, họ do máy chủ phân theo tên màu như UC-03.3 (trường `family` của từng màu) |

### Đường dẫn API
| Phương thức | Đường dẫn | Việc | Lỗi |
|---|---|---|---|
| GET | `/api/products/:slug` | Chi tiết kèm ảnh và biến thể | 404 |
| GET | `/api/products/:slug/related?limit=4` | Sản phẩm tương tự cùng danh mục, trừ chính nó ([ADR-243](LOG.md#adr-243)) | 404 |

### Dữ liệu
Đọc `products`, `product_variants`, `product_images`, `colors`, `sizes`, `brands`, `categories`. Người đã đăng nhập: `GET`, `POST` và `DELETE /api/recently-viewed` đọc, ghi và xoá các dòng `recently_viewed` của chính mình (AC8–AC12, [ADR-117](LOG.md#adr-117), [ADR-193](LOG.md#adr-193); hình dạng ở Swagger).

### Tiêu chí chấp nhận
- **AC1** (thuận) `GET /api/products/:slug` trả tên, mô tả, chất liệu, thương hiệu, danh mục, ảnh (kèm màu), biến thể (màu, cỡ, mã hàng, giá)
- **AC2** (âm) Sản phẩm ngừng bán trả 404
- **AC3** (biên, chưa giao) Tồn kho khả dụng không âm — chưa thuộc PH-01
- **AC4** (thuận, chưa giao) Biến thể hết hàng vẫn có trong kết quả, đánh dấu hết — chưa thuộc PH-01
- **AC5** (âm) Slug không tồn tại trả 404 `NOT_FOUND`
- **AC6** (biên) Slug dài hơn giới hạn của DTO trả 400
- **AC7** (thuận) Chi tiết sản phẩm đã nạp giữ mô tả đã biên tập và ảnh đúng màu. Cỡ hợp lệ đi cùng biến thể, và nạp lại cùng SKU giữ danh tính sản phẩm và biến thể.
- **AC8** (thuận) Người đã đăng nhập mở trang chi tiết: lượt xem được ghi; mục "Đã xem gần đây" hiện tối đa 4 sản phẩm còn bán đã xem trước đó, mới nhất trước, không gồm sản phẩm đang mở
- **AC9** (âm) Khách vãng lai không gọi API và không thấy mục này; gọi khi chưa đăng nhập trả 401, sản phẩm ẩn hoặc không có trả 404 và không ghi, tham số sai trả 400; ghi hoặc tải lỗi thì trang chi tiết vẫn dùng được
- **AC10** (biên) Xem lại một sản phẩm, kể cả nhiều yêu cầu cùng lúc, vẫn chỉ một dòng cho mỗi người và mỗi sản phẩm; sản phẩm đó lên đầu danh sách
- **AC11** (biên) Mỗi khách giữ tối đa 50 lượt xem mới nhất, tính cả sản phẩm đang ẩn: xem lại một sản phẩm đã có không bỏ dòng nào; đã đủ 50 mà xem sản phẩm mới thì bỏ lượt xem cũ nhất; lịch sử của khách khác không đổi
- **AC12** (thuận) Người đã đăng nhập bấm "Xóa lịch sử" ở mục "Đã xem gần đây" và xác nhận: mọi lượt xem của mình bị xoá, kể cả của sản phẩm đang ẩn, rồi mục ẩn đi. Bấm Hủy thì không xoá; xoá lỗi thì giữ mục và báo lỗi. `DELETE` khi chưa đăng nhập trả 401 và không xoá gì; gọi lại khi đã trống vẫn trả 204
- **AC13** (thuận) Mục "liên quan" lấy tối đa `limit` sản phẩm cùng danh mục con, trừ chính nó, xếp theo cosine TF-IDF với món đang xem, cộng khi cùng đối tượng và giá gần, chọn bằng MMR để không có hai món gần như trùng nhau; danh mục ít món hơn thì trả ít hơn ([ADR-243](LOG.md#adr-243))

---

## UC-03.5 · Xem hướng dẫn chọn cỡ

Xem [luồng chọn cỡ và tiêu chí chấp nhận](../sizing/use-cases.md).

---

## Câu hỏi còn treo

| Câu hỏi của Duy | Trả lời đề xuất | Ai chốt |
|---|---|---|
| Tìm kiếm dùng `tsvector` hay `ILIKE`? | Đã trả lời bằng [ADR-019](LOG.md#adr-019) (đề xuất): không dùng cả hai, lọc và xếp hạng trong API bằng luật và từ điển tiếng Việt; chuyển sang `pg_trgm` khi Catalog vượt vài nghìn sản phẩm | Bảo |
| "Phổ biến nhất" khi chưa có đơn thì xếp theo gì? | Mới nhất | Bảo |
| Hồ sơ vóc dáng có gợi ý cỡ ở UC-03.4 tuần này? | Không; cần hàm công bố của Tài | Tài và Bảo |
| Có lưu "đã xem gần đây"? | Có. Đề xuất mới ở [ADR-117](LOG.md#adr-117): lưu ở máy chủ trong bảng `recently_viewed` có sẵn, chỉ cho người đã đăng nhập; thay câu trả lời cũ "lưu ở trình duyệt, không cần bảng" | Bảo |

## UC-04.2 · Quản lý thông tin sản phẩm — lát đọc, Issue #63

**Trạng thái:** đề xuất, Tài thực hiện; Bảo/Duy review. Mã theo danh mục đề xuất PR #26;
chưa tuyên bố hoàn tất các thao tác tạo/sửa/ngừng bán của use case này. Actor MVP là ADMIN, không thêm STAFF.

### Luồng và luật nghiệp vụ

ADMIN mở `/admin/products`, tìm tên/SKU, lọc cờ hoạt động, chọn sắp xếp/số dòng/trang rồi xem
`/admin/products/:id`. URL mang đủ điều kiện để mở tab mới, reload và quay lại đúng tập dữ liệu.
API quản trị độc lập với điều kiện hiển thị storefront; đọc cả sản phẩm/danh mục/biến thể ẩn.
`isActive` chỉ là cờ sản phẩm, không đảm bảo còn hàng hay mua được. Không có mutation trong lát này.

`q` trim, tối đa 120 ký tự, tìm chuỗi con trong tên HOẶC SKU mọi biến thể, không phân biệt hoa/thường,
giữ phân biệt dấu; `%`, `_`, gạch chéo ngược là ký tự literal. Tìm trước phân trang, không nới truy vấn,
không ghi log tìm kiếm storefront; sản phẩm khớp nhiều SKU vẫn chỉ có một dòng.
`status=all|active|inactive` (mặc định all) theo Product.isActive;
`sort=newest|name_asc` theo createdAt giảm/name tăng, id tăng phá hòa (collation DB).
PageQuery áp dụng page 1–100000 (giới hạn skip), pageSize 1–60; UI chọn 12/24/60, mặc định 12.
Tham số lặp/lạ/sai bị API từ chối; UI replace URL chuẩn trước fetch. Đổi điều kiện về trang 1.

Bảng hiển thị ảnh đầu/name/slug/category/brand nullable/priceFrom/isActive/createdAt;
chi tiết thêm description/material/careInstructions/isFeatured/audience/updatedAt,
biến thể SKU/màu/cỡ/listPrice/salePrice/isActive và ảnh theo sortOrder.
Giá là chuỗi Decimal, priceFrom là giá tổng hợp đang lưu; không suy diễn giá bán/tồn kho.
Không trả attributes JSON chưa có hợp đồng, không bịa dữ liệu hoặc nút chức năng.
API thực tế lấy hình dạng từ Swagger; không sao chép DTO vào đây.

### Tiêu chí chấp nhận đề xuất

Phần quản trị bảng cỡ tiếp nối từ AC11 ở [use case bảng cỡ](../sizing/use-cases.md).

- [ ] **AC1** (âm) Guard ngoài layout; chờ phiên/guest/CUSTOMER không gọi API admin; server kiểm 401/403/ADMIN.
- [ ] **AC2** (thuận) List/detail thấy cả bản ghi ẩn; public catalog giữ quy tắc cũ; ảnh/brand/giá nullable đúng, không lộ cột ngoài DTO.
- [ ] **AC3** (thuận) Tìm tên/SKU toàn dữ liệu, literal/hoa thường/dấu đúng, không trùng sản phẩm; total theo cùng bộ lọc với rows.
- [ ] **AC4** (âm) Kết hợp status/sort/page/pageSize đúng, thứ tự ổn định; 400 input/query lặp/lạ/UUID sai, 404 UUID không tồn tại.
- [ ] **AC5** (biên) Codec URL/query key/request nhất quán, Back/Forward/reload/detail return giữ điều kiện; trang vượt totalPages phục hồi được.
- [ ] **AC6** (biên) Cache actor/epoch, AbortSignal; logout/đổi actor/đăng nhập lại cùng actor hủy/xóa dữ liệu; response muộn không phục hồi cache.
- [ ] **AC7** (âm) 403 xóa mọi dữ liệu admin của actor và chặn query tiếp; success muộn không khôi phục dữ liệu; không đăng xuất vì 403.
- [ ] **AC8** (âm) Đủ tải/lỗi/rỗng/no-results/403/404, không retry 4xx; đổi điều kiện không lộ tập cũ; không ghi DB qua luồng đọc.
- [ ] **AC9** (thuận) F.R.E.Y.A., CSS Modules, desktop/mobile 360px và keyboard; tên/SKU dài/null đọc được, giữ Tổng quan/Users/Orders/cửa hàng.
- [ ] **AC10** (biên, tay) DTO/Swagger/tests/docs và minh chứng thực tế đủ; check/build/docs lint/HTTP riêng đạt, CI và review trước merge.

### Ngoài phạm vi và quyết định còn lại

Tạo/sửa/ngừng bán, SKU/slug, upload/biến thể/danh mục thuộc Issue sau. Tài đã chọn chỉ ẩn/ngừng bán,
giữ dữ liệu; SKU khi đã có đơn, tác động import và lưu trữ ảnh cần chốt trước mutation.
Không thêm kho/KPI/bulk/export/STAFF. README giữ trạng thái triển khai, LOG chỉ thêm quyết định đề xuất.
AC11–18 của trạng thái sản phẩm ở [đặc tả ngừng bán](use-cases-admin-status.md).

### Kiểm thủ công AC10 của quản trị

Trên commit định danh, người review mở Swagger đối chiếu DTO và quyền, kiểm log check/build/HTTP
trên DB riêng, docs lint và CI của đúng head; đối chiếu minh chứng, ghi tên người review trước merge.
Phân loại AC1–18 không đổi nội dung nghiệp vụ; không đánh dấu hoàn tất chỉ vì có tên test.
Phần sửa nội dung tiếp nối tại [AC19–28](use-cases-admin-content.md).
Phần quản trị biến thể và giá tiếp nối tại [AC29–40](use-cases-admin-variants.md).
Phần quản trị ảnh sản phẩm tiếp nối tại [AC41–52](use-cases-admin-media.md).
Phần tạo sản phẩm từ quản trị tiếp nối tại [AC53–62](use-cases-admin-create.md).
