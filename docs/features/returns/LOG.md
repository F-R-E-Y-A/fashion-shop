---
title: Trả hàng — nhật ký quyết định
updated: 2026-12-05
status: đang dùng
owner: Bảo
---
# Trả hàng — nhật ký (chỉ thêm vào cuối)

**Chức năng:** Vì sao phân hệ trả hàng có luật như hiện tại: phương án đã cân, số liệu khảo sát, trạng thái từng quyết định.

<a id="adr-067"></a>
## 2026-11-14 · ADR-067 — Bản đầu chỉ trả và hoàn, hạn 15 ngày, đơn COD hoàn vào tài khoản khách nhập

**Loại:** quyết định · **Phạm vi:** khách, `ADMIN`; module returns, payments, inventory · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bảng `returns`, `return_items`, `return_media`, `refunds`, `refund_items` đã có trong `apps/api/prisma/schema/identity.prisma`, chưa có mã nào dùng. Enum `ReturnStatus` có `REQUESTED`, `APPROVED`, `REJECTED`, `RECEIVED`, `COMPLETED`, `CANCELLED`; `ReturnItemResolution` có `REFUND`, `EXCHANGE`.
- Đơn `DELIVERED` đã được phép sang `PARTIALLY_REFUNDED`/`REFUNDED`; `refundPayment` hoàn một phần qua cổng, sổ ở `payment_transactions` ([ADR-036](../payments/LOG.md#adr-036)).
- `stock_movements` unique theo (đơn, biến thể, loại), nên mỗi biến thể chỉ có một dòng `RETURN` cho một đơn.
- Khảo sát 41 phiếu, 04–10/11, cả 41 người 18–24 tuổi, đa số ở TP.HCM; câu 8.x chỉ 23 người trả lời; không hỏi số ngày, không hỏi thích đổi hay hoàn. Bảng số trong sổ việc ngoài kho (`work/surveys/freya-2026-10-25/tong-hop-41-phieu-2026-11-10.json`):
  - 7.1: 23/37 từng muốn đổi/trả; 8 người muốn nhưng bỏ cuộc.
  - 8.1: cỡ không vừa 14/23; kiểu, màu, chất liệu khác mong đợi 14; lỗi/hư 8; sai/thiếu hàng 5; đổi ý 1.
  - 8.2: không rõ điều kiện 7/23; đòi nhiều bằng chứng 7; phí và đóng gói gửi lại 7; khó liên hệ 6; chờ hàng đổi lâu 5.
  - 9.1: muốn nhận vào tài khoản ngân hàng tự chọn 26/41; về đúng phương thức đã trả 25; số dư hoặc phiếu mua hàng 5.
  - 5.1: đã dùng COD 16/37.
- Shopee cho trả trong 15 ngày kể từ "Giao hàng thành công" (blog Shopee, VnExpress); 25/38 người xem hàng chủ yếu trên sàn.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Chỉ trả và hoàn (chọn)** | Dùng lại hoàn tiền và kho có sẵn; khoảng 3,5 ngày | Khách cỡ không vừa phải tự đặt lại | Dễ: B chỉ thêm |
| B. Trả, hoàn và đổi hàng | Đúng nhu cầu lớn nhất (cỡ không vừa 14/23) | Cần giao món thay thế qua phân hệ vận chuyển, PR #111 chưa gộp; thêm 1,5–2 ngày | — |
| C. A kèm nút "Đặt cỡ khác" trên yêu cầu | Rẻ hơn B | Bảo thấy dễ hiểu nhầm là kéo khách đặt thay vì trả | Dễ |

**Chọn A.** B làm sau khi PR #111 vào `develop`, theo cách thêm vào chứ không sửa A.

Luật đi kèm:
1. Hạn 15 ngày kể từ lúc đơn `DELIVERED`, một hằng số.
2. Năm lý do cố định theo câu 8.1: cỡ không vừa; kiểu, màu, chất liệu khác mong đợi; lỗi hoặc hư; sai hoặc thiếu hàng; đổi ý.
3. Ảnh 0–3; bắt buộc ít nhất 1 ảnh khi lý do là lỗi/hư hoặc sai/thiếu hàng (8.2: "đòi nhiều bằng chứng").
4. Mỗi đơn chỉ một yêu cầu không ở `REJECTED`/`CANCELLED`, do ràng buộc unique của `stock_movements`.
5. Đơn trả online hoàn về đúng cổng. Đơn COD: khách nhập ngân hàng, số tài khoản, tên chủ tài khoản; `ADMIN` chuyển khoản tay và nhập mã giao dịch. Ba trường này chỉ `ADMIN` đọc được, không ghi log, xoá trong cùng transaction chuyển `COMPLETED`.
6. Tiền hoàn bằng tiền hàng các món trả. Phí giao gốc chỉ hoàn khi trả cả đơn vì lỗi của shop. Phí gửi trả do shop chịu khi lỗi/sai hàng, khách chịu với lý do khác; hệ thống không tạo vận đơn gửi trả.
7. Không chuyển sổ hoàn cũ sang `refunds`; `refunds` chỉ nối yêu cầu trả với payment và mã hoàn.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi nút "Đặt cỡ khác" có phải để kéo khách đặt lại thay vì trả không | Bỏ nút; trang yêu cầu vẫn có liên kết tới sản phẩm |
| Câu hỏi phản biện | Bảo muốn đổi phân loại thuận tiện như Shopee | Tách thành việc riêng ở giỏ hàng ([PR #130](https://github.com/F-R-E-Y-A/fashion-shop/pull/130)); bảng chọn dùng lại cho B |
| AI gợi ý | Claude Code (Opus 5.5, 14/11): lưu số tài khoản là dữ liệu nhạy cảm, nên giới hạn người đọc và xoá khi xong | giữ |

**Kết luận:** Bản đầu cho khách gửi yêu cầu trả trong 15 ngày, `ADMIN` duyệt, nhận hàng, cộng kho và hoàn tiền; đổi hàng làm sau.
**Bằng chứng:** chưa có mã; điền commit khi thi hành.

### Kết quả mong đợi → thực tế
Mong đợi: một yêu cầu trả chạy trọn trên staging, từ khách gửi tới `COMPLETED`, cả đơn online lẫn COD; F10 và F15 chuyển "Có".
Thực tế: (điền sau khi thử trên staging).

### Điều kiện xem lại
PR #111 vào `develop` (làm B); người thực nghiệm phàn nàn hạn 15 ngày hoặc cách hoàn COD; có yêu cầu trả thứ hai cho cùng đơn.

<a id="adr-068"></a>
## 2026-11-14 · ADR-068 — Trả hàng gọi checkout qua cửa công bố; hoàn online dùng mã lệnh đặt trước và listener cùng transaction

**Loại:** quyết định · **Phạm vi:** module returns, checkout, uploads · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi gộp)

### Hiện trạng
- `CheckoutModule` không xuất service nào; `refundPayment` gọi cổng ngoài transaction, tự sinh mã lệnh và chỉ trả trang đơn, nên module khác không biết lệnh nào là của mình (`checkout.service.ts`, trước nhánh này).
- Lệnh hoàn treo được chốt tay bằng `resolveRefund` ở trang đơn; luồng này không biết gì về yêu cầu trả.
- Đơn COD không có `adapter.refund`, nên `refundPayment` từ chối ngay.
- Kho ảnh staging chưa bật (Issue #4/#6): mọi lệnh tải ảnh trả 503 `UPLOADS_DISABLED`.

### Phương án
| Phương án | Được gì | Mất gì |
|---|---|---|
| **A. Xuất `CheckoutService`; `refundPayment` nhận `intentId` do caller đặt; `onRefundSettled` chạy cùng transaction chốt lệnh (chọn)** | Một sổ tiền; lệnh chốt bằng 00 hay chốt tay đều đóng được yêu cầu; bấm lại sau lệnh FAILED không thành hai lệnh song song | `checkout.service.ts` thêm khoảng 100 dòng (650 → 749); module returns phụ thuộc checkout |
| B. Đặt luồng trả hàng trong module checkout | Không phải mở cửa | Checkout vốn 650 dòng; trộn hai phân hệ |
| C. Returns tự ghi `payment_transactions` | Không sửa checkout | Hai nơi ghi một sổ, dễ lệch với bộ đọc báo cáo |

**Chọn A.** Kèm theo:
1. Hoàn COD ghi `REFUND:MANUAL:<mã chuyển khoản>` qua `checkout.recordManualRefund`, cùng tiền tố `REFUND:` mà bộ đọc báo cáo (`payments-reporting.reader.ts`) đã cộng.
2. Mọi `orders.transition` của returns đi qua `checkout.withOrder`, để khi PR #74 vào thì thông báo sau commit vẫn chạy.
3. Khi máy chủ chưa bật kho ảnh, lý do lỗi/hư và sai/thiếu hàng không bắt ảnh; web báo khách mô tả bằng chữ. Bật kho ảnh thì luật 3 của ADR-067 tự áp lại.
4. Mỗi yêu cầu một dòng `refunds` (`idempotency_key = return:<id>`); bấm hoàn lại chỉ đổi mã lệnh trên dòng đó khi lệnh cũ là `MISSING` hoặc `FAILED`, còn `RECEIVED` thì 409.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (advisor, 14/11): COD không đi được `refundPayment`; listener không được ném lỗi khi tiền đã ra khỏi cổng; dùng `withOrder` để khỏi sửa khi #74 vào | giữ cả ba |

**Kết luận:** Returns chỉ gọi checkout qua `index.ts`; sổ tiền vẫn một nơi.
**Bằng chứng:** `test/returns.http.spec.ts` 13 bài (COD, VNPAY trả 00, mất kết nối rồi chốt FAILED và hoàn lại, chốt SUCCEEDED đóng yêu cầu); `checkout-refund.http.spec.ts`, `cod.http.spec.ts`, `reviews.http.spec.ts` vẫn xanh.

### Kết quả mong đợi → thực tế
Mong đợi: khi #74, #111, #113 vào develop, gộp chỉ đụng `checkout.service.ts` và `app.module.ts`.
Thực tế: (điền khi gộp).

### Điều kiện xem lại
Thêm module thứ hai cần nghe lệnh hoàn; đổi sổ hoàn sang bảng `refunds`; bật kho ảnh trên staging.

<a id="adr-114"></a>
## 2026-11-21 · ADR-114 — Lệnh hoàn qua cổng ghi sổ cùng transaction với dòng `refunds`; mã chuyển khoản khoá theo mã; màn trả hàng chặn hoàn khi còn lệnh chờ

**Loại:** quyết định · **Phạm vi:** module `returns`, cửa `CheckoutService` của checkout, màn `/admin/returns/:id` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Ba phát hiện của người review PR #158 ngày 20/11, dựng lại bằng test ép thứ tự trên `e5eef49`:
- **Hoàn hai lần trên một yêu cầu.** Dòng `refunds` `PROCESSING` ghi ở transaction thứ nhất ([admin-returns.service.ts:201](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/api/src/modules/returns/admin-returns.service.ts#L201)), còn lệnh `REFUND-INTENT` chỉ vào sổ cổng trong transaction riêng của `refundPayment`, gọi sau đó ([:227](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/api/src/modules/returns/admin-returns.service.ts#L227)). Thao tác hoàn khác chen vào giữa không thấy lệnh chờ. Hoàn qua cổng và nhập mã chuyển khoản cùng lúc: cả hai trả 200. Hai lần bấm qua cổng cùng lúc rồi bấm nữa: cổng nhận 2 lệnh, sổ hoàn 2 dòng `200000.00`.
- **Một mã chuyển khoản cho hai lần hoàn.** `recordManualRefund` tra trùng theo khoá `(gateway, externalTransactionId)` ([checkout.service.ts:884](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/api/src/modules/checkout/checkout.service.ts#L884)), nên mã đã ghi cho đơn COD ghi lại được cho đơn VNPAY: 200 thay vì 409; nhập song song cho hai đơn: `[200, 200]`.
- **Màn hình mời chuyển khoản khi cổng còn có thể trả tiền.** Cách hoàn chỉ tính từ cấu hình cổng ([return-rows.ts:56](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/api/src/modules/returns/return-rows.ts#L56)). Lệnh đã gửi mà `REFUND_GATEWAYS` tắt cổng sau đó thì màn hiện "Chuyển khoản thủ công" ([AdminReturnDetailPage.tsx:425](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/web/src/features/returns/AdminReturnDetailPage.tsx#L425)) và nút Hoàn tiền ([:526](https://github.com/F-R-E-Y-A/fashion-shop/blob/e5eef49/apps/web/src/features/returns/AdminReturnDetailPage.tsx#L526)). Máy chủ vẫn trả 409 `REFUND_PENDING` khi nhập mã, nhưng lúc đó `ADMIN` có thể đã chuyển tiền.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ hai transaction; `recordManualRefund` tự đọc dòng `refunds` của returns | Sửa ít | Checkout phải biết bảng của returns; hai lần bấm qua cổng vẫn hở | Được |
| **B. Tách `refundPayment` thành `claimRefund` (trong `withOrder` của caller) và `sendRefund` (sau commit); returns ghi `refunds` và lệnh cổng cùng transaction (chọn)** | Hết khoảng hở: thao tác vào sau khoá đơn luôn thấy lệnh chờ. `refundPayment` giữ nguyên hành vi cho trang đơn | Cửa checkout thêm hai hàm; caller phải gọi `sendRefund` sau commit | Được |
| C1. Mã chuyển khoản: unique index bộ phận trên `external_transaction_id` có tiền tố `REFUND:MANUAL:` | Cơ sở dữ liệu tự ép, không cần khoá | Thêm migration; phải dịch lỗi unique thành 409 | Được, bỏ index |
| **C2. Mã chuyển khoản: khoá advisory theo mã, rồi tra trùng không theo cổng (chọn)** | Không migration; khoá lấy sau khoá giỏ và khoá đơn nên không tạo vòng chờ | Tra theo `external_transaction_id` không có index riêng, quét bảng; nơi ghi sổ khác trong tương lai phải tự lấy khoá này | Được |
| **D. API quản trị trả `refundPending`; màn chi tiết ẩn nút hoàn, bỏ hướng dẫn chuyển khoản, dẫn sang đơn (chọn)** | `ADMIN` biết phải đối soát trước khi chuyển tiền; cùng điều kiện với chốt chặn của máy chủ | Mỗi lần đọc yêu cầu thêm một truy vấn con trên `payment_transactions` | Được |
| Không làm gì | Không tốn công | Một yêu cầu có thể ra tiền hai lần; một lần chuyển khoản chứng minh cho hai lần hoàn | — |

**Chọn B, C2 và D.** Trade-off chấp nhận: C2 không được cơ sở dữ liệu ép; đổi sang C1 khi có migration kế tiếp chạm `payment_transactions`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Người review PR #158 (20/11): ba phát hiện trên, đề nghị giữ merge tới khi xử lý nguy cơ hoàn hai lần | sửa cả ba |
| AI gợi ý | Claude Code (Fable 5.2, 21/11): chỉ cần tra trùng không theo cổng cho mã chuyển khoản | sửa: test song song vẫn `[200, 200]`, phải thêm khoá theo mã |

**Kết luận:** Mỗi yêu cầu trả hàng chỉ có một lần tiền ra, mỗi mã chuyển khoản chỉ chứng minh một lần hoàn, và màn hình không mời chuyển khoản khi sổ cổng còn lệnh chờ.
**Bằng chứng:** trên bản làm việc gốc `e5eef49`, chưa commit. `vitest run --project http test/returns.http.spec.ts` trước khi sửa: `Tests 2 failed | 14 passed (16)` (AC9, AC10), rồi `2 failed | 16 passed (18)` (hai bài AC11), rồi AC12 đỏ vì thiếu `refundPending`; sau khi sửa: `Tests 19 passed (19)`. Web, trước khi sửa màn, `vitest run src/features/returns/AdminReturns.test.tsx`: `3 failed | 19 passed (22)`; sau khi sửa, cả thư mục `vitest run src/features/returns` (3 tệp, thêm một bài cho lệnh đã đối soát): `Tests 40 passed (40)`.

### Kết quả mong đợi → thực tế
Mong đợi: người review gỡ đề nghị giữ merge PR #158; trên staging, yêu cầu trả hàng còn lệnh chờ cổng hiện cảnh báo đối soát thay vì hướng dẫn chuyển khoản.
Thực tế: (điền khi gộp).

### Điều kiện xem lại
Có migration chạm `payment_transactions` (đổi sang C1); sổ hoàn chuyển sang bảng `refunds`; cần so mã chuyển khoản không phân biệt hoa thường (hiện so đúng từng ký tự).

<a id="adr-118"></a>
## 2026-11-22 · ADR-118 — Trang đơn không hoàn tiền khi đơn còn yêu cầu trả hàng chưa đóng

**Loại:** quyết định · **Phạm vi:** cửa `CheckoutService` của checkout, module `returns`, trang `/admin/orders/:id` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Review PR #158 ngày 21/11 (Duy): `refundManually` ở trang đơn chỉ kiểm cổng, trạng thái đơn và số còn hoàn ([checkout.service.ts:723](https://github.com/F-R-E-Y-A/fashion-shop/blob/dd1d34b/apps/api/src/modules/checkout/checkout.service.ts#L723)), không biết đơn có yêu cầu trả hàng. Lệnh hoàn của yêu cầu treo, `ADMIN` chốt FAILED ở trang đơn rồi nhập mã chuyển khoản luôn ở đó: đơn sang `REFUNDED`, yêu cầu vẫn `RECEIVED`, dòng `refunds` vẫn `PROCESSING`. Quay lại trang trả hàng thì 409 mãi vì đơn hết số còn hoàn. `refundPayment` (hoàn qua cổng ở trang đơn) hở cùng cách vì listener `completeFromGateway` bỏ qua lệnh không thuộc yêu cầu.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Checkout cho phân hệ khác đăng ký chốt chặn chạy dưới khoá đơn ở `refundPayment` và `refundManually`; returns chặn khi đơn có yêu cầu `REQUESTED`, `APPROVED` hoặc `RECEIVED`, 409 `RETURN_OPEN`; trang đơn hiện link sang trang Trả hàng (chọn)** | Một đường hoàn duy nhất cho tiền món trả; checkout không đọc bảng của returns | `ADMIN` không hoàn lẻ ở trang đơn cho lý do khác khi còn yêu cầu mở; phải đóng hoặc từ chối yêu cầu trước | Được, bỏ đăng ký |
| B. Hoàn tay ở trang đơn tự đóng yêu cầu trả hàng | Trang đơn làm được hết | Số tiền nhập ở trang đơn có thể khác số của yêu cầu; returns phải đoán khoản nào thuộc mình | Được |
| Không làm gì | Không tốn công | Yêu cầu trả hàng kẹt vĩnh viễn, phải sửa tay trong cơ sở dữ liệu | — |

**Chọn A.** Chốt lệnh treo (`resolveRefund`) ở trang đơn vẫn mở, vì yêu cầu cần chốt FAILED trước khi hoàn lại.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Người phản biện | Review PR #158 (21/11): chặn hoàn tay lẻ ở trang đơn và dẫn sang trang trả hàng, hoặc đóng yêu cầu khi hoàn tay | chọn cách chặn |

### Kết quả mong đợi → thực tế
Mong đợi: test `UC-14.2/AC13` (`apps/api/test/returns.http.spec.ts`) đỏ khi tắt chốt chặn, xanh khi bật.
Thực tế: 22/11, tắt chốt chặn → `expected 409 "Conflict", got 201 "Created"`; bật → `returns` và `checkout-refund` 35/35.

### Điều kiện xem lại
Cần hoàn ở trang đơn cho khoản không thuộc món trả (phí ship, bù giá) trong lúc yêu cầu còn mở.

<a id="adr-168"></a>
## 2026-11-25 · ADR-168 — Ghi kênh nhận hoàn theo từng khoản

**Loại:** quyết định · **Phạm vi:** PH-11 · **Trạng thái:** đề xuất · **Người quyết:** Bảo

### Hiện trạng
Mỗi khoản hoàn gắn với payment. Khi tiền về sau hủy, khoản hoàn có thể đứng độc lập với yêu cầu trả hàng. Biên nhận cũ do admin xác nhận trên portal được phân loại theo sổ giao dịch. Voucher hoàn liên kết với Refund qua khóa ngoại để mã khuyến mãi thông thường vẫn dùng được, kể cả mã bắt đầu bằng HT-. [Kênh hoàn:4](../../../apps/api/prisma/migrations/20261125110000_ph11_refund_channels/migration.sql#L4) · [Đối soát cũ:3](../../../apps/api/prisma/migrations/20261125110100_ph11_refund_channel_history/migration.sql#L3) · [Liên kết voucher:5](../../../apps/api/prisma/migrations/20261125110200_ph11_refund_voucher_relation/migration.sql#L5).

### Phương án
Mặc định về nguồn cho online; khi cần khách chọn chuyển khoản hoặc nhận voucher riêng. Ghi phương thức trên Refund để giữ chứng từ tương ứng.

### Phản biện
Tài khoản nhận có đồng ý riêng, mã hóa bằng khóa môi trường và IV riêng. Thiếu khóa vẫn có kênh voucher. Một lần xem số đầy đủ cần quyền ADMIN và bản ghi audit.

### Kết quả mong đợi → thực tế
Mốc lưu 30 ngày là giả định sandbox để Bảo duyệt; xóa sớm khi khách hủy yêu cầu. [Tài khoản hoàn](../../../apps/api/src/modules/returns/refund-account.service.ts) · [HTTP trả hàng](../../../apps/api/test/returns.http.spec.ts).

### Điều kiện xem lại
Chốt thời hạn khiếu nại, chính sách xử lý dữ liệu và quy trình xoay khóa trước khi dùng merchant thật.

<a id="adr-208"></a>
## 2026-12-03 · ADR-208 — Giảm giá của đơn chia cho từng món theo tỉ lệ tiền hàng, tròn đồng, tổng luôn khớp

**Loại:** quyết định · **Phạm vi:** tiền hoàn khi trả hàng · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Mỗi món làm tròn riêng tới 0,01đ, nên đơn 3 × 100.000đ giảm 10.000đ tính ra 290.000,01đ. Số này vượt 290.000đ khách đã trả nên lệnh hoàn bị từ chối và yêu cầu kẹt ở `RECEIVED` (`BUG-055`). MoMo cũng từ chối số tiền lẻ ([momo.adapter.ts:253](../../../apps/api/src/modules/payments/momo.adapter.ts#L253)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ 0,01đ, dồn phần dư vào món cuối khi trả cả đơn (bản nháp PR #172) | Sửa ít | Trả một món vẫn ra số lẻ, MoMo từ chối | Được |
| **B. Chia tròn đồng cho cả đơn trước, đồng còn thiếu bù cho món có phần lẻ lớn nhất (chọn)** | Tổng luôn khớp; trả món nào hoàn đúng số của món đó | Các món cùng giá có thể lệch nhau 1đ | Được |
| C. Lưu phần giảm giá vào `order_items` lúc đặt đơn | Dùng được cho hoá đơn từng món | Cần migration và điền dữ liệu đơn cũ | Khó |

**Chọn B.** Giá và giảm giá của đơn không đổi sau khi đặt, nên tính lại lúc nào cũng ra cùng kết quả; chưa cần cột mới. Trade-off chấp nhận: yêu cầu trả hàng đang mở từ trước bản này có thể lệch dưới 1đ mỗi món so với số đã lưu ở `refunds`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo: chia như vậy có đúng cách làm tài chính thông thường không? | Bỏ phương án A, chuyển sang B |
| AI sai | Claude Opus 5.5: đề xuất đầu tiên là A, để tiền Việt lẻ tới 0,01đ | Tự phát hiện khi trả lời câu hỏi của Bảo |

### Kết quả mong đợi → thực tế
Mong đợi: đơn 3 × 100.000đ giảm 10.000đ, trả cả đơn hoàn đúng 290.000đ và yêu cầu `COMPLETED`.
Thực tế: 03/12, bài `BUG-055` trong `apps/api/test/returns.http.spec.ts` đỏ trước khi sửa (`290000.01`), xanh sau khi sửa.
Thực tế bổ sung, 05/12 (review PR #220 của Duy): chia tròn đồng làm món được giảm gần hết hoặc hết tiền hàng ra 0đ, vi phạm `CHECK (amount > 0)` của `refunds` và `refund_items`, nên gửi yêu cầu trả hàng sập 500. Commit [`78326371`](https://github.com/F-R-E-Y-A/fashion-shop/commit/78326371) chỉ ghi `refund_items` cho món còn tiền hoàn, tổng bằng 0 thì trả 422 `NOTHING_TO_REFUND`, kẹp giảm giá trong `[0, tiền hàng]`. Lệnh kiểm: `npx vitest run --project unit src/modules/returns src/modules/checkout` (35/35) và `npx vitest run --project http test/returns.http.spec.ts test/checkout-refund.http.spec.ts` (51/51), chạy trong `apps/api`.

### Điều kiện xem lại
Cần xuất hoá đơn hoặc báo cáo doanh thu theo từng món; khuyến mãi chỉ áp cho một số món trong đơn.
