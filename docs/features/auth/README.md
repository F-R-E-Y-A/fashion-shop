---
title: Tài khoản và xác thực — bản đồ
updated: 2026-12-31
status: đang làm
owner: Tài
---
# Tài khoản và xác thực

**Chức năng:** Cửa vào của feature tài khoản: đặc tả ở đâu, dòng việc nào đang làm, hợp đồng công bố cho người khác, trạng thái hôm nay.

| | |
|---|---|
| **Người sở hữu** | Tài · `apps/api/src/modules/auth` · `apps/web/src/features/account` · bảng trong `prisma/schema/identity.prisma` |
| **Dòng việc** | PH-03 (Issue #8), sprint S2. Đã gộp vào `develop`: nền tảng auth #14, PH3.1 #18, PH3.2 #19, PH3.3 #20, PH3.4 #21. Đợt 2, S3: phân quyền và quản trị người dùng đã gộp qua [PR #24](https://github.com/F-R-E-Y-A/fashion-shop/pull/24) (`aee345e`) |
| **Use case** | Đặc tả của Duy đã gộp qua pull request #9 tại [uc-ph01-tai-khoan-xac-thuc.md](../../shared/uc-ph01-tai-khoan-xac-thuc.md), còn theo mã cũ `PH-01.m` (đăng ký, đăng nhập, đặt lại mật khẩu, đăng xuất, hồ sơ, địa chỉ, vóc dáng) và chưa chuyển sang `UC-NN.m` hay về `docs/features/auth/use-cases.md`. Xác thực email OTP và đổi mật khẩu (PH3.1, PH3.3) chưa có use case riêng. Làm mới phiên và đăng xuất: UC-01.4 (mã đề xuất theo PR #26) ở [use-cases.md](use-cases.md) |

## Hợp đồng công bố

[Issue #57](https://github.com/F-R-E-Y-A/fashion-shop/issues/57) đang triển khai trên nhánh sửa riêng,
chưa merge: gốc cache theo phiên ở core và guard 403 dùng chung Users/Orders qua public index Account.
Cơ chế, phạm vi và kiểm thử ở [session-lifecycle.md](session-lifecycle.md); nghiệp vụ ở
[use-cases.md](use-cases.md), quyết định đề xuất [ADR-041](../../LOG.md#adr-041).

Duy cần biết ai đang đăng nhập để gộp giỏ. Issue #8 hẹn công bố trước hết Thứ Ba 23/09:

```
AuthGuard      // xac minh Bearer access JWT va gan principal an toan vao request
CurrentUser    // decorator lay { id, email, roles }
```

Cả hai đã có mã và đã gộp; chữ ký thật ghi ở [modules/auth/README.md](../../../apps/api/src/modules/auth/README.md) theo mẫu [products/README.md](../../../apps/api/src/modules/products/README.md).

Admin.1 công bố thêm, cho mọi phân hệ cần chặn quyền theo vai (quản trị sản phẩm, tồn kho, đơn):

```
RequireRoles(RoleCode.ADMIN)   // gan AuthGuard roi RolesGuard; chua dang nhap 401, sai vai 403
RoleCode                       // CUSTOMER, ADMIN; khong go chuoi vai tay
```

## Trạng thái hôm nay (04/10/2026)

Xác thực đã xong và nằm trong `develop`: đăng ký, đăng nhập, `GET /auth/me`, refresh/logout (nền tảng, #14),
xác thực email bằng OTP (PH3.1), quên và đặt lại mật khẩu (PH3.2), đổi mật khẩu (PH3.3), hardening bảo mật
(PH3.4: giới hạn tốc độ, replay refresh token, `authVersion`). Chi tiết từng bước ở các mục dưới.

Phân quyền theo vai **phía máy chủ** đã gộp qua PR #24 ngày 30/09: `RoleCode`,
`RolesGuard`, `RequireRoles`, vai `ADMIN` nạp bằng migration, script `admin:grant` tạo quản trị viên đầu
tiên, và hai API chỉ đọc `GET /api/admin/users`, `GET /api/admin/users/:id` (feature
[users](../users/README.md)). Quyết định: [ADR-021](LOG.md#adr-021). Admin.2 thêm khóa và mở khóa tài khoản;
khóa tăng `authVersion` và thu hồi mọi refresh token, còn đăng nhập và refresh khoá dòng `users` khi tạo phiên
([ADR-022](LOG.md#adr-022)).

Chặn khu quản trị **ở giao diện** (`RequireAdmin` trước `/admin/*`, `/quan-tri` chuyển hướng) thuộc Admin.3,
đã gộp qua [PR #47](https://github.com/F-R-E-Y-A/fashion-shop/pull/47) (`47576d4`) ([users/README.md](../users/README.md#giao-diện-quản-trị)).
Chưa có, biết và cố ý: vai `STAFF`, gán vai qua API ([ND-03](../../TECH_DEBT.md)). Hồ sơ cá nhân và sổ địa chỉ nằm ở feature
[users](../users/README.md). Cũng chưa có: hồ sơ vóc dáng, OAuth, 2FA.

Nền tảng ban đầu: `identity.prisma` và migration baseline đã có `users`, `roles`, `user_roles`, `refresh_tokens`.
Phase 4 đã có refresh/logout: refresh cookie HttpOnly được rotate khi cấp access token mới, còn
logout revoke refresh session hiện tại và xóa cookie. Hai endpoint này không cần access token.
Phase 5 giữ access token và user trong bộ nhớ giao diện; khi tải lại trang, app gọi `/auth/refresh`
bằng cookie HttpOnly để khôi phục phiên. Logout luôn xóa state giao diện, kể cả khi gọi API gặp lỗi.

Vòng đời phiên ([Issue #43](https://github.com/F-R-E-Y-A/fashion-shop/issues/43), [ADR-026](LOG.md#adr-026),
đã gộp qua [PR #45](https://github.com/F-R-E-Y-A/fashion-shop/pull/45), `3aa873b`): kết quả refresh hay đăng nhập đến muộn bị bỏ theo phiên,
request không bao giờ được gửi lại bằng danh tính khác, logout thu hồi cả family, các tab báo nhau khi phiên đổi
và chỉ xóa trạng thái local. Tiêu chí: [use-cases.md](use-cases.md); cơ chế: [session-lifecycle.md](session-lifecycle.md).

## PH3.1 — Xác thực email (OTP), nhánh `feature/ph3-email-verification`

### Luồng đăng ký mới

```
POST /auth/register        -> tạo User PENDING_VERIFICATION + CUSTOMER, tạo OtpCode, gửi email OTP
                               KHÔNG cấp access token, KHÔNG tạo refresh token, KHÔNG set cookie
POST /auth/verify-email     -> đúng OTP thì User -> ACTIVE và ghi `emailVerifiedAt` (cùng một lệnh cập nhật
                               trong transaction), OTP bị consume. Không cấp session. Xác thực thất bại
                               hay dùng lại OTP đã dùng thì không đổi `emailVerifiedAt`.
POST /auth/resend-verification -> luôn trả { accepted: true }, kể cả email không tồn tại/đã ACTIVE
POST /auth/login            -> như cũ; PENDING_VERIFICATION + mật khẩu đúng -> lỗi EMAIL_NOT_VERIFIED
```

Thư OTP, thư đặt lại mật khẩu và thư báo đổi mật khẩu viết có dấu, tiêu đề mở đầu `[F.R.E.Y.A.]`, mã chỉ nằm trong
thân thư ([verification-email.ts](../../../apps/api/src/modules/auth/verification-email.ts),
[password-reset-email.ts](../../../apps/api/src/modules/auth/password-reset-email.ts)). Gmail có thể xếp thư vào mục Quảng
cáo, nên trang nhập mã nhắc khách xem mục Quảng cáo và Thư rác.

Giao diện: đăng ký xong điều hướng sang `/xac-thuc-email` (không tự đăng nhập). Xác thực xong
điều hướng người dùng sang `/login` bằng nút bấm, không tự động đăng nhập.

### Refinement Patch 1–2 — diff chờ review

- Register có email, mật khẩu và xác nhận; show/hide; checklist đúng policy backend hiện tại
  (8 ký tự, chữ hoa A–Z, số 0–9). Xác nhận chỉ tồn tại trong state component, không gửi API.
- Validation sau blur/submit; lỗi tại field, focus lỗi đầu tiên; request đang chạy không gửi lặp.
  Khi lỗi API, giữ dữ liệu hợp lệ để sửa; khi thành công, xóa password và chuyển Verify.
- Verify dùng một input OTP hỗ trợ paste/autofill, giữ số 0 đầu; hiển thị email nhận mã.
  Resend có loading và thời gian chờ 60 giây theo email trong bộ nhớ trang.
- `accepted` chỉ được diễn giải là tiếp nhận yêu cầu, không bảo đảm mail đã gửi. Thời gian chờ
  frontend không chứng minh OTP được tạo, không tính thời điểm hết hạn OTP từ response accepted.
- Sửa email xóa code và lỗi cũ; quay lại email trước vẫn giữ cooldown trong cùng lần mở trang.
  Register/Verify chuyển email chuẩn hóa và return location nội bộ sang Login.
- Email dùng cùng `validator`/options mặc định với `@IsEmail({})` của backend, sau trim/lowercase;
  lỗi định dạng hiển thị dưới Email. Return location dùng matcher React Router, chặn route Auth
  cả khi viết hoa, có slash cuối hoặc encoded path.
- Sau resend accepted, giữ mã đang nhập vì không biết có mã mới được tạo hay không; hướng dẫn
  thay bằng mã trong email mới nhất nếu nhận được mã mới. Không khẳng định mã cũ đã vô hiệu hóa.
- AuthLayout sửa width của logo mobile absolute để không tràn ngang, giữ thiết kế desktop.
- Components nằm ở [AuthForm.tsx](../../../apps/web/src/features/account/components/AuthForm.tsx),
  CSS Modules dùng token thương hiệu, giữ AuthLayout; chưa áp vào Forgot/Reset/Change.
- Kiểm thử routing thật ở [AuthRefinement.test.tsx](../../../apps/web/src/app/AuthRefinement.test.tsx).
  JSDOM không chứng minh layout, password manager hoặc bàn phím mobile thực tế.
- Không đổi backend, Cart, refresh/logout. Pending recovery và reset ticket chưa triển khai.
  Policy 12 ký tự/72 byte là [đề xuất riêng](password-policy-proposal.md), chưa áp dụng.

### OTP policy (`apps/api/src/modules/auth/otp-policy.ts`)

OTP 6 chữ số, sinh bằng `node:crypto.randomInt` (không dùng `Math.random`). Hết hạn sau 10 phút,
tối đa 5 lần nhập sai (`attemptCount`), sau đó phải resend. Resend có cooldown 60 giây; resend
thành công sẽ vô hiệu hoá (consume) mọi OTP `EMAIL_VERIFICATION` chưa dùng trước đó của email đó.
Rate limiting toàn cục không làm ở PH3.1; đã làm ở PH3.4 ([security.md](security.md)).

### Lưu trữ OTP: HMAC-SHA256 + pepper (`apps/api/src/modules/auth/otp.util.ts`)

Không lưu OTP dạng chữ số thô, và SHA-256 đơn thuần chưa đủ (OTP 6 số entropy thấp, brute-force
được nếu DB lộ). `codeHash` bám vào `email + purpose + code` bằng HMAC-SHA256 với secret server-only
`OTP_PEPPER` (`infra/config/env.ts`, bắt buộc, tối thiểu 32 ký tự, không có default). So khớp dùng
`crypto.timingSafeEqual`. Không dùng bảng OTP mới: tái dùng `otp_codes` đã có sẵn từ trước
(`OtpPurpose.EMAIL_VERIFICATION`); `PASSWORD_RESET`/`GUEST_RETURN_VERIFICATION` dùng lại được
`OtpService` cho các việc sau này mà không sửa file này.

### Email: MailService trừu tượng, SMTP thật là Mailpit ở local

`infra/mail/mail.service.ts` là interface trừu tượng (`send(message)`); Auth không phụ thuộc thẳng
vào `nodemailer`. `infra/mail/smtp-mail.service.ts` là implementation SMTP. Biến môi trường:
`SMTP_HOST`, `SMTP_FROM` bắt buộc; `SMTP_PORT` (default 1025), `SMTP_SECURE` (default false),
`SMTP_USER`/`SMTP_PASS` tùy chọn (để trống khi dùng Mailpit, không cần xác thực).

Local: `npm run db:up` khởi động thêm `mailpit` (SMTP `localhost:1025`, web UI `localhost:8025`) —
xem email OTP thật đã "gửi" tại `http://localhost:8025`. Kiểm thử HTTP (`apps/api/test`) không gọi
SMTP thật: `test/helpers/create-test-app.ts` override `MailService` bằng `FakeMailService`
(`test/helpers/fake-mail.service.ts`), chỉ ghi nhận email vào bộ nhớ.

### An toàn

Không log/response/error nào chứa OTP thô, `OTP_PEPPER`, mật khẩu SMTP, hay email người nhận (xem [security.md](security.md#nhật-ký-không-chứa-email-người-nhận)). `resend-verification`
luôn trả cùng một phản hồi chung chung bất kể email tồn tại hay không, để không lộ thông tin tài
khoản. Đăng ký không rollback khi gửi email thất bại: user vẫn ở PENDING_VERIFICATION và có thể
dùng resend. Các việc PH3.1 chưa làm — rate limiting, phát hiện replay refresh token, quên/đặt lại
mật khẩu, đổi mật khẩu — đã làm ở PH3.2–PH3.4; chỉ còn OAuth, 2FA và RBAC admin.

## PH3.2 — Quên mật khẩu / đặt lại mật khẩu ba bước, nhánh `task/password-recovery-three-step`

### Luồng

```
POST /auth/forgot-password          -> luôn trả { accepted: true }. Chỉ tạo OTP PASSWORD_RESET + gửi
                                       email khi user đang ACTIVE; thu hồi grant chưa dùng nếu phát mã mới.
POST /auth/verify-password-reset-otp -> xác thực OTP (consume + advisory lock + kiểm authVersion), cấp
                                       resetToken opaque ngắn hạn (10 phút, dùng 1 lần, chỉ lưu hash SHA-256).
POST /auth/reset-password           -> dual-contract: nhận { resetToken, newPassword } (ưu tiên) hoặc
                                       { email, code, newPassword }. Khóa user (FOR NO KEY UPDATE), kiểm
                                       hạn/consume grant và authVersion CAS, đổi passwordHash, tăng
                                       authVersion, revoke mọi refresh token; gửi mail thông báo sau commit
                                       với timeout 3s (không làm fail HTTP 200).
```

Giao diện 3 bước: `/quen-mat-khau` (Bước 1: nhập email, luôn hiện thông báo chung và tự chuyển bước) →
`/dat-lai-mat-khau` (Bước 2: nhập OTP 6 số, cooldown gửi lại 60s, đổi email → xác thực cấp `resetToken`
chỉ giữ trong React memory → Bước 3: nhập mật khẩu mới và xác nhận; nếu reload mất grant sẽ yêu cầu
lấy mã mới). Đặt lại thành công hiện nút "Đăng nhập ngay", không tự đăng nhập. `LoginPage` có link "Quên mật khẩu?".

### Policy theo UserStatus (quyết định của PH3.2)

Chỉ tài khoản **ACTIVE** mới thực sự nhận OTP `PASSWORD_RESET` + email. Ba trường hợp còn lại đều
trả cùng response chung chung như email không tồn tại, **không** tạo OTP:

- **PENDING_VERIFICATION**: tài khoản này không đăng nhập được dù mật khẩu gì (bị chặn bởi
  `EMAIL_NOT_VERIFIED`), nên "quên mật khẩu" không giải quyết được gì; lối ra đúng là
  `resend-verification`, không phải `forgot-password`.
- **LOCKED / DISABLED**: đây là hành động khóa có chủ đích; cho tự phục hồi mật khẩu sẽ làm mất tác
  dụng của việc khóa, nên giữ nguyên chặn như `login()`/`refresh()` đã làm.

### Tái sử dụng từ PH3.1, không sửa gì

`OtpService` (`issue`/`verify`/`isWithinResendCooldown`) đã trung lập theo `OtpPurpose` từ thiết kế
ban đầu ([LOG#adr-010](LOG.md#adr-010)) nên PH3.2 dùng thẳng với `OtpPurpose.PASSWORD_RESET`, không
sửa `otp.service.ts`. `MailService` dùng lại nguyên vẹn, chỉ thêm `password-reset-email.ts` soạn nội
dung riêng. Mã OTP dùng chung decorator `IsOtpCode` (`otp-policy.ts`, tách ra từ PH3.2 để
`verify-email` và `reset-password` không lặp lại luật `^\d{6}$`). Mật khẩu mới dùng lại
`IsStrongPassword` và `PasswordHasherService` y hệt `register()`, không có logic hash thứ hai.
Không có migration nào ở PH3.2: `OtpPurpose.PASSWORD_RESET`, `OtpCode`, `RefreshToken.revokedAt` đã
đủ từ trước.

### Transaction và revoke session

`resetPassword()` theo đúng kỷ luật đã sửa ở PH3.1 ([LOG#adr-010](LOG.md#adr-010) phần "Thực tế"):
không throw bên trong `$transaction` cho một outcome đã biết trước, chỉ throw sau khi transaction đã
commit. Khi OTP đúng, cùng một transaction: consume OTP, đổi `passwordHash`, và
`refreshToken.updateMany({userId, revokedAt: null} -> revokedAt: now)` cho **toàn bộ** family, không
chỉ family hiện tại — nên không có trạng thái nửa vời (đổi mật khẩu nhưng OTP chưa consume, hoặc
ngược lại). Giới hạn ở thời điểm PH3.2 (access token cũ còn sống tới hết TTL) đã được xử lý ở PH3.4:
transaction này giờ còn tăng `authVersion`, xem [security.md](security.md#access-token-authversion).

## PH3.3 — Đổi mật khẩu, nhánh `feature/ph3-change-password`

Dành cho người **đang đăng nhập**, không dùng OTP.

```
POST /auth/change-password   (Bearer access token, AuthGuard + CurrentUser)
  body { currentPassword, newPassword }   -> 204, xoa refresh cookie, KHONG cap token/session moi
```

- **Định danh chỉ lấy từ token:** `userId` là `CurrentUser.id` do `AuthGuard` gắn vào request;
  body không có `userId`/`email`. Convention endpoint: mọi endpoint auth hiện có dùng `POST` (không
  có `PATCH` nào cho credential), nên giữ `POST`.
- **Trạng thái tài khoản:** `AuthGuard` truy vấn lại `UserStatus` cho từng request và chặn
  LOCKED/DISABLED/PENDING_VERIFICATION bằng `401 UNAUTHORIZED` chung, nên endpoint này thừa hưởng
  luôn, `changePassword()` không kiểm lại.
- **Mật khẩu hiện tại** kiểm bằng `PasswordHasherService.verify` (không gọi bcrypt trực tiếp); sai →
  `400 CURRENT_PASSWORD_INVALID`, không đổi hash, không revoke session. Dùng 400 chứ không 401 để
  `authenticatedRequest()` của giao diện (tự refresh-retry khi gặp 401) không nhầm mật khẩu sai với
  access token hết hạn.
- **Mật khẩu mới:** dùng lại `IsStrongPassword` như register/reset (yếu → `400 BAD_REQUEST`); trùng
  mật khẩu hiện tại → `400 NEW_PASSWORD_SAME_AS_CURRENT`. Ô xác nhận chỉ kiểm ở giao diện, không gửi
  lên server. Không lưu lịch sử mật khẩu.
- **Nguyên tử + chống đua:** đổi `passwordHash` và revoke **toàn bộ** refresh token còn hiệu lực
  (mọi family, kể cả phiên trình duyệt khác) chung một transaction. Ghi hash là
  `updateMany({ id, passwordHash: <hash đã đọc> })`: hai request đổi song song cùng mật khẩu hiện tại
  thì chỉ một request khớp điều kiện, request còn lại `count = 0` → `CURRENT_PASSWORD_INVALID`, không
  ghi đè kiểu last-write-wins. Không throw trong transaction; map lỗi sau khi commit (như PH3.1/3.2).
- **Cookie:** controller xoá `refresh_token` bằng đúng `clearRefreshCookieOptions` mà `logout` dùng.
- **Giao diện:** route `/doi-mat-khau` (link "Đổi mật khẩu" ở navbar khi đã đăng nhập). Chưa đăng nhập
  thì trang chuyển về `/login`. Thành công: `AuthProvider.changePassword()` xoá access token và user
  ở bộ nhớ, trang hiện "Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại." kèm nút về `/login`;
  không tự đăng nhập lại, không lưu mật khẩu vào storage/URL/navigation state.
- **Access token cũ:** ở thời điểm PH3.3 còn sống tới hết TTL; PH3.4 đã đóng bằng `authVersion`
  (mọi access token cũ bị `AuthGuard` từ chối ngay sau khi đổi mật khẩu), xem
  [security.md](security.md#access-token-authversion) và [LOG#adr-015](LOG.md#adr-015).
- **Không migration:** không đụng `identity.prisma`.

Cách test: `npm run test:http -w apps/api` (describe `change-password`, có test đua bằng
`Promise.all` trên Postgres thật) và `npm run test -w apps/web`. Chạy tay: đăng nhập hai lần (hai
phiên), gọi `POST /api/auth/change-password` bằng phiên A → cả hai refresh cookie đều bị `401` ở
`/api/auth/refresh`, mật khẩu cũ `401`, mật khẩu mới `200` ở `/api/auth/login`.

## PH3.4 — Hardening bảo mật, nhánh `feature/ph3-security-hardening`

Chi tiết ở [security.md](security.md) (tách riêng để giữ mỗi file dưới 300 dòng). Tóm tắt:

| Việc | Cách làm | Quyết định |
|---|---|---|
| Chống dò mật khẩu / spam | Giới hạn tốc độ trên **Redis** dùng chung, khoá là HMAC, có chính sách mở/chặn khi Redis chết theo từng endpoint | [ADR-013](LOG.md#adr-013) |
| OTP phát hành nguyên tử | Khoá advisory theo transaction của **Postgres** (không dùng Redis) | [ADR-014](LOG.md#adr-014) |
| Access token cũ sau đổi/đặt lại mật khẩu | Cột `users.auth_version` + claim `ver`, `AuthGuard` so sánh | [ADR-015](LOG.md#adr-015) |
| Refresh token bị dùng lại | Phát hiện replay, thu hồi **cả family**; frontend refresh single-flight + khoá Web Locks | [ADR-016](LOG.md#adr-016) |
| Khách bị văng khỏi phiên | Mỗi refresh 401 ghi một dòng `reason=<MÃ>`; web giữ phiên khi refresh lỗi mạng hay 5xx | [ADR-197](LOG.md#adr-197) (đề xuất) |

Biến môi trường mới: `REDIS_URL`, `RATE_LIMIT_PEPPER` (bắt buộc), `TRUST_PROXY_HOPS` (bắt buộc ở
staging/production). Một migration mới: `20260928120000_ph3_4_user_auth_version`. Local cần thêm
dịch vụ `redis` trong `docker-compose.yml` (`npm run db:up`).

## Đợt 2, Admin.1 — Phân quyền theo vai, nhánh `feature/ph3-rbac-admin-users`

Chỉ phía máy chủ. Quyết định và phương án ở [ADR-021](LOG.md#adr-021); API quản trị tài khoản ở
[features/users](../users/README.md).

| Việc | Cách làm |
|---|---|
| Mã vai | `RoleCode.CUSTOMER`, `RoleCode.ADMIN` trong `role-code.ts`, nguồn duy nhất phía TypeScript. Chưa có `STAFF` |
| Danh mục vai trong CSDL | Migration dữ liệu `20260930120000_ph3_role_catalog`: `INSERT … ON CONFLICT (code) DO NOTHING`. Production có vai ngay sau `migrate deploy`, không cần seed. `role-code.spec.ts` đối chiếu `RoleCode` với SQL |
| Chặn quyền | `@RequireRoles(RoleCode.ADMIN)` gắn `AuthGuard` rồi `RolesGuard`. `RolesGuard` chỉ đọc `request.user.roles` (AuthGuard nạp từ CSDL mỗi request), một vai khớp là đủ, thiếu metadata hay thiếu `request.user` thì từ chối |
| Mã lỗi | Chưa đăng nhập, token hỏng, tài khoản không `ACTIVE`: `401 UNAUTHORIZED`. Đã đăng nhập mà thiếu vai: `403 FORBIDDEN` |
| Hiệu lực khi đổi vai | Ngay request kế tiếp, không cần đăng nhập lại: vai không nằm trong JWT |
| Quản trị viên đầu tiên | `npm run admin:grant -w apps/api -- --email=<email>`: nâng một tài khoản đã có và đang `ACTIVE`. Không tạo user, không nhận mật khẩu, chạy lại an toàn. Staging/production: đặt `DATABASE_URL` trước lệnh |

Seed không còn ghi vai: seed chạy cả trong image API, nơi không có `src/modules`, nên không import được
`RoleCode`. Kiểm thử HTTP giữ nguyên bảng `roles` khi xoá dữ liệu (`test/helpers/db.ts`), nên chạy đúng
đường production: vai đến từ migration.

## Đợt 2, Admin.2 — Khóa tài khoản và phiên đăng nhập

Khóa (`ACTIVE` → `LOCKED`) tăng `authVersion` và thu hồi mọi refresh token trong cùng giao dịch, nên access
và refresh cũ trả 401 ngay và vẫn 401 sau khi mở khóa; mở khóa không cấp token, người dùng đăng nhập lại. API và
nhật ký ở [features/users](../users/README.md), quyết định ở [ADR-022](LOG.md#adr-022).

Thay đổi ở phân hệ này: `login` và `refresh` gọi `lockUserForSession` (`user-session-lock.ts`), khoá dòng
`users` bằng `FOR SHARE` rồi đọc lại trạng thái trước khi tạo hay xoay refresh token. `login` giờ tạo refresh
token trong giao dịch và trả 401 `INVALID_CREDENTIALS` nếu tài khoản vừa bị khóa hay `authVersion` vừa đổi trong
lúc tính bcrypt. Khoá này cũng đóng cùng khe hở với đổi và đặt lại mật khẩu chạy song song với đăng nhập.
