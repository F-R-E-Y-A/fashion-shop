---
title: Hợp đồng module cart
updated: 2026-12-13
status: đang dùng
owner: Duy
---
# Phân hệ `cart` — giỏ hàng

**Chức năng:** Các hàm CartService công bố cho phân hệ khác, ai đang gọi, và luật khoá khi đọc hay giữ dòng giỏ.

**Chủ sở hữu:** Duy · **Dòng việc:** PH-02 · **Bảng:** `carts`, `cart_items` trong `prisma/schema/orders.prisma` · **Tài liệu feature:** [docs/features/cart/](../../../../../docs/features/cart/README.md)

Phân hệ khác nhập qua [index.ts](index.ts): `CartService` và kiểu `CustomerCart`. Hàm không có trong bảng dưới (thêm, sửa, đổi biến thể, xoá, chọn tất cả, gộp giỏ) chỉ được gọi bên trong Cart: controller và chính `CartService`.

| Hàm | Trả lời việc gì | Nơi gọi ngoài Cart |
|---|---|---|
| [`lockForCheckout(userId, tx)`](cart.service.ts#L58) | Khoá advisory theo chủ giỏ trong transaction của caller, cùng khoá mà mọi thao tác giỏ dùng | [checkout.service.ts:706](../checkout/checkout.service.ts#L706), [:988](../checkout/checkout.service.ts#L988) |
| [`checkoutItems(userId, tx)`](cart.service.ts#L88) | Mọi món trong giỏ, kể cả món đã bỏ chọn, để Checkout giải thích vì sao báo giá đổi ([ADR-120](../../../../../docs/features/checkout/LOG.md#adr-120)) | [checkout.service.ts:601](../checkout/checkout.service.ts#L601), [:654](../checkout/checkout.service.ts#L654) |
| [`checkoutSelection(userId, tx)`](cart.service.ts#L100) | Món khách đã chọn mua, giữ cả món vừa hết hàng hay đổi giá để Checkout báo rõ món nào | [checkout.service.ts:453](../checkout/checkout.service.ts#L453) |
| [`consumePurchased(userId, items, tx)`](cart.service.ts#L118) | Gỡ hoặc trừ số lượng món đã mua khi đơn được xác nhận | [settlement.service.ts:112](../checkout/settlement.service.ts#L112), [order-admin.service.ts:138](../checkout/order-admin.service.ts#L138) |
| [`reselectReleased(userId, variantIds, tx)`](cart.service.ts#L142) | Chọn lại món của đơn huỷ hoặc hết hạn còn nằm trong giỏ | [checkout.service.ts:1055](../checkout/checkout.service.ts#L1055) |
| [`getCart(userId?, guestToken?)`](cart.service.ts#L334) | Giỏ đúng như API giỏ trả về | [promotions.controller.ts:89](../promotions/promotions.controller.ts#L89) |
| [`listCustomerCarts(after, take)`](cart.service.ts#L156) | Giỏ tài khoản có ít nhất một dòng, phân trang theo id giỏ; mỗi dòng chỉ có id, biến thể và giá khách đã xác nhận | [cart-alerts.service.ts:73](../notifications/cart-alerts.service.ts#L73) |
| [`holdItems(itemIds, tx)`](cart.service.ts#L196) | Giữ các dòng giỏ còn tồn tại tới hết transaction của caller, trả id giữ được | [cart-alerts.service.ts:91](../notifications/cart-alerts.service.ts#L91) |

## Luật

1. Phân hệ khác không ghi `carts`, `cart_items`; cần đổi giỏ thì gọi hàm ở bảng trên, như Checkout gỡ món đã mua qua `consumePurchased`. Bảng phụ trỏ tới `cart_items` thuộc phân hệ tạo ra nó, khoá ngoại `ON DELETE CASCADE`, như `notification_cart_alerts` của Notifications: Cart xoá dòng không cần biết bảng phụ.
2. Đọc giỏ của một khách mà phải nhất quán với thao tác của chính khách đó thì gọi `lockForCheckout` trong cùng transaction trước khi đọc.
3. Việc chạy nền không chờ khoá của khách: giữ dòng bằng `holdItems` (`FOR KEY SHARE SKIP LOCKED`). Khoá này không chặn sửa số lượng, chọn món hay xác nhận giá; dòng đang bị xoá hay đổi biến thể thì bị bỏ qua, lượt sau xét lại ([ADR-195](../../../../../docs/features/notifications/LOG.md#adr-195)).

## Đọc từ phân hệ khác

Gợi ý mua thêm ([ADR-219](../../../../../docs/features/cart/LOG.md#adr-219), đề xuất, nhánh `task/storefront-v21`) chỉ đọc: dòng giỏ của chính Cart, rồi `ProductsService.getVariantsForCart`, `suggestionContext`, `suggestionPool` và `LooksService.companionsOf` qua [products/index.ts](../products/index.ts). Luật xếp hạng là hàm thuần [cart-suggestions.ts](cart-suggestions.ts); không khoá chủ giỏ, không ghi `carts`, `cart_items`.
