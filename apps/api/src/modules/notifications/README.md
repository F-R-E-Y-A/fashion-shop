---
title: Hợp đồng module notifications
updated: 2026-11-27
status: đang dùng
owner: Duy
---
# Phân hệ Thông báo

**Chức năng:** Hợp đồng để các phân hệ nghiệp vụ ghi thông báo và email giao dịch cùng transaction.

Nhập qua [index.ts](index.ts). Khi truyền transaction, caller nhận danh sách tài khoản có dữ liệu mới và gọi `publish` sau commit. Nếu `deliver` tự mở transaction, service đảm nhận cả việc publish. [notifications.service.ts:94](notifications.service.ts#L94)

| Hàm | Mục đích | Caller |
|---|---|---|
| `deliver(items, tx?, email?)` | Ghi thông báo theo người nhận và tùy chọn in-app. | Returns, Reviews |
| `handleOrderStatusChange(order, status, previousStatus?, context?, tx?)` | Ghi thông báo và email giao dịch theo bước chuyển đơn. | Orders |
| `notifyShipmentCreated(order, shipment, tx?)` | Ghi thông báo và email khi đơn đang đóng gói được gắn vận đơn. | Shipping |
| `notifyShipmentFailed(info, tx?)` | Ghi thông báo và email khi vận đơn lỗi hoặc hoàn kho ở nhánh trả trước. | Shipping |
| `publish(recipients)` | Báo qua Redis để instance có stream đọc lại từ Postgres. | Orders, Shipping, Returns, Reviews |

Báo món trong giỏ ([ADR-195](../../../../../docs/features/notifications/LOG.md#adr-195)) đọc giỏ qua `CartService.listCustomerCarts` và `holdItems`, giá qua `ProductsService.getVariantsForCart`, khả dụng và hold qua `InventoryService`; mốc đã báo ghi ở bảng riêng của Notifications, không ghi `cart_items`. [cart-alerts.service.ts:59](cart-alerts.service.ts#L59)

[Ma trận sự kiện và kênh](../../../../../docs/features/notifications/README.md)
