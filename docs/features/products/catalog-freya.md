---
title: Catalog FREYA 300 sản phẩm — cách nạp
updated: 2026-12-13
status: đang dùng
owner: Bảo
---
# Catalog FREYA 300 sản phẩm

**Chức năng:** Lấy dữ liệu catalog ở đâu, nạp vào DB local hay staging thế nào, và được dùng ảnh tới đâu.

## Nạp catalog

Hai tệp dữ liệu `catalog.jsonl` (300 sản phẩm, 3.515 biến thể) và `content.jsonl` (tên, mô tả đã viết lại) **không nằm trong Git**, vì repo công khai mà dữ liệu lấy từ YODY. Xin Bảo hai tệp rồi đặt vào `tools/crawler/curation/` (đã có trong `.gitignore`), hoặc trỏ lệnh nạp tới tệp bằng `--file`. Bản cào gốc `full-20261120` đã mất ngày 28/11/2026, nên hai tệp này là bản duy nhất. Lần cào sau dựng catalog mới bằng `node tools/crawler/src/curate-cli.ts <thư-mục-run> --build <đường-dẫn-output>`, theo [hạn mức và quy tắc](../../../tools/crawler/curation/rules.json); [ADR-155](LOG.md#adr-155) giữ quyết định chọn lọc.

[Script nạp](../../../apps/api/scripts/import-curated-catalog.ts) gọi [ProductsService.importProducts](../../../apps/api/src/modules/products/products.service.ts#L85). Không có `--apply` thì chỉ đọc và in số dự kiến. Biến thể chưa có tồn được đặt 20 chiếc và ghi vào sổ kho; nạp lại không đổi số đang có. `fit`, `sizeSystem`, `weightGrams` nằm trong [Product.attributes](../../../apps/api/prisma/schema/catalog.prisma#L79) cho bảng cỡ và phí giao hàng. Mỗi lần ghi, lệnh đặt lại hệ cỡ theo mã cỡ (cỡ số như `27`, `33` là số eo) và gắn bảng cỡ tham khảo cho sản phẩm chưa có bảng, như `db:seed`. Chỉnh sửa của admin được giữ: sản phẩm admin ngừng bán, ảnh admin tự quản và biến thể admin tắt không làm lệch bước kiểm đếm; số này in ở `keptByAdmin`.

- **Máy local** (DB `fashion_shop` hoặc `fashion_shop_*` đã migrate và seed; DB kiểm thử `*_test` bị chặn): `npm run catalog:curated -w apps/api`, rồi thêm `-- --apply --confirm-db <tên DB>`.
- **Staging**: chạy từ máy có hai tệp, sau khi sao lưu DB ([staging](../platform/staging.md)). URL nhập bằng `Read-Host -MaskInput`, không ghi vào tệp:

  ```powershell
  $env:DATABASE_URL = Read-Host -MaskInput 'External Database URL'
  npm run catalog:curated -w apps/api -- --remote --hide-others
  npm run catalog:curated -w apps/api -- --remote --hide-others --apply --confirm-db <tên DB>
  Remove-Item Env:DATABASE_URL
  ```

  `--remote` cho phép DB ngoài máy và bật SSL. `--hide-others` chuyển hàng nạp từ nguồn khác sang ngừng bán, như nút "Ngừng bán" của admin: không xoá, đơn cũ vẫn xem được, admin bật lại được; sản phẩm admin tạo tay giữ nguyên. Hàng cũ trùng SKU với bộ mới được cập nhật tại chỗ. Diễn tập ngày 04/12/2026 trên bản sao DB local: tạo 293, cập nhật 7, ẩn 83, còn 300 sản phẩm đang bán, 23 đơn cũ còn nguyên, 70 giây.

## Mã của shop và chuẩn hoá (ADR-216)

Tệp catalog giữ mã YODY. Lệnh nạp đổi sang mã của shop trước khi ghi: SKU `YODY-…` thành `FRY-…`, mã màu `yody-den` thành `den`; mã trùng màu chuẩn của seed thì dùng màu seed, giữ tên và hex của shop. DB đã nạp bằng mã cũ thì chạy `npm run catalog:normalize -w apps/api` để xem số dự kiến, rồi thêm `-- --apply --confirm-db <tên DB>` để ghi (cùng luật chặn DB như lệnh nạp). Lệnh chạy lại được; nó cũng điền dáng mặc, dịp mặc và số hiệu còn thiếu. Bảng luật và số đo ở [ADR-216](../../LOG.md#adr-216).

## Giới hạn sử dụng (#91)

Catalog phục vụ đồ án học thuật. Tiêu đề và mô tả đã biên tập lại. Ảnh đang hotlink từ YODY, URL nguồn có trong tệp catalog và được giữ theo màu. Nhóm chưa có xác nhận quyền sử dụng ảnh, tác phẩm xuất hiện trên sản phẩm hoặc dữ liệu nguồn ngoài phạm vi đồ án. Bảo xác nhận quyền trước khi công bố rộng rãi hoặc thương mại hóa. Sau đó chuyển các ảnh được phép lên Cloudinary và thay ảnh còn lại bằng ảnh có quyền sử dụng. [ADR-156](LOG.md#adr-156) · [ND-29](../../TECH_DEBT.md)
