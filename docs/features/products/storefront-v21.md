---
title: Cửa hàng V2.1 — trang chủ GET /home và bộ phối
updated: 2026-12-13
status: đang làm
owner: Bảo
---
# Cửa hàng V2.1: trang chủ và bộ phối

**Chức năng:** Trang chủ đọc `GET /home` thế nào, thẻ bộ phối dùng chung hiện gì, khối "Gợi ý phối đồ" ở trang chi tiết, và chỗ nào lệch bản mẫu V2.1.

Bộ phối theo [ADR-217](LOG.md#adr-217), `GET /home` theo [ADR-218](../../LOG.md#adr-218), gợi ý trong giỏ theo [ADR-219](../cart/LOG.md#adr-219); cả ba **đề xuất**, mã nằm trên nhánh `task/storefront-v21`, chưa commit khi viết. Hình dạng phản hồi xem Swagger `/api/docs`.

## Trang chủ `/`

[`HomePage.tsx`](../../../apps/web/src/features/products/pages/HomePage.tsx) gọi một lần `GET /home` qua `useHome()` ([`home.api.ts`](../../../apps/web/src/features/products/api/home.api.ts), `staleTime` 60 giây), bỏ sáu lời gọi `products`/`categories` riêng lẻ trước đây. `toHomeView()` đổi phản hồi thành thứ trang vẽ:

| Thứ tự | Khối | Nguồn | Ẩn khi |
|---|---|---|---|
| 1 | Hero: tít, mô tả, ô tìm câu nói, chip gợi ý, dòng "N món · Nam và Nữ" | `hero`, `summary`; chip từ `search/hints` | Không ẩn. `hero.imageUrl` rỗng hoặc là ảnh cũ `/images/home/hero.webp` thì dùng biểu tượng thương hiệu; ô biểu tượng lặp video "dải vải kết thành chữ R", mỗi vòng nghỉ 3 s ở biểu tượng thật, có nút tạm dừng ([`HeroEmblem`](../../../apps/web/src/features/products/home/HeroEmblem.tsx), [ADR-221](LOG.md#adr-221)) |
| 2 | Ô dịp mặc ([`OccasionTiles`](../../../apps/web/src/features/products/home/OccasionTiles.tsx)), dẫn tới `href` của máy chủ | `occasionTiles` | `showOccasionTiles` tắt; ô có `count` 0 bị bỏ |
| 3 | "Hàng mới về" | khối đầu của `blocks` | Khối đầu không có món |
| 4 | Dải "Mặc cùng nhau", tối đa 4 bộ ([`HomeLooks`](../../../apps/web/src/features/products/home/HomeLooks.tsx)) | `looks` | `showLooks` tắt hoặc không còn bộ có món |
| 5 | Ô danh mục, tối đa 3, kèm "Tất cả N món" và Đồ nữ / Đồ nam | `categoryTiles`, `summary.audiences` | `showCategoryTiles` tắt; danh mục 0 món bị bỏ. Đồ nữ / Đồ nam ẩn thêm khi `showAudienceLinks` tắt |
| 6 | Các khối sản phẩm còn lại, theo thứ tự quản trị đặt | `blocks[1..]` | Khối không có món |

Đang tải: hero vẽ ngay từ cài đặt công khai, dưới là khung xương. Lỗi: hero vẫn đứng, dưới là `ErrorNote` có nút "Thử lại". Không còn khối nào: "Chưa có sản phẩm để khám phá.".

Ảnh ô danh mục là ảnh quản trị đặt; chưa đặt thì máy chủ chọn ảnh người mặc của món bán chạy, không có thì ảnh đầu tiên có được ([`pickTileImage`](../../../apps/api/src/modules/products/home/home.service.ts#L51)). Giao diện không còn tự gọi `products?sort=bestselling` để lấy ảnh.

## Thẻ bộ phối `looks/LookCard`

Dùng chung cho trang chủ (`layout="stack"`) và trang chi tiết (`layout="row"`), mã ở [`LookCard.tsx`](../../../apps/web/src/features/products/looks/LookCard.tsx):

- Ảnh bìa 4:5, tít mono nhỏ, dòng "dịp · đối tượng", lời giới thiệu chỉ khi `note` có chữ.
- Dải ảnh nhỏ từng món kèm `No.NNN` và giá; bấm vào mở trang món, giữ `?color=` khi món có `colorCode`.
- Món `available=false` mờ đi, có chữ ẩn "hết hàng" cho trình đọc màn hình, không cộng vào tổng.
- Dòng tổng: "Cả bộ N món" hoặc "k/N món còn hàng" cùng tổng giá các món còn hàng; có món nhiều mức giá thì ghi "Từ". Cả bộ hết hàng thì chỉ báo hết, không ghi tiền.
- Không có nút "Thêm cả bộ" (ngoài phạm vi đợt này).

## Trang chi tiết: "Gợi ý phối đồ"

[`ProductLooks`](../../../apps/web/src/features/products/looks/ProductLooks.tsx) gọi `GET /products/:slug/looks?limit=2` qua `useProductLooks()`, đứng sau phần đánh giá và trước "Có thể bạn sẽ thích". Món đang xem trong bộ ghi "Đang xem" và không phải liên kết. Không có bộ nào, hay lời gọi lỗi, thì ẩn cả khối.

## Lệch so với bản mẫu V2.1

- Bản mẫu vẽ phần phối đồ ở trang chủ thành một sân khấu có tab, mỗi lúc một bộ. Bản cài giữ nền espresso và lời "Áo này mặc với quần nào?" / "Mặc cùng nhau" của bản mẫu, nhưng xếp tối đa 4 thẻ `LookCard`: hàng cuộn ngang dưới 768px, 2 cột từ 768px, 4 cột từ 1024px.
- Nhãn "Bộ phối gợi ý tự động" không hiện: API chưa trả trường nguồn bộ phối.
- Dòng mô tả dưới tên dịp ("Đi làm, họp, gặp khách"…) là chữ tĩnh của bản mẫu, gắn theo mã dịp trong [`home-content.ts`](../../../apps/web/src/features/products/home/home-content.ts); dịp không có dòng thì chỉ hiện tên và số món.

## Kiểm thử

`apps/web`: `npx vitest run src/features/products src/features/cart src/ui src/app`. Bài liên quan: `api/home.api.test.tsx` (đổi dữ liệu, `visibility`, khối rỗng), `pages/HomePage.test.tsx`, `looks/LookCard.test.tsx`, `looks/ProductLooks.test.tsx`, hai bài bộ phối cuối của `pages/ProductDetailPage.test.tsx`.
