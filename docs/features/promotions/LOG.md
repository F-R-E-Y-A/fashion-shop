---
title: Khuyến mãi và Mã giảm giá — nhật ký
updated: 2026-11-29
status: đang triển khai
owner: Duy
---
# Khuyến mãi và Mã giảm giá — nhật ký

**Chức năng:** Ghi nhận các quyết định kiến trúc và mốc thay đổi kỹ thuật của phân hệ Khuyến mãi và Mã giảm giá.

<a id="adr-025"></a>
## 2026-10-13 · ADR-025 — Thiết kế tính toán và bảo vệ tính toàn vẹn của mã giảm giá

**Loại:** quyết định · **Phạm vi:** Phân hệ Khuyến mãi & Giỏ hàng / Đặt hàng (`apps/api/src/modules/promotions`) · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng

Mô hình CSDL đã có sẵn cấu trúc bảng `vouchers`, `promotions` và `voucher_usages` tại `apps/api/prisma/schema/catalog.prisma:281-334`. Tuy nhiên, chưa có tầng module dịch vụ NestJS và controller để xử lý kiểm tra (validation), tính toán số tiền giảm (discount calculation) và ghi nhận lượt dùng khi đặt hàng.

Nếu cho phép client tự gửi số tiền giảm trực tiếp vào đơn hàng, hệ thống có nguy cơ bị gian lận hoặc sai lệch giá trị thanh toán.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Tính toán mã giảm giá ở client rồi gửi số tiền giảm lên API đơn hàng | Nhanh, đơn giản cho client | Lỗ hổng bảo mật nghiêm trọng, không thể kiểm soát số lượt dùng hay hạn mức | Dễ |
| **B. Tập trung toàn bộ logic xác thực và tính toán giảm giá tại backend service (chọn)** | Chặt chẽ, an toàn, chuẩn xác; tính toán số tiền giảm từ dữ liệu thực của voucher trong CSDL | Cần API xác thực trước và hàm ghi nhận dùng voucher | Dễ |
| C. Dùng trigger trong cơ sở dữ liệu để kiểm tra | Ép buộc ở tầng CSDL | Khó viết kiểm thử unit test, khó trả về thông báo lỗi thân thiện cho khách | Khó |

**Chọn B** vì đảm bảo đúng quy ước bảo mật: tiền là nguồn sự thật từ máy chủ, kiểm tra kỹ lưỡng điều kiện hạn mức (`minOrderAmount`, `usageLimit`, `perUserLimit`, thời gian hiệu lực), hỗ trợ cả % (có trần tối đa `maxDiscountAmount`) và số tiền cố định (`FIXED_AMOUNT`).

### Kết quả mong đợi → thực tế

Mong đợi: Bộ test suite `promotions.service.spec.ts` kiểm thử đầy đủ các kịch bản biên (hết lượt, hết hạn, chưa đủ tiền tối thiểu, vượt trần %, tính toán số tiền giảm).
Thực tế: Đã có 20 bài kiểm thử đơn vị và 6 bài kiểm thử HTTP concurrency bảo vệ tính toàn vẹn.

### Điều kiện xem lại

Khi phân hệ Đặt hàng (Orders) và Thanh toán (Payment) cần mở rộng hỗ trợ nhiều voucher đồng thời hoặc hoàn lượt voucher (T6) khi hủy đơn.

## 2026-10-18 · Gia cố kiểm soát quota đồng thời và bất biến cấu hình khuyến mãi

**Loại:** thay đổi mã và kiểm thử · **Phạm vi:** PromotionsService, DTOs, controllers và HTTP tests · **Commit:** (chờ commit)

