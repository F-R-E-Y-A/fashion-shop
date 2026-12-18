---
title: Nền tảng — bản đồ
updated: 2026-12-16
status: đang làm
owner: Bảo
---
# Nền tảng dùng chung

**Chức năng:** Cửa vào của phần nền tảng: gồm những gì, tài liệu vận hành nào, trạng thái hôm nay, lộ trình còn lại tới bản 1.0.

| | |
|---|---|
| **Người sở hữu** | Bảo · `tools/`, `.github/`, `infra/`, `apps/api/src/{common,infra}`, `apps/web/src/{app,core,ui}` (bản đồ sở hữu ở [README docs](../../README.md) mục 1) |
| **Dòng việc** | HT-01 (Issue #1, pull request #2); các hạng mục `HT-` sau theo kế hoạch ở kho docs |

## Nền tảng gồm những gì

| Mảng | Ở đâu | Đọc thêm |
|---|---|---|
| Luật ranh giới ép bằng ESLint, kèm bộ kiểm cho chính luật | `tools/eslint/` | [code-tour.md](../../shared/code-tour.md) mục 4.1, 4.2 |
| Hook máy: định dạng khi commit, dạng commit, chặn đẩy thẳng | `tools/git/`, `package.json` mục `simple-git-hooks` | [git.md](../../shared/git.md) |
| CI bảy chặng (từ khi thêm chặng 7 kiểm thử đầu cuối Playwright) | `.github/workflows/ci.yml` | [code-tour.md](../../shared/code-tour.md) mục 5 |
| Tự triển khai môi trường thử | `.github/workflows/cd-staging.yml`, `render.yaml`, `apps/web/vercel.json` | [staging.md](staging.md) |
| Image Docker hai ứng dụng, chạy cả cụm trên máy | `apps/*/Dockerfile`, `infra/compose.prod.yml` | [staging.md](staging.md) mục cuối |
| Sao lưu và khôi phục DB môi trường thử | `tools/db/backup-db.ps1`, `tools/db/restore-db.ps1`, `tools/db/pg-backup.psm1` | [staging.md](staging.md) mục "Dữ liệu và backup" |
| Số liệu minh chứng rubric từ GitHub | `tools/evidence/github-metrics.mjs` | `npm run evidence:github` |

## Tài liệu vận hành

| Tệp | Trả lời câu gì |
|---|---|
| [staging.md](staging.md) | Dựng Render và Vercel lần đầu, luồng tự triển khai, sao lưu và khôi phục DB, xem log, quay về bản trước |
| [github-setup.md](github-setup.md) | Lệnh đã dùng để dựng hai kho GitHub; chạy lại khi phải dựng lại |
| [LOG.md](LOG.md) | Nền tảng đã đi qua những bản nào, đánh giá nào, số đo gì |

## Trạng thái hôm nay (16/12/2026)

- **CI bảy chặng chặn gộp vào `develop`.** Ruleset `develop-bat-buoc-review` (26305126) đang `active`, đọc bằng `gh api repos/F-R-E-Y-A/fashion-shop/rulesets` ngày 16/12; ND-08 và ND-11 trong [TECH_DEBT.md](../../TECH_DEBT.md) đã xử lý từ 01/11.
- **Môi trường thử đang chạy bản của `develop`.** Ngày 16/12 `/api/healthz` trả `gitSha` `4de21f2`, trùng đầu `develop`. Địa chỉ và cách vận hành ở [staging.md](staging.md).
- **DB môi trường thử hết hạn 12/01/2027.** Render Postgres Free `freya-staging-db`, phải tạo DB mới và khôi phục trước ngày đó ([ADR-220](LOG.md#adr-220), đề xuất; ND-07).
- **Runtime local có PostgreSQL, Redis và Mailpit** (`docker-compose.yml`). Seed chỉ nạp bảng tra cứu; Catalog thật cần bước nạp riêng, xem [products](../products/README.md).
- Trạng thái ngày 04/10 (PR #2 của HT-01, lượt CI đầu của PH-01 đợt 2, môi trường thử chưa lên) nằm trong lịch sử git của tệp này và ở [LOG.md](LOG.md).

## Lộ trình còn lại

Nguyên tắc: **cơ chế xong sớm, dịch vụ đến đúng tuần** ([LOG#adr-004](../../LOG.md#adr-004)). Dịch vụ chỉ thêm vào tuần phân hệ cần nó, trong cùng pull request.

| Thứ | Khi nào | Ai cần |
|---|---|---|
| Kho ảnh: tải ảnh lên, trả địa chỉ công khai | Khi feature đầu tiên cần tải ảnh; PH-01 tuần này dùng địa chỉ ảnh có sẵn nên chưa cần | Bảo, Tài |
| Nhật ký có cấu trúc và mã yêu cầu | HT-05 | Cả nhóm (ND-04) |
| Redis | Đã có từ PH3.4 cho rate limit; hàng đợi/tác vụ nền còn chờ HT-05 | Xác thực, gợi ý tìm kiếm |
| Meilisearch | Chưa dùng; UC-03.2 hiện dùng luật/từ điển trong API, ngưỡng nâng cấp ở ADR-019 | Bảo |
| Kiểu dữ liệu giao diện sinh từ OpenAPI | Khi ba phân hệ đầu chốt hợp đồng | Cả nhóm (ND-02) |
| Kiểm thử đầu cuối, kiểm thử tải | Tuần 9 và 10 | Duy |
| Chuyển môi trường thử sang Azure | Sau khi Render chạy ổn | Bảo (ND-07) |
| Phát hành, sao lưu, bàn giao | Cuối kỳ | Bảo |
