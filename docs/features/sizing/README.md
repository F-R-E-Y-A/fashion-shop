---
title: Bảng cỡ và gợi ý cỡ
updated: 2026-11-25
status: đã cài đặt
owner: Bảo
---
# Bảng cỡ và gợi ý cỡ

**Chức năng:** Chỉ nơi quản lý bảng, cách áp cho sản phẩm và cách thử gợi ý cỡ.

## Dữ liệu

- `SizeChart` có các dòng số đo cơ thể và thành phẩm. Mỗi dòng có cỡ, loại số đo và khoảng. PostgreSQL kiểm biên ngay khi ghi. `apps/api/prisma/schema/sizing.prisma:50`, `apps/api/prisma/migrations/20261125100000_ph01_size_charts/migration.sql:62`.
- Sản phẩm ưu tiên bảng gán riêng đang hoạt động, sau đó dùng bảng mặc định của chính danh mục. Trang chi tiết chỉ hiện những cỡ có biến thể đang bán. Bảng thiếu hoặc không có cỡ giao nhau trả kết quả rỗng. `apps/api/src/modules/products/sizing/chart.ts:40`.
- Sau khi áp migration, chạy `npm run db:seed` trên DB đích theo quy trình nạp dữ liệu của dự án. Sau khi nhập catalog, có thể chạy lại cùng lệnh để gán các sản phẩm mới theo danh mục, đối tượng và từ khoá. Seed giữ bảng đã có, gán riêng đã có và lượt trả về mặc định của admin. **Số đo tham khảo, đối chiếu lại** theo số đo sản phẩm thật. `apps/api/prisma/seed/sizing.seed.ts:7`, `apps/api/prisma/seed/sizing.seed.ts:68`.

## Luồng sử dụng

- Trên trang chi tiết, mở **Bảng cỡ** để xem số đo cơ thể, số đo thành phẩm hoặc cách đo. **Tìm cỡ của tôi** để nhập số đo và chọn mặc ôm, vừa hoặc rộng. Có thể lưu khi đồng ý và xoá ngay trong ngăn kéo. `apps/web/src/features/products/sizing/ProductSizing.tsx:123`, `apps/web/src/features/products/sizing/FindMySize.tsx:60`.
- Ở **Quản trị → Bảng cỡ**, tạo hoặc mở bảng để sửa khoảng, đặt bảng mặc định, nhân bản, tắt sử dụng hoặc gán sản phẩm. Danh sách sản phẩm phân biệt gán riêng với kế thừa danh mục. `apps/web/src/features/products/sizing/AdminSizeChartsPage.tsx:43`, `apps/api/src/modules/products/sizing/admin-size-charts.service.ts:150`.
- Gợi ý dùng chiều cao, cân nặng và các số đo bổ sung có trong bảng. Tồn kho đối chiếu theo màu đang chọn. Khi phản hồi độ vừa đủ mẫu, lý do dịch cỡ được ghi trong kết quả. `apps/api/src/modules/products/products.service.ts:529`, `apps/api/src/modules/sizing/recommend-size.ts:20`.

Xem tiêu chí ở [use-cases](use-cases.md), quyết định ở [LOG](LOG.md) và đặc tả API thực tế ở Swagger của môi trường đang chạy.
