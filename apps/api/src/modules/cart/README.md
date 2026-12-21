---
title: Hợp đồng module cart
updated: 2026-12-21
status: đang dùng
owner: Duy
---
# Phân hệ `cart` — giỏ hàng

**Chức năng:** Các hàm CartService công bố cho phân hệ khác, ai đang gọi, và luật khoá khi đọc hay giữ dòng giỏ.

**Chủ sở hữu:** Duy · **Dòng việc:** PH-02 · **Bảng:** `carts`, `cart_items` trong `prisma/schema/orders.prisma` · **Tài liệu feature:** [docs/features/cart/](../../../../../docs/features/cart/README.md)

Phân hệ khác nhập qua [index.ts](index.ts): `CartService` và kiểu `CustomerCart`. Hàm không có trong bảng dưới (thêm, sửa, đổi biến thể, xoá, chọn tất cả, gộp giỏ) chỉ được gọi bên trong Cart: controller và chính `CartService`.

`owner` là `CartOwner` ([cart-transaction.ts:22](cart-transaction.ts#L22)): id tài khoản, hoặc `{ guestToken }` cho giỏ khách vãng lai đặt đơn không cần tài khoản ([guest-checkout.md](../../../../../docs/features/checkout/guest-checkout.md)). Giỏ khách lọc thêm `userId: null`, nên giỏ đã gộp vào tài khoản không bị checkout khách đọc.

| Hàm | Trả lời việc gì | Nơi gọi ngoài Cart |
|---|---|---|
| [`lockForCheckout(owner, tx)`](cart.service.ts#L65) | Khoá advisory theo chủ giỏ trong transaction của caller, cùng khoá mà mọi thao tác giỏ dùng | [checkout.service.ts:801](../checkout/checkout.service.ts#L801), [:1162](../checkout/checkout.service.ts#L1162) |
| [`checkoutItems(owner, tx)`](cart.service.ts#L100) | Mọi món trong giỏ, kể cả món đã bỏ chọn, để Checkout giải thích vì sao báo giá đổi ([ADR-120](../../../../../docs/features/checkout/LOG.md#adr-120)) | [checkout.service.ts:681](../checkout/checkout.service.ts#L681), [:734](../checkout/checkout.service.ts#L734) |
| [`checkoutSelection(owner, tx)`](cart.service.ts#L112) | Món khách đã chọn mua, giữ cả món vừa hết hàng hay đổi giá để Checkout báo rõ món nào | [checkout.service.ts:504](../checkout/checkout.service.ts#L504) |
| [`consumePurchased(owner, items, tx)`](cart.service.ts#L130) | Gỡ hoặc trừ số lượng món đã mua khi đơn được xác nhận | [settlement.service.ts:114](../checkout/settlement.service.ts#L114), [order-admin.service.ts:138](../checkout/order-admin.service.ts#L138) |
| [`reselectReleased(owner, variantIds, tx)`](cart.service.ts#L154) | Chọn lại món của đơn huỷ hoặc hết hạn còn nằm trong giỏ | [checkout.service.ts:1230](../checkout/checkout.service.ts#L1230) |
| [`getCart(userId?, guestToken?)`](cart.service.ts#L346) | Giỏ đúng như API giỏ trả về | [promotions.controller.ts:93](../promotions/promotions.controller.ts#L93) |
| [`listCustomerCarts(after, take)`](cart.service.ts#L168) | Giỏ tài khoản có ít nhất một dòng, phân trang theo id giỏ; mỗi dòng chỉ có id, biến thể và giá khách đã xác nhận | [cart-alerts.service.ts:73](../notifications/cart-alerts.service.ts#L73) |
| [`holdItems(itemIds, tx)`](cart.service.ts#L208) | Giữ các dòng giỏ còn tồn tại tới hết transaction của caller, trả id giữ được | [cart-alerts.service.ts:91](../notifications/cart-alerts.service.ts#L91) |

## Luật

1. Phân hệ khác không ghi `carts`, `cart_items`; cần đổi giỏ thì gọi hàm ở bảng trên, như Checkout gỡ món đã mua qua `consumePurchased`. Bảng phụ trỏ tới `cart_items` thuộc phân hệ tạo ra nó, khoá ngoại `ON DELETE CASCADE`, như `notification_cart_alerts` của Notifications: Cart xoá dòng không cần biết bảng phụ.
2. Đọc giỏ của một khách mà phải nhất quán với thao tác của chính khách đó thì gọi `lockForCheckout` trong cùng transaction trước khi đọc.
3. Việc chạy nền không chờ khoá của khách: giữ dòng bằng `holdItems` (`FOR KEY SHARE SKIP LOCKED`). Khoá này không chặn sửa số lượng, chọn món hay xác nhận giá; dòng đang bị xoá hay đổi biến thể thì bị bỏ qua, lượt sau xét lại ([ADR-195](../../../../../docs/features/notifications/LOG.md#adr-195)).

## Đọc từ phân hệ khác

Gợi ý mua thêm ([ADR-219](../../../../../docs/features/cart/LOG.md#adr-219), đề xuất, nhánh `task/storefront-v21`) chỉ đọc: dòng giỏ của chính Cart, rồi `ProductsService.getVariantsForCart`, `suggestionContext`, `suggestionPool` và `LooksService.companionsOf` qua [products/index.ts](../products/index.ts). Luật xếp hạng là hàm thuần [cart-suggestions.ts](cart-suggestions.ts); không khoá chủ giỏ, không ghi `carts`, `cart_items`.
