---
title: Quản trị bộ phối và ảnh ô danh mục — luồng giao diện
updated: 2026-12-13
status: đang làm
owner: Bảo
---
# Quản trị bộ phối và ảnh ô danh mục

**Chức năng:** Trang quản trị bộ phối và nút tải ảnh ô danh mục chạy thế nào, dựa vào hành vi API nào và kiểm ở đâu.

Máy chủ theo [ADR-217](LOG.md#adr-217) (bộ phối) và [ADR-218](../../LOG.md#adr-218) (ảnh danh mục bằng `imageKey`); cả hai đề xuất, nhánh `task/storefront-v21` chưa commit. Hình dạng HTTP xem Swagger `/api/docs`, nhóm `admin-looks` và `admin-categories`. Giao diện giữ AdminKit ([ADR-039](../../LOG.md#adr-039)), không dùng StoreKit.

## Màn hình

| Đường dẫn | Mã | Việc |
|---|---|---|
| `/admin/looks` | [AdminLooksPage.tsx](../../../apps/web/src/features/products/admin/AdminLooksPage.tsx) | Bảng bộ phối: thứ tự, ảnh bìa, tên, đối tượng, dịp, số món, nguồn ("Tự động" = RULE, "Quản trị" = ADMIN), trạng thái, nút Sửa và Gỡ/Bật |
| `/admin/looks/new` | [AdminLookDetailPage.tsx](../../../apps/web/src/features/products/admin/AdminLookDetailPage.tsx) | Tạo bộ |
| `/admin/looks/:id` | cùng tệp | Sửa bộ, tóm tắt, gỡ khỏi cửa hàng |

Mục "Bộ phối" nằm ngay sau "Sản phẩm" trong [AdminNavigation.tsx](../../../apps/web/src/app/AdminNavigation.tsx). Đường dẫn dùng tiếng Anh như mọi trang quản trị khác ([routes.tsx](../../../apps/web/src/app/routes.tsx)).

## Danh sách và bộ lọc

- Trạng thái (tất cả, đang bật, đang tắt) lọc ở máy chủ. API không có bộ lọc đối tượng và dịp, nên hai bộ lọc này chạy trên client trong trang 60 bộ đang tải; quá 60 bộ thì trang báo bộ lọc chỉ áp cho trang hiện tại.
- Bộ đang bật nhưng có món ẩn (`publiclyVisible` là false) hiện "Bật, chưa hiện" để quản trị biết vì sao cửa hàng không thấy bộ.
- Bộ lọc nằm trên URL (`?status=&audience=&occasion=&page=`), dịp lấy từ danh sách dịp đang bật của `create-options`.

## Tạo và sửa

- Ô: tên, slug (chỉ khi tạo; để trống thì máy chủ sinh từ tên, ô gợi ý slug dự kiến bằng `slugifyCategoryName`), ghi chú, đối tượng, dịp, URL ảnh bìa, thứ tự, bật trên cửa hàng.
- Ảnh bìa trống thì cửa hàng dùng ảnh món đầu tiên; ô xem trước hiện đúng ảnh đó.
- Món: tìm sản phẩm bằng danh sách sản phẩm quản trị (`q`, 8 kết quả), thêm 2–6 món, mỗi sản phẩm một lần. Mỗi món có ô "Màu gợi ý" lấy màu từ biến thể của chính sản phẩm (đọc chi tiết sản phẩm quản trị), nút Lên/Xuống đổi thứ tự (không thêm thư viện kéo thả) và nút Bỏ.
- Khi sửa, chỉ gửi trường đã đổi kèm `expectedUpdatedAt`; danh sách món gửi lại cả mảng khi thứ tự hoặc màu đổi ([look-form.tsx](../../../apps/web/src/features/products/admin/look-form.tsx), `toUpdatePayload`).
- Bộ RULE: trang báo trước rằng lưu bất kỳ thay đổi nào, kể cả bật/tắt hay gỡ, chuyển bộ sang nguồn Quản trị và script ghép không đụng tới nữa. Đây là hành vi của máy chủ (mọi PATCH và DELETE đặt `source = ADMIN`), giao diện chỉ nói rõ.

## Gỡ bộ

DELETE của API là xoá mềm: bộ chuyển sang tắt và vẫn ở danh sách. Vì vậy nút ghi "Gỡ" chứ không ghi "Xoá"; hộp `ConfirmDialog` nói rõ bộ vẫn bật lại được ([look-status-action.tsx](../../../apps/web/src/features/products/admin/look-status-action.tsx)). Bộ đang tắt có nút "Bật", gửi PATCH `isActive`.

## Lỗi

| Mã | Giao diện |
|---|---|
| `409 LOOK_SLUG_TAKEN` | Báo ở ô slug, giữ bản nháp |
| `409 LOOK_CONFLICT`, `404` | Báo phiên khác đã đổi, nút "Tải lại bản mới nhất" |
| `422 LOOK_PRODUCT_NOT_FOUND`, `LOOK_COLOR_NOT_FOUND`, `OCCASION_NOT_FOUND` | Câu tiếng Việt theo mã, giữ bản nháp |
| `403` | Chuyển sang màn không đủ quyền như các trang quản trị khác |
| Mất mạng khi tạo | "Chưa rõ bộ phối đã được tạo hay chưa", nút mở danh sách để kiểm trước khi tạo lại |

## Ảnh ô danh mục tải lên

Trang sửa danh mục có nút "Tải ảnh lên" cạnh ô URL ([category-image-field.tsx](../../../apps/web/src/features/products/admin/category-image-field.tsx)). Luồng giống ảnh sản phẩm: xin phiếu ảnh quản trị của sản phẩm, gửi tệp thẳng tới kho ảnh, rồi khi bấm "Lưu thay đổi" gửi `imageKey` (không kèm `imageUrl`); máy chủ kiểm khoá và đổi ra URL. Nhập URL hay "Xoá ảnh" bỏ ảnh vừa tải. Máy chủ chưa bật kho ảnh thì không có nút, trang ghi chỉ nhập được URL.

## Kiểm

- [admin-looks.test.tsx](../../../apps/web/src/features/products/admin/admin-looks.test.tsx): danh sách và lọc, tạo (thứ tự, màu, không gửi slug trống), sửa bộ RULE, đổi màu và bỏ món, 409, 422, slug trùng, gỡ và bật lại.
- [admin-categories.test.tsx](../../../apps/web/src/features/products/admin/admin-categories.test.tsx), nhóm ADR-218: tải ảnh gửi `imageKey`, máy chủ tắt kho ảnh thì ẩn nút.
- Chạy `npx vitest run` trong `apps/web` ngày 13/12: 100 tệp, 1132 bài đạt (chưa commit).
- Chạy thật trên DB cục bộ ngày 13/12: tạo một bộ thử qua giao diện (slug tự sinh, thứ tự tự xếp cuối, màu và thứ tự món đúng), sửa tên, gỡ, rồi xoá hẳn bằng SQL; tám bộ RULE không đổi.
