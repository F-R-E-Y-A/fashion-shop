---
title: Shipping — nhật ký
updated: 2026-12-03
status: đang dùng
owner: Duy
---
# Shipping — nhật ký

**Chức năng:** Lý do các quyết định về phí vận chuyển, vận đơn GHN và ánh xạ địa giới cho vận đơn.

## 2026-10-18 · PH-11 — phí nội địa cố định, miễn ship theo tiền hàng

**Loại:** thay đổi mã và dữ liệu nền · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

Bảo uỷ quyền chọn phí hợp shop thời trang. Dùng cấu hình ShippingZone/Rate sẵn có, 30.000đ và ngưỡng 500.000đ để luồng đặt hàng hoạt động trước khi ghép carrier/voucher. Không hardcode miễn ship vào web; server trả quote và Order giữ snapshot. [ADR-032](../../LOG.md#adr-032), [README](README.md).

## 2026-11-13 · PH-02 — vận đơn và webhook cập nhật từ hãng vận chuyển

**Loại:** thay đổi mã và lược đồ · **Commit:** đề xuất.

Bổ sung trường `carrier_name` vào bảng `shipments`. Cung cấp API cho Admin tạo vận đơn (mô phỏng Sandbox `GHN-SBX-...`), webhook nhận sự kiện từ đơn vị vận chuyển với header xác thực bí mật `x-carrier-token` chỉ đọc từ biến môi trường server (bỏ secret mặc định và đổi nút mô phỏng trên Admin sang gọi trực tiếp endpoint `PATCH /api/admin/orders/:id/shipment/status`), kiểm tra ma trận chuyển trạng thái idempotent chặn lùi đơn và chặn cập nhật đơn đã hủy `CANCELLED`, chuẩn hóa tiền tố receipt COD `COD:<orderCode>:<uuid>` tương thích Reporting #112, tách danh tính hãng khỏi UUID actor người dùng, và giao diện theo dõi tiến trình giao hàng trực quan cho khách hàng. [README](README.md).

## 2026-11-14 · PH-02 — luồng FAILED → RETURNED, đơn trả trước và khoá đơn

**Loại:** thay đổi mã · **Commit:** đề xuất.

Xử lý review PR #111 của Bảo và Tài. `FAILED` chỉ ghi nhận vận đơn; trả kho và hủy đơn COD dời sang `RETURNED` (hàng về tới kho) để không cộng kho khi hàng còn trên xe và để `FAILED` → `RETURNED` không còn bị chặn. Đơn đã hủy vẫn xác nhận được `RETURNED` mà không hoàn kho hay ghi thanh toán lần nữa, vẫn chặn chuyển sang đang giao/đã giao. Đơn trả trước không tự hủy: giữ trạng thái đơn, admin hoàn tiền theo luồng hiện có. Khoá đơn bằng `OrdersService.lock` đầu giao dịch, cùng khoá với thao tác admin. Trang admin có thêm nút mô phỏng "Hàng hoàn về kho". [README](README.md).

<a id="adr-070"></a>
## 2026-11-16 · ADR-070 — Tích hợp GHN Sandbox qua lớp Gateway và giữ cơ chế dự phòng mô phỏng nội bộ

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, `apps/api/prisma/schema/orders.prisma`, `apps/web/src/features/checkout` · **Trạng thái:** đề xuất · **Người quyết:** Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
Bản `shipping` trước đây chỉ sinh mã mô phỏng `GHN-SBX-...` và gắn cờ cứng `isMock: true` trong phản hồi ([shipping.service.ts](../../../apps/api/src/modules/shipping/shipping.service.ts), [checkout.service.ts](../../../apps/api/src/modules/checkout/checkout.service.ts)), chưa kết nối được với API GHN Sandbox (`dev-online-gateway.ghn.vn`) và chưa hỗ trợ payload callback/tra cứu của GHN.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ gọi GHN Sandbox, bỏ mô phỏng | Đơn giản nhánh xử lý | Chết luồng demo khi GHN Sandbox bảo trì, thiếu token hoặc webhook không tới localhost | Dễ |
| **B. Tách `ShippingCarrierGateway` (`GhnCarrierGateway` + `MockCarrierGateway`) và chế độ `AUTO / GHN / MOCK` (chọn)** | Tạo vận đơn thật trên GHN Sandbox, nhận webhook & đồng bộ chủ động, nhưng vẫn tự fallback hoặc cho phép admin chọn mô phỏng khi cần | Thêm 4 cột trạng thái trên `Shipment` (`is_mock`, `carrier_status`, `status_note`, `expected_delivery_at`) và 1 bảng ánh xạ 20+ mã trạng thái GHN | Dễ |

**Chọn B** vì đồ án vừa cần chứng minh tích hợp thật với GHN Sandbox (tạo vận đơn, giải mã địa chỉ 2 cấp Việt Nam mới qua Master Data v3 + `is_new_to_address: true`, nhận webhook GHN), vừa cần đảm bảo khả năng demo và test tự động ổn định ngay cả khi không có kết nối mạng ra ngoài hoặc thiếu token sandbox. Gọi HTTP GHN tạo đơn được đặt trước `$transaction` để tránh giữ lock cơ sở dữ liệu khi mạng chậm.

### Kết quả mong đợi → thực tế
Mong đợi:
- `npm -w apps/api run typecheck`, `npm -w apps/web run typecheck` và unit tests `shipping.service.spec.ts`, `ghn.carrier.spec.ts`, `shipment-webhook.controller.spec.ts`, `admin-orders.test.tsx`, `checkout.test.tsx` pass.
Thực tế: đang kiểm định sau khi hoàn thiện cả 5 phân hệ của Duy.

### Điều kiện xem lại
Khi tích hợp thêm đơn vị vận chuyển thật thứ hai (GHTK, Viettel Post) hoặc áp dụng đối soát cước phí động theo cân nặng từng sản phẩm.

<a id="adr-185"></a>
## 2026-11-29 · ADR-185 — Vận đơn GHN lấy tên phường từ bảng ánh xạ đồng bộ trước theo host, không so tên lúc tạo đơn

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, bảng `ghn_area_mappings` ([identity.prisma](../../../apps/api/prisma/schema/identity.prisma)), lệnh `ghn:sync-areas`; admin tạo vận đơn và người deploy · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** (điền khi thi hành)

### Hiện trạng
- Khách chọn tỉnh rồi xã/phường từ danh sách ([AddressForm.tsx:141-190](../../../apps/web/src/features/account/components/AddressForm.tsx#L141-L190)); snapshot đơn giữ `administrativeAreaId` cùng tên xã, tỉnh ([checkout-address.service.ts:21-23](../../../apps/api/src/modules/users/checkout-address.service.ts#L21-L23)).
- API tạo đơn GHN chỉ nhận tên: địa chỉ hai cấp gửi `to_ward_name`, `to_province_name` kèm `is_new_to_address: true`, tên lấy từ danh mục mới; không có trường ID phường ([Tạo đơn](https://developer.ghn.vn/vi/docs/order/create), [Lấy Phường/Xã (Mới)](https://developer.ghn.vn/vi/docs/master-data/get-ward-new)).
- Bản nền `9416e22` so tên ngay lúc tạo đơn: tải danh mục tỉnh, phường rồi lấy mục **đầu tiên** trùng tên sau khi bỏ hết dấu (`git show 9416e22:apps/api/src/modules/shipping/ghn.carrier.ts`, dòng 378-400 và 527-550). Bỏ dấu thanh làm hai tên khác nhau thành một, nên có thể gửi nhầm phường mà không ai biết (suy luận, chưa gặp ca thật).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Gửi ID phường GHN khi tạo đơn | Không phụ thuộc tên | API tạo đơn không nhận ID phường; chỉ API tính phí có `to_ward_id_v2` | Không áp dụng được |
| **B. Bảng ánh xạ đồng bộ trước theo host GHN, chỉ nhận khớp duy nhất, có hiệu chỉnh tay (chọn)** | Tạo đơn chỉ đọc bảng; xã lệch hiện trong báo cáo trước khi có đơn; hiệu chỉnh tay giữ qua các lần chạy | Thêm bảng và migration; phải đồng bộ sau deploy và khi GHN đổi danh mục; có token mà chưa đồng bộ thì `AUTO` trả 422 thay vì rơi về mô phỏng | Dễ: bảng đứng riêng, bỏ bảng là quay về so tên |
| Không làm gì (giữ so tên lúc tạo đơn) | Không thêm bảng hay bước vận hành | Có thể gửi nhầm phường; mỗi đơn gọi thêm danh mục GHN; không có danh sách xã lệch để rà | — |

**Chọn B** vì vận đơn phải tới đúng phường: khớp tên chỉ chấp nhận được khi làm một lần, có báo cáo cho người rà, không đoán lại ở mỗi đơn. Tách theo host vì không có cam kết ID sandbox trùng ID production (suy luận). Trade-off chấp nhận: thêm một bước vận hành sau deploy; có token mà chưa đồng bộ thì dừng ở 422 có hướng dẫn, không lặng lẽ tạo mô phỏng.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Codex (bản nháp 27/11): đồng bộ trước, nguồn riêng `fixture` khi thiếu token, ví dụ hiệu chỉnh khoá `wardCode` | sửa: Claude Opus 5.5 giữ hướng đồng bộ; chế độ mẫu luôn chạy thử, không ghi DB; hiệu chỉnh khoá `wardId`; thêm hàng tay bền và các lý do `ward_duplicate`, `ward_taken`, `manual_stale` |
| AI sai | Codex: tệp migration `20261128110000_ghn_area_mappings` rỗng, không tạo bảng | Claude bắt khi rà phần dở; viết lại SQL, `npm run db:drift -w apps/api` → `No difference detected.` |
| Người phản biện | Advisor (agent rà soát của Claude): test đơn vị chỉ giả lập Prisma, cần một test HTTP chạy DI và CSDL thật | giữ: thêm ba test `UC-12.2/AC4–AC7` ở [shipping-ghn.http.spec.ts](../../../apps/api/test/shipping-ghn.http.spec.ts) |

**Kết luận:** đề xuất B; chờ Bảo chốt và chờ một lần đồng bộ trên GHN sandbox thật để đo số xã chưa khớp.
**Bằng chứng:** commit chưa đẩy nên chưa có link theo mã; tạm dẫn [ghn.carrier.ts](../../../apps/api/src/modules/shipping/ghn.carrier.ts) (`findMappedArea`, `GhnAreaMissingError`), [ghn-area-sync.ts](../../../apps/api/src/modules/shipping/ghn-area-sync.ts), [sync-ghn-areas.ts](../../../apps/api/scripts/sync-ghn-areas.ts), [migration](../../../apps/api/prisma/migrations/20261128110000_ghn_area_mappings/migration.sql). Ngày 29/11: `vitest run --project unit` bốn tệp shipping → `Tests 71 passed (71)` · `vitest run --project http test/shipping-ghn.http.spec.ts` → `Tests 9 passed (9)` · `npm run db:drift -w apps/api` → `No difference detected.`

### Kết quả mong đợi → thực tế
Mong đợi: có `GHN_TOKEN`, `GHN_SHOP_ID` sandbox, chạy `npm run ghn:sync-areas -w apps/api -- --report=ghn-report.json`; số xã `unmatched` và `shortNameMatches` đủ nhỏ để hiệu chỉnh tay; một đơn đã ánh xạ tạo được vận đơn GHN thật.
Thực tế: 29/11 mới chạy chế độ mẫu vì chưa có token: danh mục mẫu chỉ có một tỉnh, một phường nên `Xa giao duoc: 3321 | anh xa: 1 … | chua khop: 3320`, không ghi DB. Chưa đo trên sandbox thật.

### Điều kiện xem lại
- GHN cho tạo đơn hai cấp bằng ID phường, như `to_ward_id_v2` của API tính phí.
- Đổi `GHN_API_URL` sang host production: bảng tách theo host nên phải đồng bộ lại trước khi tạo đơn.
- Lần đồng bộ thật cho số xã chưa khớp lớn tới mức hiệu chỉnh tay không kham nổi.

<a id="adr-200"></a>
## 2026-11-29 · ADR-200 — Poll GHN định kỳ, in nhãn A5 theo yêu cầu, production cấm vận đơn mô phỏng

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, biến `GHN_POLL_INTERVAL_MS`, trang `/admin/orders/:id`; admin vận hành và người deploy · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** (điền khi thi hành)

### Hiện trạng
- Trạng thái vận đơn GHN thật chỉ đổi khi webhook tới hoặc admin bấm `Đồng bộ từ GHN`. Webhook lỡ hay tới trễ thì đơn đứng yên tới khi có người bấm.
- Admin chưa in được nhãn; phải mở trang GHN, tìm mã vận đơn rồi in tay.
- Không có gì ngăn tạo vận đơn mô phỏng hay bấm cập nhật mô phỏng khi chạy production; `render.yaml` staging đặt `NODE_ENV=staging` nên chặn theo `production` không đụng staging.
- GHN in nhãn bằng token: `POST /v2/a5/gen-token` với `order_codes`, trả `data.token`; trang in là `/a5/public-api/printA5?token=` cùng host cổng; token hết hạn khoảng 30 phút ([In đơn hàng](https://developer.ghn.vn/vi/docs/order/print)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Worker poll trong API, mỗi vận đơn qua `syncShipmentFromCarrier`; nhãn lấy token mới mỗi lần bấm; chặn mô phỏng theo `NODE_ENV=production` lúc tạo và lúc cập nhật (chọn)** | Dùng lại khoá đơn và so `updatedAt` sẵn có nên hai instance cùng poll không ghi đè; không lưu token in; staging vẫn thử mô phỏng được | Mỗi chu kỳ gọi GHN một lần cho mỗi vận đơn đang mở (duyệt theo `id` từng lô 50, trần 1.000); nhiều instance thì gọi lặp | Dễ: `GHN_POLL_INTERVAL_MS=0` tắt poll; bỏ nhánh `mockAllowed` |
| B. Hàng đợi BullMQ có lịch lặp | Một instance chạy mỗi lượt | Thêm phụ thuộc Redis cho luồng vận đơn; nhiều mã hơn cho cùng việc | Trung bình |
| Không làm gì | Không thêm mã | Đơn kẹt khi lỡ webhook; production có thể ra vận đơn giả | — |

**Chọn A** vì luồng đồng bộ đã an toàn khi chạy song song, nên poll chỉ là gọi nó theo lịch. Trade-off chấp nhận: gọi GHN lặp khi chạy nhiều instance; chu kỳ mặc định 10 phút. Duyệt theo con trỏ `id`, không lấy "cập nhật cũ nhất trước": đồng bộ không đổi trạng thái hoặc lỗi thì không ghi lại bản ghi, nên cách đó sẽ kẹt mãi ở cùng một nhóm. GHN `cancel` là trạng thái cuối, không hỏi lại.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Opus 5.5: chặn mô phỏng lúc khởi động khi production thiếu `GHN_TOKEN` | bỏ: chặn lúc tạo vận đơn với lỗi 409 rõ ràng, để API vẫn lên được khi chỉ thiếu GHN |

**Kết luận:** đề xuất A; chờ Bảo chốt chu kỳ poll trên staging.
**Bằng chứng:** chưa đẩy nên chưa có link theo mã. [shipping.service.ts:261](../../../apps/api/src/modules/shipping/shipping.service.ts#L261) `mockAllowed`, `:275` `getShipmentLabel`, `:298` `pollActiveShipments`, `:392` chặn tạo, `:544` AUTO không rơi về mô phỏng, `:995` chặn cập nhật mô phỏng; [ghn.carrier.ts:336](../../../apps/api/src/modules/shipping/ghn.carrier.ts#L336) `printLabelUrl`; [shipment-poll.worker.ts](../../../apps/api/src/modules/shipping/shipment-poll.worker.ts). Ngày 29/11: `npm run test:http -w apps/api -- shipping-ghn` → `Tests 12 passed (12)` · `vitest run --project unit src/modules/shipping src/infra/config` → `Tests 85 passed (85)` · web `vitest run src/features/checkout/admin` → `Tests 62 passed (62)`.

### Kết quả mong đợi → thực tế
Mong đợi: trên GHN sandbox thật, một vận đơn đổi trạng thái mà không cần webhook trong vòng một chu kỳ; nút `In nhãn A5` mở được trang in.
Thực tế: mới kiểm bằng GHN giả trong test HTTP; chưa chạy với token sandbox.

### Điều kiện xem lại
- Chạy từ ba instance API trở lên, hoặc GHN giới hạn tần suất gọi `shipping-order/detail`.
- Cần in nhiều vận đơn một lần (GHN nhận tới 10.000 mã mỗi token).

<a id="adr-201"></a>
## 2026-11-29 · ADR-201 — Vòng đời vận đơn GHN: huỷ trước lấy hàng, giao lại, hoàn về shop; đơn trả trước hoàn kho thì huỷ đơn

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, `apps/api/src/modules/checkout` (admin), trang `/admin/orders/:id`; admin vận hành · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** (điền khi thi hành)

### Hiện trạng
- Admin không ra lệnh được cho GHN: muốn huỷ, giao lại hay hoàn hàng phải vào trang GHN rồi chờ webhook hay bấm đồng bộ.
- Đơn có vận đơn GHN thật chưa lấy hàng không huỷ được từ trang admin. `Hủy và hoàn tiền` chỉ nhận đơn `CONFIRMED` chưa có vận đơn; `Giao thất bại` chỉ nhận COD đã bị GHN `cancel` và tính một lần bom hàng.
- Đơn trả trước hàng hoàn về (`returned`) chỉ được báo, giữ `SHIPPED` và không cộng kho. `SHIPPED` không thuộc nhóm được hoàn tiền nên admin không hoàn được: đơn kẹt. Mục 2026-11-14 phía trên ghi "Đơn trả trước không tự hủy".
- GHN có ba lệnh `POST /v2/switch-status/{cancel|storing|return}` nhận `order_codes`. Trạng thái không cho phép thì GHN vẫn trả HTTP 200, kèm `result: false` và lý do cho từng mã ([cancel](https://developer.ghn.vn/vi/docs/order/cancel), [return](https://developer.ghn.vn/vi/docs/order/return), [delivery-again](https://developer.ghn.vn/vi/docs/order/delivery-again)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Gọi GHN ngoài giao dịch, đọc `result` từng mã, rồi đồng bộ lại qua `syncShipmentFromCarrier`; hàng về kho thì mọi đơn đang giao đều cộng kho và huỷ, đơn trả trước vào hàng đợi hoàn tiền (chọn)** | Một luồng ghi trạng thái duy nhất (khoá đơn, so `updatedAt`); GHN từ chối thì không đổi gì ở local; đơn trả trước có lối ra qua `/admin/refunds` vốn đã gom đơn `CANCELLED` còn tiền | Hoàn tiền là bước tay ở hàng đợi, không tự gọi cổng; lệnh đã gửi mà đồng bộ lỗi thì chờ webhook hoặc poll | Dễ: bỏ ba endpoint và nhánh trả trước |
| B. Ghi trạng thái local ngay khi GHN nhận lệnh | Admin thấy kết quả ngay | Hai nơi ghi trạng thái, dễ lệch với webhook tới sau | Trung bình |
| C. Giữ đơn trả trước `SHIPPED`, mở hoàn tiền cho `SHIPPED` | Không đổi trạng thái đơn | Hàng đã về kho mà tồn không tăng; đơn mãi "đang giao" | Trung bình |

**Chọn A** vì gom mọi thay đổi trạng thái vào luồng đồng bộ đã chịu được chạy song song, và hàng đã về kho thì đơn không còn giao được. Trade-off chấp nhận: hoàn tiền đơn trả trước là thao tác tay ở hàng đợi.

- Huỷ đơn cùng vận đơn chỉ khi đơn `PROCESSING` và GHN đang `ready_to_pick`, `picking` hoặc `money_collect_picking`. COD chưa thu chuyển `CANCELLED`, không ghi `COD-FAILED`, nên không tính bom hàng. Lý do huỷ bắt buộc.
- Giao lại khi GHN `storing` hoặc `waiting_to_return`. Hoàn về shop khi `delivery_fail`, `storing` hoặc `waiting_to_return`. Đơn và kho chỉ đổi khi GHN báo `returned`.
- Thay phần "Đơn trả trước không tự hủy" của mục 2026-11-14.
- Thông báo huỷ `DELIVERY_FAILED` bỏ chữ "COD" và thêm câu hoàn tiền cho đơn đã thanh toán, vì giờ dùng cho cả hai loại đơn; nhánh trả trước không gửi thêm thông báo giao thất bại.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Opus 5.5: tự gọi cổng hoàn tiền khi đơn trả trước hoàn kho | bỏ: lệnh hoàn không gọi trong giao dịch webhook; đơn vào hàng đợi sẵn có, admin hoàn ở đó |

**Kết luận:** đề xuất A; chờ Bảo chốt, nhất là đổi hành vi đơn trả trước hoàn kho.
**Bằng chứng:** chưa đẩy nên chưa có link theo mã. [ghn.carrier.ts:364](../../../apps/api/src/modules/shipping/ghn.carrier.ts#L364) `switchStatus`; [shipping.service.ts:322](../../../apps/api/src/modules/shipping/shipping.service.ts#L322) `changeCarrierShipment`, `:1364` nhánh trả trước hoàn kho; [order-admin.service.ts:91](../../../apps/api/src/modules/checkout/order-admin.service.ts#L91) `cancelWithCarrier`; [notifications.service.ts:587](../../../apps/api/src/modules/notifications/notifications.service.ts#L587) câu thông báo. Ngày 29/11: `npm run test:http -w apps/api -- shipping-ghn cod notifications returns checkout-refund checkout-voucher` → `Test Files 6 passed (6)`, `Tests 88 passed (88)` · `npm run check` → API `Tests 823 passed (823)`, web `Tests 949 passed (949)`.

### Kết quả mong đợi → thực tế
Mong đợi: trên GHN sandbox thật, huỷ một vận đơn `ready_to_pick` từ trang admin thì đơn huỷ và tồn tăng lại; đơn trả trước hoàn về thì hiện ở `/admin/refunds`.
Thực tế: mới kiểm bằng GHN giả trong test HTTP; chưa chạy với token sandbox.

### Điều kiện xem lại
- GHN đổi danh sách trạng thái cho phép của ba lệnh.
- Cần vận đơn chiều ngược để lấy hàng đổi trả từ khách (việc 122).
- Muốn tự hoàn tiền ngay khi hàng về kho.

<a id="adr-203"></a>
## 2026-12-02 · ADR-203 — Báo giá phí ship GHN ngoài giao dịch, cân nặng 200 g/món và ngưỡng freeship qua biến môi trường

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, `apps/api/src/modules/checkout`, `apps/api/src/modules/orders`, `apps/api/prisma/schema/orders.prisma`, `apps/web/src/features/checkout` · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** (điền khi thi hành)

### Hiện trạng
- `ShippingService.quote` hiện chỉ đọc bảng `shipping_rates` cố định 30.000đ cho mọi tỉnh/xã và cứng ngưỡng freeship 500.000đ ([shipping.service.ts](../../../apps/api/src/modules/shipping/shipping.service.ts)); khách ở xa thấy cùng mức phí với nội thành và shop chưa lưu cước thật của GHN trên đơn hàng để đối chiếu.
- `CheckoutService.quote` chạy bên trong `prisma.$transaction` (giữ khóa giỏ/idempotency khi tạo đơn), nên không thể gọi HTTP ra GHN trực tiếp bên trong `quote` mà không giữ kết nối CSDL.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Thêm cột cân nặng từng biến thể + bảng cài đặt shop ngay trong #194 | Tính cân nặng chi tiết từng SKU | Chạm sâu schema sản phẩm và cài đặt shop (#196 chưa xong), tăng phạm vi và xung đột nhánh | Trung bình |
| **B. Thêm `quoteFee?` vào `ShippingCarrierGateway`, gọi GHN ngoài `$transaction`, giữ mặc định 200 g/món, freeship qua `SHIPPING_FREE_THRESHOLD` (500.000đ) và lưu `carrier_shipping_fee` vào `orders` (chọn)** | Đáp ứng đủ #194 (phí GHN theo xã + ngày giao dự kiến, cache, timeout ngắn, rơi về bảng phí kèm log, lưu cước thật kể cả khi freeship); không giữ khóa DB khi gọi GHN; giữ nguyên cơ chế `QUOTE_CHANGED` | Cân nặng chưa phân biệt từng loại áo/quần; ngưỡng freeship tạm đọc từ env cho tới khi #196 xong | Dễ: thay `estimatePackageWeightGrams` và `freeShippingThreshold` khi có dữ liệu sản phẩm/#196 |

**Chọn B** vì:
1. **Giao diện `ShippingCarrierGateway`**: bổ sung phương thức tùy chọn `quoteFee?(input, options)` ([shipping-carrier.ts](../../../apps/api/src/modules/shipping/shipping-carrier.ts)) gọi song song `POST /v2/shipping-order/fee` và `POST /v2/shipping-order/leadtime` (best-effort để lỗi `leadtime` không làm rơi phí GHN hợp lệ).
2. **Không giữ khóa CSDL**: `CheckoutService.prepareCarrierQuote` đọc nhẹ số lượng/giá trị món đang chọn (`CartService.selectedPackageSnapshot`, chỉ đọc, không sửa `isSelected`) và địa chỉ trước khi mở `$transaction`, gọi `ShippingService.resolveCarrierQuote` có cache theo `(host, areaId, weightGrams, insuranceValue)` kèm gom single-flight (`GHN_QUOTE_CACHE_TTL_MS`, mặc định 5 phút) và timeout ngắn (`GHN_QUOTE_TIMEOUT_MS`, mặc định 2,5 giây). Mọi trường hợp thiếu cấu hình, thiếu ánh xạ, timeout hoặc GHN lỗi đều ghi log `source=RATE_TABLE` và rơi về biểu phí 30.000đ.
3. **Đề xuất cân nặng (chờ Bảo chốt)**: giữ 200 g/sản phẩm (tối thiểu 200 g), đồng nhất với `GhnCarrierGateway.createOrder` hiện tại và dễ nâng cấp sang cột gram theo biến thể/danh mục sau.
4. **Đề xuất ngưỡng miễn phí ship (chờ Bảo chốt)**: giữ ngưỡng 500.000đ qua biến môi trường `SHIPPING_FREE_THRESHOLD` (đặt `0` để tắt) tới khi cài đặt shop (#196) có mặt; shop chịu cước GHN khi đạt ngưỡng và cước gốc luôn được lưu ở `orders.carrier_shipping_fee` (`shipping_fee_source`, `estimated_delivery_at`) để đối chiếu trên trang quản trị đơn.
5. **Tương thích `QUOTE_CHANGED`**: giữ cấu trúc `{ rateId, fee }` trong chuỗi băm `fingerprint` để đổi phí giữa preview và đặt đơn vẫn trả `409 QUOTE_CHANGED`, còn lệch giây của `estimatedDeliveryAt` không gây lỗi giả.

### Kết quả mong đợi → thực tế
Mong đợi:
- `npm run check`, `npm run build -w apps/web`, `npm run docs:lint` và kiểm thử HTTP `shipping-ghn.http.spec.ts` + `db:drift` trên CI xanh 12/12; không gọi GHN thật trong test tự động.
Thực tế:
- Kiểm thử tự động xanh 12/12 CI trên PR `#208` (`4606605`); đã khai bổ sung `GHN_FROM_DISTRICT_ID` và `GHN_FROM_WARD_CODE` (`sync: false`) trong [render.yaml](../../../render.yaml) vì gọi thử ngày 03/12 thiếu hai biến này GHN sandbox trả 400 và báo giá rơi về 30.000đ.
- Số đo GHN sandbox ngày 03/12 (Bảo đo, chỉ gọi tính phí không tạo đơn, hộp 30×25×10 cm):
  - **Q.1 TP.HCM:** từ 200 g tới 3 kg đều **20.900đ**; giá trị hàng 3.000.000đ thì **35.900đ** (phí khai giá 15.000đ).
  - **Ngọc Hiển, Cà Mau:** từ 200 g tới 1,5 kg đều **57.200đ**; 2 kg là **64.900đ**; giá trị hàng 3.000.000đ là **72.200đ**.
- Ngưỡng freeship tạm giữ `SHIPPING_FREE_THRESHOLD` trong lúc chờ PR `#215` (`#196`) gộp vào `develop`, sau đó sẽ gộp `develop` vào nhánh để đổi sang `ShopSettingsService.getFreeShipThreshold(tx)` và gỡ biến env.
- Ngày 07/12 (sau khi PR `#215` và `#216` gộp vào `develop`, merge `664e798`): đã chuyển `ShippingService.quote` ([shipping.service.ts:612-654](../../../apps/api/src/modules/shipping/shipping.service.ts#L612-L654)) sang đọc `ShopSettingsService.getFreeShipThreshold(tx)` (đặt `0` là miễn phí mọi đơn, đồng nhất với `/admin/settings`), gỡ biến `SHIPPING_FREE_THRESHOLD` khỏi `env.ts`/`.env.example`, giữ `clampedDiscount` từ `#216` tại [checkout.service.ts:412-423](../../../apps/api/src/modules/checkout/checkout.service.ts#L412-L423) và cập nhật [CheckoutPage.tsx:46-57](../../../apps/web/src/features/checkout/CheckoutPage.tsx#L46-L57). Đã chạy `npm run check` xanh (API `95 files / 945 tests`, Web `88 files / 1039 tests`) và `npm run docs:lint` (`95 tệp đạt`).

### Điều kiện xem lại
- Khi cài đặt shop (#196) hoàn tất: chuyển nguồn đọc ngưỡng miễn phí ship từ `SHIPPING_FREE_THRESHOLD` sang cài đặt shop.
- Khi sản phẩm có cân nặng theo biến thể hoặc danh mục: truyền `weightGrams` thật vào `estimatePackageWeightGrams`.

<a id="adr-204"></a>
## 2026-12-01 · ADR-204 — Đối soát tiền thu hộ với GHN: chỉ đơn đã giao, ngưỡng theo env, "đã xử lý" chỉ lưu ghi chú

**Loại:** quyết định · **Phạm vi:** `apps/api/src/modules/shipping`, bảng `cod_reconciliations`, trang `/admin/cod-reconciliation`; admin vận hành · **Trạng thái:** đề xuất · **Người quyết:** [TBD — hỏi Bảo] · **Commit:** (điền khi thi hành)

### Hiện trạng
- Shop ghi COD đã thu khi GHN báo `delivered` (README mục 2, ý 4) nhưng không biết GHN thu thật bao nhiêu, đã chuyển tiền chưa. Lệch tiền chỉ lộ khi người đọc trang GHN.
- Chi tiết vận đơn GHN có `cod_amount`, `is_cod_collected`, `cod_collect_date`, `is_cod_transferred`, `cod_transfer_date`, `cod_failed_amount` ([order/info](https://developer.ghn.vn/en/docs/order/info)). Poll định kỳ đã gọi `shipping-order/detail` ([ADR-200](#adr-200)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Bảng `cod_reconciliations` một dòng mỗi đơn; chạy sau mỗi lượt poll và khi admin hỏi lại; chỉ đơn `DELIVERED`; ngưỡng theo env; "đã xử lý" chỉ lưu ghi chú (chọn)** | Admin thấy danh sách lệch kèm lý do; không đụng sổ tiền; đổi ngưỡng không cần sửa mã | Đơn hoàn hay giao thất bại chưa đối soát (ND-27); sửa lệch vẫn là việc tay | Dễ: bỏ bảng, controller, lời gọi trong worker |
| B. "Đã xử lý" sửa luôn số tiền COD hoặc ghi bút toán điều chỉnh | Sổ tiền khớp GHN | Thêm luồng ghi tiền ngoài thanh toán, khó kiểm và dễ ghi sai | Khó |
| C. Đối soát cả đơn hoàn, thất bại và phí GHN | Đủ bức tranh tiền với GHN | Phí và tiền hoàn chưa có trường đáng tin trong `detail`; phạm vi lớn hơn việc 146 | Trung bình |

**Chọn A** vì việc cần trước là thấy lệch, còn sửa lệch cần người đọc chứng từ GHN. Trade-off chấp nhận: đơn hoàn và phí ghi vào [ND-27](../../TECH_DEBT.md).

- Lệch (`MISMATCH`) khi: số GHN thu hộ khác số shop cần thu (`AMOUNT_DIFF`); GHN đã thu mà shop chưa ghi (`COLLECTED_NOT_RECORDED`); shop ghi đã thu quá `COD_RECORDED_GRACE_HOURS` mà GHN chưa thu (`RECORDED_NOT_COLLECTED`). Đơn trả trước cần thu là 0. GHN báo đã chuyển tiền thì tính là đã thu, kể cả khi thiếu cờ `is_cod_collected`.
- Admin hỏi lại tay cũng chỉ nhận vận đơn `DELIVERED` của đơn chưa huỷ, còn lại trả 409 và không gọi GHN: đơn huỷ có số cần thu 0 trong khi GHN vẫn trả `cod_amount`, chấm sẽ ra lệch giả.
- Lượt định kỳ hỏi lại dòng chưa kết thúc (`PENDING`, `AWAITING_TRANSFER`, `MISMATCH`) đã kiểm cách đây quá `COD_RECHECK_HOURS`. Mặc định 24 và 6 giờ; khai trong `.env.example` và `render.yaml`, chưa đặt giá trị trên Render. Khai mà để trống thì dùng mặc định.
- `RESOLVED` giữ nguyên khi hỏi lại vẫn lệch; GHN khớp hẳn thì sang `MATCHED`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Bảo | Hai ngưỡng 24 và 6 giờ không nên viết cứng | nhận: chuyển sang env có mặc định |
| Bảo | "Đã xử lý" có nên sửa tiền không | bỏ: chỉ lưu ghi chú, người và lúc xử lý (phương án B) |
| Tài (review PR #182, 03/12) | Hai biến giờ để trống làm API không khởi động; hỏi lại tay chưa chặn đơn chưa giao hay đã huỷ; GHN báo đã chuyển tiền mà thiếu cờ đã thu bị coi là khớp; ghi chú toàn khoảng trắng lọt qua | nhận cả bốn: sửa kèm test, xem Bằng chứng |

**Kết luận:** đề xuất A; chờ Bảo chốt.
**Bằng chứng:** chưa đẩy nên chưa có link theo mã. [cod-reconciliation.ts:42](../../../apps/api/src/modules/shipping/cod-reconciliation.ts#L42) `assessCod`; [cod-reconciliation.service.ts:162](../../../apps/api/src/modules/shipping/cod-reconciliation.service.ts#L162) `reconcilePending`, `:93` chặn hỏi lại đơn chưa giao hoặc đã huỷ, `:242` `resolve`; [ghn.carrier.ts:545](../../../apps/api/src/modules/shipping/ghn.carrier.ts#L545) `readCod`; [shipment-poll.worker.ts:64](../../../apps/api/src/modules/shipping/shipment-poll.worker.ts#L64); [env.ts:195](../../../apps/api/src/infra/config/env.ts#L195) hai ngưỡng; [admin-cod-reconciliation.controller.ts:23](../../../apps/api/src/modules/shipping/admin-cod-reconciliation.controller.ts#L23). Ngày 01/12: `npm run test:http -w apps/api -- shipping-cod-reconciliation shipping-ghn` → `Test Files 2 passed (2)`, `Tests 19 passed (19)` · `npm run check` → API `Tests 836 passed (836)`, web `Tests 952 passed (952)`. Ngày 03/12, sau khi gộp `develop` và sửa theo review: cùng lệnh test HTTP → `Test Files 2 passed (2)`, `Tests 22 passed (22)` · `npm run check` → API `Tests 870 passed (870)`, web `Tests 962 passed (962)` · `npm run build` và `npm run db:drift -w apps/api` thoát 0.

### Kết quả mong đợi → thực tế
Mong đợi: trên GHN sandbox thật, một đơn COD đã giao hiện `Chờ thu` hoặc `Chờ GHN chuyển tiền`, rồi `Đã khớp` khi GHN chuyển tiền.
Thực tế: mới kiểm bằng GHN giả trong test HTTP; chưa chạy với token sandbox.

### Điều kiện xem lại
- GHN đổi hoặc bỏ các trường `cod_*` trong `shipping-order/detail`.
- Cần đối soát phí GHN hay đơn hoàn (ND-27), hoặc số đơn đã giao vượt trần mỗi lượt.