Sau review PR #41 từ Bảo:
1. `recordVoucherUsage`: Sử dụng khóa dòng bi quan `SELECT ... FOR UPDATE` trong transaction để tuần tự hóa các yêu cầu cạnh tranh cùng một voucher, đọc lại trạng thái, thời hạn và đếm lại quota tổng (`usageLimit`) lẫn quota người dùng (`perUserLimit`) trước khi ghi nhận lượt dùng.
2. Kiểm tra bất biến cấu hình: Chặn cấu hình tiền âm (`maxDiscountAmount`, `minOrderAmount`) bằng regex DTO và Decimal validation; khi PATCH cấu hình, ghép cấu hình cập nhật với cấu hình hiện tại để kiểm tra tính hợp lệ toàn vẹn (ví dụ: đổi `discountType` sang `PERCENTAGE` khi `discountValue` cũ vượt quá 100%).
3. DTO cập nhật khuyến mãi: Bổ sung class `UpdatePromotionDto extends PartialType(CreatePromotionDto)` để ValidationPipe hoạt động đúng metatype ở runtime, chặn các trường lạ và enum không hợp lệ.
4. Bổ sung `apps/api/test/promotions.http.spec.ts` kiểm thử cạnh tranh 2 transaction đồng thời cho quota và các ca hồi quy HTTP validation.

<a id="adr-051"></a>
## 2026-10-27 · ADR-051 — Động cơ khuyến mãi động, phân khúc khách hàng và các mẫu thiết kế

**Loại:** quyết định · **Phạm vi:** Phân hệ Khuyến mãi (`apps/api/src/modules/promotions/engine`) · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng

Mô hình dữ liệu `Promotion` trong CSDL đã có sẵn trường `conditions Json? @db.JsonB` (`apps/api/prisma/schema/catalog.prisma:309`), tuy nhiên trước đây hệ thống chỉ kiểm tra các điều kiện tĩnh cơ bản. Quản trị viên (Admin) cần một cơ chế linh hoạt, có thể tự do mở rộng cấu hình khuyến mãi theo từng phân khúc khách hàng (khách hàng mới, khách hàng VIP, khách hàng thân thiết, danh sách người dùng cụ thể), theo danh mục sản phẩm, khung giờ vàng (happy hour) và các bậc giảm giá lũy tiến (tiered discount) mà không phải thay đổi mã nguồn hay cấu trúc bảng CSDL.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Thêm các cột điều kiện mới vào bảng `promotions` và viết if-else trong service | Dễ viết ban đầu | Bảng CSDL phình to, mỗi điều kiện mới phải chạy Prisma migration; logic rẽ nhánh phức tạp vi phạm nguyên lý Open-Closed (OCP) | Khó |
| **B. Xây dựng Promotion Engine áp dụng Specification, Composite, Strategy và Factory Patterns dựa trên `conditions JsonB` (chọn)** | Admin tùy biến điều kiện vô hạn qua JSON; tuân thủ triệt để SOLID/Design Patterns; mở rộng luật hay thuật toán giảm giá không chạm mã cũ; tự động hóa đánh giá giỏ hàng qua endpoint `POST /api/promotions/evaluate` | Cần thiết kế cấu trúc class và cây luật bài bản | Dễ |
| C. Dùng thư viện Rule Engine bên ngoài (như json-rules-engine) | Có sẵn parser | Thêm phụ thuộc bên ngoài nặng nề, khó tích hợp kiểu dữ liệu Decimal và logic truy vấn lịch sử khách hàng chuyên biệt | Khó |

**Chọn B** vì:
1. **Specification / Composite Pattern**: `PromotionRule` đóng vai trò interface quy tắc; `AndCompositeRule`, `OrCompositeRule`, `NotRule` cho phép lồng ghép điều kiện phức tạp dạng cây logic; `CustomerSegmentRule`, `MinOrderAmountRule`, `MinItemCountRule`, `CategoryRule`, `TimeWindowRule` đảm nhận từng điều kiện đơn lẻ.
2. **Strategy Pattern**: `DiscountStrategy` phân tách thuật toán tính tiền: `PercentageDiscountStrategy` (kèm trần tối đa), `FixedAmountDiscountStrategy` và `TieredDiscountStrategy` (giảm giá theo các bậc chi tiêu).
3. **Factory Pattern**: `PromotionRuleFactory` và `DiscountStrategyFactory` phân giải JSONB conditions thành các đối tượng thực thi tương ứng.
4. **Phân khúc khách hàng (Segmentation)**: Dịch vụ tự động tổng hợp chỉ số lịch sử đơn hàng (`orderCount`, `totalSpent`) từ CSDL để phân loại chính xác `NEW_CUSTOMER` (đơn đầu tiên), `VIP_CUSTOMER` (chi tiêu từ 2.000.000đ hoặc từ 3 đơn hàng), `LOYAL_CUSTOMER` và `TARGETED_USERS`.

