---
title: Quyền lợi thành viên 1–5 (ADR-238)
updated: 2026-12-22
status: đề xuất
owner: Bảo
---
# Quyền lợi thành viên 1–5

**Chức năng:** Năm quyền lợi khi mua bằng tài khoản hoạt động ra sao, luật nằm ở đâu trong mã, kiểm bằng bài nào.

Căn cứ và so sánh nền tảng (Nike, Shopee, Baymard, NN/g, WCAG 2.2) ở [ADR-238](../../LOG.md#adr-238). Hai chi tiết thi hành còn chờ chốt: mã chào mừng ([ADR-243](../promotions/LOG.md#adr-243)) và ngưỡng freeship thành viên ([ADR-244](../settings/LOG.md#adr-244)).

## 1. Freeship từ mức thấp hơn

- Cài đặt có thêm `memberFreeShipThreshold`, mặc định 350.000đ; ngưỡng chung (khách) giữ 500.000đ. Đọc ra luôn kẹp không cao hơn ngưỡng chung ([shop-settings.service.ts:58](../../../apps/api/src/modules/settings/shop-settings.service.ts#L58)); admin gửi ngưỡng thành viên cao hơn thì 400 ([shop-settings.service.ts:402](../../../apps/api/src/modules/settings/shop-settings.service.ts#L402)). Ngưỡng thành viên bằng 0 thì giỏ và trang sản phẩm ghi "miễn phí giao mọi đơn", không ghi "từ 0 ₫". Trang `/admin/settings` có ô riêng và chặn trước ở trình duyệt ([AdminSettingsPage.tsx:142](../../../apps/web/src/features/settings/admin/AdminSettingsPage.tsx#L142)).
- Báo giá chọn ngưỡng theo người đặt: checkout truyền `member` khi đơn đặt bằng tài khoản ([checkout.service.ts:580](../../../apps/api/src/modules/checkout/checkout.service.ts#L580)), shipping đọc cả hai ngưỡng ([shipping.service.ts:650](../../../apps/api/src/modules/shipping/shipping.service.ts#L650)). `freeShippingThreshold` trong báo giá là ngưỡng áp cho người mua đó; `memberFreeShippingThreshold` để trang của khách mời đăng nhập.
- Giỏ: thành viên thấy thanh tiến độ theo ngưỡng thành viên; khách thấy thêm dòng "Đăng nhập để được miễn phí giao hàng từ …" khi ngưỡng thành viên thấp hơn ([CartPage.tsx:358](../../../apps/web/src/features/cart/pages/CartPage.tsx#L358)). Trang thanh toán thành viên và trang sản phẩm nêu mức thành viên.

## 2. Trang cảm ơn: lưu đơn vào tài khoản

Thay câu "Đăng ký hoặc đăng nhập" cũ ở trang đơn khách bằng khối `GuestSaveOrder` ([GuestSaveOrder.tsx:56](../../../apps/web/src/features/checkout/GuestSaveOrder.tsx#L56)):

- Tiêu đề chọn theo chính đơn vừa đặt ([GuestSaveOrder.tsx:43](../../../apps/web/src/features/checkout/GuestSaveOrder.tsx#L43)): đơn có phí giao và tiền hàng sau giảm ≥ ngưỡng thành viên → "Là thành viên, đơn này đã được miễn {phí} phí giao", số tiền đếm lên một lần; còn lại, có mã chào mừng đang chạy → "Tạo tài khoản, nhận ngay mã {X} cho đơn sau"; không có mã → "Lưu đơn vào tài khoản". Không hứa số tiền máy chủ không xác nhận.
- Ba dòng quyền lợi trượt vào lần lượt một lần, tổng 0,65 giây, tắt khi `prefers-reduced-motion` (mục 3).
- Form một ô mật khẩu, email điền sẵn từ lúc đặt (giữ trong `sessionStorage` cùng mã xem đơn), nút "Lưu đơn và nhận {X}", Google/Zalo ([SaveOrderSignup.tsx:22](../../../apps/web/src/features/account/components/SaveOrderSignup.tsx#L22)). Đăng ký xong sang `/xac-thuc-email` với `from: '/tai-khoan/don-hang'`; xác minh, đăng nhập, về danh sách đơn thì web gọi gắn đơn khách ([mua không cần tài khoản](guest-checkout.md)). Email đã có tài khoản: hiện link đăng nhập giữ cùng `from`.
- "Để sau" là nút chữ gạch chân, đủ tương phản; bấm thì ẩn khối trong thẻ hiện tại.

## 3. Khối quyền lợi

`useMemberBenefitLines` dựng ba dòng từ cài đặt và ưu đãi chào mừng ([MemberBenefits.tsx:19](../../../apps/web/src/features/account/components/MemberBenefits.tsx#L19)): "Freeship từ 350.000đ (khách vãng lai: 500.000đ)", "Mã 50.000đ cho đơn đầu tiên bằng tài khoản từ 300.000đ" (trang cảm ơn: "cho đơn kế tiếp"), "Lưu địa chỉ và số đo, lần sau gợi ý cỡ ngay". Không có mã đang chạy thì bỏ dòng mã. Đặt ở:

- Trang đăng nhập, đăng ký: thay ba dòng cam kết ở nửa thương hiệu ([AuthLayout.tsx:35](../../../apps/web/src/app/AuthLayout.tsx#L35)); dưới 1024px nửa đó ẩn dòng cam kết nên khối hiện ở đầu biểu mẫu ([AuthLayout.tsx:72](../../../apps/web/src/app/AuthLayout.tsx#L72)).
- Dưới dòng báo mua không cần tài khoản ở trang thanh toán khách ([GuestCheckoutPage.tsx:191](../../../apps/web/src/features/checkout/GuestCheckoutPage.tsx#L191)).
- Trang cảm ơn (mục 2).

## 4. Lưu số đo vào tài khoản

Khách tìm cỡ xong thấy link "Đăng nhập để lưu số đo vào tài khoản" ([FindMySize.tsx:111](../../../apps/web/src/features/products/sizing/FindMySize.tsx#L111)). Bấm thì số đo vừa gửi chờ trong `sessionStorage` (khoá `freya:sizing:pending-save:v1`, kèm mã sản phẩm) và sang đăng nhập với `from` là trang sản phẩm. Quay lại, trang mở sẵn mục bảng cỡ ([ProductDetailPage.tsx:142](../../../apps/web/src/features/products/pages/ProductDetailPage.tsx#L142)); bộ tìm cỡ `PUT /users/me/body-profile` với `consent: true` thay vì đọc hồ sơ, báo "Đã lưu số đo vào tài khoản", chỉ xoá ý định khi lưu xong ([FindMySize.tsx:189](../../../apps/web/src/features/products/sizing/FindMySize.tsx#L189)).

## 5. Mã chào mừng

- Voucher có cờ `isWelcome` (ô "Mã chào mừng thành viên mới" ở trang tạo và trang chi tiết voucher). Seed `CHAOMUNG50`: giảm 50.000đ cho đơn từ 300.000đ, `perUserLimit` 1.
- Luật kiểm ở `assessVoucher` ([promotions.service.ts:244](../../../apps/api/src/modules/promotions/promotions.service.ts#L244), [promotions.service.ts:590](../../../apps/api/src/modules/promotions/promotions.service.ts#L590)): phải đăng nhập; tài khoản chưa dùng mã; chưa có đơn đặt bằng tài khoản còn hiệu lực (đơn hủy và đơn khách đã gắn vào tài khoản không tính, [promotions.service.ts:610](../../../apps/api/src/modules/promotions/promotions.service.ts#L610)); SĐT nhận hàng chưa dùng mã. Ghi lượt dùng kiểm lại SĐT dưới khoá dòng voucher và lưu `voucher_usages.recipient_phone` ([promotions.service.ts:756](../../../apps/api/src/modules/promotions/promotions.service.ts#L756), [checkout.service.ts:926](../../../apps/api/src/modules/checkout/checkout.service.ts#L926)).
- Không hiện ở danh sách mã công khai ([promotions.service.ts:506](../../../apps/api/src/modules/promotions/promotions.service.ts#L506)); ở giỏ chỉ hiện và tự áp khi thành viên dùng được, hoặc khi tự gõ mã ([promotions.service.ts:390](../../../apps/api/src/modules/promotions/promotions.service.ts#L390)).
- `GET /api/promotions/welcome-offer` trả số tiền và đơn tối thiểu, không trả mã ([promotions.controller.ts:109](../../../apps/api/src/modules/promotions/promotions.controller.ts#L109)).
- Email chào mừng kèm mã: auth phát sự kiện sau khi xác minh email ([auth.service.ts:245](../../../apps/api/src/modules/auth/auth.service.ts#L245)) hoặc tạo tài khoản Google/Zalo có email đã xác minh ([oauth.service.ts:555](../../../apps/api/src/modules/auth/oauth.service.ts#L555)); notifications nghe sự kiện lúc khởi động và gửi qua hàng đợi email, khoá `welcome:<userId>` ([welcome-email.listener.ts:40](../../../apps/api/src/modules/notifications/welcome-email.listener.ts#L40)). Lỗi gửi chỉ ghi log, không làm hỏng xác minh.

## Dữ liệu

Migration [`20261221140000_ph11_member_benefits`](../../../apps/api/prisma/migrations/20261221140000_ph11_member_benefits/migration.sql): `shop_settings.member_free_ship_threshold` (mặc định 350000), `vouchers.is_welcome` (mặc định false), `voucher_usages.recipient_phone` kèm chỉ mục `(voucher_id, recipient_phone)`.

## Kiểm thử

- HTTP: [member-benefits.http.spec.ts](../../../apps/api/test/member-benefits.http.spec.ts): `UC-07.1/AC26` (thành viên freeship ở đơn 400.000đ, khách trả phí; hạ ngưỡng chung thì ngưỡng thành viên kẹp theo), `UC-07.2/AC9` (đơn đầu, mỗi tài khoản, mỗi SĐT; đơn khách đã gắn không làm mất mã), `UC-07.2/AC10` (ưu đãi không lộ mã, giỏ chỉ hiện cho người dùng được, email sau xác minh).
- Đơn vị API: `shop-settings.service.spec.ts`, `shipping.service.spec.ts`, `promotions.service.spec.ts` (SĐT đã dùng bị từ chối dưới khoá).
- Web: `member-benefits.test.tsx` (account), `guest-checkout.test.tsx` (`UC-07.3/AC15`), `save-measurements.test.tsx` (`UC-03.5/AC9`), `CartPage.test.tsx`, `AdminSettingsPage.test.tsx`, `admin-vouchers.test.tsx` (`UC-10.2/AC3.7`).
