---
title: Quy ước API chung
updated: 2026-12-18
status: đang dùng
owner: Bảo
---
# Quy ước giao diện lập trình

**Chức năng:** Những gì đúng cho mọi đường dẫn API của mọi phân hệ: đặt tên, phân trang, khuôn lỗi, kiểu dữ liệu, và mỗi thứ về API được ghi ở đâu.

Mọi phân hệ theo đúng các quy ước dưới đây, để giao diện web chỉ phải học một lần. Đặc tả đầy đủ và luôn đúng nằm ở `/api/docs`, sinh tự động từ chú thích trong mã.

## Ba nơi ghi về API, không chồng nhau

| Câu hỏi | Nơi trả lời | Ai sửa |
|---|---|---|
| Đường dẫn **đã cài đặt** nhận gì, trả gì | Swagger `/api/docs`, sinh từ `@ApiOperation`, `@ApiOkResponse` và DTO | Tự sinh khi sửa mã |
| Phân hệ khác được gọi **hàm nào** của phân hệ mình | `README.md` trong thư mục module, ví dụ [products/README.md](../../apps/api/src/modules/products/README.md) | Chủ module, cùng pull request đổi chữ ký |
| Đường dẫn **mới đề xuất**, chưa có mã | Mục API trong `docs/features/<x>/README.md` | Chủ feature; cài xong thì xoá khỏi README vì Swagger đã có |

Chép hình dạng một đường dẫn đã cài đặt sang tài liệu là tạo bản sao sẽ lệch.

## Đường dẫn

| Việc | Cách viết |
|---|---|
| Liệt kê | `GET /api/<phân-hệ>` |
| Một bản ghi | `GET /api/<phân-hệ>/:định-danh` |
| Tạo | `POST /api/<phân-hệ>` |
| Sửa một phần | `PATCH /api/<phân-hệ>/:id` |
| Xoá | `DELETE /api/<phân-hệ>/:id` |

Tên phân hệ viết số nhiều, chữ thường, nối bằng gạch ngang. Mọi đường dẫn bắt đầu bằng `/api`.

Việc không phải thao tác dữ liệu thuần thì đặt tên theo động từ nghiệp vụ, không cố nhét vào bốn động từ trên: `POST /api/orders/:id/cancel` chứ không phải `PATCH /api/orders/:id` với một trường trạng thái.

## Phân trang

DTO liệt kê `extends PageQuery` (`common/pagination/page.query.ts`), nhận `page` từ 1 và `pageSize` tối đa 60.

Trả về luôn đúng hình dạng này, dựng bằng `toPage()`:

```json
{ "items": [], "total": 0, "page": 1, "pageSize": 12, "totalPages": 1 }
```

`totalPages` tối thiểu là 1, kể cả khi không có dữ liệu.

## Khuôn lỗi

Mọi lỗi đi qua `AllExceptionsFilter` và ra đúng một hình dạng, nên giao diện chỉ phải xử lý một chỗ:

```json
{
  "statusCode": 400,
  "code": "BAD_REQUEST",
  "message": ["page nho nhat la 1"],
  "path": "/api/products",
  "timestamp": "2026-09-19T12:00:00.000Z"
}
```

`message` là chuỗi hoặc mảng chuỗi. Lỗi kiểm tra dữ liệu vào luôn trả mảng.

`detail` chỉ có khi service chủ động đưa chi tiết kỹ thuật cho người vận hành, ví dụ nguyên văn lỗi GHN cho admin ([all-exceptions.filter.ts:125](../../apps/api/src/common/filters/all-exceptions.filter.ts#L125), [ADR-239](https://github.com/F-R-E-Y-A/fashion-shop/pull/250)). Câu chính vẫn ở `message`; lỗi nội bộ không phải `HttpException` không bao giờ có `detail`.

`path` chỉ là đường dẫn, bỏ phần `?query`, vì query có thể chứa token webhook hay chữ ký thanh toán ([all-exceptions.filter.ts:49](../../apps/api/src/common/filters/all-exceptions.filter.ts#L49), BUG-006). Dòng log của bộ lọc cũng chỉ ghi đường dẫn.

| Mã | Dùng khi |
|---|---|
| 400 | Dữ liệu vào sai, thiếu, hoặc có trường lạ |
| 401 | Chưa đăng nhập |
| 403 | Đã đăng nhập nhưng không đủ quyền |
| 404 | Không tìm thấy |
| 409 | Xung đột trạng thái, ví dụ hết hàng, đơn đã huỷ. Deadlock hay serialization mà service không tự retry ra `code: CONCURRENT_UPDATE`, khách thử lại được ([LOG#adr-124](../LOG.md#adr-124)) |
| 413 | Thân yêu cầu quá giới hạn: 100 KB, riêng nhập CSV sản phẩm 1,5 MB (`code: PAYLOAD_TOO_LARGE`) |
| 415 | Bảng mã hoặc kiểu nén của thân yêu cầu không hỗ trợ (`code: UNSUPPORTED_MEDIA_TYPE`) |
| 422 | Đúng hình dạng nhưng phạm luật nghiệp vụ |
| 429 | Gửi quá nhiều yêu cầu: `code` là `RATE_LIMITED`, một câu chung cho mọi giới hạn, số giây chờ nằm ở header `Retry-After` (không ở thân) |

Đừng trả 200 kèm một trường báo lỗi bên trong. Lỗi là mã lỗi.

### Giới hạn tần suất

Mọi đường dẫn đi qua một giới hạn chung theo phút, người đã đăng nhập đếm theo tài khoản, khách đếm theo IP ([LOG#adr-128](../LOG.md#adr-128)). Ngưỡng nằm ở các biến `GLOBAL_RATE_LIMIT_*` trong `apps/api/src/infra/config/env.ts`. Các giới hạn riêng chặt hơn của đăng nhập, đặt hàng, gợi ý tìm kiếm và tải ảnh vẫn giữ nguyên.

- **Ném 429** bằng `RateLimitedException` (`apps/api/src/common/rate-limit/`), đừng tự dựng `HttpException`.
- **Đường dẫn không được nhận 429** thì gắn `@SkipGlobalRateLimit()`: webhook và IPN của bên thứ ba, `healthz`, luồng SSE, làm mới phiên.

## Kiểu dữ liệu

| Loại | Trả về dạng | Vì sao |
|---|---|---|
| Tiền | Chuỗi, ví dụ `"199000"` | `Decimal` chuyển thẳng sang JSON ra đối tượng lạ; số thực làm tròn sai |
| Thời điểm | Chuỗi ISO 8601 có múi giờ | Một cách đọc duy nhất ở mọi máy |
| Định danh | Chuỗi UUID | |
| Không có giá trị | `null` | Đừng bỏ hẳn trường đi, giao diện sẽ phải đoán |

## Ba luật khi thêm đường dẫn

**1. Tham số vào phải khai trong DTO.** `ValidationPipe` loại bỏ mọi trường không khai và trả 400 nếu ai gửi trường lạ. Không đọc thẳng `req.query`.

**2. Trả về DTO riêng, không trả thẳng đối tượng của Prisma.** Trả thẳng là lộ cột nội bộ và vỡ ngay khi đổi bảng.

**3. Mỗi đường dẫn có `@ApiOperation` và `@ApiOkResponse`.** Đặc tả tại `/api/docs` là thứ hai người kia đọc để gọi API của bạn; thiếu chú thích thì họ phải mở mã của bạn ra đọc.
