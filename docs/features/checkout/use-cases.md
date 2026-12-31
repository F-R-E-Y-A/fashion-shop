---
title: UC-07 Đặt hàng và UC-12 Xử lý đơn — đặc tả use case
updated: 2026-12-31
status: đề xuất, chờ Bảo duyệt
owner: Bảo
---
# UC-07 · Đặt hàng, UC-12 · Xử lý đơn

**Chức năng:** Khách đặt, theo dõi, hủy đơn và quản trị viên xác nhận, giao đơn: luồng, ngoại lệ, luật nghiệp vụ, tiêu chí chấp nhận có phân loại.

| | |
|---|---|
| **Người viết đặc tả** | Bảo, 05/11, viết ngược từ mã PH-11 và bài kiểm thử đang chạy; mã use case theo danh mục của Duy ở [PR #26](https://github.com/F-R-E-Y-A/fashion-shop/pull/26) (`46a238c`, đóng chưa gộp ngày 05/11) |
| **Người sở hữu mã** | Bảo, module `checkout` (điều phối `orders`, `payments`, `inventory`, `cart`) |
| **Dòng việc** | **PH-11** làm UC-07.1, UC-07.3, UC-07.4, UC-12.1 (phần nghiệp vụ; phần điều hướng thuộc Issue #61 của Tài), UC-12.2. UC-07.2 (mã giảm giá) thuộc PH-10 của Duy |
| **Tác nhân** | Khách hàng (đã đăng nhập), Quản trị viên (`ADMIN`) |
| **Dữ liệu** | `orders`, `order_items`, `order_status_history`, `reservations`, `stock_movements`, `payments` qua public service từng module ([README](README.md) mục Ranh giới ghi dữ liệu) |

Cách đọc: mỗi AC mang loại `thuận`, `âm` hoặc `biên` ([LOG#adr-047](../../LOG.md#adr-047)). Bài nào kiểm AC nào **không ghi tay ở đây**: chạy `npm run evidence:trace -- --uc UC-07,UC-12` để sinh ma trận từ tên bài. Thanh toán trực tuyến và hoàn tiền ở [payments/use-cases.md](../payments/use-cases.md).

---

## UC-07.1 · Tạo đơn đặt hàng

### Câu chuyện người dùng
Là một **khách hàng**, tôi muốn **xác nhận các món đã chọn trong giỏ với địa chỉ và cách trả tiền**, để **shop giữ hàng và giao cho tôi**.

### Điều kiện trước
- Đã đăng nhập; giỏ có ít nhất một món được chọn và còn tồn khả dụng.

### Điều kiện sau
- Thành công: một đơn mới với snapshot giá, hàng được giữ (trả trước 15 phút, COD 3 ngày), một payment intent. Đơn trả trước `PENDING_PAYMENT`, đơn COD `PENDING_CONFIRMATION`.
- Thất bại: không còn đơn, hold hay payment dở dang.

### Luồng chính
| Bước | Khách hàng | Hệ thống |
|---|---|---|
| 1 | Bấm "Tiến hành đặt hàng" ở giỏ | Mở `/thanh-toan`, gọi preview: món đã chọn, giá hiện tại, tồn khả dụng, phí ship, các phương thức dùng được |
| 2 | Chọn địa chỉ (chưa có thì thêm tại chỗ) và phương thức COD, VNPAY hoặc MoMo | Preview lại theo địa chỉ; phương thức bị tắt vẫn hiện kèm lý do. Đổi địa chỉ hay cổng thì xoá lỗi của lần đặt trước; cổng đang chọn không còn dùng được thì chọn lại cổng dùng được |
| 3 | Bấm xác nhận | Đọc lại quote; khớp thì trong một transaction tạo đơn, giữ hàng, tạo payment |
| 4 | | COD: mở trang đơn "Chờ xử lý". Trả trước: sang UC-08.1 ở [payments/use-cases.md](../payments/use-cases.md) |

### Luồng phụ và ngoại lệ
| Mã | Tình huống | Hệ thống xử lý |
|---|---|---|
| E1 | Chưa đăng nhập | 401; web chuyển trang đăng nhập |
| E2 | Không có món nào được chọn đủ tồn | 422 `SELECTION_REQUIRED` "Chọn sản phẩm đủ tồn kho trong giỏ trước khi thanh toán." ([checkout.service.ts:366](../../../apps/api/src/modules/checkout/checkout.service.ts#L366)); web dẫn về giỏ. Mã riêng có từ bản sửa Issue #66; trước đó là `UNPROCESSABLE_ENTITY` |
| E3 | Địa chỉ thuộc xã chưa có biểu phí | 422 `UNPROCESSABLE_ENTITY` "Địa chỉ này chưa có biểu phí giao hàng." ([shipping.service.ts:24](../../../apps/api/src/modules/shipping/shipping.service.ts#L24)) |
| E4 | Giá, giỏ hoặc địa chỉ đổi sau preview | 409 `QUOTE_CHANGED` |
| E5 | Còn một đơn trả trước đang chờ với giỏ khác | 409 `PENDING_ORDER_EXISTS` kèm mã đơn |
| E6 | COD bị tắt theo BR4 | 409 `COD_UNAVAILABLE` kèm lý do |
| E7 | Quá giới hạn tần suất | 429 kèm `Retry-After` |
| E8 | Mã idempotency đã dùng cho nội dung khác | 409 `IDEMPOTENCY_PAYLOAD_MISMATCH` "Mã yêu cầu đã sử dụng cho nội dung khác."; web bỏ mã cũ, gửi lại một lần bằng mã mới ([ADR-232](LOG.md#adr-232)) |
| E9 | Món đã chọn không còn đủ tồn, thường do khách khác giữ trước (BR7) | 409 `OUT_OF_STOCK` nêu tên món, "vừa hết hàng" hoặc "chỉ còn N"; chỉ nói "khách khác vừa đặt giữ trước" khi thua dưới khoá tồn; web dẫn về giỏ và tải lại giỏ |
| E10 | GHN từ chối người nhận của địa chỉ đã chọn (BR8) | 422 `ADDRESS_PHONE_REJECTED`, `ADDRESS_AREA_REJECTED` hoặc `ADDRESS_DETAIL_REJECTED` kèm câu cho khách, kể cả khi còn đơn chờ; web ẩn đơn dự kiến nên nút đặt bị khoá, hiện nút "Sửa địa chỉ" mở form ngay tại trang |

### Quy tắc nghiệp vụ
| Mã | Quy tắc |
|---|---|
| BR1 | Giá và phí ship tính ở máy chủ; giá gửi từ client bị bỏ qua |
| BR2 | Phí ship 30.000đ, miễn khi tiền hàng sau giảm giá từ 500.000đ. Giảm giá bằng 0 tới khi có PH-10 |
| BR3 | Mỗi khách tối đa một đơn trả trước đang chờ thanh toán ([checkout.service.ts:511](../../../apps/api/src/modules/checkout/checkout.service.ts#L511)) |
| BR4 | COD tắt khi tổng vượt `COD_MAX_AMOUNT` (2.000.000đ), tài khoản **hoặc SĐT người nhận** có từ `COD_MAX_FAILED_DELIVERIES` (2) lần giao thất bại, hoặc đã có `COD_MAX_PENDING_ORDERS` (3) đơn COD chờ xác nhận ([ADR-040](../../LOG.md#adr-040); đếm theo SĐT: [ADR-236](../../LOG.md#adr-236), đề xuất) |
| BR5 | Cùng mã idempotency và cùng nội dung trả cùng đơn, kể cả đơn đã hủy; gửi lại đúng giỏ của đơn đang chờ với mã mới cũng trả đơn đó. Web giữ mã riêng cho từng cổng; mã trả về đơn đã hủy thì web đổi mã và gửi lại một lần; đơn đã thanh toán thì dẫn tới đơn đó ([ADR-232](LOG.md#adr-232)) |
| BR6 | Tối đa 10 lần tạo đơn mỗi phút mỗi tài khoản; kho đếm (Redis) lỗi thì cho qua |
| BR7 | Ai tạo đơn trước giữ hàng trước; preview không giữ. Hàng giữ theo hạn của đơn (trả trước 15 phút, COD 3 ngày); hết hạn thì nhả cho người sau. Tiền về sau khi hold đã nhả thì đơn vào `PAYMENT_REVIEW`, không bán vượt ([ADR-120](LOG.md#adr-120)) |
| BR8 | GHN bật và đã đồng bộ xã: preview và tạo đơn hỏi GHN Preview về người nhận song song với tính phí, ngoài transaction ([checkout.service.ts:453](../../../apps/api/src/modules/checkout/checkout.service.ts#L453)). Chỉ chặn khi GHN nói rõ ô sai; GHN tắt, hết giờ, lỗi cấu hình shop hay lỗi không rõ ô thì không chặn, phí vẫn lấy từ API tính phí hoặc bảng giá ([ADR-239](../../LOG.md#adr-239)) |

### Đường dẫn API
`POST /api/checkout/preview`, `POST /api/checkout/orders`; khách không tài khoản dùng `POST /api/checkout/guest/preview`, `POST /api/checkout/guest/orders` ([luồng](guest-checkout.md)). Hình dạng ở Swagger `/api/docs`.

### Tiêu chí chấp nhận
- **AC1** (thuận) Preview không giữ hàng; ship 30.000đ, giảm giá 0, miễn ship khi tiền hàng từ 500.000đ
- **AC2** (âm) Chưa đăng nhập trả 401; địa chỉ của người khác hoặc ID sai định dạng bị từ chối; giá gửi từ client không được dùng
- **AC3** (âm) Quote đổi giữa preview và xác nhận trả 409 `QUOTE_CHANGED`, không để lại đơn, hold, payment; web tải quote mới và chờ khách xác nhận lại
- **AC4** (biên) 8 request đồng thời cùng mã idempotency tạo đúng 1 đơn, 1 hold, 1 payment
- **AC5** (biên) Nhiều khách tranh đơn vị cuối của một SKU: chỉ đúng số tồn được giữ, không bán vượt (T-M1)
- **AC6** (âm) Còn đơn trả trước đang chờ: giỏ khác trả 409 `PENDING_ORDER_EXISTS`, preview chỉ sang đơn đó; hủy đơn đó rồi đặt được
- **AC7** (thuận) Đơn COD ở `PENDING_CONFIRMATION`, không có link cổng, giữ hàng dài hạn; gửi lại cùng giỏ trả cùng đơn
- **AC8** (thuận) COD luôn có trong preview, dùng được cả khi chưa cấu hình cổng trực tuyến
- **AC9** (biên) Đơn COD chờ xác nhận không chặn đơn mới; tới `COD_MAX_PENDING_ORDERS` (3) đơn chờ thì COD tắt
- **AC10** (âm) Khách đủ 2 lần giao thất bại: COD tắt kèm lý do, cố tạo đơn COD trả 409
- **AC11** (biên) Đơn vượt trần COD (mặc định 2.000.000đ) chỉ nhận trả trước
- **AC12** (biên) Lần tạo đơn thứ 11 trong một phút trả 429 kèm `Retry-After`, không tạo gì; kho đếm lỗi thì không chặn mua
- **AC13** (âm) Địa chỉ chưa có biểu phí: API trả 422, trang thanh toán hiện đúng lý do đó, không báo "chưa chọn sản phẩm"
- **AC14** (thuận) Chưa có địa chỉ thì mở sẵn form thêm tại chỗ, không gọi preview; lưu xong tự chọn địa chỉ mới
- **AC15** (âm) Giỏ chưa chọn món thì trang thanh toán dẫn về giỏ thay vì báo lỗi
- **AC16** (thuận) Qua trình duyệt: khách thêm hàng, chọn COD, xác nhận và tới trang đơn "Chờ xử lý"
- **AC17** (biên) Khách đến sau trong cuộc tranh món cuối nhận 409 `OUT_OF_STOCK` nêu tên món (cùng lúc, sau khi người kia đã giữ, hoặc còn thiếu số lượng); giỏ đã tự bỏ chọn món hết (khách mở giỏ ở tab khác) vẫn nêu tên món nhờ web gửi kèm các dòng đã xác nhận; chỉ khi đơn chờ của chính khách giữ đúng món thiếu mới báo `PENDING_ORDER_EXISTS`; hold hết hạn thì người sau mua được
- **UC-07.1/AC18** Qua trình duyệt, khách đổi tổ hợp và phân loại trong giỏ, rồi đặt COD đúng các dòng còn được chọn.
- **AC19** (âm) Tài khoản khác giao tới SĐT đã đủ 2 lần giao COD thất bại: COD tắt, lý do nêu "Số điện thoại nhận hàng này"; SĐT khác vẫn dùng COD
- **AC20** (biên) Đã có 3 đơn COD chờ xác nhận giao tới một SĐT: tài khoản khác dùng SĐT đó cũng tắt COD
- **UC-07.1/AC21** (âm) Địa chỉ lưu trước khi có kiểm GHN mà GHN báo không có tuyến: preview và tạo đơn cùng trả 422 `ADDRESS_AREA_REJECTED`, không tạo đơn; GHN không trả lời thì preview vẫn báo giá theo phí GHN như cũ.
- **UC-07.1/AC23** (thuận) Khách không tài khoản đặt COD bằng email và địa chỉ nhập tại trang: đơn không gắn tài khoản, DB chỉ giữ bản băm của mã truy cập, email xác nhận dẫn tới tra cứu đơn. Ô đồng ý xử lý dữ liệu không tick sẵn và bắt buộc (thiếu thì 400); ô nhận khuyến mãi riêng, không tick sẵn; mã giảm giá chỉ cho thành viên (`DISCOUNT_INVALID`), web gỡ mã và mời đăng nhập ([ADR-236](../../LOG.md#adr-236)). Chưa có giỏ mà mở thẳng trang thì báo chưa chọn sản phẩm; trình duyệt chặn bộ nhớ thì trang vẫn vẽ được
- **UC-07.1/AC24** (biên) Khách gửi lại cùng khoá idempotency: trả lại đúng đơn kèm một mã truy cập mới. Trang khách mất phản hồi khi đặt thì hiện nút gửi lại bằng khoá cũ; còn đơn chờ khác thì nêu mã đơn và dẫn tới đơn hoặc tra cứu
- **UC-07.1/AC25** (âm) Khách không tài khoản giao tới SĐT đã có đủ đơn COD chờ: COD tắt, như thành viên
- **UC-07.1/AC26** (thuận) Đơn đặt bằng tài khoản dùng ngưỡng freeship thành viên (mặc định 350.000đ), đơn khách dùng ngưỡng chung (500.000đ); ngưỡng thành viên không bao giờ cao hơn ngưỡng chung ([quyền lợi thành viên](member-benefits.md))
- **UC-07.1/AC27** (biên) Bốn tài khoản (hay khách không tài khoản) cùng đặt COD tới một SĐT đồng thời: đúng 3 đơn được tạo, đơn thứ tư 409 `COD_UNAVAILABLE` (khoá theo SĐT, [lock-order](../../shared/lock-order.md))
- **UC-07.1/AC28** (âm) SĐT rỗng hay sai dạng không khớp các đơn đã ẩn danh (`phone` rỗng), chỉ đếm theo tài khoản; SĐT dạng `+84` hay có dấu cách khớp SĐT lưu dạng `0xxxxxxxxx`
- **UC-07.1/AC22** (âm) Trang thanh toán nhận mã từ chối địa chỉ: không còn nút đặt, không lặp khối lỗi chung; khách sửa địa chỉ tại chỗ, lỗi hiện sẵn dưới đúng ô của form sửa, form thêm và form sửa không mở cùng lúc; lưu xong đơn dự kiến tính lại và nút đặt mở. Trang khách không tài khoản cũng vậy: form mở lại còn nguyên dữ liệu vừa nhập

---

## UC-07.3 · Theo dõi trạng thái đơn hàng

Là một **khách hàng**, tôi muốn **xem các đơn của mình và trạng thái hiện tại**, để **biết đơn đang ở đâu và còn phải làm gì**. Đường dẫn: `GET /api/orders`, `GET /api/orders/:id`, `GET /api/orders/by-payment/:reference`; web `/tai-khoan/don-hang`, `/don-hang/:id`.

| Mã | Quy tắc |
|---|---|
| BR1 | Chỉ đọc đơn của chính tài khoản; đơn người khác trả như không tồn tại. Đơn khách đọc bằng mã truy cập ở header `x-order-token`; sai, hết hạn hay đơn đã gắn tài khoản đều trả cùng 404 |
| BR2 | Trang đơn chỉ hiện thao tác hợp lệ với trạng thái; đối soát thanh toán do hệ thống tự làm, không có nút kiểm tra tay; lỗi đối soát ngầm chỉ hiện khi đơn còn chờ thanh toán |
| BR3 | Dòng đơn luôn hiện tên, ảnh, phân loại trong bản chụp lúc mua; chỉ gắn link tới trang sản phẩm khi `productAvailable` là `true` (đề xuất; hệ quả của [ADR-121](../products/LOG.md#adr-121), mục thay đổi 22/11 ngay sau) |

### Tiêu chí chấp nhận
- **AC1** (thuận) Danh sách đơn: mỗi thẻ có mã, nhãn trạng thái ngắn, tổng tiền; danh sách rỗng mời mua sắm
- **AC2** (âm) Đọc đơn của tài khoản khác bị từ chối như không tồn tại
- **AC3** (thuận) Đơn chờ thanh toán chỉ có nút tiếp tục hoặc thử lại và hủy; không trạng thái nào có nút kiểm tra thanh toán tay
- **AC4** (biên) Đồng hồ đếm theo hạn link cổng, kết thúc sớm hơn hạn giữ hàng
- **AC5** (âm) Tiền đến muộn (`PAYMENT_REVIEW`): trang hiện hướng xử lý, không cho thanh toán lại
- **AC6** (thuận) Đơn COD sau khi shop ghi đã giao: khách tải lại thấy "Đã giao hàng"
- **AC7** (thuận) Trang đơn luôn hiện tiến trình trạng thái kèm thời điểm, lấy từ lịch sử trạng thái; mốc chưa tới hiện mờ, không giờ; hủy, hoàn tiền, đối soát là mốc kết thúc, không dự báo bước giao ([ADR-122](LOG.md#adr-122))
- **AC8** (âm) API đơn của khách không trả mã trạng thái của hãng vận chuyển hay ghi chú nội bộ của vận đơn; khối vận chuyển chỉ hiện trạng thái vận chuyển và ghi chú máy chủ suy ra từ mã hãng ([ADR-122](LOG.md#adr-122))
- **AC9** (âm) Sản phẩm đã ngừng bán: danh sách đơn, chi tiết đơn và kết quả hủy đều trả `productAvailable: false`; trang đơn hiện tên trong bản chụp kèm "Đã ngừng bán", không gắn link tới trang 404 (đề xuất 22/11)
- **AC10** (thuận) Danh sách đơn phân trang, mới nhất trước: web 10 đơn một trang, đổi trang bằng `?trang=`; tổng và các trang chỉ tính đơn của chính khách; đơn trùng thời điểm tạo không lặp, không mất khi lật trang; `page` hay `pageSize` sai trả 400 (đề xuất 29/11, [ADR-198](LOG.md#adr-198))
- **AC11** (thuận) Đơn COD không hiện câu "Trạng thái đơn được cập nhật tự động từ cổng thanh toán."; đơn thanh toán qua cổng vẫn hiện (đề xuất 29/11)
- **AC12** (âm) Mã truy cập của đơn A không mở được đơn B; sai mã, thiếu mã, mã sai dạng đều 404. Web không có mã trong thẻ thì mời tra cứu, không gọi API
- **AC13** (thuận) Tra cứu: mã đơn + email → OTP qua email → mã truy cập 60 phút, hết hạn thì 404; câu trả lời bước xin mã giống nhau dù đơn có hay không; sai 5 lần thì khoá mã; sai mã, hết hạn, hết lượt và cặp không có thật trả cùng một lỗi. Đang đăng nhập vẫn mở được đơn vừa tra cứu
- **AC14** (thuận) Đơn khách cùng email vào lịch sử của tài khoản khi mở "Đơn hàng của tôi", chỉ khi email đã xác minh (chưa thì 403 `EMAIL_NOT_VERIFIED`); sau đó mã truy cập cũ không mở đơn nữa. Đơn khách không có đánh giá, đổi trả; trang mời lưu đơn vào tài khoản
- **AC15** (thuận) Trang cảm ơn của đơn khách mời lưu đơn vào tài khoản: tiêu đề nêu đúng số tiền phí giao đơn này đã được miễn nếu là thành viên, không thì nêu mã chào mừng; email điền sẵn, một ô mật khẩu; "Để sau" ẩn khối ([quyền lợi thành viên](member-benefits.md))
- **AC16** (thuận) Đơn khách không tài khoản đã giao: trang đơn chỉ rõ cách trả hàng (đăng ký hoặc đăng nhập bằng email đặt đơn, mở đơn trong "Đơn hàng của tôi"), còn nguyên sau khi bấm "Để sau" ở khối lưu đơn

---

## UC-07.4 · Hủy đơn hàng trước giao

Là một **khách hàng**, tôi muốn **hủy đơn khi shop chưa xử lý**, để **lấy lại tiền hoặc đặt lại giỏ khác**. Đường dẫn: `POST /api/orders/:id/cancel`. Luật hủy đơn đã trả: [ADR-038](../../LOG.md#adr-038).

| Mã | Quy tắc |
|---|---|
| BR1 | Hủy được khi đơn `PENDING_PAYMENT`, `PENDING_CONFIRMATION`, hoặc `CONFIRMED` mà shop chưa bấm "Bắt đầu xử lý" |
| BR2 | Hủy trả hàng về kho đúng một lần và chọn lại các món trong giỏ |
| BR3 | Đơn đã trả: hoàn toàn bộ tự động; cổng không xác nhận thì đơn vẫn hủy, lệnh hoàn chờ quản trị viên chốt |

### Tiêu chí chấp nhận
- **AC1** (thuận) Hủy đơn chờ thanh toán nhả hold; tiền về sau khi hủy vào `PAYMENT_REVIEW`, không bán
- **AC2** (biên) Hủy đơn đang giữ đơn vị cuối: món được chọn lại trong giỏ và đặt lại được ngay
- **AC3** (thuận) Hủy đơn COD chưa xác nhận: hàng về kho, đặt lại được
- **AC4** (thuận) Đơn trả trước đã thanh toán, shop chưa xử lý: hủy làm hàng về kho một lần, hoàn toàn bộ, đơn `CANCELLED` rồi `REFUNDED`; web hiện số đã hoàn
- **AC5** (âm) Cổng không xác nhận hoàn: đơn vẫn hủy, lệnh hoàn chờ quản trị viên, bấm lại không hoàn lần hai; web báo đang xử lý, không mời đặt lại
- **AC6** (âm) Shop đã bắt đầu xử lý hoặc đã xác nhận COD: khách hủy bị 409, trang không còn nút hủy
- **AC7** (thuận) Hủy phải qua hộp xác nhận; nút đóng hộp ghi "Giữ đơn" để không trùng chữ "Hủy" với nút xác nhận, bấm thì không gửi request (sửa 29/11 theo smoke)
- **AC8** (biên) Hủy trùng lúc tiền về hoặc worker hết hạn: một kết cục, kho đúng; tiền về trước thì hủy đi nhánh hủy-và-hoàn, không 409
- **AC9** (thuận) Khách không tài khoản tự hủy đơn COD bằng mã truy cập (`POST /api/guest-orders/:id/cancel`): lịch sử ghi người hủy trống, hàng về kho. Đơn đã trả qua cổng hoàn tự động: hủy xong ghi sổ hoàn được, người thực hiện để trống
- **AC10** (thuận) Đơn chờ thanh toán có nút "Đổi cách thanh toán": hỏi lại, hủy đơn chưa trả rồi về trang thanh toán; thành viên giữ mã giảm giá đã dùng cho đơn cũ (máy chủ kiểm lại mã); khách không tài khoản được điền sẵn email và địa chỉ cũ, ô đồng ý dữ liệu không tick sẵn. Tiền về đúng lúc hủy (`PAYMENT_REVIEW`) thì ở lại trang đơn, không mời đặt lại ([ADR-248](LOG.md#adr-248))
- **AC11** (biên) Shop xử lý đơn trong lúc khách đang mở trang: đơn COD chờ xử lý tự làm mới mỗi 15 giây; bấm hủy nhận 409 thì trang giữ câu lý do và chuyển ngay sang trạng thái mới, không còn nút hủy

---

## UC-12.1 · Tiếp nhận và xác nhận đơn — phần nghiệp vụ

Phần điều hướng danh sách (AC1–AC6) do Tài đặc tả ở [orders/use-cases.md](../orders/use-cases.md); phần này đánh số tiếp từ AC7 để mã không trùng.

Là một **quản trị viên**, tôi muốn **xem đơn cần xử lý và xác nhận đơn COD**, để **chốt hàng trước khi giao**. Đường dẫn: `GET /api/admin/orders`, `GET /api/admin/orders/:id`, `POST /api/admin/orders/:id/confirm-cod`, `POST /api/admin/orders/:id/start-processing`; web `/admin/orders`.

| Mã | Quy tắc |
|---|---|
| BR1 | Chỉ vai trò `ADMIN`; web nhận 403 thì ẩn dữ liệu khách và dọn cache quản trị |
| BR2 | Bước chuyển trạng thái kiểm theo trạng thái nguồn, ghi lịch sử kèm người thao tác ([orders.service.ts](../../../apps/api/src/modules/orders/orders.service.ts)) |
| BR3 | Xác nhận COD chốt kho, trừ giỏ và tắt tự hủy; sau đó khách không tự hủy |
| BR4 | Thao tác không tự gửi lại; kết quả chưa rõ thì đọc lại đơn trước khi cho thao tác tiếp ([ADR-039](../../LOG.md#adr-039)) |

### Tiêu chí chấp nhận
- **AC7** (thuận) Danh sách mọi khách, lọc nhiều trạng thái, tìm theo mã đơn; web mặc định tab "Cần xử lý"
- **AC8** (âm) Khách thường gọi API quản trị đơn nhận 403; web nhận 403 thì ẩn dữ liệu khách
- **AC9** (thuận) Xác nhận COD: đơn `PROCESSING`, kho chốt, giỏ trừ đúng lượng, hết tự hủy
- **AC10** (âm) Bước chuyển không hợp lệ trả 409 và không ghi lịch sử; web giữ câu nghiệp vụ của máy chủ và tải lại đơn
- **AC11** (biên) Bấm xác nhận liên tiếp chỉ gửi một POST; POST quá hạn không tự gửi lại, chặn thao tác tới khi đọc lại đơn thành công

---

## UC-12.2 · Đóng gói và giao vận chuyển

Là một **quản trị viên**, tôi muốn **ghi kết quả giao đơn COD**, để **đơn, kho và tiền khớp với thực tế**. Đường dẫn: `POST /api/admin/orders/:id/delivered`, `POST /api/admin/orders/:id/delivery-failed`.

### Tiêu chí chấp nhận
- **AC1** (thuận) Ghi đã giao: đơn `DELIVERED`, payment COD `SUCCEEDED`
- **AC2** (biên) Ghi đã giao lần hai trả 409, không đổi dữ liệu
- **AC3** (âm) Giao thất bại bắt buộc lý do; hàng về kho đúng một lần, payment `FAILED`, đơn `CANCELLED`, tính vào BR4 của UC-07.1

---

## Câu hỏi còn treo

| Câu hỏi | Đề xuất | Ai chốt |
|---|---|---|
| Danh mục chung `use-case-index.md` lấy bộ số của PR #26 hay bộ khác? | Giữ bộ số PR #26; tệp này chỉ dùng các mã đó | Duy |
| UC-12.2 có cần vận đơn thật (UC-09) không? | Chưa; COD ghi kết quả tay, vận chuyển là việc sau | Duy và Bảo |