### Kết quả mong đợi → thực tế

Mong đợi: Bộ kiểm thử đơn vị và HTTP kiểm tra đầy đủ các luật composite lồng nhau, phân khúc khách hàng mới/VIP, thuật toán bậc thang và endpoint giỏ hàng.
Thực tế: 26 bài test unit engine (`rules.spec.ts`, `strategies.spec.ts`, `promotion-evaluator.service.spec.ts`) và 12/12 bài test HTTP integration & concurrency (`promotions.http.spec.ts`) đạt 100% tỷ lệ vượt qua.

### Điều kiện xem lại

Khi phân hệ Loyalty / Điểm thưởng tích hợp cần thêm các loại quy tắc đổi điểm hoặc tặng quà tặng kèm (gift-with-purchase).

## 2026-11-09 · Hiệu đính mã quyết định khuyến mãi

**Loại:** hiệu đính tài liệu · **Phạm vi:** mã và neo của quyết định ngày27/10, không đổi nội dung hay trạng thái.

Mã041 đã trùng quyết định cache admin ở LOG chung sau khi ghép PR #41. Dùng051 cho quyết định khuyến mãi;
050 đã được dùng trong PR #74 đang mở. Giữ nguyên ngày, phương án, trạng thái đề xuất và người quyếtDuy;
không coi sửa số là duyệt quyết định nghiệp vụ. Bản hiệu đính chỉ được áp sau khi Tài cho phép ngoại lệ
append-only của AGENTS.md; kiểm lại dãy số/PR đang mở ngay trước khi áp.

## 2026-11-11 · Quản trị chiến dịch khuyến mãi đơn giản (Issue #88)

**Loại:** thay đổi mã và kiểm thử (đề xuất, chờ Duy/Bảo review) · **Phạm vi:** `apps/api/src/modules/promotions`, `apps/web/src/features/promotions` · **Commit:** (chờ commit)

Theo kế hoạch MVP Issue #88:
1. **Idempotency cho tạo mới chiến dịch**: Do tên chiến dịch không bắt buộc duy nhất theo schema, API hỗ trợ client UUID v4 (`id` tùy chọn trong `CreatePromotionDto`). Khi nhận yêu cầu tạo mới với UUID đã tồn tại, nếu payload giống hệt thì trả về 201 cùng bản ghi hiện có; nếu payload khác biệt thì ném `409 Conflict`.
2. **Kiểm soát đồng thời khi cập nhật (CAS)**: `UpdatePromotionDto` nhận `expectedUpdatedAt` tùy chọn. Trong transaction, khóa dòng bằng `SELECT ... FOR UPDATE`, đối chiếu phiên bản `updatedAt`. Nếu không khớp ném `409 Conflict`. Nếu dữ liệu cập nhật giống hệt dữ liệu hiện tại (no-op), bỏ qua lệnh UPDATE và giữ nguyên timestamp. Khi có thay đổi, ép tăng `updatedAt` đơn điệu (`Math.max(Date.now(), existing.updatedAt.getTime() + 1)`).
3. **Ranh giới chiến dịch đơn giản và phức tạp**: Màn hình quản trị admin chỉ hỗ trợ tạo/sửa chiến dịch đơn giản (`conditions = null` hoặc object rỗng). Các chiến dịch có `conditions` phức tạp được hiển thị ở chế độ Chỉ xem (Read-Only) kèm cảnh báo giải thích và JSON viewer; vô hiệu hóa các thao tác sửa/bật-ngừng/xóa trên giao diện để tránh làm hỏng cấu hình engine của Duy.
4. **Mặc định trạng thái form mới**: Form tạo chiến dịch mới mặc định ở trạng thái `INACTIVE`.
5. **An toàn API admin**: Kiểm tra vai trò `ADMIN`, header `Cache-Control: no-store`, phân trang nghiêm ngặt (`strictInteger`), sắp xếp phá hòa `{ createdAt: 'desc', id: 'desc' }` trong transaction RepeatableRead.

<a id="adr-160"></a>

## 2026-11-25 · ADR-160 — Báo giá theo dòng đang chọn và dùng chung bộ tính ưu đãi

**Loại:** quyết định · **Phạm vi:** Cart, Promotions, Checkout · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

