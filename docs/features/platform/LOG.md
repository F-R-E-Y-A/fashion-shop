---
title: Nền tảng — nhật ký quyết định và thay đổi
updated: 2026-12-18
status: đang dùng
owner: Bảo
---
# Nền tảng — nhật ký (chỉ thêm vào cuối)

Quyết định chạm cả nhóm (kiến trúc, công nghệ, cách gộp) nằm ở [docs/LOG.md](../../LOG.md). Tệp này ghi những gì riêng của nền tảng: đánh giá, các bản đã qua, số đo. Khuôn một mục: [LOG-entry.md](../../shared/templates/LOG-entry.md).

---

## 2026-09-13 · Dựng khung bản 0.1 (HT-01)

**Loại:** thay đổi mã · **Phạm vi:** toàn kho · **Commit:** [060abea](https://github.com/F-R-E-Y-A/fashion-shop/commit/060abea)

Máy chủ NestJS 12, Prisma 7, React 19, Postgres 17 trong Docker; một module mẫu `products`, khuôn lỗi thống nhất, đặc tả API tự sinh, `CODEOWNERS`, mẫu pull request và một đường ống CI hai chặng. Tái lập được từ số không: ba lệnh ra lại 3 danh mục và 10 sản phẩm.

---

## 2026-09-15 · Đánh giá bản 0.1: thiếu cơ chế, không thiếu tính năng

**Loại:** đánh giá · **Phạm vi:** nền tảng · **Commit:** [6dad157](https://github.com/F-R-E-Y-A/fashion-shop/commit/6dad157) · **Bản đầy đủ:** [PLATFORM_ROADMAP.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/PLATFORM_ROADMAP.md), gỡ khỏi kho ngày 24/09 theo [ADR-006](../../LOG.md#adr-006)

Kết luận khi đó: thứ đang thiếu là **cơ chế** mà hai bạn sẽ chép theo từ 21/09, không phải tính năng. Năm phát hiện, xếp theo ảnh hưởng:

| # | Phát hiện | Bằng chứng lúc đó | Kết cục |
|---|---|---|---|
| 1 | CI sẽ đỏ cả hai job: `prisma generate` thiếu `DATABASE_URL`; `migrate deploy` không sinh client nên seed không tìm thấy module | `ci.yml:29-30`, `:69-73` tại `6dad157`; tái hiện `PrismaConfigEnvError` và `ERR_MODULE_NOT_FOUND` trên máy | Sửa ở [44e3d57](https://github.com/F-R-E-Y-A/fashion-shop/commit/44e3d57). **`develop` vẫn còn lỗi này tới khi gộp #2** |
| 2 | Không có kiểm thử và lint, nên mọi module chép theo cũng không có | 0 tệp `*.spec.ts`; thiếu `eslint.config.*`, `vitest.config.*` | Có ở [c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/commit/c9a015a) |
| 3 | Ranh giới chỉ ép ở khâu duyệt; `CODEOWNERS` trỏ thư mục không tồn tại; một `schema.prisma` gán cho Tài | `CODEOWNERS:22-24, 32-33, 43-45` tại `6dad157` | Luật ESLint tự viết, lược đồ tách ba tệp theo chủ, ở `c9a015a` |
| 4 | Chưa có đường ra sản xuất: không Dockerfile, CI không dựng image, chưa có môi trường thử | kiểm kê thư mục | Dockerfile, `compose.prod.yml`, `render.yaml`, `cd-staging.yml` ở `c9a015a`; **môi trường thử chưa nối biến**, xem [README](README.md) |
| 5 | Biến môi trường không được kiểm lúc khởi động; kiểu dữ liệu giao diện gõ tay | `app.module.ts:17-20` tại `6dad157` | Kiểm bằng zod ở `c9a015a`; sinh kiểu từ OpenAPI còn là ND-02 |

Sáu câu hỏi đã đặt ra và cách đã chốt:

| Câu hỏi | Chốt | Ở đâu |
|---|---|---|
| Môi trường thử chạy ở đâu | Render cho máy chủ, Vercel cho giao diện, **tạm**; chuyển Azure sau | [staging.md](staging.md), ND-07 |
| Bộ lint | ESLint + Prettier | `eslint.config.js` |
| Bộ chạy kiểm thử | Vitest, vì Nest 12 chỉ còn ESM | [testing.md](../../shared/testing.md) |
| Hook trước commit | Có, bản nhẹ | `simple-git-hooks` + `lint-staged` |
| Thư viện sinh kiểu từ OpenAPI | Hoãn tới khi hợp đồng ổn định | ND-02 |
| Phục vụ web trong image | nginx | `apps/web/nginx.conf` |

Năm rủi ro đã nêu và kết cục: **R1** Nest 12 quá mới, đóng ngày 19/09 sau khi `npm view <gói> peerDependencies` cho thấy sáu thư viện lõi đều nhận Nest 12, giữ Nest 12 ESM. **R2** hướng dẫn trên mạng viết cho Prisma cũ, xử lý bằng [ADR-003](../../LOG.md#adr-003) và module mẫu. **R3** tuần 1 quá tải, đã qua. **R4** ba người cùng tạo migration, xử lý bằng luật một pull request một migration trong [CONTRIBUTING.md](../../CONTRIBUTING.md) và chặng kiểm lệch lược đồ. **R5** `CODEOWNERS` cần khoá nhánh, còn mở dưới dạng ND-08 và ND-11.

Một đề xuất của bản đánh giá **đã bị bác**: định nghĩa sẵn Redis, Meilisearch, MinIO dưới dạng profile Compose. Bảo chốt ngày 19/09 là không vẽ sẵn dịch vụ nào; `docker-compose.yml` chỉ có Postgres.

---

## 2026-09-19 · Bản 0.2 tới 0.4 xong: cơ chế chất lượng, ranh giới, đường ra sản xuất

**Loại:** thay đổi mã · **Phạm vi:** toàn kho · **Commit:** [44e3d57](https://github.com/F-R-E-Y-A/fashion-shop/commit/44e3d57), [c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/commit/c9a015a)

Luật ESLint ranh giới tự viết kèm bộ kiểm tám trường hợp; lược đồ Prisma tách ba tệp theo chủ; web đổi cây `app/ core/ ui/ features/`; Vitest hai dự án; CI sáu chặng; Dockerfile hai ứng dụng và `compose.prod.yml`; `render.yaml` và `vercel.json`; kiểm biến môi trường bằng zod; ba hook git. Lý do chung ở [ADR-004](../../LOG.md#adr-004).

Kiểm chứng ghi lúc đó, tất cả bằng lệnh: `npm run check` xanh; `npm run test:http` 9/9 trên Postgres thật; `db:drift` trả mã 2 khi cố tình thêm bảng thiếu migration và 0 khi khớp; hai image dựng xong; `compose.prod.yml` từ volume trắng trả `/api/healthz` đúng `gitSha`, `/api/products` total 10.

---

## 2026-09-20 · Cấu hình hai kho GitHub và lượt chạy đầu của workflow gán người duyệt

**Loại:** cấu hình · **Phạm vi:** GitHub · **Commit:** [afffaa6](https://github.com/F-R-E-Y-A/fashion-shop/commit/afffaa6), [5ee862c](https://github.com/F-R-E-Y-A/fashion-shop/commit/5ee862c), [85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/commit/85a9d93)

Nhánh `main`, `develop`; chỉ bật merge commit ([ADR-005](../../LOG.md#adr-005)); nhãn `ph`, `ht`, mức độ lỗi; milestone S1 tới S11. Kho riêng tư gói Free không khoá được nhánh và không tự đọc `CODEOWNERS`, nên có workflow `pr-reviewers.yml` gán thay. Bảy lượt chạy đầu và nợ ND-11 ghi ở [github-setup.md](github-setup.md) mục 6.

---

## 2026-09-25 · Hồ sơ phản biện các mục nền tảng, 15/09 tới 25/09

**Loại:** phản biện, bổ sung · **Phạm vi:** các mục 15/09, 19/09, 20/09 phía trên và việc gộp PR #12 · **Nguồn:** [nhật ký AI tuần 38](https://github.com/F-R-E-Y-A/docs/blob/6d635d2/ai-log/2026-W38.md), [sổ lỗi AI](https://github.com/F-R-E-Y-A/docs/blob/main/ai-log/hallucinations.md)

Phản biện của các quyết định chạm cả nhóm (ADR-004, ADR-005, nhánh dài hạn) nằm ở [docs/LOG.md](../../LOG.md), mục cùng ngày; ở đây chỉ ghi phần riêng của nền tảng.

| Mục | Bên | Nội dung | Kết cục |
|---|---|---|---|
| 15/09 đánh giá | AI gợi ý | Tách mỗi phân hệ thành gói trong `packages/`; định nghĩa sẵn profile Compose cho Redis, Meilisearch, MinIO | Bỏ: Bảo cho là sai cỡ với nhóm ba người, chỉ thêm dịch vụ khi phân hệ cần |
| 19/09 sửa CI | Người phản biện | Bảo yêu cầu tái hiện hai lỗi CI trên máy trước khi sửa, không sửa mò | Giữ: `PrismaConfigEnvError` và `ERR_MODULE_NOT_FOUND` tái hiện được rồi mới vá |
| 19/09 sửa CI | AI sai | H-04 sinh Prisma Client mà thiếu `DATABASE_URL`; H-05 chạy seed khi chưa sinh client | CI trong môi trường trắng bắt được |
| 24/09 PR #9 đỏ | AI kiểm | CI của PR #9 đỏ vì chạy `ci.yml` cũ của `develop`, cùng hai lỗi trên, không phải lỗi của Duy | Ghi vào trạng thái nền tảng; cần một sự kiện mới trên PR để chạy CI bản mới |
| 25/09 PR #11 đỏ | AI kiểm | Chặng 4 đỏ vì `db:drift` thấy chỉ mục `UNIQUE NULLS NOT DISTINCT` viết tay mà Prisma không mô tả; 44 ràng buộc `CHECK` viết tay **không** bị báo lệch | Xác nhận chặng kiểm lệch làm đúng việc; `CHECK` viết tay dùng được |

**Kết luận:** giữ nguyên tắc "cơ chế xong sớm, dịch vụ đến đúng tuần" và luật "tái hiện rồi mới sửa". **Bằng chứng:** [nhật ký tuần 38 dòng 8](https://github.com/F-R-E-Y-A/docs/blob/6d635d2/ai-log/2026-W38.md#L8), [mục 15/09 dòng 48](https://github.com/F-R-E-Y-A/fashion-shop/blob/58f45e9/docs/features/platform/LOG.md#L48), [commit 44e3d57](https://github.com/F-R-E-Y-A/fashion-shop/commit/44e3d57); log CI chặng 4 của PR #11 dòng `Removed unique index on columns (product_id, size, color)`.

## 2026-09-28 · Bỏ Buildx cache khỏi gate image CI

**Loại:** sửa pipeline · **Phạm vi:** `.github/workflows/ci.yml` · **PR:** [#17](https://github.com/F-R-E-Y-A/fashion-shop/pull/17).

CI của PR #17 đã build xong image API nhưng bị hủy khi xuất layer lên GitHub Actions Cache ở bước `Dung image may chu`; bước web build và chạy thử image chưa kịp bắt đầu. Bỏ `cache-from`/`cache-to` ở cả hai image để gate kiểm tra việc build và chạy thật không phụ thuộc cache. Đổi lại, các lượt CI có thể build lâu hơn. Xem lại khi có số đo build ổn định hoặc cache exporter được khắc phục.

## 2026-10-04 · Đối chiếu runtime local và deploy staging

Compose đã có Mailpit và Redis (`docker-compose.yml:28`, `:40`); README cũ nói chưa có Redis/Compose chỉ PostgreSQL đã được sửa. Seed Catalog chỉ nạp bảng tra cứu (`apps/api/prisma/seed/catalog.seed.ts:51`), không hứa máy mới có product mẫu.

`gh run view 37128704142 -R F-R-E-Y-A/fashion-shop --log-failed` đọc ngày 04/10 trả `Chua dat RENDER_DEPLOY_HOOK_URL`. CI thành công không đồng nghĩa CD đã deploy thành công. Blueprint, entrypoint và staging.md có thay đổi local từ phiên trước, chưa commit/push; phiên tổng hợp giữ nguyên chúng. Backup local ghi trong SESSION ngày 03/10 chưa chứng minh restore hoặc backup cloud.

Code-tour sửa hướng dẫn pool thành cấu hình `max` của pg.Pool theo adapter đang cài và tài liệu node-postgres; không thay pool runtime. Các log cũ giữ là lịch sử, không sửa hồi tố trạng thái quyết định.

---

<a id="adr-057"></a>
## 2026-11-12 · ADR-057 — Sao lưu DB môi trường thử bằng script chạy tay: `pg_dump -Fc` trong image `postgres:17-alpine` có sẵn, khôi phục chỉ vào DB trống trong một transaction

**Loại:** quyết định · **Phạm vi:** nền tảng: `tools/db/`, DB `fashion-shop-db` trên Render, runbook [staging.md](staging.md) mục "Dữ liệu và backup" · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- DB thử là PostgreSQL 17 gói Free ([render.yaml:63-68](../../../render.yaml)). Render Free không có backup hay PITR, DB hết hạn sau 30 ngày ([staging.md](staging.md) mục "Dữ liệu và backup"). Ngày hết hạn: [TBD — Bảo xem trên Render].
- Trước việc này kho không có script sao lưu. Lần nạp catalog ngày 08/11 dùng `pg_dump` và `psql` gõ tay ([staging.md](staging.md) mục 4).
- Kho đang công khai: `gh repo view F-R-E-Y-A/fashion-shop --json visibility` → `PUBLIC` (12/11).
- File dump chứa email và mật khẩu đã băm của người dùng.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Nâng DB lên gói trả phí của Render | Render tự sao lưu; khôi phục theo thời điểm trong 3 ngày (Hobby) hoặc 7 ngày (Pro) | Có phí; PITR ngắn hạn, vẫn cần bản sao ngoài Render để giữ lâu | Dễ |
| B. Workflow GitHub Actions theo lịch chạy `pg_dump`, lưu artifact | Tự chạy, không phụ thuộc máy ai | Thêm secret URL DB vào GitHub. Kho công khai nên artifact phải mã hoá trước khi tải lên (suy luận: người đọc được kho thì tải được artifact), thêm một khoá phải giữ | Dễ |
| **C. Script chạy tay trên máy Bảo (chọn)**: `pg_dump -Fc` trong image đã có; URL nhập qua ô che, vào container bằng `-e TÊN`; ghi `.partial`, đọc lại bằng `pg_restore --list` rồi mới đổi tên; khôi phục chỉ vào DB trống với `--single-transaction --exit-on-error` | Không thêm tài khoản, secret hay gói; không tải gì; file hỏng lộ ra ngay; khôi phục lỗi thì DB đích giữ nguyên | Phụ thuộc người nhớ chạy; mất phần ghi sau lần dump gần nhất; chỉ chạy trên máy có Docker và PowerShell 7 | Dễ: xoá ba tệp `tools/db/` |
| Không làm gì | Không tốn công | DB hết hạn là mất tài khoản thử, đơn thử và dữ liệu nghiệm thu | — |

**Chọn C** vì staging chỉ cần sống tới hết đợt nộp (08/12), dữ liệu nhỏ (1,37 MB trên DB dev cùng cấu trúc ngày 12/11) và ít người ghi; chạy tay ở các mốc là đủ. Trade-off chấp nhận: không có lịch tự động; chỗ còn hở về bí mật trong lúc chạy ghi ở [pg-backup.psm1:88-92](../../../tools/db/pg-backup.psm1#L88).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Vì sao không lên lịch tự động? | Kho công khai và file có dữ liệu người dùng: tự động trên GitHub cần thêm mã hoá và khoá. Tới 08/12, chạy tay rẻ hơn; xem "Điều kiện xem lại" |
| AI gợi ý | Claude Code (Opus 5.5, agent nền, 12/11) viết ba tệp `tools/db/` và runbook; phiên chính soát cách truyền bí mật, việc không in URL, link | giữ |
| AI gợi ý | Claude Code (phiên chính, 12/11): lệnh nạp catalog ở staging.md mục 4 đưa URL vào dòng lệnh `docker` qua `-e "DBURL=..."` | sửa: đổi sang `-e DBURL`, docker lấy giá trị từ biến môi trường |

**Kết luận:** Chọn C, chờ Bảo chốt cùng nơi giữ bản mã hoá và DB đích.
**Bằng chứng:** chạy lại ngày 12/11 lúc 16:55 bằng chính các hàm của module, nguồn là DB dev `fashion_shop` (chỉ đọc), đích là DB tạm đã xoá sau đó. Sao lưu 13,2 s: 1,37 MB, 362 mục TOC, 56 bảng, `SourceRows` `products=90, product_variants=339, users=4, orders=22`. Khôi phục 14,1 s, `TargetRows` khớp. Lần hai không `-Force` bị chặn vì DB đích đã có 56 bảng. Diễn tập đầy đủ hơn (role không phải superuser, `-Force`, sai mật khẩu) ở [staging.md](staging.md) mục "Sao lưu và khôi phục bằng script".

### Kết quả mong đợi → thực tế
Mong đợi: có ít nhất một bản sao lưu staging đọc được trước buổi 15/11; khôi phục sang DB mới trước ngày hết hạn với `TargetRows` khớp `SourceRows`.
Thực tế: (điền sau khi Bảo chạy với URL thật).

### Điều kiện xem lại
Staging phải giữ dữ liệu sau 08/12, có dữ liệu không tạo lại được, hoặc có lần quên chạy trước một mốc: chuyển sang A, hoặc B có mã hoá.

<a id="adr-065"></a>
## 2026-11-14 · ADR-065 — Mỗi commit trên develop có một lượt CI riêng; CD ghim commit và không lùi staging

**Loại:** quyết định · **Phạm vi:** `.github/workflows/ci.yml`, `.github/workflows/cd-staging.yml`, `tools/evidence/github-metrics.mjs`; mọi người gộp vào `develop` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- CI giữ một lượt mỗi nhánh và huỷ lượt cũ (`group: ci-${{ github.ref }}`, `cancel-in-progress: true`, `ci.yml:20–22` ở `5cfcf85`). Gộp dồn vào `develop` thì lượt CI của commit giữa bị huỷ, CD của nó bị bỏ qua (`cd-staging.yml:31` chỉ chạy khi CI xanh).
- Đo 14/11 bằng `gh run list -R F-R-E-Y-A/fashion-shop`: 40 lượt CI push `develop` gần nhất có 32 xanh, 8 bị huỷ. CD từ trước tới nay có 10 lượt xanh, 8 bỏ qua, 2 bị huỷ. Đợt 13/11 08:52–08:56 có 4 lần gộp nhưng chỉ 1 lần triển khai.
- CD gọi Render Deploy Hook không kèm commit, nên Render dựng commit mới nhất của `develop`. Commit này có thể chưa chạy xong CI (suy luận từ tài liệu Render: hook nhận `ref` để chỉ định commit, https://render.com/docs/deploy-hooks).
- Script minh chứng tính run bị huỷ là "không xanh" (`github-metrics.mjs:58–59` ở `5cfcf85`).
- Kết quả xanh của PR không hết hạn khi `develop` đổi (ruleset 26305126, `strict_required_status_checks_policy: false`). Quyết định này không sửa chỗ đó.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ nguyên, nhóm gộp từng PR một | Không sửa gì | Phụ thuộc kỷ luật; 13/11 đã gộp dồn | — |
| **B. Mỗi commit push có nhóm CI riêng; CD gọi hook kèm `ref`; CD bỏ qua nếu staging đã chạy bản chứa commit này (chọn)** | Mỗi lần gộp có CI và CD riêng; biết lần gộp nào làm đỏ; Render dựng đúng commit đã qua CI; staging không lùi về bản cũ khi CI xanh lệch thứ tự | Thêm phút Actions (kho công khai nên không tính phí, suy luận); nhóm `cd-staging` chỉ giữ một lượt chờ, gộp sát nhau thì CD ở giữa vẫn bị thay | Dễ: trả lại ba khối YAML |
| C. Merge queue | Kiểm cả bản ghép trước khi vào `develop`, gộp lần lượt | Đổi ruleset và cách gộp của cả nhóm; mỗi lần gộp chờ khoảng 10 phút | Dễ |
| D. Bật strict | Kiểm bản ghép trước khi gộp | Mỗi lần cập nhật nhánh mất approve (`dismiss_stale_reviews_on_push`, đã xảy ra ở #89) | Dễ |

**Chọn B** vì sửa được việc nuốt CI/CD và việc dựng nhầm commit mà không đổi cách làm của nhóm. C để sau: ô "Require merge queue" có trong ruleset (Bảo mở Settings → Rules, xem chỉ đọc 14/11). Trade-off chấp nhận: bản ghép vẫn chỉ được kiểm sau khi vào `develop`; giao diện trên Vercel vẫn không chờ CI ([staging.md](staging.md) mục "Ai bấm gì").

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi gói này có chặn được việc CI cũ gộp vào `develop` rồi mới biết lỗi không | Không: chỉ C hoặc D chặn được; B giúp biết đúng lần gộp nào làm đỏ |
| AI gợi ý | Claude Code (Opus 5.5, 14/11): chỉ bỏ huỷ CI sẽ khiến CD của commit cũ kích Render dựng commit mới nhất chưa qua CI, nên phải ghim `ref`; CI song song có thể xanh lệch thứ tự, nên thêm bước bỏ qua | giữ |

**Kết luận:** Mỗi commit trên `develop` có một lượt CI và một lượt CD riêng, Render dựng đúng commit đã qua CI, staging không lùi về bản cũ.
**Bằng chứng:** [0f94a83](https://github.com/F-R-E-Y-A/fashion-shop/commit/0f94a83) (`ci.yml`), [d47a9c8](https://github.com/F-R-E-Y-A/fashion-shop/commit/d47a9c8) (`cd-staging.yml`), [d6efa20](https://github.com/F-R-E-Y-A/fashion-shop/commit/d6efa20) (script) · `node tools/evidence/github-metrics.mjs --since 2026-09-09` ngày 14/11 → CI xanh 147/182 = 81%, bỏ run bị huỷ 147/167 = 88%; CI trên develop xanh / bị huỷ / tổng = 47 / 8 / 56; 10 lần triển khai tự động, cả 10 trong tuần 09/11; gộp → staging trung vị 15 phút, p90 19 phút.

### Kết quả mong đợi → thực tế
Mong đợi: từ lúc gộp, CI push `develop` không còn lượt `cancelled`; lần gộp trong lúc CI trước còn chạy cho hai lượt CD, mỗi lượt gọi Render với `ref` đúng commit (xem log bước "Goi Render", Render Events); script tách được CD "đã có trong bản mới hơn".
Thực tế: (điền sau lần gộp thử).

### Điều kiện xem lại
CD vẫn bị thay khi gộp sát nhau và làm hụt số lần triển khai, hoặc `develop` đỏ vì bản ghép chưa kiểm: chuyển sang C.

## 2026-11-14 · Không bật merge queue tới 22/11; PR vào `feature/**` có CI

**Loại:** cấu hình · **Phạm vi:** `.github/workflows/ci.yml`, cách gộp vào `develop`, PR `task/` → `feature/` · **Commit:** (điền khi gộp)

Đã thử thêm trigger `merge_group` để bật merge queue cho `develop` ([4292f41](https://github.com/F-R-E-Y-A/fashion-shop/commit/4292f41), PR #121), rồi Bảo bỏ cùng ngày; commit hoàn tác nằm trong cùng PR với mục này. Ruleset 26305126 chưa từng đổi. Số `adr-066` đã ghi ở 4292f41 rồi gỡ, không dùng lại.

Lý do bỏ: merge queue chỉ thêm một thứ so với [ADR-065](#adr-065): kiểm bản ghép trước khi vào `develop`. Hiện nay PR chỉ bị chặn khi có conflict git; `develop` mới hơn mà không conflict thì kết quả CI cũ vẫn được tính (`strict_required_status_checks_policy: false`). Lỗi kiểu này mới xảy ra 1 lần trong 46 lượt CI `develop`. Khi xảy ra, CD không chạy, staging giữ bản cũ đúng, và với ADR-065 biết ngay lần gộp nào gây ra. Cái giá: mỗi PR chờ thêm một lượt CI, bấm → staging từ khoảng 13–15 lên khoảng 23–25 phút, vì CI chạy hai lần trên cùng commit. Cắt được lượt thừa nếu CD chạy theo CI của hàng chờ, nhưng phải sửa CD và cách đo đúng tuần cuối.

| Chỉ số (đo bằng lệnh nào) | Giá trị 14/11 |
|---|---|
| CI xanh, thời gian từ lúc tạo tới lúc xong (`gh run list -w CI -s success -L 30`) | trung bình 9,4 phút (PR, 25 lượt), 10,0 phút (push `develop`, 5 lượt); chặng chậm nhất là 4, 6–11 phút |
| CD xanh (`gh run list -w "CD staging" -s success -L 8`) | 2–5 phút |

Cùng mục: PR vào `feature/**` có CI (việc #56 gói 5), để mã trên nhánh feature được kiểm sớm thay vì chỉ qua hook ở máy. Không chặn gộp vì nhánh feature không có ruleset; mỗi PR task thêm khoảng 10 phút chờ kết quả.

Xem lại khi: `develop` đỏ vì bản ghép thêm lần nữa, hoặc số lần triển khai bị hụt do gộp dồn. Khi đó bật merge queue kèm CD chạy theo CI của hàng chờ. Tài liệu đã sửa theo: [staging.md](staging.md), [git.md](../../shared/git.md).

## 2026-11-14 · Bỏ CI cho PR vào `feature/**`

**Loại:** cấu hình · **Phạm vi:** `.github/workflows/ci.yml`, PR `task/` → `feature/` · **Commit:** (điền khi gộp)

Hoàn tác phần "PR vào `feature/**` có CI" của mục ngay trên, cùng ngày, trước khi lên `develop`. Bảo bỏ vì không chặn được gì (nhánh feature không có ruleset, PR `feature/` → `develop` đã có CI chặn), không thêm điểm rubric, mà còn có thể kéo tỉ lệ CI xanh xuống: script minh chứng đếm mọi lượt CI, kể cả PR task còn non. Lần chạy duy nhất: run 43566364525 cho PR #125, 7/7 xanh. Tài liệu đã sửa theo: [git.md](../../shared/git.md), [staging.md](staging.md).

<a id="adr-071"></a>
## 2026-11-17 · ADR-071 — Chia kiểm thử HTTP của CI cho ba máy chạy song song

**Loại:** quyết định · **Phạm vi:** `.github/workflows/ci.yml` chặng 4, thời gian commit → staging · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Rubric V2-1 TC2.6 Mức 5 đòi commit → staging ≤ 15 phút. Đo các lần đẩy lên `develop` 09–17/11 (script ghép mỗi lượt CD với lượt CI đã kích nó, `git merge-base --is-ancestor` để biết commit đã lên staging): n = 23, trung vị 13,7 phút, p75 15,6, p90 18,6; 16/23 lần ≤ 15. Chỉ tính CI xanh ngay lần đầu: 15/17, lâu nhất 18,6.
- Chặng 4 là đường găng: CI `c4d1272` (run 43695198998) job HTTP 7′07″, trong đó bước test 5′48″; Playwright 3′30″, Docker 2′52″, unit 2′43″; CD khoảng 2′47″.
- Project `http` chạy tuần tự từng tệp (`fileParallelism: false`, `apps/api/vitest.config.ts`) vì mọi tệp dùng chung một CSDL; số tệp tăng theo từng PR (develop 39, có nhánh 40), nên thời gian còn tăng.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Ba máy, mỗi máy Postgres/Redis riêng, Vitest `--shard`, job gộp giữ tên check (chọn)** | Bước test còn khoảng một phần ba (suy luận); thêm tệp test không phải sửa CI; không đụng mã test | Mỗi lượt CI từ 7 lên 10 job; job gộp thêm một lần `npm ci` sau shard chậm nhất; tệp test phụ thuộc dữ liệu tệp khác để lại có thể lộ ra | Được: hoàn tác một commit `ci.yml` |
| B. Nhiều CSDL trên một máy, bật `fileParallelism` | Không thêm job | Phải sửa `test/setup-env.ts` cấp CSDL theo worker; Redis giới hạn tần suất dùng chung khoá; máy 4 CPU | Được, nhưng sửa nhiều chỗ |
| Không làm gì | Không tốn công | Trung vị đã sát 15 phút, p90 vượt; càng thêm test càng chậm | — |

**Chọn A** vì chỉ sửa một tệp workflow, giữ nguyên tên sáu check bắt buộc của ruleset 26305126. Gói Free cho 20 job cùng lúc trên cả tài khoản; 10 job một lượt nên dừng ở ba máy, chưa đo thì không tăng. Trade-off chấp nhận: tốn thêm phút máy (repo public không tính phút).

Chi tiết cài đặt: shard ghi kết quả và độ phủ ra `blob-report/` (không dùng `.vitest/blob` mặc định vì `upload-artifact@v4` bỏ thư mục bắt đầu bằng dấu chấm); `db:drift` chỉ chạy ở shard 1; job gộp `if: ${{ !cancelled() }}` vì job bị bỏ qua vẫn được tính là đạt check bắt buộc, còn `always()` sẽ biến lượt PR bị huỷ thành lượt đỏ.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi gói Free public có cho chạy song song không, vì sao luôn là 39 tệp, production xử lý bộ test phình ra sao | Free cho 20 job cùng lúc; số tệp đổi theo nhánh; Vitest chia tệp lúc chạy nên không cần cập nhật danh sách |
| AI gợi ý | Claude Code (Opus 5.5, 17/11): job gộp phải mang đúng tên check bắt buộc và tự đỏ khi có shard không xanh; dùng `!cancelled()` thay `always()` | giữ |

**Kết luận:** chặng 4 chạy kiểm thử HTTP trên ba máy song song, job gộp giữ tên check và báo cáo độ phủ như cũ.
**Bằng chứng:** chạy thử đúng các cờ trong `ci.yml` trên project `unit` ở máy ngày 17/11: ba shard sinh `blob-1-3.json`…`blob-3-3.json`, `vitest run --mergeReports=blob-report --coverage` → `Test Files 72`, `Tests 698`, `Lines 52.44% (2364/4508)`, bằng lần chạy cả bộ. Chưa chạy trên CI thật.

### Kết quả mong đợi → thực tế
Mong đợi (suy luận): job HTTP dài nhất khoảng 2–3 phút cộng job gộp khoảng 1,5 phút; CI khoảng 5 phút; commit → staging khoảng 8–9 phút. Ghi thời gian bước test của từng shard để biết chia có lệch không. Shard đỏ ở bài vốn xanh khi chạy cả bộ thì coi là tệp phụ thuộc thứ tự, sửa tệp đó, không thêm retry.
Thực tế: (điền sau lượt CI thật).

### Điều kiện xem lại
Một shard chậm gấp rưỡi shard khác qua ba lượt, hoặc commit → staging vẫn > 15 phút ở p75: chia theo thời lượng hoặc thêm máy sau khi đo giới hạn job cùng lúc.

<a id="adr-209"></a>
## 2026-12-09 · ADR-209 — DB staging chuyển từ Render Postgres Free sang Neon Free vùng Singapore

**Loại:** quyết định · **Phạm vi:** staging (`render.yaml`, dashboard Render, `staging.md`), cả nhóm · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi gộp PR #227)

### Hiện trạng
- `fashion-shop-db` là Postgres gói Free do Blueprint tạo. Dashboard Render ngày 08/12: "Your database has expired… will be deleted in 14 days"; ngày 09/12: trạng thái **Suspended**, Storage và Credentials "Unavailable until database is ready".
- 09/12 15:53 UTC: `/api/healthz` 200 nhưng `GET /api/products?pageSize=1` trả 500; ngày 08/12 cùng endpoint trả 200.
- Khi DB bị khoá, Render không cấp URL kết nối nên không chạy được `tools/db/backup-db.ps1`; dữ liệu staging cũ (sản phẩm đã nạp, tài khoản, đơn thử) coi như mất, trừ khi nâng gói trả phí.
- Bản API mới khởi động bằng `prisma migrate deploy` (`apps/api/docker-entrypoint.sh`, có `set -e`): DB không kết nối được thì container thoát, CD đỏ, dù lỗi seed đã sửa ở PR #227 (suy luận từ entrypoint).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Nâng `fashion-shop-db` lên gói trả phí của Render | Giữ dữ liệu cũ, không sửa cấu hình | Tốn tiền hằng tháng, cần thẻ | Được, hạ gói sau khi sao lưu |
| **B. Neon Free, `aws-ap-southeast-1` (chọn)** | Không tốn tiền, không cần thẻ, không hết hạn, cùng vùng Singapore với API | Mất dữ liệu staging cũ; giới hạn 1 GB và 100 CU-giờ/tháng; thêm một nhà cung cấp | Được: `DATABASE_URL` là biến `sync: false`, đổi URL là chuyển |
| C. Heroku Postgres bằng credit sinh viên | Có credit $13/tháng trong 24 tháng | DB ở Mỹ, API ở Singapore: mỗi truy vấn thêm khoảng 200 ms (suy luận); thẻ bị trừ khi vượt credit | Được |
| D. Tạo lại DB Free trên Render | Không sửa cấu hình | Lại hết hạn sau 30 ngày | — |

**Chọn B** vì là cách duy nhất vừa miễn phí, vừa không hết hạn, vừa cùng vùng với API. Trade-off chấp nhận: bỏ dữ liệu staging cũ; sản phẩm nạp lại từ catalog của PR #224, tài khoản mẫu tạo lại.

Cài đặt: `render.yaml` đổi `DATABASE_URL` từ `fromDatabase` sang `sync: false` và bỏ khối `databases`; URL điền tay trên dashboard. Dùng URL kết nối **trực tiếp** (host không có `-pooler`): `prisma migrate deploy` cần kết nối trực tiếp, và `prismaConnection` gắn `options=-c timezone=UTC` (`apps/api/src/infra/prisma/connection.ts`), tham số mà kết nối qua bộ gom có thể từ chối (suy luận).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi gộp PR #227 thì CD có chạy được không khi DB Render đã hết hạn, muốn sửa gốc trước | Kiểm lại thấy DB đã Suspended; đổi DB đi cùng PR #227 |
| AI gợi ý | Claude Code (Opus 5.5, 09/12): Neon Free Singapore; đọc trang giá và vùng của Neon ngày 09/12 (Free vĩnh viễn, không cần thẻ, không tạm dừng dự án vì không dùng, có `aws-ap-southeast-1`) | giữ |

**Kết luận:** DB staging dùng Neon Free vùng Singapore, URL kết nối trực tiếp điền tay trên Render.
**Bằng chứng:** dashboard Render `fashion-shop-db` ngày 09/12 (Suspended) · `curl …/api/products?pageSize=1` → 500 · trang neon.com/pricing (cập nhật 08/12/2026) và neon.com/docs/introduction/regions.
Chạy thử 09/12 trên máy với dự án Neon PostgreSQL 17.12, vùng `aws-ap-southeast-1`, URL trực tiếp: image API dựng từ nhánh PR #227, DB trống → `prisma migrate deploy` áp 39 migration, seed nạp 10 danh mục, healthz 200 sau khoảng 50 s, `GET /api/products` 200; phiên kết nối nhận `options=-c timezone=UTC` (`current_setting('TimeZone')` = `UTC`); `pg_dump` 17.11 từ `postgres:17-alpine` dump được (khoảng 438 KB). Dự án Neon đầu tiên tạo nhầm PostgreSQL 18.7 (mặc định của form), bỏ để khớp local, CI và script sao lưu dùng bản 17.

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp PR #227 và điền URL Neon, CD xanh, `/api/healthz` trả commit gộp, `GET /api/products` 200 (mảng rỗng tới khi nạp lại catalog).
Thực tế: (điền sau lượt CD thật).

### Điều kiện xem lại
Hết 100 CU-giờ trong tháng, hoặc dữ liệu vượt 1 GB, hoặc chuyển máy chủ khỏi Singapore.

<a id="adr-220"></a>
## 2026-12-13 · ADR-220 — DB staging quay lại Render Postgres Free, tạo DB mới trước mỗi lần hết hạn 30 ngày; Neon giữ làm dự phòng

**Loại:** quyết định · **Phạm vi:** staging (dashboard Render, chú thích `render.yaml`, `staging.md`), cả nhóm · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi gộp)

### Hiện trạng
- Neon ([ADR-209](#adr-209)) bị dùng liên tục. Dashboard Neon ngày 13/12 ghi 20,47 CU-giờ kể từ khi tạo nhánh (09/12 23:40), khoảng 5,5 CU-giờ mỗi ngày, và biểu đồ 24 giờ không có quãng ngủ nào. Với hạn mức 100 CU-giờ/tháng, ước hết vào khoảng 28/12; sau đó kết nối lỗi và API trả 500 tới đầu kỳ sau. Nguyên nhân DB không ngủ (suy luận): các worker nền của API hỏi DB đều đặn, ví dụ worker báo cáo chạy 5 phút một lần (log Render "Chu ky cap nhat: 300000ms").
- Render vẫn cho tạo một Postgres Free mới khi DB cũ `fashion-shop-db` đang Suspended. Ngày 13/12, mẫu tạo DB ghi Compute Free, tổng $0/tháng, kèm dòng "Free databases expire after 30 days and are intended for testing and prototyping". DB `freya-staging-db` tạo xong báo hết hạn 12/01/2027.
- Workspace Render chưa có thẻ ("No card on file"), nên không chọn được gói trả phí.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ Neon, sửa worker để DB được ngủ khi không ai dùng | Không hết hạn, không phải chuyển DB | Sửa nhiều vòng lặp nền, chưa chắc đủ để nằm trong 100 CU-giờ | Được |
| **B. Render Postgres Free mới, chuyển sang DB Free mới trước mỗi lần hết hạn; Neon dự phòng (chọn)** | Không giới hạn giờ máy, chung mạng nội bộ Render với API, $0 | Mỗi 30 ngày phải chuyển DB (staging tắt khoảng 15 phút); quên thì DB bị khoá và mất dữ liệu như 09/12; phụ thuộc chính sách Free của Render | Được: `DATABASE_URL` là biến `sync: false` |
| C. Render Postgres trả phí | Không hết hạn, có PITR | Mẫu tạo DB mặc định $10,50/tháng; workspace chưa có thẻ | Được |
| Không làm gì | Không tốn công | Staging trả 500 từ khoảng 28/12 tới đầu kỳ Neon sau | — |

**Chọn B** vì là cách duy nhất miễn phí mà không vướng giới hạn giờ máy trong đợt S3, và staging đúng là môi trường thử nghiệm như Render ghi. Trade-off chấp nhận: phải nhớ chuyển DB trước 12/01/2027 và sau đó mỗi 30 ngày; chuyển theo thủ tục trong [staging.md](staging.md#sao-lưu-và-khôi-phục-bằng-script).

Cách làm ngày 13/12:
1. Tạo `freya-staging-db` trên dashboard (không qua Blueprint): Singapore, PostgreSQL 17, Free, DB `fashion_shop`, user `fashion_shop`. Render mặc định chọn PostgreSQL 18; phải chọn 17 vì `pg_dump` 17 không sao lưu được máy chủ 18. Render tự đổi tên DB thành `fashion_shop_txrf`.
2. Ghi `gitSha` từ `/api/healthz` (`cd1b6d7`, trùng `develop`) rồi Suspend `fashion-shop-api` lúc 20:49.
3. Sao lưu Neon và nạp vào Render bằng `pg_dump`/`pg_restore` 17.12 của Homebrew. Máy Mac không có `pwsh` nên không chạy được `tools/db/*.ps1`; dùng script bash tạm ngoài kho, đọc URL từ Keychain, không in URL. Nạp bằng `--no-owner --no-acl --single-transaction --exit-on-error`.
4. Bảo dán Internal Database URL vào `DATABASE_URL` ("Save only"). Resume lúc 21:00, rồi Manual Deploy `cd1b6d7`; bản mới live lúc 21:02.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi tạo DB Free mới mỗi 30 ngày có phải lách chính sách của Render không | Render ghi rõ Free dành cho thử nghiệm và hiện vẫn cho tạo mới; staging dùng đúng mục đích đó. Chính sách có thể đổi, ghi ở điều kiện xem lại |
| AI gợi ý | Claude Code (Opus 5.5, 13/12): giữ Neon làm dự phòng thay vì xoá; chọn PostgreSQL 17 thay vì 18 mặc định | giữ |
| AI sai | Claude Code: script tạm chỉ sao lưu schema `public`, thiếu `reporting` và `staging` mà migration gốc tạo (`20260924184146_ht02_final_baseline`). Lần nạp đầu còn lỗi `schema "public" already exists` vì dump `--schema=public` có lệnh `CREATE SCHEMA`; lỗi này đã rollback cả lượt | Bắt bằng log Render: worker báo cáo lỗi `relation "reporting.daily_revenue" does not exist`. Sửa bằng chép bổ sung hai schema lúc 21:03; script chính thức `pg-backup.psm1` vốn sao lưu đủ ba schema. Chưa cấp mã `H-NN` |
| AI sai | Claude Code: kế hoạch "Resume rồi deploy lại" không lường trước rằng Resume bật lại bản deploy cũ với biến cũ | Log Render: bản cũ nối Neon từ 21:01:40 tới khoảng 21:02:53, chạy seed và ghi snapshot báo cáo 981 vào Neon. Đã so dữ liệu, không mất gì (mục Bằng chứng). `staging.md` nay ghi Manual Deploy ngay sau Resume |

**Kết luận:** staging chạy trên Render Postgres Free `freya-staging-db` tới 12/01/2027; Neon giữ nguyên dữ liệu ngày 13/12 làm dự phòng.
**Bằng chứng (13/12, script và kết quả ngoài kho, chạy từ máy Bảo):**
- Bản sao lưu ở `../work/backups/staging-db/`:
  - `neon-staging-20261213-204941.dump`: 1 329 831 byte, SHA-256 `c6895908…`, 414 mục.
  - `neon-staging-reporting-staging-20261213-210351.dump`: 13 616 byte, SHA-256 `9448d74e…`.
- Số dòng mọi bảng và giá trị sequence của ba schema: 66 mục ở `public` cộng 7 bảng ở `reporting`/`staging`, khớp hai bên. Trong đó `products=300`, `product_variants=3515`, `users=4`, `orders=2`, `_prisma_migrations=39`.
- Khung DB (bảng, chỉ mục, ràng buộc, hàm, trigger, enum, extension): 504 đối tượng mỗi bên, `diff` rỗng.
- Dòng ghi sau lúc sao lưu: mỗi bên chỉ có phần seed khởi động tự ghi (thông báo chào quản trị cùng `event_key`, `updated_at` của brands/colors/sizes).
- Log deploy: `Datasource "db": PostgreSQL database "fashion_shop_txrf"`. Worker báo cáo tạo snapshot 982 thành công lúc 21:07:52.
- `GET /api/products` → 200, `total=300`. `pg_stat_activity`: Neon 0 kết nối khác, Render 9.

### Kết quả mong đợi → thực tế
Mong đợi: lượt CD kế tiếp trên `develop` xanh với DB mới; trước 12/01/2027 chuyển sang một DB Free mới, sao lưu trước ngày hết hạn.
Thực tế: (điền sau lượt CD kế tiếp và lần chuyển DB đầu tiên).

### Điều kiện xem lại
Render chặn tạo DB Free mới hoặc rút ngắn hạn; nhóm có thẻ hoặc ngân sách cho DB trả phí; chuyển máy chủ sang Azure (ND-07); worker được sửa để Neon nằm trong hạn mức. Nếu chốt mục này thì Bảo đổi dòng `Trạng thái` của ADR-209 thành `thay thế bởi ADR-220`.

<a id="adr-234"></a>
## 2026-12-18 · ADR-234 — Query mặc định của web không thử lại lỗi 4xx, vẫn thử lại một lần khi hết giờ; thân lỗi JSON sai hình không được coi là `ApiErrorBody`

**Loại:** quyết định · **Phạm vi:** web `core/queryClient.ts`, `core/http.ts`; mọi query không tự đặt `retry` (cả nhóm) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- `queryClient` thử lại mọi lỗi một lần, trừ 429 ([queryClient.ts:22 tại 88cb8c2](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/web/src/core/queryClient.ts#L22)): 400, 401, 403, 404, 409, 422 đều gọi máy chủ hai lần rồi khách mới thấy lỗi (BUG-022, issue #202).
- Luật "chỉ thử lại lỗi tạm thời" đã có ở `shouldRetryRequest` ([request-errors.ts:46](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/web/src/core/request-errors.ts#L46)) nhưng chỉ query tự gắn mới dùng (`grep -rn "retry: shouldRetryRequest" apps/web/src` → 12 chỗ). Hàm này coi `TimeoutError` như yêu cầu bị huỷ nên không thử lại.
- [ADR-115](../../LOG.md#adr-115) dựa vào lần thử lại sau 45 giây hết giờ để hai lần đọc dài hơn lúc staging thức dậy.
- `http.ts` ép mọi JSON lỗi thành `ApiErrorBody` ([http.ts:132-146 tại 88cb8c2](https://github.com/F-R-E-Y-A/fashion-shop/blob/88cb8c2/apps/web/src/core/http.ts#L132-L146)). JSON lạ từ proxy, ví dụ `{"error":"Bad Gateway"}`, ra `ApiError` thiếu `statusCode` và `message`: không được thử lại, câu báo rỗng.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. `retry: shouldRetryRequest` nguyên văn, như hướng sửa trong #202 | Một luật cho mọi query | Hết giờ không còn thử lại: lần đọc đầu sau khi staging ngủ báo lỗi sau 45 giây thay vì khoảng 91 giây, trái ADR-115 | Được |
| **B. `retryQuery`: theo `shouldRetryRequest`, riêng `TimeoutError` thử lại một lần (chọn)** | Bỏ thử lại 4xx và yêu cầu bị huỷ; giữ đúng ADR-115 | Hai luật cho hết giờ: query mặc định thử lại, query tự gắn `shouldRetryRequest` thì không | Được: một hàm trong `queryClient.ts` |
| C. Sửa `shouldRetryRequest` cho thử lại `TimeoutError` | Một luật | Đổi hành vi 12 query đã chọn không thử lại khi hết giờ, gồm màn quản trị có hạn 15 giây | Được |
| Không làm gì | Không đổi gì | Mỗi lỗi 4xx gọi hai lần; lỗi proxy ra câu rỗng | — |

**Chọn B** vì sửa đúng lỗi mà không phá điều ADR-115 đã tính. Trade-off chấp nhận: 409 tạm thời (ví dụ `CONCURRENT_UPDATE`) không còn tự thử lại; query nào cần thì tự đặt `retry`.

Thân lỗi kiểm từng trường thay vì ép kiểu. Không có `message` là chuỗi hay mảng chuỗi thì dựng lỗi `UNKNOWN` theo mã HTTP như khi thân không phải JSON: câu báo là "Không kết nối được tới máy chủ" và 5xx được thử lại một lần. Có `message` thì giữ câu; `statusCode` không phải số nguyên thì lấy mã HTTP, `code` không phải chuỗi thì `UNKNOWN`, thiếu `path` hay `timestamp` thì bù. Trang 502 JSON của nginx `{"statusCode":502,"code":"BAD_GATEWAY",...}` giữ nguyên mã và câu. Bản đầu đòi đủ cả ba trường mới nhận thân lỗi; `npm run check` đỏ năm bài web có thân lỗi giả thiếu `code` (`CartVariantSwitch.test.tsx`, `admin-promotions.test.tsx`), tức câu của máy chủ bị thay bằng "May chu tra ve ma 409". Máy chủ thật luôn gửi đủ ba trường (`AllExceptionsFilter`), nên kiểm từng trường không mất gì mà giữ được câu khi một proxy chỉ gửi `message`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5, 18/12): đọc ADR-115 thấy phương án A bỏ lần thử lại sau hết giờ, nên tách riêng `TimeoutError` | giữ |
| AI sai | Claude Code (Opus 5.5, 18/12): bản đầu bỏ cả thân lỗi chỉ vì thiếu `code`, làm mất câu của máy chủ | `npm run check` đỏ năm bài web; sửa sang kiểm từng trường |

**Kết luận:** query mặc định thử lại một lần với lỗi tạm thời (5xx, mất mạng, hết giờ), không bao giờ với 4xx hay yêu cầu bị huỷ.
**Bằng chứng:** bốn bài `BUG-022` trong `apps/web/src/core/http.test.ts`, đỏ ở `88cb8c2` và xanh sau khi sửa (`npx vitest run src/core/http.test.ts` trong `apps/web`). Link theo mã commit điền khi đẩy.

### Kết quả mong đợi → thực tế
Mong đợi: `npm run check` xanh; trên staging, mở một sản phẩm không tồn tại chỉ gọi `GET /api/products/:slug` một lần (DevTools, Network).
Thực tế: (điền sau khi đẩy lên staging).

### Điều kiện xem lại
Staging rời gói có máy chủ ngủ (bỏ ngoại lệ hết giờ, dùng nguyên `shouldRetryRequest`); nhiều query cần tự thử lại một mã 4xx; nhóm đổi luật thử lại ở [ADR-115](../../LOG.md#adr-115) hay [ADR-128](../../LOG.md#adr-128).

<a id="adr-241"></a>
## 2026-12-21 · ADR-241 — Trang web nhẹ đi: logo bản web, ảnh thẻ thu nhỏ qua Vercel có đường lùi, bảng cookie không dịch bố cục

**Loại:** quyết định · **Phạm vi:** web (`apps/web`: `index.html`, `vercel.json`, `core/image.ts`, khung cửa hàng, bảng cookie), cấu hình Vercel · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Lighthouse 13.9.1 giả lập di động trên staging 21/12 (`node tools/perf/lighthouse-staging.mjs --runs=3`, trung vị):

| Trang | Điểm | LCP | CLS | Tổng tải |
|---|---:|---:|---:|---:|
| `/` | 89 | 3,57 s | 0,005 | 3 082 KB |
| `/tim-kiem?q=ao khoac nu` | 72 | 6,42 s | 0,055 | 2 903 KB |
| `/san-pham/polo-nu-…` | 51 | 8,47 s | 0,552 | 2 880 KB |

- Logo và favicon là PNG gốc 1254–2172 px: `favicon.png` 867 KB, `symbol-espresso.png` 430 KB, `wordmark-espresso.png` 290 KB, tải trên mọi trang, tức 1,6 MB trong khoảng 3 MB ([index.html:17-18](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/index.html#L17-L18), [StoreLayout.tsx:22-23 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/src/app/StoreLayout.tsx#L22-L23)).
- CLS 0,55 của trang sản phẩm là một lần dịch của bảng cookie: bảng đặt `bottom` theo `--float-offset` ([CookieConsentBanner.module.css:7 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/src/features/policy/CookieConsentBanner.module.css#L7)), mà thanh mua chỉ đặt biến này sau khi trang có dữ liệu.
- Ảnh thẻ sản phẩm ở `buggy.yodycdn.com` có `srcSet` 400w/800w bằng `?width=` ([image.ts:40-41 tại 97afcac](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/src/core/image.ts#L40-L41)), nhưng kho ảnh bỏ qua tham số này: `curl` 20/12 ra cùng 1138×1516, cùng số byte. Ảnh thẻ trên trang tìm kiếm tới 211 KB.
- Trang tìm kiếm: ảnh LCP bắt đầu tải ở giây thứ 4,4 (`resourceLoadDelay` 4 186 ms), sau JS, sau API và sau kết nối mới tới kho ảnh.
- Phông Google chặn hiển thị khoảng 970 ms (mục `render-blocking-insight`); chưa xử lý trong lượt này, xem dưới.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Logo bản web WebP/PNG thu nhỏ, giữ tỉ lệ canvas (chọn)** | 1,6 MB còn khoảng 30 KB ở đầu trang; `viewBox` và mask không đổi | Thêm tám tệp sinh từ `tools/perf/brand-assets.mjs`; PNG gốc giữ làm nguồn | Được |
| **B. Bảng cookie né thanh mua bằng `transform` thay vì `bottom` (chọn)** | Cùng vị trí, không còn dịch bố cục | — | Được |
| **C. Ảnh thẻ, ô danh mục, ô dịp, bộ phối qua Vercel Image Optimization `/_vercel/image`, bật bằng `VITE_IMAGE_PROXY=vercel` trong `buildCommand`; lỗi (vd 402 khi vượt hạn mức) thì `retryOriginalImage` nạp ảnh gốc (chọn)** | Ảnh thẻ nhỏ cỡ chục KB, cùng nguồn với trang nên khỏi mở kết nối mới | Gói Hobby: 5 000 lần biến đổi, 300 000 lần đọc cache mỗi tháng; thử tải phải tránh ảnh | Được: bỏ biến trong `buildCommand` |
| D. Cloudinary fetch cho ảnh ngoài | CDN ảnh có sẵn | Tài khoản Free có hạn mức riêng; ảnh đi vòng thêm một nhà cung cấp | Được |
| E. Thu nhỏ cả ảnh trang chi tiết | Ảnh LCP trang chi tiết nhẹ hơn | 5 313 ảnh vượt 5 000 lần biến đổi mỗi tháng | Được |

**Chọn A, B, C.** Ảnh trang chi tiết vẫn tải thẳng từ kho ảnh, thêm `preconnect` tới `buggy.yodycdn.com` để bớt thời gian mở kết nối. Ước số lần biến đổi: 300 sản phẩm × 2 ảnh (chính, khi rê chuột) × 2 cỡ, cộng ô và bộ phối, khoảng 1 300, dưới hạn mức. `minimumCacheTTL` 31 ngày để ảnh đã biến đổi không bị biến đổi lại. Rewrite SPA loại trừ `/_vercel/` để chắc không nuốt đường ảnh.

Hai việc để lượt sau, cần Bảo quyết: tự host ba họ phông của trang khách (phải tải tệp phông về kho); cache API công khai ở Vercel (khách có thể thấy giá, tồn cũ tối đa vài chục giây, lợi ít khi API ấm đã khoảng 100 ms).

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Opus 5.5, 21/12): đo Lighthouse trước rồi mới sửa; báo cáo đầy đủ chỉ ra logo 1,6 MB và CLS do bảng cookie, hai thứ không có trong kế hoạch ban đầu | giữ |
| AI sai | Claude Code (Opus 5.5, 20/12): kế hoạch đầu ghi thêm `fetchpriority`, `aspect-ratio`, bỏ phông không dùng mà không đối chiếu mã; phần lớn đã có sẵn | Bảo hỏi lại; đổi bước thành "đo trước rồi mới sửa" |

**Kết luận:** sửa đúng ba chỗ đo thấy nặng nhất, mỗi chỗ có đường lùi; phông và cache API chờ quyết định.
**Bằng chứng:** `apps/web/src/core/image.test.ts` (mục ADR-241: proxy, đường lùi, độ rộng khớp `vercel.json`), `apps/web/src/app/security-headers.test.ts` (rewrite SPA, preconnect); `node tools/perf/brand-assets.mjs` in dung lượng trước/sau.

### Kết quả mong đợi → thực tế
Mong đợi: trên bản preview của PR, `/_vercel/image` trả WebP nhỏ; Lighthouse trang sản phẩm CLS dưới 0,1, tổng tải mỗi trang giảm khoảng 1,6 MB; trang tìm kiếm LCP giảm rõ.
Thực tế (preview của nhánh tại [74a46e0](https://github.com/F-R-E-Y-A/fashion-shop/commit/74a46e0), 21/12, Chrome máy tính DPR 2, đo bằng Performance API trong trang):
- Ảnh thẻ trang tìm kiếm đi qua `/_vercel/image`, Chrome chọn 800w, mỗi ảnh 13–65 KB WebP; mốc Lighthouse ghi cùng các ảnh đó 90–211 KB. Trang chủ 28 ảnh qua proxy, không ảnh hỏng; ô danh mục lấy 1200w. Mask hero 56 KB, logo đầu trang 8,9 KB và 14,7 KB.
- Đường lùi: đổi một ảnh sang URL proxy sai (`w=123`, Vercel trả 400) thì ảnh tự nạp bản gốc, bỏ `srcset`, không hiện chữ "Ảnh không khả dụng".
- Trang sản phẩm trên máy tính: bảng cookie không còn đi theo `bottom` (`transform` 0 vì máy tính không có thanh mua). Còn một lần dịch 0,095 của khung `.page` lúc dữ liệu về, đo y hệt trên staging ở 97afcac nên có từ trước, không thuộc quyết định này.
- Bản preview bị Vercel Authentication khoá: phải đăng nhập Vercel mới xem được, Lighthouse dòng lệnh không vào được. Số Lighthouse (LCP, CLS di động, tổng tải) đo lại trên staging sau khi gộp: (điền sau).

### Điều kiện xem lại
Vercel trả 402 hay báo gần hạn mức; nhóm chuyển ảnh sản phẩm sang Cloudinary hay kho có thu nhỏ sẵn; rời Vercel.
