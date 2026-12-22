---
title: Bảng cỡ và gợi ý cỡ
updated: 2026-12-21
status: đã cài đặt
owner: Bảo
---
# Bảng cỡ và gợi ý cỡ

**Chức năng:** Chỉ nơi quản lý bảng, cách áp cho sản phẩm và cách thử gợi ý cỡ.

## Dữ liệu

- `SizeChart` có các dòng số đo cơ thể và thành phẩm. Mỗi dòng có cỡ, loại số đo và khoảng. PostgreSQL kiểm biên ngay khi ghi. `apps/api/prisma/schema/sizing.prisma:50`, `apps/api/prisma/migrations/20261125100000_ph01_size_charts/migration.sql:62`.
- Sản phẩm ưu tiên bảng gán riêng đang hoạt động, sau đó dùng bảng mặc định của chính danh mục. Trang chi tiết chỉ hiện những cỡ có biến thể đang bán. Bảng thiếu hoặc không có cỡ giao nhau trả kết quả rỗng. `apps/api/src/modules/products/sizing/chart.ts:40`.
- Sau khi áp migration, chạy `npm run db:seed` trên DB đích theo quy trình nạp dữ liệu của dự án. Sau khi nhập catalog, có thể chạy lại cùng lệnh để gán các sản phẩm mới theo danh mục, đối tượng và từ khoá. Seed giữ gán riêng đã có và lượt trả về mặc định của admin. **Số đo tham khảo, đối chiếu lại** theo số đo sản phẩm thật. `apps/api/prisma/seed/sizing.seed.ts:24`, `apps/api/prisma/seed/sizing.seed.ts:105`.
- Bảng mẫu phủ tới cỡ đang bán: XS–4XL theo chữ, 25–34 theo số eo. Ba bảng theo số eo gán riêng cho quần nữ và short bán theo số ([ADR-222](LOG.md#adr-222)). DB đã có dữ liệu thì chạy `npm run sizing:sync -w apps/api` (mặc định chạy thử) rồi `-- --apply --confirm-db <tên DB>`; DB ở xa thêm `--remote`. Lệnh chỉ bù dòng cho bảng mẫu admin chưa sửa. `apps/api/scripts/sync-size-charts.ts:100`.

## Luồng sử dụng

- Trên trang chi tiết, bảng cỡ và gợi ý cỡ là **một mục gập** "Bảng cỡ và gợi ý cỡ" (chuẩn V2.1, [ADR-215](../../LOG.md#adr-215)): ô nhập số đo và chọn mặc ôm, vừa hoặc rộng ở trên, bảng số đo cơ thể, thành phẩm hoặc cách đo ngay dưới; hàng cỡ được gợi ý sáng lên kèm nhãn "Gợi ý" và chọn được ngay. Chiều cao (140–195 cm) và cân nặng (38–110 kg) có thêm thanh kéo đồng bộ hai chiều với ô nhập số; kéo xong 300 ms thì gọi gợi ý cỡ ngay (huỷ yêu cầu cũ, vẫn gửi độ vừa mong muốn) mà không lưu hồ sơ số đo. Có thể lưu số đo khi đồng ý và xoá ngay trong mục. Không còn hai nút và ngăn kéo riêng "Bảng cỡ", "Tìm cỡ của tôi". `apps/web/src/features/products/sizing/ProductSizing.tsx:43`, `apps/web/src/features/products/sizing/FindMySize.tsx`.
- Khách chưa đăng nhập tìm cỡ xong thấy link "Đăng nhập để lưu số đo vào tài khoản"; đăng nhập xong quay lại, mục bảng cỡ mở sẵn và số đo vừa nhập được lưu ([UC-03.5/AC9](use-cases.md), [quyền lợi thành viên](../checkout/member-benefits.md#4-lưu-số-đo-vào-tài-khoản)). `apps/web/src/features/products/sizing/FindMySize.tsx:180`.
- Ở **Quản trị → Bảng cỡ**, tạo hoặc mở bảng để sửa khoảng, đặt bảng mặc định, nhân bản, tắt sử dụng hoặc gán sản phẩm. Danh sách sản phẩm phân biệt gán riêng với kế thừa danh mục. `apps/web/src/features/products/sizing/AdminSizeChartsPage.tsx:43`, `apps/api/src/modules/products/sizing/admin-size-charts.service.ts:150`.
- Gợi ý dùng chiều cao, cân nặng và các số đo bổ sung có trong bảng. Tồn kho đối chiếu theo màu đang chọn. Khi phản hồi độ vừa đủ mẫu, lý do dịch cỡ được ghi trong kết quả. `apps/api/src/modules/products/products.service.ts:529`, `apps/api/src/modules/sizing/recommend-size.ts:20`.

Xem tiêu chí ở [use-cases](use-cases.md), quyết định ở [LOG](LOG.md) và đặc tả API thực tế ở Swagger của môi trường đang chạy.
