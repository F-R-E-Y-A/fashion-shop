# Users — hợp đồng địa chỉ cho checkout

Import `CheckoutAddressService` qua `index.ts`. `get(userId, addressId, transaction?)` chỉ trả địa chỉ thuộc user, commune và province còn hoạt động; không tồn tại/không thuộc chủ trả 404. Trả snapshot recipient/phone/detail/commune/province/postalCode cùng ID nguồn, không trả User hoặc thông tin auth. Không ghi dữ liệu khi gọi.

Đơn khách vãng lai ([guest-checkout.md](../../../../../docs/features/checkout/guest-checkout.md)): `fromInput(input, tx?)` nhận `InlineAddressInput`, kiểm xã còn giao được (sai thì 422 `INVALID_ADMINISTRATIVE_AREA`) rồi trả cùng dạng snapshot, không có ID nguồn, không ghi gì ([checkout-address.service.ts:37](checkout-address.service.ts#L37)). DTO của checkout dùng lại luật trường `IsPersonName`, `IsMobilePhone`, `IsDetailAddress`, `IsPostalCode` xuất ở `index.ts`, để địa chỉ khách và sổ địa chỉ cùng một luật. `verifiedEmail(userId)` trả email khi tài khoản đã xác minh email, không thì `null`; Checkout dùng trước khi gắn đơn khách vào tài khoản ([checkout-address.service.ts:24](checkout-address.service.ts#L24)).

`UsersModule` import `ShippingModule` để kiểm địa chỉ với GHN khi lưu và lọc xã có mã GHN (`ShippingDestinationService`, [ADR-239](https://github.com/F-R-E-Y-A/fashion-shop/pull/250)); shipping không import users nên không có vòng.

Caller lấy principal từ AuthGuard, không nhận userId từ body. Checkout sao chép snapshot vào Order; sửa/xoá địa chỉ sau đó không đổi đơn cũ. [Tài liệu](../../../../../docs/features/users/profile-address.md#ranh-giới-với-đặt-hàng).