Cart cung cấp các dòng đang chọn và trạng thái mua được. Promotions đánh giá voucher và khuyến mãi từ các dòng đó. [cart.service.ts:190](../../../apps/api/src/modules/cart/cart.service.ts#L190), [promotions.controller.ts:82](../../../apps/api/src/modules/promotions/promotions.controller.ts#L82)

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
| --- | --- | --- | --- |
| A. Tính điều kiện ở trình duyệt | Ít request | Lặp luật và thiếu ngữ cảnh khách | Có |
| **B. Báo giá bằng dữ liệu Cart, dùng chung bộ tính** | Cùng điều kiện và số tiền ở giỏ, preview và đơn | Thêm lượt đọc khi tập chọn đổi | Có |

**Chọn B.** Giỏ giữ giá trị của một ưu đãi mỗi đơn. Mã chọn tay hợp lệ được ưu tiên. Tự động dùng mức giảm lớn nhất, ưu tiên voucher khi bằng tiền. Voucher gắn danh mục cần ít nhất một món ở danh mục đó hoặc danh mục con trực tiếp. Đơn tối thiểu và tiền giảm tính trên tổng món đã chọn.

### Kết quả mong đợi → thực tế

Mong đợi: `checkout-voucher.http.spec.ts` đối chiếu kết quả báo giá và đặt đơn.
Thực tế: xem báo cáo nghiệm thu lane L11.

### Điều kiện xem lại

Khi bổ sung cộng dồn ưu đãi, hoặc mã cần tính giảm riêng cho các dòng thuộc danh mục.

<a id="adr-199"></a>
## 2026-11-29 · ADR-199 — Giỏ gợi ý "mua thêm X để giảm Y" bằng cách tính lại mã ở đúng mức tối thiểu trên server

**Loại:** quyết định · **Phạm vi:** Promotions (báo giá giỏ), Cart (tóm tắt giỏ) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng

Số tiền còn thiếu chỉ hiện trong hộp chọn mã, từng mã một ([VoucherModal.tsx:187](../../../apps/web/src/features/promotions/components/VoucherModal.tsx#L187)). Tóm tắt giỏ không nói mua thêm bao nhiêu thì giảm được nhiều hơn. Bước kiểm đơn tối thiểu đứng trước các bước kiểm hạn mức toàn hệ thống, lượt mỗi khách và hạng khách ([promotions.service.ts:196](../../../apps/api/src/modules/promotions/promotions.service.ts#L196)). Vì thế `missingAmount` có thể chỉ tới một mã mà mua thêm xong vẫn không dùng được.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
| --- | --- | --- | --- |
| A. Web tự chọn trong `offers` theo `missingAmount`, tự tính Y | Không đổi API | Lặp phép tính giảm; gợi ý cả mã mua thêm vẫn bị chặn | Có |
| **B. Server tính lại mã ở `subtotal + missingAmount`, trả `nextOffer`** | Cùng bộ tính với checkout; chỉ gợi ý mã dùng được thật | Thêm một lượt tính cho mỗi mã thiếu tối thiểu | Có |
| Không làm gì | Không tốn gì | Khách không thấy lý do mua thêm | Có |

**Chọn B.** `nextOffer` là mã có số tiền thiếu nhỏ nhất, bằng nhau thì lấy mã giảm nhiều hơn. Mã chỉ được gợi ý khi ở mức mới nó hợp lệ và giảm nhiều hơn ưu đãi tốt nhất hiện có (mã đủ điều kiện hoặc khuyến mãi tự động). Trade-off chấp nhận: không tính lại khuyến mãi tự động ở mức mới; món thêm vào danh mục khác vẫn được tính là đủ điều kiện danh mục, vì giỏ hiện tại đã có món đúng danh mục.

### Kết quả mong đợi → thực tế

Mong đợi: `UC-07.2/AC8` trong `checkout-voucher.http.spec.ts` (mã gần nhất, bỏ mã giảm ít hơn hiện tại, bỏ FREYAVIP vì vẫn vướng hạng VIP) và `CartPage.test.tsx`.
Thực tế: `npm run test:http -w apps/api -- checkout-voucher` → `Tests 8 passed (8)` trên nhánh local `task/dot3-ratelimit-ghn`.

### Điều kiện xem lại

Khi cho cộng dồn ưu đãi, hoặc khi gợi ý cần chỉ ra món cụ thể nên thêm.

<a id="adr-243"></a>
## 2026-12-21 · ADR-243 — Mã chào mừng là cờ trên voucher, chặn theo SĐT lưu ở lượt dùng, công khai chỉ số tiền, email phát từ sự kiện của auth

**Loại:** quyết định · **Phạm vi:** `promotions` (Duy), `auth`, `settings` (Tài), `notifications` (Duy), `checkout` (Bảo); chi tiết thi hành quyền lợi 5 của [ADR-238](https://github.com/F-R-E-Y-A/fashion-shop/pull/250) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- ADR-238 điểm 5 chốt luật (đơn đầu tiên đặt bằng tài khoản, mỗi SĐT nhận hàng và mỗi tài khoản một lần, email sau khi xác minh) nhưng chưa nói lưu ở đâu, kiểm ở đâu, hiện cho ai.
- Luật "đơn đầu" sẵn có của `CHAOBANMOI` đếm mọi đơn qua `getCustomerMetrics`, gồm cả đơn khách vừa gắn vào tài khoản (đọc `promotions.service.ts`, 21/12); dùng lại thì khách mua không cần tài khoản rồi tạo tài khoản ở trang cảm ơn mất mã vừa được hứa.
- `notifications` đã import `promotions` ([notifications.module.ts](../../../apps/api/src/modules/notifications/notifications.module.ts)), nên `promotions` hay `auth` không gọi ngược sang `notifications` được.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Viết cứng theo mã như `CHAOBANMOI` | Không đổi schema | Admin không tạo mã chào mừng khác được; đếm cả đơn khách đã gắn | Có |
| **B. Cờ `vouchers.is_welcome`, cột `voucher_usages.recipient_phone`, đơn "bằng tài khoản" là đơn của tài khoản không có dòng `guest_orders` và chưa hủy (chọn)** | Admin bật ở form; SĐT kiểm lại dưới khoá `FOR UPDATE` của dòng voucher nên hai tài khoản cùng SĐT đặt cùng lúc chỉ một đơn được | Một migration chạm bảng của Duy; thêm một truy vấn đếm khi kiểm mã | Có (cột cho phép null, cờ mặc định false) |
| C. Bảng riêng cho mã chào mừng | Tách hẳn khỏi voucher | Lặp luật hạn, lượt, đơn tối thiểu | Có |

**Chọn B.** Kèm ba điểm:
1. Danh sách mã công khai không có mã chào mừng; giỏ chỉ hiện và tự áp khi thành viên dùng được, hoặc khi tự gõ mã. `GET /api/promotions/welcome-offer` trả số tiền và đơn tối thiểu cho khối quyền lợi, không trả mã.
2. Email chào mừng: `auth` có `AuthEventsService.onEmailVerified`; `notifications` đăng ký lúc khởi động và gửi qua hàng đợi email với khoá `welcome:<userId>`. Phát sau khi transaction xác minh commit; listener lỗi chỉ ghi log.
3. `CHAOBANMOI` giữ nguyên luật cũ; trùng vai với `CHAOMUNG50` thì Duy quyết có tắt không.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5) chọn B khi làm PR A3; đảo chiều phụ thuộc bằng sự kiện để không tạo vòng import | Chờ Bảo |
| Người phản biện | Duy (`promotions`, `notifications`), Tài (`auth`) | [TBD — hỏi khi mở PR A3] |

**Kết luận:** chờ Bảo chốt.
**Bằng chứng:** `welcomeDenial` ([promotions.service.ts:588](../../../apps/api/src/modules/promotions/promotions.service.ts#L588)), kiểm lại SĐT khi ghi lượt ([promotions.service.ts:754](../../../apps/api/src/modules/promotions/promotions.service.ts#L754)), listener ([welcome-email.listener.ts:40](../../../apps/api/src/modules/notifications/welcome-email.listener.ts#L40)); bài `UC-07.2/AC9`, `UC-07.2/AC10` ở [member-benefits.http.spec.ts](../../../apps/api/test/member-benefits.http.spec.ts).

### Điều kiện xem lại
Mã chào mừng bị lạm dụng bằng SĐT khác nhau; có kênh SMS để xác minh SĐT; cần nhiều sự kiện auth hơn (khi đó dùng bus sự kiện chung).
