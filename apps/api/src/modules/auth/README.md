---
title: Phân hệ auth — hợp đồng nội bộ
updated: 2026-12-21
status: đang dùng
owner: Tài
---
# Phân hệ `auth`

**Chức năng:** Công bố hợp đồng xác thực, phân quyền và vòng đời phiên để các phân hệ khác tích hợp đúng ranh giới.

**Chủ sở hữu:** Tài · **Dòng việc:** PH-03 (Issue #8) · **Bảng:** `users`, `roles`, `user_roles`, `refresh_tokens`.

## Trạng thái

Phase 4 thêm `POST /api/auth/refresh` và `POST /api/auth/logout`. Refresh token chỉ đi qua cookie
HttpOnly, được rotate sau mỗi lần refresh; logout thu hồi cả family của refresh token được gửi (kể cả
token vừa bị xoay, xếp hàng với refresh bằng khoá dòng `users`) và xóa cookie
([ADR-026](../../../../../docs/features/auth/LOG.md#adr-026)).
Access token không cần thiết cho cả hai endpoint.

Admin.1 thêm phân quyền theo vai (`RequireRoles`, `RolesGuard`, `RoleCode`). Lý do ở
[ADR-021](../../../../../docs/features/auth/LOG.md#adr-021).

## Hợp đồng nội bộ hiện có

| Public export | Ý nghĩa |
|---|---|
| `AuthGuard` | Yêu cầu Bearer access token hợp lệ và chỉ cho user `ACTIVE` đi tiếp. |
| `CurrentUser` | Decorator đọc principal an toàn do guard đã gắn vào request. |
| `CurrentUserType` | `{ id, email, roles }`, không chứa credential hoặc session data. |
| `RequireRoles(...roles)` | Gắn `AuthGuard` rồi `RolesGuard`. Chưa đăng nhập `401`, thiếu vai `403 FORBIDDEN`. Một vai khớp là đủ. Gắn ở class hoặc method, không cả hai. |
| `RoleCode`, `ROLE_CODES` | Mã vai `CUSTOMER`, `ADMIN`. Dùng hằng này, không gõ chuỗi vai tay. |
| `RolesGuard` | Chỉ để `RequireRoles` dùng; gắn riêng mà thiếu metadata thì luôn từ chối. |
| `AuthEventsService`, `EmailVerifiedListener`, `EmailVerifiedUser` | `onEmailVerified(listener)` để phân hệ khác nghe tài khoản vừa xác minh email (OTP, hoặc tạo mới qua Google/Zalo có email đã xác minh). Phát sau commit, listener lỗi chỉ ghi log. Notifications dùng để gửi email chào mừng mà auth không import notifications ([ADR-243](../../../../../docs/features/promotions/LOG.md#adr-243)). |
| `OtpService`, `OtpVerifyOutcome` | Phát và kiểm OTP theo `OtpPurpose`, cùng chính sách 6 số, 10 phút, 5 lần thử, 60 giây mới gửi lại. Checkout dùng mục đích `ORDER_LOOKUP` cho tra cứu đơn khách; gửi thư do caller lo ([guest-orders.service.ts:88](../checkout/guest-orders.service.ts#L88)). |

Ví dụ từ `apps/api/src/modules/cart`, module khác chỉ cần import qua public barrel:

```ts
import { AuthGuard, CurrentUser, type CurrentUserType } from '../auth/index.js';
```

Chặn một controller chỉ cho quản trị viên:

```ts
import { RequireRoles, RoleCode } from '../auth/index.js';

@Controller('admin/<phan-he>')
@RequireRoles(RoleCode.ADMIN)
export class AdminXxxController {}
```

Module dùng `RequireRoles` phải `imports: [AuthModule]`. Không import `AuthService`, `TokenService` hay
Prisma để lấy user hiện tại hay kiểm vai.
