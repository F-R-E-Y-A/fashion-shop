---
title: Nhật ký quyết định toàn hệ thống
updated: 2026-11-29
status: đang dùng
owner: Bảo
---
# Nhật ký quyết định toàn hệ thống (chỉ thêm vào cuối)

Quyết định chạm cả nhóm: kiến trúc, công nghệ, cách làm việc, cách tổ chức tài liệu. Quyết định của một feature nằm trong `features/<x>/LOG.md` của feature đó; số `ADR` là một dãy chung cho mọi LOG.

- **Chỉ thêm vào cuối, không sửa mục cũ.** Sai thì thêm mục mới nói mục nào sai ở đâu. Ngoại lệ duy nhất: dòng `Trạng thái` (đề xuất → đã chốt → thay thế bởi → huỷ) và phần `Thực tế` khi có kết quả.
- **Chỉ người đổi trạng thái.** Agent viết mục mới ở trạng thái `đề xuất`.
- **Không có mục lục viết tay**, vì mục lục là phần phải sửa mỗi lần thêm. GitHub tự dựng mục lục từ tiêu đề (nút danh sách ở góc trên tệp); tìm nhanh bằng `grep -n "^## " docs/LOG.md docs/features/*/LOG.md`.
- Khuôn một mục: [shared/templates/LOG-entry.md](shared/templates/LOG-entry.md). Luật đầy đủ: [AGENTS.md](../AGENTS.md).

Năm mục đầu là năm tệp `docs/adr/adr-00N-*.md` cũ, chuyển nguyên văn ngày 24/09 theo [ADR-006](#adr-006); bản gốc đọc được ở commit `85a9d93`, link trong từng mục.

---

<a id="adr-001"></a>
## 2026-09-14 · ADR-001 — Dựng một khối module hóa, không dựng microservices

**Loại:** quyết định · **Phạm vi:** toàn hệ thống · **Trạng thái:** đã chốt · **Người quyết:** Cả nhóm, Bảo đề xuất · **Nguồn:** [docs/adr/adr-001-modular-monolith.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/adr/adr-001-modular-monolith.md), chuyển nguyên văn vào đây ngày 24/09

### Bối cảnh

Ba sinh viên, mười một tuần, mỗi người khoảng mười hai giờ một tuần vì ban ngày đi thực tập. Yêu cầu chấm gồm nghiệp vụ đầy đủ, tài liệu tốt, triển khai thật và thanh toán qua cổng thử nghiệm.

Ba người cần làm song song mà không giẫm chân nhau. Đây là lý do người ta hay nghĩ tới microservices.

### Quyết định

Dựng **một ứng dụng duy nhất, chia thành module có ranh giới rõ**. Mỗi phân hệ là một thư mục trong `apps/api/src/modules`, có controller, service và bảng dữ liệu riêng. Module gọi nhau bằng cách tiêm service, không gọi qua mạng.

### Lý do

Ranh giới giữa ba người là thứ chúng tôi cần, còn tách tiến trình thì không. Module của NestJS cho ranh giới đó ngay trong ngôn ngữ, thêm tệp `CODEOWNERS` là pull request chạm vào thư mục người khác tự động đòi người đó duyệt.

Microservices trả ranh giới đó với giá quá đắt cho quy mô này: phải dựng nhiều tiến trình, nhiều cơ sở dữ liệu, xử lý giao dịch phân tán, dựng hạ tầng theo dõi tương quan giữa các dịch vụ. Với mười hai giờ một tuần, phần lớn thời gian sẽ đổ vào hạ tầng thay vì vào nghiệp vụ mà hội đồng chấm.

Chọn một khối cũng giữ được đường lùi. Module nào về sau cần tách thì đã có sẵn ranh giới để tách.

### Hệ quả

Chấp nhận:

- Cả hệ thống lên xuống cùng nhau. Một lỗi nặng làm sập cả ứng dụng, nên phần chịu lỗi ở tuần 10 phải làm cho tử tế.
- Ba người dùng chung một cơ sở dữ liệu, nên phải có luật quyền sở hữu bảng, xem `docs/CONTRIBUTING.md`.

Được lại:

- Một lệnh chạy được cả hệ thống trên máy cá nhân.
- Gọi giữa các phân hệ là gọi hàm, có kiểm kiểu lúc biên dịch, không phải gọi mạng có thể hỏng.
- Một giao dịch cơ sở dữ liệu bao được nhiều bảng, nên không cần tới các mẫu bù trừ phức tạp.

### Phương án đã cân nhắc và bỏ

| Phương án | Vì sao bỏ |
|---|---|
| Microservices | Chi phí hạ tầng vượt xa lợi ích ở quy mô ba người, mười một tuần |
| Một khối không chia module | Không có gì ép ranh giới, ba người sẽ viết chồng lên nhau từ tuần thứ tư |
| Mỗi người một ứng dụng riêng | Không ghép được thành một sản phẩm để demo |

---

<a id="adr-002"></a>
## 2026-09-14 · ADR-002 — Dùng PostgreSQL làm cơ sở dữ liệu duy nhất

**Loại:** quyết định · **Phạm vi:** toàn hệ thống · **Trạng thái:** đã chốt · **Người quyết:** Cả nhóm · **Nguồn:** [docs/adr/adr-002-postgresql-duy-nhat.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/adr/adr-002-postgresql-duy-nhat.md), chuyển nguyên văn vào đây ngày 24/09

### Bối cảnh

Hội đồng chấm rất kỹ sơ đồ quan hệ thực thể, nên bắt buộc phải có cơ sở dữ liệu quan hệ. Câu hỏi đặt ra là có cần thêm MongoDB cho phần dữ liệu sản phẩm nhiều thuộc tính và phần dữ liệu thu thập được hay không.

### Quyết định

Chỉ dùng **PostgreSQL**. Không thêm MongoDB.

### Lý do

Thứ được cho là điểm mạnh của MongoDB ở đây là lưu dữ liệu hình dạng không cố định. Postgres làm được việc đó bằng kiểu `JSONB` kèm chỉ mục `GIN`, mà vẫn giữ nguyên ràng buộc khóa ngoại và giao dịch cho phần còn lại.

Thêm một cơ sở dữ liệu thứ hai thì phải đồng bộ hai nơi, và sơ đồ quan hệ thực thể sẽ thủng một mảng, đúng chỗ hội đồng nhìn kỹ nhất.

Phần tìm kiếm sau này dùng Meilisearch, nhưng đó là **chỉ mục dẫn xuất**, dựng lại được từ Postgres bất cứ lúc nào, không phải nơi lưu trữ gốc. Nguồn sự thật vẫn chỉ có một.

### Hệ quả

Chấp nhận:

- Dữ liệu thu thập thô phải nằm trong một schema riêng tên `staging`, tách khỏi bảng nghiệp vụ.
- Truy vấn trên `JSONB` phải có chỉ mục đúng, nếu không sẽ chậm. Phần đo và tối ưu nằm ở HT-08 tuần 9.

Được lại:

- Một sơ đồ quan hệ thực thể duy nhất, đầy đủ, đúng thứ hội đồng đòi.
- Một giao dịch bao được nhiều bảng, cần thiết cho luồng đặt hàng và thanh toán.
- Một chỗ để sao lưu và phục hồi, việc của HT-08 tuần 10 nhẹ đi.

---

<a id="adr-003"></a>
## 2026-09-14 · ADR-003 — Máy chủ chạy NestJS dạng ESM, Prisma 7 dùng adapter

**Loại:** quyết định · **Phạm vi:** toàn hệ thống · **Trạng thái:** đã chốt · **Người quyết:** Bảo · **Nguồn:** [docs/adr/adr-003-nestjs-esm-prisma7.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/adr/adr-003-nestjs-esm-prisma7.md), chuyển nguyên văn vào đây ngày 24/09

### Bối cảnh

Khi dựng khung tuần 1, hai phiên bản thư viện mới buộc phải đổi cách viết so với phần lớn hướng dẫn đang có trên mạng. Ghi lại đây để hai bạn không mất thời gian tra rồi làm theo bài cũ.

### Ba điều đã đổi

**Một. NestJS 12 chỉ còn bản ESM.** Gói `@nestjs/common` khai báo `"type": "module"`, không còn chạy được kiểu CommonJS. Hệ quả trong mã của chúng ta:

- `apps/api/package.json` có `"type": "module"`.
- `tsconfig.json` đặt `module` và `moduleResolution` đều là `node16`.
- **Mọi import tương đối phải ghi đuôi `.js`**, kể cả khi tệp thật là `.ts`. Ví dụ `import { ProductsService } from './products.service.js'`. Nhìn lạ nhưng đây là luật của ESM, không phải gõ nhầm.

**Hai. Prisma 7 không nhận `url` trong khối `datasource` nữa.** Đường kết nối tách làm hai chỗ:

- Lệnh dòng lệnh như `migrate`, `db seed`, `studio` đọc `prisma.config.ts`.
- Ứng dụng lúc chạy nhận một adapter, ở đây là `PrismaPg`, xem `src/common/prisma/prisma.service.ts`.

**Ba. Prisma Client sinh ra mã TypeScript vào `src/generated/prisma`,** không nằm trong `node_modules` như trước. Thư mục này không đưa lên git, ai kéo mã về phải chạy `npm run db:generate` một lần. Bước này đã nằm sẵn trong `npm run setup` và trong CI.

### Vài chỗ nhỏ đã chốt kèm

- **Phiên bản ghim.** Thẻ `latest` của Prisma trên npm đang trỏ vào bản thử nghiệm 8.0.0-rc, nên `prisma` ghim đúng 7.10.0 cho khớp `@prisma/client`. TypeScript ghim dải `~6.0.2` vì công cụ dựng của Nest 12 dùng TypeScript 6; để npm tự chọn sẽ ra TypeScript 7 và hai trình biên dịch sẽ cho kết quả khác nhau.
- **`tsx` chỉ dùng cho tệp seed.** Node 24 chạy thẳng TypeScript được, nhưng không tự đổi đuôi `.js` trong import thành `.ts`, mà mã Prisma sinh ra lại viết như vậy. `tsx` xử lý đúng chỗ đó. Mã ứng dụng không dùng `tsx`, vẫn dựng bằng `nest build`.
- **Cổng chạy.** API ở 3001 và giao diện ở 5174, lệch khỏi mặc định 3000 và 5173 vì hai cổng đó đang bị ứng dụng khác trên máy chiếm. Đổi trong `.env` và `apps/web/vite.config.ts` nếu máy bạn khác.

### Hệ quả

Chấp nhận: hướng dẫn NestJS và Prisma tìm thấy trên mạng phần lớn viết cho bản cũ, chép nguyên vào sẽ lỗi. Khi bí thì đọc module mẫu `products` trước, đó mới là mẫu đúng của dự án này.

Được lại: đứng trên bản hiện hành, không phải nâng cấp giữa chừng khi đang chạy nước rút.

---

<a id="adr-004"></a>
## 2026-09-19 · ADR-004 — Ép ranh giới và chất lượng bằng máy, không bằng lời nhắc

**Loại:** quyết định · **Phạm vi:** toàn hệ thống · **Trạng thái:** đã chốt · **Người quyết:** Bảo · **Nguồn:** [docs/adr/adr-004-co-che-chat-luong.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/adr/adr-004-co-che-chat-luong.md), chuyển nguyên văn vào đây ngày 24/09

### Bối cảnh

Từ Thứ Hai 21/09, ba người cùng viết mã vào một kho, mỗi người khoảng mười hai giờ một tuần, trong mười một tuần. Ba luật làm việc đã được viết ra từ 13/09 trong `CONTRIBUTING.md`: một phân hệ do một người làm trọn, không ai ghi vào bảng của người khác, controller không gọi thẳng Prisma.

Vấn đề là ba luật đó tồn tại dưới dạng **lời nhắc trong tài liệu**. Tới tuần thứ tư, khi ai cũng vội, lời nhắc trong tài liệu thua đường tắt trong mã.

Thêm một ràng buộc nữa: rubric của khoa chấm 25 trên 100 điểm cho những thứ chỉ tích luỹ được theo thời gian, gồm nhật ký AI đối chiếu với commit, tỷ lệ tuần có commit, tỷ lệ thay đổi qua pull request có duyệt, số chặng trong pipeline, số lần triển khai tự động. Những con số này không nhồi được vào tuần cuối.

### Quyết định

**Mọi luật nào máy kiểm được thì máy kiểm, ngay trong sprint 1.** Cụ thể:

1. **Luật ranh giới viết thành luật ESLint cục bộ** trong `tools/eslint/boundaries.mjs`, thông báo lỗi bằng tiếng Việt chỉ thẳng luật nào bị phạm.
2. **Chính luật đó có bộ kiểm riêng**, `tools/eslint/verify-boundaries.mjs`, chạy trong CI.
3. **Kiểm thử hai tầng có khuôn mẫu sẵn** để chép: đơn vị với Prisma giả, và qua HTTP thật trên Postgres riêng.
4. **CI sáu chặng** chặn gộp: định dạng và lint, kiểm kiểu và dựng, kiểm thử đơn vị, migration và kiểm thử HTTP, quét bí mật và thư viện, dựng image rồi chạy thử.
5. **Hook ở máy** chặn commit sai quy ước và chặn đẩy thẳng vào nhánh chung.
6. **Nhật ký AI nằm trong kho**, mỗi commit có phần AI sinh mang dòng `AI-Assisted`, tra được bằng `git log --grep`.

### Lý do

Ranh giới là thứ duy nhất cho phép ba người viết song song mà không chờ nhau. Ép nó ở khâu duyệt pull request nghĩa là phát hiện sau khi mã đã viết xong, lúc đó sửa rất đắt và người duyệt ngại nói. Ép ở khâu lint nghĩa là biết ngay khi vừa gõ, lúc đó sửa là hai phút.

Bộ kiểm cho chính luật ranh giới nghe có vẻ thừa, nhưng một luật lint âm thầm hỏng thì tệ hơn là không có luật: cả nhóm vẫn tin rằng ranh giới đang được giữ. Tám trường hợp trong bộ kiểm là tám điều đã kiểm chứng tự tay, không phải giả định.

Nhật ký AI để trong kho thay vì trên Notion vì rubric đòi **đối chiếu được với lịch sử commit**. Bằng chứng phải nằm cùng chỗ với thứ nó chứng minh.

Về nguyên tắc chung, mượn đúng một câu để tự nhắc: **gọn trước, luôn sẵn sàng mở rộng.** Cơ chế thì xong sớm vì ba người sẽ chép nó suốt mười một tuần. Dịch vụ thì đến đúng tuần mà phân hệ sở hữu nó cần tới.

### Hệ quả

Chấp nhận:

- Mỗi pull request phải qua sáu chặng, mất vài phút. Đổi lại lỗi bị bắt ở máy CI chứ không ở buổi ghép Chủ Nhật.
- Luật ranh giới là mã tự viết nên phải tự bảo trì. Đã trả giá đó có ý thức: một luật cục bộ 150 dòng rẻ hơn kéo về một plugin lớn rồi phải uốn cấu hình theo nó.
- Thêm một phân hệ tốn thêm vài dòng cấu hình: một dòng trong `app.module.ts`, một dòng trong `routes.tsx`, một tệp `index.ts`, vài dòng trong `CODEOWNERS`.

Được lại:

- Người mới đọc thông báo lỗi là biết phạm luật nào, không phải đi hỏi.
- Bốn con số rubric chấm bắt đầu được đếm từ tuần đầu chứ không phải tuần cuối.
- Khi tách phân hệ thành dịch vụ riêng về sau, ranh giới đã được giữ sạch suốt quá trình nên việc tách là chuyện cắt theo đường đã vạch.

### Phương án đã cân nhắc và bỏ

| Phương án | Vì sao bỏ |
|---|---|
| Chỉ ghi luật trong `CONTRIBUTING.md`, tin nhau | Đây là hiện trạng từ 13/09. Không có gì ngăn đường tắt vào tuần bận |
| Dùng plugin `eslint-plugin-boundaries` có sẵn | Cấu hình theo mô hình thẻ và loại của nó, không khớp mô hình "một phân hệ một người"; thông báo lỗi tiếng Anh chung chung, không chỉ được luật nào của nhóm bị phạm |
| Tách mỗi phân hệ thành một gói riêng trong `packages/` để ép ranh giới bằng ranh giới gói | Đúng về cơ chế nhưng quá nặng cho ba người: mỗi gói một `package.json`, một `tsconfig`, một nhịp dựng. Để dành cho lúc thật sự có ứng dụng thứ hai |
| Chạy SonarQube hoặc SonarCloud để phân tích tĩnh | Kho riêng tư nên bản miễn phí không dùng được; ESLint cộng báo cáo độ phủ đã phủ đúng những chỉ số rubric hỏi |
| Đặt ngưỡng độ phủ kiểm thử ngay bây giờ | Chưa có mã nghiệp vụ thì con số chỉ là hình thức. Xuất báo cáo trước, ngưỡng do Duy chốt ở S2 |

---

<a id="adr-005"></a>
## 2026-09-20 · ADR-005 — Gộp pull request bằng merge commit, không dùng squash

**Loại:** quyết định · **Phạm vi:** toàn hệ thống · **Trạng thái:** đã chốt · **Người quyết:** Bảo, sau khi phản biện cấu hình ban đầu · **Nguồn:** [docs/adr/adr-005-merge-commit.md tại 85a9d93](https://github.com/F-R-E-Y-A/fashion-shop/blob/85a9d93/docs/adr/adr-005-merge-commit.md), chuyển nguyên văn vào đây ngày 24/09

### Bối cảnh

Cấu hình ban đầu của kho mã đặt squash làm cách gộp duy nhất, với ba lý do nghe hợp lý: lịch sử `develop` đọc như danh sách việc đã xong; hai bạn không cần biết `git rebase -i`; và gỡ một phân hệ hỏng chỉ mất một lệnh `git revert`.

Bảo đặt lại câu hỏi: lịch sử sạch đến mức mỗi tuần chỉ có ba commit thì **có đáng ngờ không**, khi hội đồng cần thấy quá trình làm việc, và khi tài liệu của nhóm đang trích dẫn mã commit để đối chiếu?

Câu hỏi đó đúng, và nó phơi ra một khiếm khuyết thật.

### Khiếm khuyết đã đo được

**Squash xoá commit hằng ngày khỏi nhánh chính.** Dựng một kho thử mô phỏng một tuần làm việc của một người, năm commit từ 22/09 tới 26/09, rồi gộp theo hai cách:

| Cách gộp | Số commit còn thấy trên `develop` | Ngày làm việc |
|---|---|---|
| Squash | 1 | Chỉ còn ngày gộp là 27/09 |
| Merge commit | 6 | Giữ nguyên 22, 23, 24, 25, 26/09 |

**Tài liệu của nhóm sẽ trỏ vào commit không còn tồn tại.** Sổ lỗi AI trong kho tài liệu đang trích dẫn ba mã commit tổng cộng chín lần: `44e3d57` ba lần, `c9a015a` bốn lần, `6a5e623` hai lần. Cả ba đều nằm trên nhánh `feature/platform`, chưa có trên `develop`. Squash sẽ gom chúng thành một commit mang mã hoàn toàn mới.

Commit gốc không mất hẳn, GitHub vẫn giữ chúng gắn với pull request. Nhưng `git clone` **không** tải các tham chiếu đó về. Hệ quả: hội đồng clone kho mã rồi chạy `git show c9a015a` sẽ không tìm thấy, trong khi tài liệu nộp kèm khẳng định mã đó tồn tại.

Rubric gọi tình huống này là **quy tắc chặn G4**: kê khai trong nhật ký sử dụng AI mâu thuẫn với lịch sử Git, tiêu chí TC2.3 nhận 0 điểm và kích hoạt quy trình xác định đạo văn ở Mục 6. Đây là rủi ro nặng nhất mà một lựa chọn cấu hình có thể gây ra.

### Quyết định

Gộp pull request bằng **merge commit**. Tắt hẳn squash và rebase trên cả hai kho.

```
gh repo edit <kho> --enable-merge-commit=true --enable-squash-merge=false --enable-rebase-merge=false --delete-branch-on-merge=true
```

Hai góc nhìn vào cùng một lịch sử, chọn bằng một tham số:

```bash
git log --first-parent --oneline develop   # danh sach moc viec lon
git log --oneline develop                  # toan bo commit hang ngay
```

### Lý do

**Không mất gì so với squash.** Ba lý do ban đầu đều được giữ nguyên:

| Lý do ban đầu | Merge commit có đáp ứng không |
|---|---|
| Lịch sử `develop` đọc như danh sách việc đã xong | Có. `git log --first-parent` cho đúng góc nhìn đó, đã kiểm |
| Hai bạn không cần biết `git rebase -i` | Có. Merge commit cũng không đòi rebase. Lý do này vốn không phân biệt hai cách |
| Gỡ một phân hệ hỏng bằng một lệnh | Có. `git revert -m 1 <mã merge commit>` gỡ trọn cả nhánh, đã kiểm, mã thoát 0 |

**Được thêm ba thứ.** Ngày làm việc thật được giữ, nên chỉ số "tỷ lệ tuần có commit" phản ánh đúng quá trình. Mã commit trích trong tài liệu vẫn hợp lệ sau khi gộp. Và người đọc thấy được một phân hệ được làm trong bao nhiêu ngày, theo thứ tự nào.

**Nguyên tắc rút ra, áp cho cả dự án:** thứ gì là bằng chứng thì không được tối ưu cho đẹp. Lịch sử Git ở đồ án này không chỉ là công cụ của người viết mã, nó là hồ sơ nộp kèm. Làm nó gọn bằng cách xoá bớt là làm hỏng chính thứ nó phải chứng minh.

### Hệ quả

Chấp nhận:

- `git log develop` không còn phẳng, các commit của ba người đan xen theo ngày. Đổi lại có `--first-parent` khi cần gọn, và `--graph` khi cần thấy hình dạng nhánh.
- Số commit trên `develop` sẽ lên tới hàng trăm vào cuối kỳ. Đó là con số đúng, không phải con số xấu.

Được lại:

- Mọi mã commit trích trong tài liệu vẫn tra được sau khi gộp, bằng một lần `git clone` bình thường.
- Chỉ số tuần có commit và độ trải đều của công việc đo được trực tiếp trên nhánh chính.

Vẫn an toàn khi xoá nhánh sau khi gộp: merge commit khiến mọi commit của nhánh thành tổ tiên của `develop`, nên xoá tên nhánh không mất commit nào. Khác hẳn trường hợp squash.

### Phương án đã cân nhắc và bỏ

| Phương án | Vì sao bỏ |
|---|---|
| Squash cho mọi pull request | Xoá commit hằng ngày khỏi nhánh chính, làm hỏng mã commit đã trích trong tài liệu, rơi vào quy tắc chặn G4 |
| Bật cả squash lẫn merge commit, ai thích dùng gì thì dùng | Ba người sẽ chọn khác nhau, lịch sử thành nửa nọ nửa kia, và không ai biết mã commit nào còn hợp lệ |
| Rebase rồi gộp nhanh | Giữ được commit nhưng viết lại toàn bộ mã commit của chúng, tức là phá đúng thứ ADR này muốn bảo vệ. Lại còn đòi hai bạn thạo rebase |
| Squash nhưng giữ lại nhánh, không xoá | Commit vẫn còn nhưng nằm ngoài nhánh chính, muốn tìm phải biết trước tên nhánh. Cuối kỳ có hơn ba mươi nhánh treo |

---

## 2026-09-24 · Hai chỗ trong ADR-003 và ADR-004 không còn đúng với mã

**Loại:** đính chính · **Phạm vi:** ADR-003, ADR-004 · **Commit:** cùng pull request với [ADR-006](#adr-006)

Hai mục trên chuyển nguyên văn nên giữ nguyên chữ; chỗ lệch ghi ở đây theo luật "sai thì thêm mục mới".

| Mục | Viết gì | Thật ra | Bằng chứng |
|---|---|---|---|
| ADR-003, phần "Hai" | Adapter ở `src/common/prisma/prisma.service.ts` | Ở `apps/api/src/infra/prisma/prisma.service.ts`, dời từ bản 0.3 | [c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/commit/c9a015a); [features/platform/LOG.md](features/platform/LOG.md) mục 19/09 |
| ADR-004, quyết định 6 | Nhật ký AI nằm trong kho mã; commit đánh dấu bằng dòng `AI-Assisted` | Nhật ký AI nằm ở kho docs từ khi tách hai kho 19/09. Dấu **bắt buộc** là `Co-Authored-By:`, còn `AI-Assisted:` chỉ là ghi chú phạm vi | `ai-log/README.md` trong [kho docs](https://github.com/F-R-E-Y-A/docs), commit `cf1ca1a` của kho đó |

Phần lý do của ADR-004 (bằng chứng phải nằm cùng chỗ thứ nó chứng minh) vẫn đứng: kho docs đối chiếu được với lịch sử commit của kho mã qua dòng `Co-Authored-By`.

---

<a id="adr-006"></a>
## 2026-09-24 · ADR-006 — Tài liệu theo tính năng, một LOG thay thư mục ADR, và chỉ còn bốn họ mã

**Loại:** quyết định · **Phạm vi:** toàn bộ `docs/`, `AGENTS.md`, mẫu pull request và Issue, chú thích mã trỏ tới tài liệu · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** nhánh `task/docs-restructure` gộp vào `feature/platform`

### Hiện trạng

Đo trên `develop` (`892cf12`), trước khi dời (`git ls-tree`, `wc -l`, `grep -rhoE`):

- 23 tệp `.md`, 2603 dòng; 13 mục ở gốc `docs/`; 4 tệp vượt 300 dòng.
- **Mã trùng nghĩa.** Danh mục use case của Duy dùng `PH-01` cho *Tài khoản*; Issue của sprint S2 dùng `PH1` cho *Trưng bày sản phẩm*. [products/README.md:3](../apps/api/src/modules/products/README.md#L3) ghi `PH-14 (S8)` cho quản trị sản phẩm, trong khi danh mục ghi `PH-14` là *Đổi trả*. Tổng cộng 11 hệ mã sống trong kho: `UC-NN`, `PH-NN(.m)`, `PHn`, `HT-NN`, `ND`, `ADR`, `AC`, `BR`, `E`, `R`, `H`.
- **Lý do nằm rải bốn nơi:** năm tệp `adr/`, `PLATFORM_ROADMAP.md` 424 dòng trộn đánh giá với kế hoạch, bảng "vì sao" trong `README.md` gốc, và các đặc tả.
- **Luật tài liệu nằm trong `docs/README.md`**, không có tệp luật nào mà các agent tự đọc, trong khi nhóm đã dùng ít nhất hai agent khác nhau.
- **Đặc tả lệch mã và lệch Issue:** hình dạng API `{ data, meta }` và `snake_case` so với `toPage()` trong mã; `test-strategy.md` ghi Jest trong khi kho dùng Vitest.

### Tiêu chí, xếp hạng

1. Mỗi nội dung có đúng một chỗ, chỗ khác dẫn link.
2. Ba người sửa tài liệu song song không đụng nhau khi gộp.
3. Hội đồng truy vết được: use case → bài kiểm thử → commit, quyết định → lý do.
4. Ít thứ phải học nhất.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Mỗi feature một README 7 phần + LOG, thêm `shared/LOG.md`, giữ `adr/` | Ít tệp nhất | README vượt 300 dòng ngay (phần nghiệp vụ của Duy đã 280–386 dòng); `shared/LOG.md` trùng vai `adr/` | Được |
| **B. `shared/` + `features/<module>/` (README, use-cases, LOG), một dãy ADR trong các LOG, bốn họ mã, `AGENTS.md` (chọn)** | Một nơi cho mỗi câu hỏi; tệp của ai nằm trong thư mục của người đó; agent nào cũng đọc cùng một bộ luật | Một lần dời tệp và sửa link; mọi người học lại chỗ để tài liệu | Được, bằng `git mv` ngược |
| C. Giữ cây cũ, chỉ thêm `LOG.md` cạnh `ba/uc-*.md` | Rẻ nhất, không đổi link | Nội dung một feature vẫn rải ở `ba/`, README module, `api-conventions`; mã vẫn trùng nghĩa | Được |
| Không làm gì | Không tốn công | Mã `PH-01` và `PH1` tiếp tục bị hiểu nhầm; lý do tiếp tục rải | — |

**Chọn B.** Thắng ở tiêu chí 1 và 2; tiêu chí 4 thua A một chút vì có thêm `use-cases.md`, chấp nhận vì cắt đặc tả của Duy ra khỏi README là việc lớn hơn nhiều.

Chi tiết đã làm:

- **Cây mới:** gốc `docs/` còn `README` (đọc 15 phút), `LOG`, `CONTRIBUTING`, `TECH_DEBT`; `shared/` giữ quy ước dùng chung; `features/{products,auth,inventory,platform}/`. Dời bằng `git mv` trong một commit riêng không sửa nội dung, để `git log --follow` còn thấy tác giả gốc.
- **Hệ mã còn bốn họ:** việc `PHn` và `HT-NN` (Issue là nguồn), use case `UC-NN.m` cùng `/ACk /BRk /Ek`, quyết định `ADR-NNN` một dãy chung, nợ `ND-NN`. Danh mục use case của Duy (pull request #9, chưa gộp) đang dùng `PH-NN.m`; đổi thành `UC-NN.m` khi Duy sửa pull request hoặc ngay sau khi gộp, không sửa hộ trong nhánh này.
- **Gỡ khỏi kho, đọc lại ở commit `85a9d93`:** năm tệp `adr/` (chuyển nguyên văn lên đầu tệp này), `PLATFORM_ROADMAP.md` (chưng cất vào [features/platform/LOG.md](features/platform/LOG.md) và [README](features/platform/README.md) của nền tảng), `ba/uc-diagram-nhap.md` (bản nháp 13/09 dùng mã `UC-` cũ; sơ đồ thay thế là `uc-tong-quan` trong pull request #9 của Duy).
- **`AGENTS.md` ở gốc kho** giữ mười luật tài liệu và bảng hệ mã; `CLAUDE.md` chỉ trỏ vào đó. Mô hình lấy từ cách làm tài liệu theo tính năng Bảo đang dùng ở nơi làm việc, bỏ phần hợp đồng API viết tay vì dự án này có Swagger sinh từ mã.
- **`tools/docs/lint.mjs`** kiểm frontmatter, dòng Chức năng, trần dòng, link gãy, neo ADR và số ADR trùng. **Chạy tay** bằng `npm run docs:lint`, chưa gắn hook hay CI: nhóm chưa viết tay theo luật này lần nào, tự động hoá trước thì giấu mất chỗ cần hiểu.
- **Chỗ lệch với mã đã sửa trong tài liệu:** mẫu pull request (dấu `Co-Authored-By`), mô tả nhãn `ai-error` trong `tools/github/bootstrap-repo.sh`. Chỗ lệch trong tệp của Duy (`test-strategy.md` ghi Jest, nhãn và nhánh sai) đưa vào review pull request #9.
- **Không chứa pull request #9.** Nhánh dựng từ `develop` (`892cf12`); tệp của Duy vào kho qua chính pull request của Duy, để Duy tự sửa và giữ tên tác giả.

### Kết quả mong đợi → thực tế

Mong đợi: `npm run docs:lint` 0 lỗi; `npm run check` vẫn xanh; ít tệp ở gốc hơn; không còn mã trùng nghĩa.

Thực tế, đo sau khi dời trên cùng nhánh:

| Chỉ số | Trước | Sau |
|---|---|---|
| Tệp `.md` trong `docs/` | 23 | 27 (thêm README và LOG cho bốn feature, ba mẫu, chuẩn giao diện, LOG chung; gỡ 5 ADR, lộ trình, bản nháp) |
| Dòng `.md` trong `docs/` | 2603 | 2556 (lộ trình 424 dòng chưng cất còn một mục LOG; thêm tệp đọc 15 phút) |
| Mục ở gốc `docs/` | 13 | 6 |
| Tệp vượt 300 dòng, không tính LOG | 4 | 2, ghi ở mục Tạm thời của AGENTS.md |
| Hệ mã sống trong kho mã | 11 | 4 họ |
| `npm run docs:lint` | chưa có | 30 tệp đạt, 2 cảnh báo đúng hai tệp Tạm thời |

### Việc còn lại, không chặn gộp

- Pull request #9: Duy đặt tệp theo cây mới (`shared/use-case-index.md`, `shared/diagrams/`, `features/<module>/use-cases.md`), đổi mã `PH-NN.m` thành `UC-NN.m`, xuất lại ảnh draw.io với nhãn mới.
- Tài soát [features/auth/](features/auth/README.md) và [data-model.md](shared/data-model.md).
- Mô tả nhãn `ai-error` trên GitHub vẫn trỏ `docs/ai-log/…`; sửa bằng `gh label edit ai-error -R F-R-E-Y-A/fashion-shop --description "Loi do AI sinh, ghi vao ai-log/hallucinations.md o kho docs"`.

### Điều kiện xem lại

Cuối S4 (11/10). Nếu ba LOG feature đều có mục do chính chủ viết và `docs:lint` sạch mà không ai nhắc, gắn `docs:lint` vào hook `pre-commit` rồi vào CI. Nếu LOG vẫn trống, luật đang quá nặng với ba người, rút bớt.

---

<a id="adr-009"></a>
## 2026-09-24 · ADR-009 — Kiểu riêng của feature viết bằng CSS Modules, token giữ trong một tệp

**Loại:** quyết định · **Phạm vi:** `apps/web`, cả ba người · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi PH1 chuyển trang sản phẩm)

### Hiện trạng

Toàn bộ kiểu nằm trong một tệp [styles.css](../apps/web/src/styles.css), 226 dòng (`wc -l`), chú thích đầu tệp ghi đây là bản 0.1. Tuần này ba người cùng viết giao diện: trang sản phẩm (PH1), trang giỏ hàng (PH2), trang đăng nhập (PH3). Cùng sửa một tệp CSS thì xung đột gộp mỗi tuần, và class `.card` của người này đè class `.card` của người kia mà không ai được báo.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Tiếp tục một `styles.css` chung | Không học gì mới | Xung đột gộp hằng tuần; đè class âm thầm | — |
| B. Mỗi feature một tệp `.css` thường, class có tiền tố tên feature | Tách tệp, hết xung đột gộp | Tiền tố là lời nhắc, máy không kiểm; quên một lần là đè | Được |
| **C. CSS Modules: `<Tên>.module.css` cạnh thành phần (chọn)** | Vite tự đổi tên class theo tệp nên **không thể** đè nhau; không cài gì, `vite/client` đã khai kiểu | Viết `className={styles.card}` thay vì chuỗi; class cũ phải chuyển dần | Được |
| D. Tailwind | Không phải đặt tên class | Thêm một thư viện và một cách viết cả nhóm phải học giữa sprint | Được nhưng tốn |

**Chọn C**, cùng nguyên tắc với [ADR-004](#adr-004): thứ gì máy ép được thì để máy ép. Token màu, bo góc, phông vẫn ở `styles.css` để có một nguồn; chuẩn dùng ở [shared/design.md](shared/design.md).

### Kết quả mong đợi → thực tế

Mong đợi: tới cuối S2 không có xung đột gộp nào ở tệp CSS; không có mã màu gõ trực tiếp trong tệp `.module.css` (`grep -rn "#[0-9a-fA-F]\{3,6\}" apps/web/src/features` rỗng).
Thực tế: (điền sau Chủ Nhật 27/09).

### Điều kiện xem lại

Nếu nhóm quyết dùng một thư viện thành phần có sẵn cho trang quản trị, xem lại cùng lúc.

---

## 2026-09-24 · Mã dòng việc đổi sang `PH-NN` theo báo cáo tuần

**Loại:** thay đổi · **Phạm vi:** hệ mã trong [ADR-006](#adr-006), toàn bộ tài liệu và chú thích mã · **Commit:** cùng nhánh `task/docs-restructure` gộp vào `feature/platform`

Báo cáo tuần của Bảo ngày 24/09 đánh số ba dòng việc tuần S2 là **PH-01 Khám phá sản phẩm** (Bảo), **PH-02 Giỏ hàng** (Duy), **PH-03 Xác thực và nạp dữ liệu sản phẩm** (Tài). ADR-006 viết `PHn` theo tiêu đề Issue ngày 20/09 (`PH1`–`PH3`, cùng thứ tự). Từ nay mã việc viết `PH-NN`; phạm vi commit viết thường `feat(ph-01)`; nhánh `feature/ph-01-<tên>`.

Chữ `PH` từng mang ba nghĩa, nên phải ghi rõ để tránh nhầm:

| Nguồn | PH-01 là | PH-03 là |
|---|---|---|
| Bảng phân hệ cũ trong `ke-hoach/PhanCongCongViec.md` §3.1.4 (kho docs) | Tài khoản và xác thực | Khám phá sản phẩm |
| Danh mục use case của Duy, pull request #9 (đổi thành `UC-NN.m` khi gộp) | Tài khoản và xác thực | Khám phá sản phẩm |
| **Báo cáo tuần 24/09, dùng từ nay** | **Khám phá sản phẩm** | **Xác thực và nạp dữ liệu** |

Phạm vi PH-02 tuần này chỉ còn bảng giỏ và dòng giỏ với thêm, sửa số lượng, xoá; bỏ giỏ khách vãng lai và gộp giỏ khi đăng nhập. Hệ quả: giỏ chỉ dành cho người đã đăng nhập, nên PH-02 cần `AuthGuard` của PH-03 ngay trong tuần.

Còn lại, không chặn: đổi tiêu đề và phạm vi Issue #6, #7, #8 cho khớp; đánh dấu bảng §3.1.4 trong kho docs là đã cũ.

## 2026-09-25 · `feature/platform` là nhánh dài hạn; việc nền tảng đi qua `task/`

**Loại:** thay đổi cách làm việc · **Phạm vi:** [shared/git.md](shared/git.md) mục luật gộp · **Người quyết:** Bảo, 25/09 · **Commit:** nhánh `task/docs-restructure`

Luật cũ ghi "nhánh đã gộp thì xoá" cho mọi nhánh. Bảo chốt giữ `feature/platform` lâu dài vì nền tảng còn sửa nhiều trong các sprint sau: mỗi việc nền tảng là một `task/<tên>` tách từ `feature/platform`, gộp vào đó rồi xoá, và `feature/platform` mở pull request vào `develop` khi có đợt đáng gộp. Kiểm trước khi đổi: kho đang **tắt** tự xoá nhánh khi gộp (`gh api repos/F-R-E-Y-A/fashion-shop` trả `delete_branch_on_merge: false`), nên gộp pull request của `feature/platform` không làm mất nhánh.

Hệ quả đã ghi vào luật: pull request vào `feature/platform` không có CI, vì [ci.yml](../.github/workflows/ci.yml) chỉ chạy cho `develop` và `main`, nên chặn chất lượng dồn về bước `feature/platform` → `develop`; `Closes #N` chỉ tự đóng Issue ở bước đó; sau mỗi lần gộp vào `develop` phải gộp `develop` ngược lại vào `feature/platform` để khỏi lệch.

---

## 2026-09-25 · Hồ sơ phản biện các quyết định toàn hệ thống, 13/09 tới 25/09

**Loại:** phản biện, bổ sung · **Phạm vi:** ADR-001 tới ADR-006, ADR-009, hai mục thay đổi ngày 24 và 25/09 · **Nguồn:** [nhật ký AI tuần 38](https://github.com/F-R-E-Y-A/docs/blob/6d635d2/ai-log/2026-W38.md), [sổ lỗi AI](https://github.com/F-R-E-Y-A/docs/blob/main/ai-log/hallucinations.md), lịch sử commit, phiên làm việc 24–25/09

Bổ sung mục **Phản biện** theo [khuôn mới](shared/templates/LOG-entry.md) cho các quyết định phía trên; mục cũ giữ nguyên. Công cụ AI: Claude Code (Opus 5 tuần 38, Opus 5.5 tuần 39) và Codex (một bản kế hoạch Bảo dán vào ngày 24/09). Mã `H-NN` là mục trong sổ lỗi AI ở kho docs.

### ADR-001, ADR-002 — một khối module hoá, chỉ PostgreSQL

| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Dàn bài của giảng viên hướng dẫn có "collection schema cho Mongo" bên cạnh ERD Postgres | Không theo: một cơ sở dữ liệu, dữ liệu bán cấu trúc dùng `JSONB` |
| AI gợi ý | AI soạn văn bản ADR trong khung bản 0.1; nhật ký tuần 38 không ghi AI đề xuất phương án nào ở hai quyết định này | — |

**Kết luận:** giữ. **Bằng chứng:** [DanBaiHopGVHD.md:95](https://github.com/F-R-E-Y-A/docs/blob/6d635d2/tien-do/DanBaiHopGVHD.md#L95); lý do ở [ADR-002](#adr-002).

### ADR-003 — NestJS 12 dạng ESM, Prisma 7 dùng adapter

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI sai | H-01 viết kiểu CommonJS; H-02 đặt `url` trong `datasource`; H-03 tưởng Prisma Client nằm trong `node_modules`. Cả ba là mô hình kéo về bản cũ phổ biến trên mạng | Bắt khi chạy thử và đọc `package.json` của thư viện |
| Người phản biện | Bảo ghim `prisma@7.10.0`, `typescript@~6.0.2` sau khi tự kiểm npm | Giữ |

**Kết luận:** giữ; thành luật "thư viện mới ra thì đọc `package.json` và tài liệu chính thức trước". **Bằng chứng:** [apps/api/package.json:41 @060abea](https://github.com/F-R-E-Y-A/fashion-shop/blob/060abea/apps/api/package.json#L41).

### ADR-004 — ép ranh giới và chất lượng bằng máy

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Cây tài liệu nhiều tầng kiểu dự án công ty | Bỏ: Bảo chốt tối giản, mở rộng dần |
| Người phản biện | Bảo đòi chính luật ranh giới phải có bộ kiểm riêng | Có `verify-boundaries.mjs` |
| AI sai | H-06 dùng `baseUrl` bị TypeScript 6 khai tử; H-07 `interface` không khớp `Record`; H-08 `z.object` cắt mất biến môi trường | H-06, H-07 do `typecheck` bắt; H-08 do tự chạy thử zod |

**Kết luận:** giữ. **Bằng chứng:** [verify-boundaries.mjs:4 @c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/blob/c9a015a/tools/eslint/verify-boundaries.mjs#L4), [env.ts:13 @c9a015a](https://github.com/F-R-E-Y-A/fashion-shop/blob/c9a015a/apps/api/src/infra/config/env.ts#L13), [nhật ký tuần 38 dòng 11](https://github.com/F-R-E-Y-A/docs/blob/6d635d2/ai-log/2026-W38.md#L11).

### ADR-005 — gộp bằng merge commit

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Squash là cách gộp duy nhất: lịch sử gọn, không cần rebase, gỡ một lệnh | Bỏ |
| Câu hỏi phản biện | Bảo: lịch sử sạch tới mức mỗi tuần ba commit có đáng ngờ không, khi tài liệu đang trích mã commit? | |
| AI sai | Chọn squash mà chưa đo ảnh hưởng tới bằng chứng rubric | Bảo bắt bằng câu hỏi; đo trên kho thử: squash còn 1 commit, merge commit giữ 6 |

**Kết luận:** merge commit. **Bằng chứng:** [adr-005:11 @5ee862c](https://github.com/F-R-E-Y-A/fashion-shop/blob/5ee862c/docs/adr/adr-005-merge-commit.md#L11), [adr-005:21 @5ee862c](https://github.com/F-R-E-Y-A/fashion-shop/blob/5ee862c/docs/adr/adr-005-merge-commit.md#L21).

### ADR-006 — tài liệu theo tính năng, một LOG, bốn họ mã

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý (Codex) | Mỗi feature một README 7 phần cộng LOG, thêm `shared/LOG.md` | Sửa: README vượt 300 dòng ngay vì đặc tả của Duy đã 280–386 dòng |
| AI gợi ý (Claude) | Giữ thư mục `adr/` cho quyết định toàn hệ thống | Bỏ |
| AI sai | H-10: nói "bản ghi quyết định kiến trúc" là thứ rubric bắt nộp. Câu đó nằm trong kế hoạch của nhóm; rubric TC2.1 Mức 5 chỉ đòi giải thích lý do và phương án đã cân nhắc | Bảo bắt khi đề xuất gộp ADR vào LOG; kiểm lại bằng cách trích rubric |
| Người phản biện | Bảo: gộp mọi quyết định vào LOG; học theo cách làm tài liệu ở nơi làm việc; rút gọn hệ mã | Giữ cả ba |
| AI gợi ý (Claude) | Mã quyết định có tiền tố theo feature (`ADR-PRD-01`) | Bỏ: một dãy `ADR-NNN` chung khi Bảo yêu cầu đơn giản hoá |
| AI sai | H-11: ghi lệnh `npm run db:migrate -- --name` gọi từ gốc kho; npm nuốt mất tham số | Tự bắt khi chạy thử `--help` trước khi ghi |
| AI sai | H-12: gộp nhánh PR #9 của Duy vào nhánh tái cấu trúc, làm hai PR dính nhau | Bảo bắt khi nói muốn tận dụng ý của Duy nhưng PR của Duy vẫn độc lập; dựng lại từ `develop` |

**Kết luận:** giữ; gộp qua PR #12. **Bằng chứng:** [merge commit 58f45e9](https://github.com/F-R-E-Y-A/fashion-shop/commit/58f45e9), [docs/README.md:70 @b3968ef](https://github.com/F-R-E-Y-A/fashion-shop/blob/b3968ef/docs/README.md#L70) (lệnh đúng), [commit 6ea0eb2](https://github.com/F-R-E-Y-A/fashion-shop/commit/6ea0eb2) (dựng lại trên nền không có `fe21833`), [AGENTS.md:40 @b3968ef](https://github.com/F-R-E-Y-A/fashion-shop/blob/b3968ef/AGENTS.md#L40).

### ADR-009 — CSS Modules

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Ban đầu: mỗi feature một tệp CSS, class có tiền tố tên feature | Sửa |
| AI tự phản biện | Tiền tố là lời nhắc, máy không kiểm; `vite/client` đã khai kiểu cho `*.module.css` | Đổi sang CSS Modules |

**Kết luận:** đề xuất CSS Modules, chờ Bảo chốt. **Bằng chứng:** [vite-env.d.ts:1 @58f45e9](https://github.com/F-R-E-Y-A/fashion-shop/blob/58f45e9/apps/web/src/vite-env.d.ts#L1), [design.md:27 @b3968ef](https://github.com/F-R-E-Y-A/fashion-shop/blob/b3968ef/docs/shared/design.md#L27).

### Mã dòng việc `PH-NN` và Issue #6–#8

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Mã việc `PHn` theo tiêu đề Issue ngày 20/09 | Sửa theo báo cáo tuần: PH-01, PH-02, PH-03 |
| AI gợi ý | Đổi tiêu đề và phạm vi Issue #6–#8 cho khớp báo cáo tuần | Bỏ |
| Người phản biện | Bảo: các Issue đặt từ trước đã đúng người, đúng việc | Giữ Issue; `PH1` và `PH-01` là một dòng việc |

**Kết luận:** giữ nguyên Issue; ý "đổi tiêu đề Issue" trong mục đổi mã ngày 24/09 hết hiệu lực. Hai điểm phạm vi ghi lại để khỏi nhầm: [Issue #7](https://github.com/F-R-E-Y-A/fashion-shop/issues/7) còn giỏ khách vãng lai và gộp giỏ khi đăng nhập, báo cáo tuần thì không; phần nạp dữ liệu của PH-03 nằm ở [Issue #5](https://github.com/F-R-E-Y-A/fashion-shop/issues/5) (HT-03), không ở [Issue #8](https://github.com/F-R-E-Y-A/fashion-shop/issues/8).

### `feature/platform` là nhánh dài hạn

| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Gộp vào `feature/platform` là thừa, vì nhánh đã gộp vào `develop` và không có CI | Sửa |
| Người phản biện | Bảo: nền tảng còn sửa nhiều, giữ `feature/platform`, việc nền tảng đi qua `task/` | Giữ |

**Kết luận:** luật mới trong `shared/git.md`. **Bằng chứng:** [git.md:79 @52c31fd](https://github.com/F-R-E-Y-A/fashion-shop/blob/52c31fd/docs/shared/git.md#L79); `gh api repos/F-R-E-Y-A/fashion-shop` → `delete_branch_on_merge: false`.

### AI đối chiếu lại khẳng định của người

| Người nói | Bằng chứng cho thấy | Kết cục |
|---|---|---|
| "Duy đã accept PR #2" | Review của Duy ở trạng thái `COMMENTED` ("oke"), không phải `APPROVED`; script minh chứng chỉ tính `APPROVED` | Cần Duy bấm Approve thì PR mới được tính là có review |
| "`develop` trên GitHub cũ hơn máy" | Mã giống nhau, `git diff --stat` chỉ khác chú thích; chỉ tài liệu thiết kế chưa đẩy | Đối chiếu PR của Duy với cả mã lẫn thiết kế ở máy |

**Bằng chứng:** [github-metrics.mjs:45 @58f45e9](https://github.com/F-R-E-Y-A/fashion-shop/blob/58f45e9/tools/evidence/github-metrics.mjs#L45); `gh api repos/F-R-E-Y-A/fashion-shop/pulls/2/reviews` → `COMMENTED`.

<a id="adr-027"></a>
## 2026-10-18 · ADR-027 — Khu quản trị dùng đường dẫn tiếng Anh `/admin/*`; đường dẫn cửa hàng giữ tiếng Việt

**Loại:** quyết định · **Phạm vi:** `apps/web/src/app/routes.tsx`, [shared/code.md](shared/code.md), [shared/design.md](shared/design.md), mọi màn quản trị của ba người · **Trạng thái:** đề xuất · **Người quyết:** Tài đồng ý cho Admin.3 ([Issue #46](https://github.com/F-R-E-Y-A/fashion-shop/issues/46)); áp cho cả nhóm cần Bảo, Duy chốt · **Commit:** (điền khi thi hành)

### Hiện trạng

- Quy ước đặt tên ghi "đường dẫn trang: tiếng Việt không dấu" ([shared/code.md](shared/code.md), bảng Đặt tên) và luật 7 của [shared/design.md](shared/design.md).
- Trên `3aa873b`, khu quản trị chỉ có `/quan-tri` dựng `AdminLayout` với trang Tổng quan của Bảo, chưa có trang con và chưa chặn quyền (`apps/web/src/app/routes.tsx:86-88` tại `3aa873b`). Link vào là chân trang cửa hàng, hiện cho mọi người.
- API quản trị đã dùng tiền tố tiếng Anh `/api/admin/*` (`apps/api/src/modules/users/admin-users.controller.ts:33`).

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ tiếng Việt: `/quan-tri/nguoi-dung?trang=N` | Đúng quy ước cũ | Lệch với `/api/admin/*`; tên tham số phân trang khác API (`trang` và `page`) | Có |
| **B. `/admin/*` cho khu quản trị; `/quan-tri` chuyển hướng thay thế về `/admin`; cửa hàng giữ nguyên (chọn)** | Cùng tên với API và tham số `page`; khu quản trị là công cụ nội bộ, không cần URL thân thiện tìm kiếm | Một ngoại lệ phải ghi rõ trong quy ước | Có: đổi lại route và chuyển hướng |
| Đổi cả cửa hàng sang tiếng Anh | Một quy ước | Gãy link, SEO và trang của cả ba người | Khó |

**Chọn B.** Trang quản trị mới của mọi phân hệ dùng `/admin/<tài nguyên số nhiều>`; chữ trên giao diện vẫn tiếng Việt có dấu. `/quan-tri` chỉ chuyển hướng, không dựng nội dung, và mọi trang `/admin` nằm sau cổng `RequireAdmin`.

### Kết quả mong đợi → thực tế

Mong đợi: `/quan-tri?x=1#h` về `/admin?x=1#h` bằng replace; `/admin`, `/admin/users`, `/admin/users/:id` mở trực tiếp được; không trang cửa hàng nào đổi URL.
Thực tế: 18/10/2026, nhánh `feature/ph-03-admin-users-web` chưa commit · bài `UC-02.1/AC2` trong `AdminUsers.test.tsx` và QA Chrome headless đạt · chờ duyệt.

### Điều kiện xem lại

Khi nhóm đổi quy ước URL của cửa hàng, hoặc khi có màn quản trị cần URL công khai cho người ngoài.

<a id="adr-031"></a>
## 2026-10-18 · ADR-031 — Giỏ dùng giá/tồn hiện tại, cập nhật website qua SSE trước khi giữ hàng

**Loại:** quyết định · **Phạm vi:** Catalog, Cart, Inventory, web · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

### Hiện trạng

Bảo yêu cầu luồng tham chiếu Shopee: không giữ hàng khi duyệt/thêm giỏ; hết hàng vẫn giữ dòng; chỉ giữ hàng khi chuyển sang payment. Khuyến mãi chờ Duy sửa PR #41, mặc định để trống và giảm 0. Trong phiên, Bảo chọn SSE để cập nhật một chiều bằng thư viện hiện có.

Cart nay gọi hợp đồng Catalog và Inventory trong transaction đang khoá owner ([cart.service.ts:67](../apps/api/src/modules/cart/cart.service.ts#L67)). Giá bán lấy từ biến thể, không dùng giá giả; thiếu dữ liệu kho trả trạng thái chưa biết ([inventory.service.ts:15](../apps/api/src/modules/inventory/inventory.service.ts#L15)). Nguồn code trước thay đổi là commit nền nêu trên.

### Phương án

| Phương án | Được gì | Mất gì |
|---|---|---|
| Poll từ mỗi trình duyệt | Đơn giản | Mỗi tab gửi query lặp ngay cả không có thay đổi |
| **SSE (chọn)** | EventSource, Nest và RxJS sẵn có; tự kết nối lại; một probe chung mỗi API process | Cần stream dài và cấu hình proxy không buffer; cập nhật theo nhịp probe |
| WebSocket | Giao tiếp hai chiều | Thêm quản lý protocol/kết nối cho nhu cầu hiện chỉ server đẩy revision |

Probe theo nhịp trong [catalog-events.service.ts:29](../apps/api/src/modules/products/catalog-events.service.ts#L29), heartbeat ở dòng 45. Chỉ gửi hash công khai; browser refetch query đang mở. Probe dùng polling DB, nên không cam kết tức thời bằng transaction commit. Dừng probe khi không còn subscriber, giữ revision để reconnect sau heartbeat không mất cập nhật.

Cart truyền transaction tuỳ chọn qua public service thay vì gọi connection riêng sau commit: lỗi đọc Catalog rollback thao tác giỏ, tránh client retry cộng lần nữa. Vẫn giữ ownership/advisory lock từ PR #40. Tồn/giá trên giao diện chỉ phục vụ trước checkout; bước đặt đơn cần đọc lại và giữ hàng nguyên tử.

### Kết quả mong đợi → thực tế

Mong đợi: giá list/sale đúng; hết hàng không mất dòng; restock không tự chọn; chỉ tính dòng đã chọn và đủ điều kiện; không tạo reservation; SSE phục hồi sau lỗi; ô khuyến mãi trống. Các trường hợp kiểm tại [cart-live.http.spec.ts](../apps/api/test/cart-live.http.spec.ts), [catalog-events.service.spec.ts](../apps/api/src/modules/products/catalog-events.service.spec.ts), [CartPage.test.tsx](../apps/web/src/features/cart/pages/CartPage.test.tsx) và [StorefrontLiveUpdates.test.tsx](../apps/web/src/app/StorefrontLiveUpdates.test.tsx).

Thực tế: có implementation local; lệnh kiểm, output và SHA của working tree được giữ trong nhật ký phiên ngoài kho mã. Luồng tạo đơn/reservation/payment triển khai tiếp ở [ADR-032](#adr-032); khuyến mãi vẫn chờ Duy.

### Điều kiện xem lại

Khi dữ liệu hoặc tải tăng làm probe chậm, chuyển nguồn sự kiện sang notification/outbox; khi deploy qua proxy cần nghiệm thu buffering và timeout. ADR-025 hiện thuộc PR #41, giữ số này để tránh trùng lúc gộp.

<a id="adr-032"></a>
## 2026-10-18 · ADR-032 — Checkout điều phối đơn/giữ hàng nguyên tử, VNPAY xác nhận tiền qua IPN và query

**Loại:** quyết định · **Phạm vi:** Cart, Orders, Inventory, Payments, Users, Shipping và web · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

### Hiện trạng

Bảo chốt checkout phải đăng nhập; uỷ quyền chọn deadline/ship; yêu cầu làm toàn bộ luồng và tiếp tục bằng fake gateway trên database riêng khi chưa có merchant key. Cart trước đó không giữ hàng. Bảng Order/Payment/Reservation/StockMovement đã tồn tại; migration PH-11 chỉ mở rộng cột/chỉ mục/trạng thái ([migration](../apps/api/prisma/migrations/20261018090000_ph11_checkout_payment/migration.sql)).

### Phương án

| Phương án | Được gì | Mất gì |
|---|---|---|
| Orders gọi Payments, Payments gọi lại Orders | Ít module ban đầu | Vòng phụ thuộc và khó xác định transaction |
| **Checkout orchestrator + service sở hữu bảng (chọn)** | Chung SQL transaction; public boundary; kiểm được tranh mua và rollback | Thêm module điều phối; mọi caller ghi kho phải tuân thứ tự lock |
| Giữ transaction mở tới lúc khách trả tiền | Ý tưởng commit toàn luồng trong một lần | Không phù hợp ngân hàng ngoài DB và thời gian khách thao tác |

Giữ Cart → Order → Inventory, variant được sắp xếp; idempotency tạo đơn lấy khoá key trước Cart. Preview không giữ hàng; fingerprint gồm giá/lượng/địa chỉ/ship, thay đổi phải xác nhận lại ([checkout.service.ts:27](../apps/api/src/modules/checkout/checkout.service.ts#L27), [create:75](../apps/api/src/modules/checkout/checkout.service.ts#L75)).

Giữ hàng 15 phút từ xác nhận sang payment, không gia hạn refresh/retry. Phí nội địa mặc định 30.000đ, miễn từ 500.000đ tiền hàng sau giảm giá; đây là chính sách Freya theo uỷ quyền, không khẳng định giống nội bộ Shopee. Promo tạm trống/giảm 0. Seed dùng zone/rate đã có, không tự nạp tồn kho giả.

VNPAY REST/JSON trước; không thêm SOAP khi chưa có yêu cầu interoperability/rubric cụ thể. URL ký local; callback/query ngoài transaction SQL xác thực HMAC và identity trước settlement. Thành công chốt kho một lần, dọn đúng lượng giỏ; hết hạn nhả hold. Nhận tiền muộn hoặc nhiều lần vào PAYMENT_REVIEW, giữ sự thật tài chính và không tự bán vượt tồn ([settlement.service.ts:41](../apps/api/src/modules/checkout/settlement.service.ts#L41)).

Worker quét từ DB, claim query có điều kiện để các replica không gọi dồn; không cần thêm Job/Outbox khi các bước ghi hiện nằm cùng PostgreSQL transaction. Query nền trong 24h, đơn cũ có thao tác đối soát; chưa có refund tự động hoặc dashboard xử lý ngoại lệ ([payments.service.ts:90](../apps/api/src/modules/payments/payments.service.ts#L90)).

### Kết quả mong đợi → thực tế

Mong đợi: tranh đơn vị cuối một người giữ được; request/IPN lặp không ghi thu/trừ kho lặp; lỗi giữa chừng rollback; timeout không charge mới; restart phục hồi bằng query; return URL không tự nhận tiền. [HTTP PostgreSQL](../apps/api/test/checkout-payment.http.spec.ts), [web](../apps/web/src/features/checkout/checkout.test.tsx), [adapter](../apps/api/src/modules/payments/vnpay.service.spec.ts).

Thực tế: implementation local và test fixture có; lệnh/output/SHA trong nhật ký ngoài repo. Chưa có merchant key nên chưa nghiệm thu VNPAY thật. Hướng dẫn [setup](features/payments/setup.md).

### Điều kiện xem lại

Khi ghép voucher/carrier, thay ngưỡng/fí hoặc cần refund tự động, cập nhật quote/state machine và kiểm hồi quy. Khi tải tăng hoặc cần worker luôn chạy dù API ngủ, tách scheduler vận hành; vẫn dùng dữ liệu/claim bền vững và không giữ DB transaction qua HTTP.

## 2026-10-18 · PH-11 — buộc UTC cho PostgreSQL session khi dùng PrismaPg

**Loại:** sửa lỗi hạ tầng · **Phạm vi:** API, seed, script, crawler · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

Đối chiếu SQL trực tiếp trong nghiệm thu browser phát hiện hold nhìn qua Prisma còn hạn nhưng epoch thật trong PostgreSQL đã hết. Adapter đang cài định dạng Date bằng giờ UTC không kèm offset, và đọc timestamptz bằng thay offset thành UTC (`node_modules/@prisma/adapter-pg/dist/index.mjs:274`, `:353`); Docker đặt timezone Asia/Ho_Chi_Minh (`docker-compose.yml:16`). Có báo cáo cùng cơ chế ở [Prisma issue 28629](https://github.com/prisma/orm/issues/28629).

Buộc `timezone=UTC` qua connection startup options ở [connection.ts:2](../apps/api/src/infra/prisma/connection.ts#L2), dùng chung cho mọi PrismaPg constructor. Giữ các option khác của URL; thêm UTC cuối để không bị option timezone trước đó ghi đè. Không đổi timezone hiển thị của web hoặc định dạng GMT+7 gửi VNPAY. Docker runtime chép helper source để seed chạy bằng tsx vẫn dùng được.

Bài HTTP tạo đơn so sánh `EXTRACT(EPOCH FROM expires_at - CURRENT_TIMESTAMP)` với deadline thực, không chỉ roundtrip Date qua Prisma ([checkout-payment.http.spec.ts](../apps/api/test/checkout-payment.http.spec.ts)). Timestamp legacy không tự sửa khi chưa biết nguồn; theo [ND-16](TECH_DEBT.md). Không dùng ALTER DATABASE hoặc chỉnh toàn bộ dữ liệu để che lỗi kết nối.

<a id="adr-033"></a>
## 2026-10-18 · ADR-033 — Hai payment adapter chung settlement, HTTPS tunnel cho nghiệm thu local

**Loại:** quyết định · **Phạm vi:** Payments, Checkout, web và công cụ dev · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

### Hiện trạng

Bảo yêu cầu chuẩn bị cả VNPAY/MoMo và chọn HTTPS tunnel để thử local trước. VNPAY tạo URL bằng chữ ký local; MoMo cần POST tạo giao dịch. SQL transaction không bao trùm máy chủ gateway bên ngoài. Contract hiện tại ở [payment-gateway.ts:23](../apps/api/src/modules/payments/payment-gateway.ts#L23), MoMo network ở [momo.adapter.ts:98](../apps/api/src/modules/payments/momo.adapter.ts#L98).

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược |
|---|---|---|---|
| Nhánh if theo gateway trong mọi bước checkout | Ít lớp khởi đầu | Lặp xác thực/settlement, đổi gateway chạm nghiệp vụ kho | Có, cần gom logic |
| **Strategy contract + Adapter + Registry (chọn)** | Chuẩn hoá event, chia sẻ kho/đơn/đối soát; thêm cổng có ranh giới rõ | Thêm adapter và registry; phải kiểm contract từng cổng | Có |
| Tách payment thành service ngoài / thêm SOAP | Ranh giới deployment riêng | Thêm network/ops, chưa giải quyết atomicity ngoài PostgreSQL | Tốn công tích hợp lại |

Chọn contract chung để giữ settlement một nơi; adapter chịu trách nhiệm chữ ký, identity và protocol của từng gateway. VNPAY giữ HMAC-SHA512; MoMo IPN dùng HMAC-SHA256; query MoMo trả event sau HTTPS allowlist và correlation checks vì hợp đồng query không công bố chữ ký response. Chỉ resultCode 0 chốt thành công, 9000 còn chờ ([registry:7](../apps/api/src/modules/payments/gateway-registry.ts#L7), [MoMo query:187](../apps/api/src/modules/payments/momo.adapter.ts#L187), [settlement:71](../apps/api/src/modules/checkout/settlement.service.ts#L71)).

Persist init intent trong PaymentTransaction hiện có cùng đơn/hold; sau commit mới gọi MoMo. Timeout giữ PENDING; replay cùng payload/requestId/reference, kể cả cấu hình URL đã đổi. Claim hạn chế gọi đồng thời, worker/query phục hồi khi mất IPN. Không thêm bảng hoặc dependency ([payments.service.ts:63](../apps/api/src/modules/payments/payments.service.ts#L63), [launchLatest:142](../apps/api/src/modules/payments/payments.service.ts#L142)). Đổi gateway trên một đơn đang chờ bị từ chối để tránh hai cổng cùng thu tiền.

Một Quick Tunnel tới Vite, proxy `/api` tới API; cùng public origin cho login và return. Script kiểm SHA256 binary cloudflared chính thức, lưu state ngoài repo và cập nhật URL `.env` nhưng giữ key. Chấp nhận URL thay đổi và không có SLA. [Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) không hỗ trợ SSE ở Quick Tunnel; web fallback polling, localhost vẫn SSE ([vite.config.ts:26](../apps/web/vite.config.ts#L26), [payment-tunnel.mjs:82](../tools/dev/payment-tunnel.mjs#L82), [fallback:42](../apps/web/src/app/StorefrontLiveUpdates.tsx#L42)).

### Kết quả mong đợi → thực tế

Mong đợi: cả hai cổng dùng cùng giữ hàng/settlement; MoMo HTTP ngoài SQL, callback lặp không bán hai lần, timeout replay nhất quán và query phục hồi. Các ca ở [HTTP MoMo](../apps/api/test/checkout-momo.http.spec.ts), [adapter MoMo](../apps/api/src/modules/payments/momo.adapter.spec.ts), [checkout web](../apps/web/src/features/checkout/checkout.test.tsx), [SSE fallback](../apps/web/src/app/StorefrontLiveUpdates.test.tsx). Lệnh/output/SHA lưu trong nhật ký ngoài repo; chưa có key để nghiệm thu gateway thật.

### Điều kiện xem lại

Khi cần domain cố định/SSE public hoặc staging ổn định, chuyển sang named tunnel hoặc deployment thật. Khi thêm gateway mới, mở rộng code/DTO/registry và contract tests; không nhân bản settlement. Khi cần refund/đối soát vận hành, thiết kế nghiệp vụ riêng trước khi quảng bá sẵn sàng production.

<a id="adr-034"></a>
## 2026-10-19 · ADR-034 — Mỗi khách một đơn giữ hàng, link cổng hết hạn trước hold 3 phút, tồn nhập bằng CSV kiểm kê

**Loại:** quyết định · **Phạm vi:** Checkout, Orders, Payments, Inventory, web · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** chưa commit, nền `e7d419437ccfaba8016336b614d9ba820735d518`.

### Hiện trạng

Rà soát end-to-end PH-11 ngày 19/10 thấy ba chỗ hở. (1) Chống trùng đơn chỉ so fingerprint, nên đổi địa chỉ hoặc số lượng là tạo được đơn chờ thứ hai cùng giữ hàng; trả cả hai thì mua trùng. (2) VNPAY URL hết hạn đúng lúc hold hết hạn ([vnpay.service.ts:73](../apps/api/src/modules/payments/vnpay.service.ts#L73)): trả tiền ở phút cuối mà IPN đến trễ thì rơi vào `PAYMENT_REVIEW`, phải hoàn tiền tay. (3) `select count(*) from inventory` trên `fashion_shop` trả `0`, và mã không có đường nào ghi `quantityOnHand` ngoài SALE, nên trên app thật không checkout được. Kèm theo: filter lỗi chỉ lấy mã từ field `error` ([all-exceptions.filter.ts:46](../apps/api/src/common/filters/all-exceptions.filter.ts#L46)); `QUOTE_CHANGED` viết vào `code` nên bị mất.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược |
|---|---|---|---|
| Tạo đơn mới thì tự huỷ đơn chờ cũ | Khách không phải thao tác | VNPAY URL tạo local, không biết khách đang trả đơn cũ hay không; huỷ xong tiền vẫn về thì sinh `PAYMENT_REVIEW` | Có |
| **Chặn đơn thứ hai, chỉ dẫn về đơn chờ (chọn)** | Không bao giờ hai đơn cùng giữ hàng và cùng thu tiền | Khách phải tự tiếp tục hoặc huỷ đơn cũ | Có |
| **Link cổng hết hạn sớm 3 phút so với hold (chọn)** | IPN/query trễ vẫn chốt được khi hàng còn giữ | Khách còn 12 thay vì 15 phút để trả | Có, đổi một hằng số |
| **Script CSV kiểm kê `sku,quantity` (chọn)** | Dùng được ngay; ghi ADJUSTMENT truy vết; cùng khoá variant với Checkout | Chưa có UI quản trị kho | Có |
| Seed số tồn mẫu | Demo nhanh | Trái luật module Inventory: không sinh tồn giả trên DB đang dùng | Có, nhưng làm bẩn dữ liệu |

**Chọn chặn + đệm + CSV.** `orders.pending()` trả đơn chờ còn hạn của khách ([orders.service.ts:51](../apps/api/src/modules/orders/orders.service.ts#L51)). Cùng fingerprint và cùng cổng thì trả lại đơn đó như cũ; khác thì 409 `PENDING_ORDER_EXISTS` ([checkout.service.ts:117](../apps/api/src/modules/checkout/checkout.service.ts#L117)). Preview trả `pendingOrder` để web khoá nút xác nhận và dẫn về đơn ([CheckoutPage.tsx:157](../apps/web/src/features/checkout/CheckoutPage.tsx#L157)). Khoá Cart của khách đã tuần tự hoá các request tạo đơn, nên không cần khoá mới.

`Payment.expiresAt` = hold trừ 3 phút, dùng cho cả `vnp_ExpireDate` lẫn việc ẩn link; thử lại khi còn dưới 1 phút trả 409 ([payments.service.ts:45](../apps/api/src/modules/payments/payments.service.ts#L45)). Web đếm ngược theo hạn link. MoMo chưa truyền hạn sang cổng; vẫn ẩn link theo `expiresAt`, phải kiểm lại khi có key.

`npm run stock:import -w apps/api -- --file=<csv> [--dry-run]` gọi `applyStockCounts`: tất cả hoặc không dòng nào, từ chối SKU lạ hoặc số nhỏ hơn lượng đang giữ ([stock-count.ts:54](../apps/api/src/modules/inventory/stock-count.ts#L54)). Mã lỗi `QUOTE_CHANGED` chuyển sang field `error` để tới được client.

Nghiệm thu trên app ngày 19/10 lộ thêm một chỗ: QueryDR lỗi đường truyền vẫn bị tính là đã query, nên đơn đã trả tiền phải chờ thêm 305 giây. Nay lỗi đường truyền chỉ lùi claim 30 giây ([settlement.service.ts:124](../apps/api/src/modules/checkout/settlement.service.ts#L124)); mã phản hồi QueryDR không dùng được được ghi log.

### Kết quả mong đợi → thực tế

Mong đợi: [checkout-payment.http.spec.ts](../apps/api/test/checkout-payment.http.spec.ts) có hai ca mới (đệm hạn, một đơn chờ kể cả 5 request đua); [inventory-stock-count.http.spec.ts](../apps/api/test/inventory-stock-count.http.spec.ts), [stock-count.spec.ts](../apps/api/src/modules/inventory/stock-count.spec.ts) và [checkout.test.tsx](../apps/web/src/features/checkout/checkout.test.tsx) xanh.
Thực tế: điền khi có commit; lệnh và output của phiên lưu ngoài repo.

### Điều kiện xem lại

Duy làm UI/API nhập kho thì `applyStockCounts` thành lõi dùng chung hoặc bị thay. Đo được IPN VNPAY trễ hơn 3 phút thì tăng đệm. Có guest checkout hoặc giỏ nhiều đơn song song thì xét lại luật một đơn chờ.

<a id="adr-035"></a>
## 2026-10-20 · ADR-035 — Nhả hold thì chọn lại món của đơn trong giỏ; preview chỉ ra đơn đang chờ

**Loại:** quyết định · **Phạm vi:** Checkout (Bảo), Cart (Duy) · **Trạng thái:** đề xuất · **Người quyết:** Bảo, Duy review Cart · **Commit:** (điền khi thi hành)

### Hiện trạng

Hold của đơn chờ trừ vào tồn khả dụng, kể cả với chính khách giữ hàng. Giữ đơn vị cuối thì mọi lần đọc giỏ thấy `OUT_OF_STOCK` và lưu bỏ chọn bền vững ([cart.service.ts:137](../apps/api/src/modules/cart/cart.service.ts#L137)). Kiểm trên Chrome ngày 20/10 với DB E2E: hủy đơn xong, món vẫn bị bỏ chọn, Checkout báo "Chọn sản phẩm đủ tồn kho" và không có lối ra; còn lúc đơn đang chờ thì preview báo đúng câu đó thay vì chỉ ra đơn chờ.

### Phương án

| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Cart trừ reservation của chính chủ giỏ khỏi tồn khả dụng | Gốc rễ: giỏ không báo hết hàng với người đang giữ | Cart phải biết đơn/reservation của chủ, đổi hợp đồng Inventory, chạm nhiều test của Duy | Được, nhưng tốn |
| **B. Nhả hold thì `cart.reselectReleased`; preview có đơn chờ mà giỏ không đặt được thì 409 `PENDING_ORDER_EXISTS` kèm mã đơn (chọn)** | Hai điểm khách thật sự gặp được sửa, cùng transaction và khoá giỏ hiện có | Trong lúc giữ, trang giỏ vẫn hiện hết hàng với chính khách | Được: bỏ một lời gọi và một nhánh catch |
| Không làm gì | Không đổi mã | Khách hủy đơn phải tự tick lại; Checkout cụt đường khi đang giữ đơn vị cuối | — |

**Chọn B** vì sửa đúng hai đường cụt đã thấy trên trình duyệt mà không đổi hợp đồng Inventory của Duy. Trade-off chấp nhận: trạng thái hết hàng giả trên trang giỏ trong lúc giữ vẫn còn, ghi trong [README Cart](features/cart/README.md).

### Kết quả mong đợi → thực tế

Mong đợi: test HTTP `hủy đơn giữ đơn vị cuối thì món được chọn lại trong giỏ` xanh; trên Chrome hủy đơn xong món được chọn, Checkout có đơn chờ hiện mã đơn và link "Xem đơn đang chờ".
Thực tế: điền khi có commit; lệnh và output của phiên lưu ngoài repo.

### Điều kiện xem lại

Duy làm phương án A trong Cart/Inventory thì bỏ `reselectReleased` và nhánh 409 của preview.

<a id="bo-gan-nguoi-duyet"></a>
## 2026-10-24 · Bỏ gán người duyệt theo CODEOWNERS; duyệt pull request thành tự nguyện

**Loại:** thay đổi cách làm việc · **Phạm vi:** `shared/git.md` mục Luật gộp, `README.md`, `CONTRIBUTING.md`, `README docs` mục 6, `README platform` · **Người quyết:** Bảo, 24/10

Sau PH-11, ba người cùng chấm nhiều phân hệ đan xen (checkout chạm cart/orders/inventory/shipping) nên gán người duyệt cứng theo thư mục dồn mỗi pull request vào một người và làm chậm tính năng. Bỏ ba mảnh của cơ chế: `.github/CODEOWNERS`, workflow `pr-reviewers.yml`, script `tools/github/request-reviewers.mjs`. Điều kiện gộp còn lại: CI xanh sáu chặng và một người duyệt bất kỳ tự nguyện, tác giả không tự duyệt pull request của mình. Luật "một phân hệ một người làm trọn" và "không ghi bảng người khác" vẫn do ESLint boundaries ép, không đổi. `github-setup.md` mục 6 giữ làm biên bản lịch sử cách dựng cơ chế cũ.

Điều kiện xem lại: trước bản nộp chính thức, nếu giảng viên yêu cầu bằng chứng duyệt chéo theo ownership, khôi phục cơ chế từ lịch sử git tại commit bỏ này.

<a id="adr-037"></a>
## 2026-10-28 · ADR-037 — Revision SSE đọc từ sequence do trigger tăng, không quét catalog

**Loại:** quyết định · **Phạm vi:** Products (SSE `/api/products/events`), Inventory, PH-11; bổ sung cách probe của [ADR-031](#adr-031) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Probe mỗi 2 giây của mỗi API process đọc toàn bộ sản phẩm, biến thể, ảnh rồi băm ([catalog-events.service.ts:48-73 tại 8bc5672](https://github.com/F-R-E-Y-A/fashion-shop/blob/8bc5672/apps/api/src/modules/products/catalog-events.service.ts#L48-L73)); revision tồn đọc mọi dòng `inventory` và cộng dồn mọi giữ hàng ([inventory.service.ts:103-109 tại 8bc5672](https://github.com/F-R-E-Y-A/fashion-shop/blob/8bc5672/apps/api/src/modules/inventory/inventory.service.ts#L103-L109)). Chi phí tỉ lệ với cỡ catalog: ổn với 87 sản phẩm, không ổn với mục tiêu 100k (suy luận, chưa đo ở 100k).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Đếm và `max(updated_at)` mỗi bảng | Không migration | Vẫn quét bảng; `@updatedAt` do Prisma ghi, SQL tay bỏ sót | Được |
| B. Một hàng đếm do trigger tăng | Đọc một dòng | Mọi checkout cùng khoá một hàng tới khi commit, thành điểm nghẽn | Được |
| **C. Sequence do trigger mức câu lệnh tăng (chọn)** | Đọc một dòng; sequence không theo transaction nên không có hàng nóng; bắt cả SQL tay | Transaction rollback cũng tăng số, client tải lại thừa; thêm trigger viết tay | Được: xoá trigger và sequence |
| D. Outbox phát version | Đúng hướng lâu dài | Chưa có dispatcher (việc 11) | — |

**Chọn C** làm cầu nối tới outbox. Hai sequence theo chủ module: `catalog_revision_seq` cho sản phẩm/biến thể/ảnh/danh mục/màu/cỡ, `inventory_revision_seq` cho tồn và giữ hàng. Giữ hàng hết hạn không sinh ghi nào, nên revision tồn kèm hạn sớm nhất còn hiệu lực. Trade-off chấp nhận: sự kiện thừa khi rollback.

### Kết quả mong đợi → thực tế
Mong đợi: revision đổi khi ghi, đứng yên khi chỉ đọc, đổi khi qua mốc hết hạn giữ hàng; Prisma không báo drift.
Thực tế: 2026-10-28 · [catalog-revision.http.spec.ts](../apps/api/test/catalog-revision.http.spec.ts) 2/2 và 6 tệp HTTP cart/catalog/checkout 101/101 đạt trên DB test; `prisma migrate diff --from-config-datasource --to-schema prisma/schema` với DB test → `This is an empty migration.`; `EXPLAIN ANALYZE` revision tồn: một Index Scan trên `inventory_reservations_expires_at_idx` có Limit, 0,093 ms trên DB test.

### Điều kiện xem lại
Có outbox và dispatcher (việc 11) thì phát version từ outbox, bỏ trigger; nếu đo thấy trigger làm chậm ghi khi nhập kho hàng loạt.

<a id="adr-038"></a>
## 2026-10-31 · ADR-038 — Khách tự hủy đơn đã trả trước khi shop xử lý; COD chốt kho khi shop xác nhận, giao thất bại trả kho và tính lần bom

**Loại:** quyết định · **Phạm vi:** Checkout, Payments (Bảo); Orders, Inventory (Duy — đổi bảng bước và thêm `restock`); màn quản trị (`/admin/orders`) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Tại [c27d0c8](https://github.com/F-R-E-Y-A/fashion-shop/blob/c27d0c8/apps/api/src/modules/checkout/checkout.service.ts#L279-L283) khách chỉ hủy được đơn chưa trả; đơn đã trả phải nhờ shop, mà shop không có màn quản trị đơn nào, chỉ có API hoàn tiền gọi qua Swagger.
- COD giữ hàng 3 ngày ([checkout.service.ts:23 tại c27d0c8](https://github.com/F-R-E-Y-A/fashion-shop/blob/c27d0c8/apps/api/src/modules/checkout/checkout.service.ts#L23)); worker hủy mọi đơn `PENDING_CONFIRMATION` quá hạn ([orders.service.ts:162 tại c27d0c8](https://github.com/F-R-E-Y-A/fashion-shop/blob/c27d0c8/apps/api/src/modules/orders/orders.service.ts#L162)). Đơn chỉ rời trạng thái đó khi ADMIN bấm "đã thu COD" lúc giao xong ([checkout.service.ts:304 tại c27d0c8](https://github.com/F-R-E-Y-A/fashion-shop/blob/c27d0c8/apps/api/src/modules/checkout/checkout.service.ts#L304)). Hệ quả: gói hàng đi quá 3 ngày bị hủy và cộng lại kho trong khi đang ở chỗ shipper (bán trùng); khách không nhận hàng không để lại dấu vết nào.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ màn admin hoàn tay (kiểu Shopify) | Không đổi luồng khách | Khách đã trả muốn hủy vẫn phải liên hệ | Được |
| **A+. A và khách tự hủy đơn online `CONFIRMED`, hoàn tự động, trả kho (kiểu Amazon/Shopee trước giao) (chọn)** | Không cần bảng mới: dùng sổ `REFUND-INTENT`/`REFUND:` của [ADR-036](features/payments/LOG.md#adr-036) | Thêm bước `CONFIRMED → CANCELLED`, `CANCELLED → (PARTIALLY_)REFUNDED`; shop phải bấm "Bắt đầu xử lý" để khóa cửa sổ hủy | Được: bỏ nhánh trong `cancel` |
| B. Khách gửi yêu cầu hoàn, admin duyệt | Shop kiểm soát từng ca | Bảng mới, migration, thêm một vòng chờ | Khó hơn |
| **C1. COD: xác nhận → `PROCESSING` chốt kho; đã giao → `DELIVERED` ghi tiền; giao thất bại → `CANCELLED` trả kho, payment COD `FAILED`; chặn COD theo trần giá trị và số lần thất bại (chọn)** | Sửa lỗi hủy đơn đang giao; đếm bom từ `payments` không cần cột mới | Thêm `PENDING_CONFIRMATION → PROCESSING`, `PROCESSING → DELIVERED/CANCELLED`, `SHIPPED → CANCELLED` | Được |
| C2. Bỏ COD | Hết rủi ro bom | Mất phương thức phổ biến (suy luận, chờ số liệu khảo sát) | Được |

**Chọn A+ và C1** (Bảo chọn ngày 31/10). Luật đi kèm:
- Hàng chưa rời kho thì trả kho: khách hủy đơn đã trả trước khi xử lý, COD giao thất bại. `InventoryService.restock` ghi `RETURN` unique theo (đơn, biến thể) nên không cộng trùng ([inventory.service.ts:58](../apps/api/src/modules/inventory/inventory.service.ts#L58)). Hàng đã giao rồi trả lại vẫn thuộc luồng đổi trả, admin hoàn tiền không tự trả kho.
- Khách hủy, hoặc ADMIN bấm "Hủy và hoàn tiền" trên đơn `CONFIRMED` (khách gọi báo hủy): cùng một hàm, dưới khóa đơn trả kho và chuyển `CANCELLED`, rồi gọi Refund toàn bộ ngoài transaction ([checkout.service.ts:347](../apps/api/src/modules/checkout/checkout.service.ts#L347)). Màn quản trị không mở nút hoàn tay trên đơn `CONFIRMED`: hoàn mà không trả kho làm lệch tồn, hoàn một phần làm đơn kẹt ở `PARTIALLY_REFUNDED` không giao được. Nợ biết trước: API `POST /api/admin/payments/:id/refund` vẫn nhận đơn `CONFIRMED` như [ADR-036](features/payments/LOG.md#adr-036) để không đổi hợp đồng đã kiểm; gọi tay qua Swagger vẫn có thể gây lệch đó. Cổng không xác nhận thì đơn vẫn hủy, lệnh hoàn nằm ở tab "Cần xử lý" chờ ADMIN chốt. Chỉ mở khi cổng có Refund API và đã cấu hình ([checkout.service.ts:264](../apps/api/src/modules/checkout/checkout.service.ts#L264)); MoMo hiện chưa có nên chưa mở.
- Chống bom ([checkout.service.ts:72](../apps/api/src/modules/checkout/checkout.service.ts#L72)): đơn trên `COD_MAX_AMOUNT` (mặc định 2.000.000đ) hoặc khách có từ `COD_MAX_FAILED_DELIVERIES` (mặc định 2) payment COD `FAILED` thì COD hiện kèm lý do và tạo đơn bị 409 `COD_UNAVAILABLE`. Hai ngưỡng là chọn tạm (suy luận), chỉnh qua env.
- Chưa nối hãng vận chuyển nên shop đánh dấu "đã giao" thẳng từ `PROCESSING`; `SHIPPED` để dành cho giao vận.

Trade-off chấp nhận: hai bước chuyển mới trong bảng của Orders (module của Duy) cần Duy duyệt; "Bắt đầu xử lý" là thao tác tay nên cửa sổ hủy dài tùy shop.

### Kết quả mong đợi → thực tế
Mong đợi: [cod.http.spec.ts](../apps/api/test/cod.http.spec.ts) và [checkout-refund.http.spec.ts](../apps/api/test/checkout-refund.http.spec.ts) phủ xác nhận, giao, giao thất bại, chặn COD, danh sách admin, khách hủy và cổng từ chối; toàn bộ `test:http` và `npm run check` xanh.
Thực tế: 2026-10-31 · `npx vitest run --project http test/cod.http.spec.ts test/checkout-refund.http.spec.ts` → 2 tệp, 19 test đạt trên DB test. Chưa thử trên sandbox VNPAY thật. Toàn bộ `npm run test:http` cùng ngày → 389/390; test lỗi `cart-live.http.spec.ts` (tìm sản phẩm theo tên trong catalog, ngoài phạm vi ADR này) chạy riêng → 19/19 đạt, nghi chập chờn (suy luận). E2E tay trên localhost cùng ngày (Chrome, DB dev, VNPAY sandbox thẻ NCB): trả tiền VNPAY → CONFIRMED đạt; khách hủy đơn đã trả → CANCELLED, trả kho, lệnh hoàn treo vì cổng `merchant_webapi` sandbox trả `vnp_ResponseCode=99 Unexpected error` cho cả QueryDR lẫn Refund (kể cả mã đơn không tồn tại, chữ ký sai) → admin chốt tay đạt; luồng COD xác nhận/đã giao/giao thất bại và hai chặn COD (2 lần bom, đơn > 2.000.000đ) đạt. **Hoàn tiền thật qua cổng vẫn chưa nghiệm thu.**

### Điều kiện xem lại
Nối hãng vận chuyển (trạng thái giao từ webhook thay nút tay); có luồng đổi trả; số liệu bom thật cho thấy ngưỡng sai; MoMo có Refund API.

<a id="adr-039"></a>
## 2026-10-31 · ADR-039 — Màn quản trị dùng chung khung `ui/AdminKit`, `ConfirmDialog` ở `ui/`, nhóm lỗi HTTP ở `core/`

**Loại:** quyết định · **Phạm vi:** web, `ui/` và `core/` (Bảo); màn quản trị người dùng (Tài: `features/account/admin`); màn quản trị đơn (Bảo: `features/checkout/admin`) · **Trạng thái:** đề xuất · **Người quyết:** Bảo, cần Tài đồng ý · **Commit:** (điền khi thi hành)

### Hiện trạng
- Màn quản trị thứ hai (`/admin/orders`, ADR-038) chép lại khoảng 20 class của [AdminUsers.module.css tại fdf4d62](https://github.com/F-R-E-Y-A/fashion-shop/blob/fdf4d62/apps/web/src/features/account/admin/AdminUsers.module.css) (685 dòng) với giá trị lệch nhẹ, bảng không thành thẻ ở 720px, nhãn và thông báo khác kiểu, in thẳng `error.message` thay vì nhóm lỗi như [admin-errors.ts:28-56 tại fdf4d62](https://github.com/F-R-E-Y-A/fashion-shop/blob/fdf4d62/apps/web/src/features/account/admin/admin-errors.ts#L28-L56).
- `checkout` phải lấy `ConfirmDialog` qua `@/features/account` dù hộp không biết gì về tài khoản; [design.md](shared/design.md) đã có luật "hai feature trở lên cần thì đưa vào `ui/`".

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ sửa CSS phía đơn hàng cho khớp | Không đụng mã của Tài | Hai bản CSS trôi dần; màn thứ ba lại chép | Được |
| **B. Khung chung `ui/AdminKit.module.css` lấy qua `composes`; `ConfirmDialog` sang `ui/`; nhóm lỗi HTTP sang `core/request-errors.ts` (chọn)** | Một nguồn cho trang, bảng (thành thẻ ở 720px), panel, nút, ô nhập, nhãn, thông báo; TSX của Tài không đổi tên class | Sửa tệp của Tài; `composes` đi đường tương đối vào `ui/` mà ESLint không kiểm | Được: chép lại khai báo vào từng tệp |
| B'. Xuất `admin` từ `ui/index.ts` như `layout`, TSX dùng `admin.table` | Đi qua cửa `index` | Sửa mọi `className` trong TSX của Tài; vẫn phải trộn hai object class | Được |
| Không làm gì | — | Hai màn quản trị nhìn và báo lỗi khác nhau | — |

**Chọn B** (Bảo chọn ngày 31/10). Luật đi kèm:
- Giá trị trong kit lấy nguyên từ màn người dùng, nên màn đó không đổi giao diện (suy luận: chưa xem bằng trình duyệt). Một chỗ biết trước: hover của dòng đặt sau `@media` để màn hẹp vẫn tô như cũ. Class của Tài vẫn còn tên cũ, chỉ thay thân bằng `composes`.
- Bản build đặt CSS kit **sau** CSS feature (đo bằng `vite build` ngày 31/10: khối kit ở byte 24241, `.emailCell` ở 14072, `.tabs` của đơn hàng ở 18526 trong `index-*.css`). Khi cùng độ ưu tiên thì kit thắng, nên feature chỉ ghi đè thuộc tính kit đã đặt bằng bộ chọn mạnh hơn; ghi ở đầu [AdminKit.module.css](../apps/web/src/ui/AdminKit.module.css).
- `core/request-errors.ts` chỉ biết `ApiError` và mã HTTP; lỗi riêng feature (đổi phiên của `account`) feature kiểm trước rồi mới gọi. `classifyAdminError` giữ chữ ký cũ.
- Thao tác tiền gặp 5xx hay mất mạng báo "chưa xác định được kết quả" và đọc lại đơn, không tự thử lại.

Trade-off chấp nhận: nhãn trạng thái của Tài vẫn tô màu theo `data-status` riêng, kit tô theo `data-tone`; gộp khi Tài chạm lại `UserBadges`.

### Kết quả mong đợi → thực tế
Mong đợi: test `features/account` đạt mà không sửa test nào; `npm run check` xanh; xem hai màn ở 1280px và 375px thấy cùng khung.
Thực tế: 2026-10-31 · `npx vitest run src/features/account` → 189/189 trước khi sửa phía đơn hàng; `npx vitest run src/features/checkout src/features/account src/ui src/core` → 13 tệp, 219 test đạt (trước khi thêm 2 test lỗi 5xx/409 của màn đơn); `npm run check` exit 0 (API 355, web 379, lint 0 lỗi); `vite build` đạt, kit xuất một lần. Xem bằng trình duyệt sau đó (Chrome, 1440px và 375px): `/admin/users` và `/admin/orders` cùng khung, ở 375px cả hai thành thẻ, không tràn ngang. Hai lỗi tìm ra và đã sửa: `ConfirmDialog` mở mới trong StrictMode tự đóng ngay (sự kiện `close` xếp hàng từ cleanup lượt effect trước) — thêm `ui/ConfirmDialog.test.tsx`; email cột Khách bị ngắt giữa chữ trên màn rộng. Sau sửa `npm run check` exit 0 trên cây gồm cả màn đơn hàng (API 355, web 381, lint 0 lỗi).

### Điều kiện xem lại
Có màn quản trị thứ ba cần thứ kit chưa có; Vite đổi thứ tự CSS; nhóm muốn ESLint kiểm cả đường `composes`.

<a id="adr-040"></a>
## 2026-11-01 · ADR-040 — Đơn COD chờ xác nhận không chặn đơn mới, tối đa 3 đơn mỗi tài khoản

**Loại:** quyết định · **Phạm vi:** Checkout, Orders (Bảo); thay một phần luật "mỗi khách một đơn giữ hàng" của ADR-034 · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- `OrdersService.pending` coi cả đơn COD `PENDING_CONFIRMATION` là đơn giữ hàng ([orders.service.ts:107-114 tại 5940fd0](https://github.com/F-R-E-Y-A/fashion-shop/blob/5940fd0/apps/api/src/modules/orders/orders.service.ts#L107-L114)), nên khách đặt một đơn COD thì không đặt được đơn nào khác tới khi shop xác nhận hoặc hết 3 ngày, với câu báo "đang chờ thanh toán" dù COD không có gì để thanh toán.
- Luật một đơn giữ hàng ở ADR-034 sinh ra để khách không trả tiền hai đơn cùng lúc; với COD rủi ro đó không có.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ luật chặn, chỉ sửa câu báo | Không đổi hành vi | Khách COD chờ tới 3 ngày mới đặt thêm được | Được |
| **B. Đơn COD chờ không chặn; trần `COD_MAX_PENDING_ORDERS` (mặc định 3) qua `codBlock` (chọn)** | Khách đặt thêm được; khi chạm trần COD tắt kèm lý do như hai chặn COD của ADR-038 | Một tài khoản giữ tối đa 3 × 2.000.000đ hàng chưa xác nhận | Được: đặt env về 1 gần như luật cũ |
| C. Không trần | Đơn giản nhất | Một tài khoản bom hàng giữ được kho không giới hạn | Được |

**Chọn B** (Bảo chọn ngày 01/11, hỏi con số trần). Con số 3 là phán đoán của agent (suy luận, chưa có số liệu bom thật): đủ cho khách quên món đặt thêm trong ngày, mức kho bị giữ bị chặn bởi `COD_MAX_AMOUNT`. Đơn trả trước vẫn một đơn chờ mỗi khách. Gửi lại đúng giỏ của một đơn đang chờ (online hoặc COD) với key mới thì trả lại đơn đó thay vì tạo đơn trùng.

### Kết quả mong đợi → thực tế
Mong đợi: [cod.http.spec.ts](../apps/api/test/cod.http.spec.ts) phủ ba đơn COD liên tiếp, đơn thứ tư bị 409 `COD_UNAVAILABLE`, shop xác nhận một đơn thì COD mở lại; `npm run check` xanh.
Thực tế: 2026-11-01 · `npx vitest run --project http test/cod.http.spec.ts test/checkout-payment.http.spec.ts` → 2 tệp, 31 test đạt.

### Điều kiện xem lại
Số liệu bom thật cho thấy 3 quá rộng hoặc quá chặt; có hãng vận chuyển xác nhận đơn tự động.

<a id="adr-041"></a>
## 2026-11-02 · ADR-041 — Cache theo phiên và mất quyền dùng chung cho admin

**Loại:** quyết định · **Phạm vi:** Account, Checkout, core và UI web · **Trạng thái:** đề xuất · **Người quyết:** Tài, Bảo/Duy review vùng liên quan · **Issue:** [#57](https://github.com/F-R-E-Y-A/fashion-shop/issues/57)

### Hiện trạng

Trên develop `38cfcdc`, cache orders không thuộc danh sách purge của AuthProvider; GET 403 ở detail
giữ dữ liệu khách; placeholder orders giữ dòng khi đổi tab. Harness độc lập ghi nhận 3 fail/5 pass;
bản regression đưa vào dự án trước sửa mở rộng 403 ở cả list/detail ghi nhận 4 fail/5 pass.
Log và mã tái hiện nằm ở kho docs `minh-chung/admin-audit-2026-11-02/` và `minh-chung/issue-57-admin-session/`.

### Phương án

| Phương án | Được gì | Mất gì |
|---|---|---|
| Nối thêm query key từng feature vào AuthProvider | Ít thay đổi lúc này | Account phải biết các feature mới và dễ bỏ sót gốc tiếp theo |
| Chỉ đánh dấu bằng query metadata | Không đổi hình dạng key | Cache tạo qua setQueryData không có metadata mặc định; cần đăng ký đồng bộ |
| Gốc cache phiên ở core, guard quyền công bố qua Account (đề xuất) | Purge bằng một gốc; không import ngược; cùng thế hệ quyền giữa Users/Orders | Cần chuyển key đang có và cập nhật các test giả định hình dạng key |

### Quyết định đề xuất

- Gốc `session` cho profile/addresses/checkout preview/đơn cá nhân/admin; không đặt catalog và địa giới công khai vào đó.
  Khi epoch đổi, hủy/xóa gốc này. Cache giỏ dùng chung khách vãng lai/tài khoản có vòng đời riêng,
  chưa mở rộng sang cơ chế mutation giỏ trong Issue #57.
- Admin có khóa `session/admin/resource/actor/...`. 403 chỉ dọn admin của actor đó và ghi nhận epoch bị từ chối;
  Account công bố guard/thế hệ quyền qua index, các trang dùng cùng trạng thái qua useSyncExternalStore.
- Query kiểm epoch/thế hệ quyền trước và sau await, truyền AbortSignal. Mutation kiểm lại trước callback;
  trước khi phát POST cũng kiểm lại, vì mutation hoãn khi offline có thể chạy sau khi actor đã đổi.
  hủy GET cũ trước khi đọc trạng thái mới. Đổi phiên tạo lại observer/state để bỏ cả placeholder cũ.
- Orders chặn gửi lặp đồng bộ; POST không tự retry, timeout là chưa rõ kết quả. Sau lỗi hoặc thành công,
  GET đối chiếu thất bại thì đóng hộp giữ dữ liệu cũ và khóa thao tác tới khi đọc lại được;
  chưa đổi bố cục/token, ConfirmDialog chung hoặc nghiệp vụ backend.

### Kết quả mong đợi → thực tế

Mong đợi: ba lỗi có regression xanh; thêm ca phiên thật, POST/GET muộn, 403 liên phân hệ và timeout;
check/build web/docs lint phù hợp đạt, có QA trình duyệt. Thực tế và giới hạn ghi trong báo cáo Issue #57
ở kho docs; mã trên nhánh `bugfix/admin-session-cache` của Issue #57, chưa đồng nghĩa đã merge hay được nhóm chốt ADR.

### Điều kiện xem lại

Thêm resource admin, cache persistence hoặc QueryClient khác; auth epoch thay vòng đời; backend có
quyền theo từng resource thay vì vai ADMIN chung. Khi đó cần đánh giá lại phạm vi purge của 403.

<a id="adr-042"></a>
## 2026-11-02 · ADR-042 — Khung quản trị và bề mặt dữ liệu F.R.E.Y.A.

**Loại:** quyết định · **Phạm vi:** app, ui, Account và Checkout web · **Trạng thái:** đề xuất · **Người quyết:** Tài, Bảo/Duy review vùng liên quan · **Issue:** [#59](https://github.com/F-R-E-Y-A/fashion-shop/issues/59)

### Hiện trạng

Sidebar/menu đang hoạt động, Users/Orders có API và vòng đời riêng; bề mặt Sand, bảng dày và điều hướng mobile
chưa theo bản mẫu đã trình. Tài giao tiếp tục triển khai từ mẫu TailAdmin × F.R.E.Y.A., giữ nghiệp vụ và token hiện có.
Mẫu, QA và kế hoạch chi tiết ở kho docs; không dùng fixture của mẫu làm dữ liệu trong ứng dụng.

### Phương án và quyết định đề xuất

- Giữ AdminLayout/Outlet và RequireAdmin ngoài layout, thêm header/sidebar/drawer; không tạo app admin thứ hai.
- Dùng AdminKit bằng CSS Modules, panel paper, Ivory nội dung, Copper nút/focus, Playfair H1, radius 2px.
  Không đổi styles.css hay style public. Pager/Feedback được chỉnh hình thức bằng selector dưới gốc admin.
- Drawer native dialog có focus trap, Escape, khóa cuộn và cleanup khi route/viewport/guard thay đổi.
- Disclosure của bộ lọc chỉ một feature dùng nên giữ ở Account; không unmount input khi thu gọn, giữ debounce/draft.
- Orders chỉ đổi vị trí khối trình bày; giữ nguyên cờ actions/ledger và callback mutation, không sửa chính sách tiền/kho.

### Phụ thuộc và kiểm chứng

PR #58 còn chờ review lúc bắt đầu; nhánh feature/ph-03-admin-shell kế thừa commit 50915d5 đã CI xanh.
Thực tế ngày 03/11: PR #58 đã merge tại `8fe405e`; đã fetch và fast-forward nhánh shell lên develop này,
giữ nguyên 24 tệp local. Check/build/docs lint và QA ghi tại minh chứng Issue #59 trong kho docs.
Issue #59 chưa merge; CI và người duyệt còn là điều kiện phát hành. ADR vẫn đề xuất.

### Điều kiện xem lại

Thêm menu/resource admin, thay breakpoint/token hoặc chia quyền theo resource; thêm screen reader/browser hỗ trợ mới.

<a id="adr-045"></a>
## 2026-11-01 · ADR-045 — Nhánh `feature/ph-NN-*` giữ lại sau khi gộp, chỉ xoá khi chủ dòng việc yêu cầu

**Loại:** quyết định · **Phạm vi:** cả nhóm, [shared/git.md](shared/git.md) mục cây nhánh và luật gộp; thay một phần luật xoá nhánh ở mục 25/09 · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- `shared/git.md` bắt xoá `feature/ph-NN-*` ngay sau khi gộp vào `develop` ([git.md:80 tại 38cfcdc](https://github.com/F-R-E-Y-A/fashion-shop/blob/38cfcdc/docs/shared/git.md#L80)), và chỉ `feature/platform` được giữ dài hạn.
- PH-11 gộp nhánh cha ở #50/#51 rồi xoá, sau đó còn nhiều việc nhỏ. Không còn nhánh cha để treo `task/`, agent mở nhánh lớn và pull request riêng cho từng việc: #54 `feature/ph-11-hardening`, #55 `bugfix/ph-11-payment-review`, #56 `feature/ph-11-momo-refund` (thêm một hàm hoàn tiền MoMo). `develop` có thêm merge commit lặt vặt, mỗi việc nhỏ phải chờ CI riêng.
- Kho còn nhiều nhánh `feature/` cũ trên remote (`git branch -r` ngày 01/11), nên luật xoá ngay vốn chưa được theo đều.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ luật xoá; còn việc thì tạo lại nhánh cùng tên từ `develop` | Không đổi luật | Phải nhớ tạo lại; dễ trượt sang mở nhánh mới tên khác như #54–#56 | Được |
| **B. Giữ `feature/ph-NN-*` sau khi gộp, chỉ xoá khi chủ dòng việc yêu cầu (chọn)** | Việc nhỏ luôn có nhánh cha để đi `task/`; lịch sử mỗi dòng việc nằm trên một nhánh | Phải gộp `develop` ngược lại trước khi làm tiếp; danh sách nhánh remote dài hơn | Được: quay lại luật xoá, xoá các nhánh đã gộp |

**Chọn B** (Bảo chọn ngày 01/11: "chỉ khi tôi chủ động xóa feature thì mới xóa, còn lại giữ"). `task/` và `bugfix/` vẫn xoá sau khi gộp như cũ. Gộp `task/` vào nhánh feature không có CI (CI chỉ chạy cho pull request vào `develop`/`main`), nên chạy `npm run check` tay trước khi gộp. Áp dụng ngay cho PH-11: tạo lại `feature/ph-11-payment` từ `develop` tại `38cfcdc`.

### Kết quả mong đợi → thực tế
Mong đợi: việc nhỏ còn lại của PH-11 đi `task/` vào `feature/ph-11-payment`, gom pull request vào `develop` theo mốc; không còn nhánh `feature/` mới cho một việc nhỏ.
Thực tế: (điền sau mốc gộp đầu tiên).

### Điều kiện xem lại
Danh sách nhánh remote dài tới mức khó tìm; nhánh giữ lâu bị lệch `develop` gây xung đột lớn khi gộp lại.

<a id="adr-046"></a>
## 2026-11-05 · ADR-046 — Tầng E2E dùng Playwright trong `apps/web`, chạy trên CSDL kiểm thử với API và web ở cổng riêng

**Loại:** quyết định · **Phạm vi:** cả nhóm: `apps/web` (thêm `@playwright/test`), `apps/api/test/e2e/seed.ts`, [shared/testing.md](shared/testing.md); tầng E2E trong [shared/test-strategy.md](shared/test-strategy.md) do Duy chủ trì · **Trạng thái:** đề xuất · **Người quyết:** Bảo đề xuất, Duy (chủ tầng E2E) và Tài review · **Commit:** (điền khi thi hành)

### Hiện trạng
- Rubric mục Kiểm thử Mức 5 đòi đủ bốn tầng: unit, integration/API, E2E/UI, phi chức năng (đối chiếu rubric ngày 01/11, kho docs). Ngày 05/11 kho chưa có bài E2E nào: `grep -rl playwright --include=package.json .` không ra kết quả ngoài `node_modules`, không có nhánh hay pull request E2E.
- [test-strategy.md](shared/test-strategy.md) chọn Playwright cho E2E và liệt kê E2E-01…E2E-06; chưa có luồng đặt hàng – thanh toán.
- Các tầng khác đã có số: unit API 55,18% dòng (`npm run test:cov -w apps/api`), unit web 92,34% dòng (`npm run test:cov -w apps/web`), HTTP 91,26% dòng (artifact `coverage-http` của CI run `41668049279` tại `63d9798`).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Gói E2E riêng `apps/e2e` | Tách hẳn phụ thuộc | Workspace mới lọt vào `npm run test --workspaces` nếu đặt tên script sai; thêm một package phải bảo trì | Được |
| **B. Playwright trong `apps/web`, seed ở `apps/api/test/e2e/seed.ts` (chọn)** | Dùng lại Vite và cấu hình web; seed dùng lại `resetDatabase`, `seedShipping`, `grantAdminRole` của API | `apps/web` có thêm một devDependency; seed nằm khác gói với bài test | Được: xoá `e2e/`, `playwright.config.ts` và gỡ gói |
| Không làm gì | Không thêm phụ thuộc | Tầng E2E vẫn trống, rubric Mức 5 không đạt | — |

**Chọn B.** Cách chạy: `npm run test:e2e -w apps/web`. Playwright tự build và bật API ở cổng 3101 với `DATABASE_URL_TEST`, `NODE_ENV=test`, web Vite ở cổng 5175. Cổng riêng, không tái dùng máy chủ đang chạy, vì máy chủ dev 3001/5174 trỏ vào CSDL thật, còn seed E2E xoá sạch CSDL mà API đang dùng. Global setup chạy `npm run e2e:seed -w apps/api` và nhận một dòng JSON mô tả fixture, nên bài test không gõ lại hằng số của seed. Chưa gắn vào CI: đề xuất job chạy khi gộp `develop` như test-strategy ghi, Duy quyết.

### Kết quả mong đợi → thực tế
Mong đợi: bài đầu tiên `E2E-07` (luồng COD: khách thêm giỏ → đặt COD → admin xác nhận → ghi đã giao, đã thu tiền → khách thấy đơn đã giao, tồn giảm một) xanh ổn định khi chạy lặp.
Thực tế: 2026-11-05 · `npx playwright test --repeat-each=3` trong `apps/web` → `3 passed (38.5s)`, mỗi lượt khoảng 6 giây · khớp. Khi viết bài này lộ ra lỗi giao diện: `CheckoutPage.tsx:114` coi mọi 422 của preview là "chưa chọn sản phẩm", kể cả 422 "Địa chỉ này chưa có biểu phí giao hàng." · 2026-11-06: lỗi đó ghi thành Issue #66, sửa ở PR #68. Gắn job `e2e` vào `.github/workflows/ci.yml`, chạy mỗi pull request cùng các job khác (Postgres và Redis dạng service, `db:deploy` rồi `test:e2e`, tải lên `playwright-report`); kết quả lần chạy CI đầu ghi ở pull request gộp `feature/ph-11-payment` vào `develop`.

### Điều kiện xem lại
Bài E2E chậm hoặc chập chờn tới mức chặn công việc; có môi trường staging ổn định để chạy E2E trên đó; nhóm chọn công cụ khác cho tầng UI.

<a id="adr-047"></a>
## 2026-11-05 · ADR-047 — Truy vết kiểm thử tới tiêu chí chấp nhận: AC có loại, mã ở tên `it`, ma trận sinh từ mã

**Loại:** quyết định · **Phạm vi:** cả nhóm: khuôn [shared/templates/use-case.md](shared/templates/use-case.md), mọi `docs/features/*/use-cases*.md`, tên bài kiểm thử, `tools/evidence/` · **Trạng thái:** đề xuất · **Người quyết:** Bảo đề xuất; Duy (chủ danh mục use case và test-strategy) và Tài review · **Commit:** (điền khi thi hành)

### Hiện trạng
- Rubric V2-1 mục TC2.5 Mức 5 đòi: "Test case truy vết được tới acceptance criteria, bao phủ cả ca âm và ca biên", "Tỉ lệ test case tự động hóa ≥ 70%", "Độ phủ dòng lệnh của mô-đun cốt lõi ≥ 70%, có báo cáo coverage kèm theo".
- Đặc tả đánh dấu AC đã kiểm bằng tay (`- [x]`) nên lệch mã: ngày 05/11 `products/use-cases.md` để trống UC-03.1 dù có bài `UC-03.1/AC1`, `UC-03.1/AC3`. Chưa AC nào ghi là ca âm hay ca biên, nên không đếm được vế thứ hai của rubric.
- Checkout, payments, orders chưa có `use-cases.md`; `use-case-index.md` vẫn là khuôn sau khi PR #26 của Duy đóng chưa gộp.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Giữ dấu tick tay và danh sách bài trong đặc tả | Không đổi gì | Lệch theo thời gian; không đo được tỉ lệ, ca âm, ca biên | — |
| **B. AC ghi loại trong ngoặc, mã `UC-NN.m/ACk` ở tên `it`, ma trận sinh bằng công cụ (chọn)** | Một nguồn: đổi tên bài là ma trận đổi; đếm được AC thiếu bài, tỉ lệ tự động, ca âm/biên theo use case; chạy được trong CI bằng `--check` | Phải đổi tên bài cũ khi gắn mã; tên bài dài hơn | Được: xoá ngoặc loại, công cụ không ảnh hưởng mã chạy |
| C. Công cụ quản lý test case ngoài kho (TestRail, sheet) | Giao diện sẵn | Lệch với mã, thêm chỗ phải đồng bộ tay | Được |

**Chọn B.** Quy ước:
1. Mỗi AC: `- **ACk** (thuận|âm|biên[, tay][, chưa giao]) <câu tự kiểm được>`. `tay` là chỉ kiểm thủ công, có kịch bản ngay trong đặc tả; `chưa giao` không tính vào mẫu số.
2. Bài kiểm một AC ghi mã ở tên `it`/`test`: `it('UC-07.1/AC3 ...')`; một bài kiểm nhiều AC ghi `UC-07.1/AC3,AC4` hoặc nhiều mã cách nhau bằng dấu cách. Mã ở `describe` không tính.
3. Minh chứng sinh bằng `npm run evidence:trace` (ma trận AC → bài), `npm run evidence:test-cases` (bảng test case), `npm run evidence:coverage` (độ phủ dòng theo module, gộp unit và HTTP). Không gõ tay số vào minh chứng.

### Kết quả mong đợi → thực tế
Mong đợi: các use case của Bảo (UC-03, UC-07.1/.3/.4, UC-08.1/.2, UC-12.1 phần nghiệp vụ, UC-12.2, UC-14.3) có mọi AC trong phạm vi được ít nhất một bài tự động, mỗi use case có ca âm và ca biên được kiểm; module cốt lõi gộp ≥ 70% dòng.
Thực tế: 2026-11-06 trước khi gắn mã, tại `18e1e8b` · `node tools/evidence/traceability.mjs --uc UC-03,UC-07,UC-08,UC-12,UC-14` → 89 AC trong phạm vi (gồm 6 AC điều hướng UC-12.1 của Tài, chưa phân loại), 16 có bài (18,0%) · `node tools/evidence/coverage-modules.mjs --core products,checkout,payments,orders` → gộp module cốt lõi 93,72% trên 2548 dòng.
2026-11-06 sau khi gắn mã vào tên 121 bài (commit `test(ph-11): gan ma AC…`) · cùng lệnh trace → 91 AC, 88 có bài tự động (96,7%), 12/12 use case có ca âm và ca biên được kiểm, 0 mã treo. Còn thiếu UC-07.1/AC13 (lỗi 422, sửa ở nhánh bugfix riêng) và UC-12.1/AC5–AC6 phần điều hướng của Tài (chưa phân loại; AC6 là tiêu chí quy trình) · gần khớp mong đợi.

### Điều kiện xem lại
Nhóm đổi danh mục use case khác bộ số PR #26; rubric đổi cách tính tỉ lệ tự động; tên bài dài tới mức khó đọc báo cáo Vitest.

<a id="adr-124"></a>
## 2026-11-22 · ADR-124 — Nhận diện xung đột transaction theo SQLSTATE gốc; còn sót thì trả 409 `CONCURRENT_UPDATE`, không 500

**Loại:** quyết định · **Phạm vi:** cả nhóm: `AllExceptionsFilter`, `infra/prisma`, wrapper retry của cart và products; PH-11 Pha 2 (Issue #166) · **Trạng thái:** đề xuất · **Người quyết:** Bảo đề xuất; Tài review (chạm products/inventory) · **Commit:** (điền khi thi hành)

### Hiện trạng
- Issue #166 Pha 2 giả định các transaction `RepeatableRead` có thể trả 500. Đọc mã: mọi chỗ RR gọi qua HTTP đều **chỉ đọc** ([admin-inventory.service.ts:64](../apps/api/src/modules/inventory/admin-inventory.service.ts#L64), [promotions.service.ts:354](../apps/api/src/modules/promotions/promotions.service.ts#L354), [admin-products.service.ts:1249](../apps/api/src/modules/products/admin-products.service.ts#L1249), [admin-categories.service.ts:128](../apps/api/src/modules/products/admin-categories.service.ts#L128), [reporting.service.ts:214](../apps/api/src/modules/reporting/reporting.service.ts#L214)). PostgreSQL không ném 40001 cho transaction chỉ đọc nên các chỗ này không phải nguồn 500. Chỗ RR có ghi duy nhất là worker tổng hợp báo cáo, có `pg_try_advisory_xact_lock` và tự bắt lỗi ([reporting-aggregator.service.ts:41](../apps/api/src/modules/reporting/reporting-aggregator.service.ts#L41)).
- Hình dạng lỗi đo thật trên PostgreSQL với Prisma 7.10 ([test/db-conflict.http.spec.ts](../apps/api/test/db-conflict.http.spec.ts)): deadlock ở lệnh ORM ra `P2034`; ghi trùng dưới RR ra `P2034` kèm `40001`; deadlock ở `$queryRaw`/`$executeRaw` ra **`P2010`**, SQLSTATE `40P01` nằm ở `meta.driverAdapterError.cause.originalCode`.
- Lệnh lấy khoá của cart (advisory), danh mục (`FOR UPDATE`) và tồn kho (advisory) đều là raw. Trước khi sửa, `cartTransaction` chỉ retry `P2002`/`P2034`, còn `isRetryableTxError` chỉ đọc `code`/`sqlState`, nên deadlock đúng ở câu lấy khoá không được retry và rơi về 500.
- Admin kiểm kê đã lấy cùng khoá tồn kho với checkout ([admin-inventory.service.ts:188](../apps/api/src/modules/inventory/admin-inventory.service.ts#L188)) và chặn tồn mới nhỏ hơn lượng đang giữ ([:304](../apps/api/src/modules/inventory/admin-inventory.service.ts#L304)); chưa có test chạy đồng thời.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Bọc retry toàn cục ở `PrismaService.$transaction` | Một chỗ | Chạy lại cả thân có gọi cổng thanh toán, GHN, mail; che lỗi thứ tự khoá | Được nhưng khó lần |
| **B. Một helper nhận diện theo SQLSTATE gốc ở `infra/prisma`; hai wrapper hiện có dùng lại; filter đổi phần còn sót thành 409 `CONCURRENT_UPDATE` (chọn)** | Sửa đúng lỗ đã đo; không đổi vòng retry riêng (P2002, `CategoryLockSetChangedError`, câu báo riêng); không còn 500 cho xung đột | Chỗ chưa có retry trả 409 thay vì tự thành công | Được: bỏ nhánh filter |
| C. Thêm retry từng chỗ cho mọi transaction ghi | Khách ít thấy 409 | Kiểm kê 2026-11-22 không thấy vòng khoá ngược nào (thứ tự cart → `order:<id>` → voucher → tồn kho, bảng đủ ở [shared/lock-order.md](shared/lock-order.md); chỗ huỷ đơn nhả kho trước khi xoá lượt voucher là suy luận, chưa đo riêng); thêm mã không có bằng chứng cần | Được |

**Chọn B.** Mã: [db-errors.ts:24](../apps/api/src/infra/prisma/db-errors.ts#L24) đọc thêm `originalCode`, [:35](../apps/api/src/infra/prisma/db-errors.ts#L35) `isTransactionConflict`; [cart-transaction.ts:45](../apps/api/src/modules/cart/cart-transaction.ts#L45); [category-visibility.ts:43](../apps/api/src/modules/products/category-visibility.ts#L43); [all-exceptions.filter.ts:75](../apps/api/src/common/filters/all-exceptions.filter.ts#L75). Trade-off chấp nhận: xung đột ở chỗ chưa có retry thì khách thấy 409 và tự thử lại. Lỗi unique `P2002` chưa được service tự xử lý vẫn ra 500, nằm ngoài quyết định này.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Advisor (Claude): đo hình dạng lỗi thật trước khi viết test, đừng tự chế; không bọc retry toàn cục; dời phần nhận diện sang `infra/` vì `common/` không được nhập từ `modules/` | giữ cả ba |
| AI sai | Kế hoạch Pha 2 ban đầu (Claude) liệt kê 9 chỗ RR là nguồn 500 chỉ dựa trên grep; đọc mã thì đều là transaction chỉ đọc | Claude tự bắt khi đọc mã trước khi sửa |
| Người phản biện | [TBD — hỏi Tài] | |

**Kết luận:** Lỗ thật nằm ở deadlock trong lệnh raw, không nằm ở các chỗ RR. Đã vá ở helper nhận diện; phần còn sót trả 409.
**Bằng chứng:** `test/db-conflict.http.spec.ts` gồm 4 bài trên PostgreSQL thật: ba hình dạng lỗi, và hai wrapper retry deadlock raw thành công ở lần thứ hai. Kiểm ngược: bỏ `originalCode` khỏi helper → 3 đỏ (`deadlock raw…`, `cartTransaction…`, `runCategoryTxWithRetry…`), 1 xanh. Bài `UC-07.1/AC17 admin kiểm kê về 0 đúng lúc khách đặt món cuối` trong `checkout-stock-race.http.spec.ts` chạy 3 lần đều xanh. Unit: `db-errors.spec.ts` và một ca trong `all-exceptions.filter.spec.ts`.

<a id="adr-115"></a>
## 2026-11-21 · ADR-115 — `apiRequest` tự huỷ sau 45 giây (đọc) hoặc 75 giây (ghi); lỗi đường truyền ở trang khách có câu báo riêng, nút thử lại và băng báo mất mạng

**Loại:** quyết định · **Phạm vi:** web: `core/http.ts`, `core/request-errors.ts`, `ui/OfflineNotice`, trang khách của `cart`, `checkout`, `products` (Bảo); mọi feature gọi `apiRequest` đều nhận hạn chờ mặc định (cả nhóm) · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- `apiRequest` gọi `fetch` chỉ với `signal` của người gọi, không có hạn chờ ([http.ts:50-53 tại 363148c](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/core/http.ts#L50-L53)): máy chủ không trả lời thì trang đứng ở trạng thái tải cho tới khi trình duyệt tự bỏ.
- Trang khách in thẳng `error.message`: [AddToCartButton.tsx:33](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/cart/components/AddToCartButton.tsx#L33), [CartPage.tsx:251](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/cart/pages/CartPage.tsx#L251), [CheckoutPage.tsx:192, 261, 408](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/checkout/CheckoutPage.tsx#L192), [OrderPage.tsx:146, 444, 532](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/checkout/OrderPage.tsx#L146). Mất mạng thì khách đọc câu của trình duyệt (`Failed to fetch`); trong các trang khách này chỉ danh sách sản phẩm có nút thử lại ([ProductListPage.tsx:48](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/products/pages/ProductListPage.tsx#L48)), giỏ hàng chỉ ghi "Thử lại sau" ([CartPage.tsx:220](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/cart/pages/CartPage.tsx#L220)).
- Gửi đơn lỗi luôn kèm "Kiểm tra lại thông tin rồi xác nhận lại" (`CheckoutPage.tsx:408`), kể cả khi không biết máy chủ đã tạo đơn hay chưa.
- Staging chạy gói miễn phí của Render: máy chủ ngủ, đánh thức mất khoảng một phút ([staging.md](features/platform/staging.md), mục "Gọi lần đầu rất chậm"). `queryClient` thử lại mỗi truy vấn một lần ([queryClient.ts:19](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/core/queryClient.ts#L19)).
- Máy chủ có việc dài hợp lệ: gọi MoMo chờ tới 35 giây ([momo.adapter.ts:100](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/src/modules/payments/momo.adapter.ts#L100)), giao dịch áp kết quả kiểm kê tới 60 giây ([stock-count.ts:119](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/src/modules/inventory/stock-count.ts#L119)).
- Thao tác quản trị đã tự đặt hạn 15 giây ở từng màn (ví dụ [user-status-action.tsx:19](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/account/admin/user-status-action.tsx#L19), [category-request-lifecycle.ts:3](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/products/admin/category-request-lifecycle.ts#L3)); trang khách thì không.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Một hạn ngắn 10–15 giây cho mọi yêu cầu | Báo lỗi nhanh | Lần gọi đầu sau khi staging ngủ luôn hỏng dù đã thử lại; MoMo 35 giây và kiểm kê 60 giây bị cắt giữa chừng trong khi máy chủ vẫn chạy tiếp | Được |
| **B. Hạn mặc định trong `apiRequest`: 45 giây cho GET, 75 giây cho phần còn lại, ghi đè bằng `timeoutMs` (chọn)** | Mọi feature có hạn mà không phải nhớ; hai lần đọc (45 + 1 + 45 giây) dài hơn lúc máy chủ thức dậy; thao tác ghi dài nhất của máy chủ vẫn kịp trả lời | Khách chờ tới khoảng 91 giây mới thấy lỗi đọc; `POST /checkout/preview` dùng như truy vấn nhưng nhận hạn 75 giây của thao tác ghi | Được: xoá `withDeadline` trong `http.ts` |
| C. Đặt hạn ở từng trang | Không đụng `core` | Trang mới quên là treo lại; màn quản trị đã phải tự khai năm hằng số 15 giây (`grep -rnE "^export const [A-Z_]+_TIMEOUT_MS = " apps/web/src`) | Được |
| Không làm gì | Không đổi gì | Trang treo vô hạn, câu báo tiếng Anh của trình duyệt, mời gửi lại đơn khi chưa biết kết quả | — |

**Chọn B.** Quy ước:
1. **Hạn chờ nằm trong `apiRequest`.** Hết giờ thì huỷ bằng `DOMException` tên `TimeoutError`. `signal` của người gọi vẫn được chuyển tiếp nguyên `reason`, nên hạn 15 giây của màn quản trị vẫn nổ trước. Đồng hồ chỉ dừng sau khi đọc xong thân phản hồi. `postExternalForm` và `openEventStream` không đổi. `retry: 1` toàn cục không đổi.
2. **`requestErrorText(error, target)` chỉ đổi câu cho lỗi đường truyền**: mất mạng, hết giờ chờ, không tới được máy chủ (`TypeError`, `AbortError`, `TimeoutError`, 5xx không có thân). Câu của máy chủ (4xx, 409, 5xx có thân) giữ nguyên.
3. **Thao tác ghi gặp lỗi đường truyền là "chưa rõ kết quả"**, không phải "thất bại": trang không mời bấm lại. Trang đơn chỉ cho "Tải lại trạng thái đơn", vì mỗi lần thanh toán lại mang một khoá mới ([OrderPage.tsx:59](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/checkout/OrderPage.tsx#L59)). Trang thanh toán chỉ sang danh sách đơn; khách xác nhận lại cũng không sinh đơn thứ hai, vì khoá yêu cầu giữ trong `sessionStorage` theo fingerprint ([types.ts:135-153](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/features/checkout/types.ts#L135-L153)) và máy chủ trả lại đơn cũ cho cùng khoá ([checkout.service.ts:298-300](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/src/modules/checkout/checkout.service.ts#L298-L300)).
4. **Đọc gặp lỗi đường truyền thì có nút thử lại tại chỗ**: giỏ hàng, sổ địa chỉ, đơn dự kiến, chi tiết đơn, danh sách đơn, danh sách sản phẩm. Trang quyết định nút bằng `classifyRequestError`, không so chuỗi câu báo.
5. **`OfflineNotice` đặt một lần ở `StoreLayout`**, chỉ hiện khi `navigator.onLine === false`. TanStack Query mặc định tạm dừng truy vấn và thao tác khi mất mạng rồi tự chạy tiếp khi có mạng, nên băng báo nói đúng điều đó. Băng nằm cố định ở đáy màn hình: header trang chủ có lề dưới âm ([StoreLayout.module.css:29](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/web/src/app/StoreLayout.module.css#L29)) nên phần tử ngay dưới header bị che.

Trade-off chấp nhận:
- Lỗi 500 **có thân** vẫn in câu không dấu của máy chủ (`Loi khong xac dinh phia may chu`, [all-exceptions.filter.ts:50](https://github.com/F-R-E-Y-A/fashion-shop/blob/363148c/apps/api/src/common/filters/all-exceptions.filter.ts#L50)); sửa câu đó là việc của bộ lọc lỗi ở máy chủ, ngoài phạm vi này.
- `Error` thường (không phải `ApiError`) cũng được xếp là lỗi đường truyền theo `classifyRequestError` sẵn có, nên cũng nhận nút thử lại hoặc câu "chưa rõ kết quả".
- `navigator.onLine === true` không bảo đảm có mạng (wifi cần đăng nhập): khi đó băng báo không hiện, khách vẫn thấy câu "Không kết nối được tới máy chủ" ở từng trang.
- Màn quản trị không đổi câu báo trong việc này; chúng chỉ nhận thêm hạn chờ mặc định phía sau hạn 15 giây sẵn có.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI gợi ý | Claude Code (Fable 5.2) soạn phương án; agent phản biện của nó rà trước khi viết mã: hạn đọc phải đủ để hai lần thử vượt qua lúc máy chủ thức dậy; thao tác ghi hết giờ là "chưa rõ kết quả"; chỉ gửi đơn (khoá cố định) mới được xác nhận lại; đồng hồ chỉ dừng sau khi đọc xong thân phản hồi; không đổi `retry` toàn cục | giữ |
| AI sai | Bản đầu để băng báo mất mạng nằm trong dòng chảy ngay dưới header (trang chủ sẽ che mất) và cho nút "Tính lại đơn" xoá luôn cảnh báo "chưa rõ kết quả" của lần gửi đơn | Claude tự bắt khi đọc lại `StoreLayout.module.css:29` và khối báo lỗi của `CheckoutPage.tsx`, trước khi chạy test |

**Kết luận:** hạn chờ là mặc định của tầng HTTP, câu báo phân biệt "không đọc được" với "chưa rõ đã ghi hay chưa", và trang khách luôn có một lối đi tiếp.
**Bằng chứng:** (điền link theo mã commit khi đẩy) · bài kiểm thử: `apps/web/src/core/http.test.ts`, `core/request-errors.test.ts`, `ui/OfflineNotice.test.tsx`, `features/cart/components/AddToCartButton.test.tsx`, nhóm `ADR-115` trong `features/cart/pages/CartPage.test.tsx`, `features/checkout/checkout.test.tsx` và `features/products/pages/ProductListPage.test.tsx`.

### Kết quả mong đợi → thực tế
Mong đợi: `npm run check` xanh, gồm các bài trên; trên staging, tắt mạng ở DevTools thì thấy băng báo và câu báo tiếng Việt, lần gọi đầu sau khi máy chủ ngủ không còn treo vô hạn.
Thực tế (21/11, đo trên cây làm việc chưa commit của nhánh local `task/web-http-timeout`, gốc `363148c`; chưa có mã commit để dẫn link):
- `npm run check` → `check exit 0`: ESLint `9 problems (0 errors, 9 warnings)` (cảnh báo có sẵn, không nằm ở tệp của việc này), Prettier `All matched files use Prettier code style!`, API unit `Test Files 78 passed (78)` / `Tests 757 passed (757)`, web `Test Files 68 passed (68)` / `Tests 853 passed (853)` (lượt chạy cuối, sau mọi sửa ở dưới).
- `npm exec -w apps/web -- vitest run -t "ADR-115" <7 tệp ở mục Bằng chứng>` → `Tests 35 passed | 43 skipped (78)`. Trước khi có ba bài "truy vấn bị treo" ở dưới: trả năm tệp trang về bản `363148c` rồi chạy 14 bài của trang lúc đó: `10 failed | 4 passed`; bốn bài còn xanh là bốn bài "giữ nguyên câu của máy chủ" (409, 422, 404), đúng vì hành vi đó không đổi.
- Trình duyệt thật (Chrome, `vite` trỏ `VITE_API_URL` vào một máy chủ giả nhận yêu cầu rồi im lặng): `GET /api/products` bị cắt sau 44,999 giây, thử lại sau 1,0 giây, bị cắt lần hai sau 45,011 giây, rồi trang hiện "Máy chủ phản hồi quá lâu. Kiểm tra kết nối rồi thử lại." kèm nút "Thử lại". Giỏ hàng hiện "Không tải được giỏ hàng." kèm "Thử lại", bấm thì tải lại. Bật Offline ở DevTools thì băng báo hiện ở đáy; khung 390 px: băng rộng 358 px, trang không cuộn ngang.
- Lệch so với mong đợi: câu báo của trang đọc `navigator.onLine` lúc vẽ, nên lỗi hết giờ đã hiện từ trước không tự đổi thành câu "mất kết nối mạng" khi thiết bị rớt mạng sau đó; lúc ấy chỉ băng báo nói mất mạng.
- Mất mạng rồi mới mở trang (truy vấn bị TanStack Query treo, chưa có dữ liệu): ba bài mới dùng `onlineManager.setOnline(false)` đều đỏ trước khi sửa. Hai bài đầu (`Tests 2 failed | 51 skipped (53)`): trang giỏ rơi xuống nhánh "Giỏ của bạn đang trống" vì chỉ xét `isLoading`, trang thanh toán không hiện dòng "Đang cập nhật giá và phí vận chuyển…" vì chỉ xét `isFetching`. Bài thứ ba (`Tests 1 failed | 7 skipped (8)`): ô đổi phân loại trong giỏ ghi "Không tải được phân loại." kèm nút Đóng dù chưa hề gọi máy chủ. Đã đổi sang `isPending` ở `apps/web/src/features/cart/pages/CartPage.tsx:223` (giỏ), `CartPage.tsx:40` (ô đổi phân loại) và `apps/web/src/features/checkout/CheckoutPage.tsx:251`; cả ba bài nằm trong 35 bài xanh ở trên. Bốn chỗ khác xét `isPending` từ trước nên không đổi: danh sách sản phẩm (`features/products/pages/ProductListPage.tsx:48`), sổ địa chỉ (`CheckoutPage.tsx:193`), kết quả đặt hàng (`features/checkout/OrderPage.tsx:139`), danh sách đơn (`OrderPage.tsx:548`).
- Còn lại, chưa sửa: `grep -rnwE "isLoading" apps/web/src` ngoài màn quản trị chỉ còn một chỗ đọc cờ `isLoading` của truy vấn. Hộp chọn mã ưu đãi (`features/promotions/components/VoucherModal.tsx:142`, ngoài phạm vi mục này) mở lúc mất mạng sẽ ghi "Hiện chưa có mã ưu đãi khả dụng." (đọc mã, chưa viết bài kiểm).
- Chưa đo trên staging vì việc chưa được đẩy.
- Áp lại 28/11 lên nhánh local `task/l1-customer-flow`, gốc `9416e22` (đã có đợt 1 và L4), đo trên cây chưa commit. Gộp tay ba tệp đợt 1 đã đổi: `core/http.ts` giữ `hasAccessToken`, còn `apiStream` (luồng SSE, có sau mục này) gọi thẳng `requestResponse` nên không nhận hạn mặc định (`apps/web/src/core/http.ts:143-158`); `CheckoutPage.tsx` giữ nhánh "Về giỏ hàng" khi hết hàng của đợt 1 trong câu báo gửi đơn lỗi (`apps/web/src/features/checkout/CheckoutPage.tsx:485-503`); `AddToCartButton.tsx` chỉ đổi câu trong khung báo lỗi mới.
- Ba bài `ADR-115` của giỏ đỏ trên gốc mới (7 tệp ở mục Bằng chứng: `Tests 3 failed | 88 passed (91)`): trang giỏ đợt 1 gọi thêm `POST /promotions/vouchers/available`, mock của bài không trả nên hiện thêm alert "Chưa tải được ưu đãi.". Đã cho mock trả ưu đãi rỗng, không đổi mã trang: `CartPage.test.tsx` → `Tests 12 passed (12)`. `npm run check` → exit 0, API `Tests 840 passed (840)`, web `Tests 954 passed (954)`.
- Dòng `tệp:dòng` ở các gạch trên của mục này là của cây 21/11; dòng hiện tại: giỏ `CartPage.tsx:256`, ô đổi phân loại `CartPage.tsx:45`, đơn dự kiến `CheckoutPage.tsx:269`. Chỗ "còn lại" về hộp chọn mã ưu đãi không còn đúng: đợt 1 cho hộp này nhánh "Đang tải danh sách mã…" (`apps/web/src/features/promotions/components/VoucherModal.tsx:144-147`); `grep -rnwE "isLoading" apps/web/src` ngoài quản trị chỉ còn cờ `isLoading` của `useAuth`.

### Điều kiện xem lại
Staging rời gói có máy chủ ngủ (hạ hạn đọc xuống); máy chủ có thao tác dài hơn 75 giây; cần câu thân thiện cho lỗi 500 có thân; nhóm đổi `retry` toàn cục; thêm service worker hoặc bộ đệm ngoại tuyến.

<a id="adr-128"></a>
## 2026-11-22 · ADR-128 — Thêm giới hạn tần suất chung rộng tay cho mọi đường dẫn, một thông điệp 429 cho cả hệ thống

**Loại:** quyết định · **Phạm vi:** cả nhóm: mọi đường dẫn API, `apps/api/src/common/rate-limit/`, `apps/web/src/core/` · **Trạng thái:** đề xuất · **Người quyết:** Bảo đề xuất theo góp ý (4) của cô; Tài review · **Commit:** (điền khi thi hành)

### Hiện trạng
- Có giới hạn riêng cho đăng nhập, đăng ký, OTP (`auth/rate-limit.policy.ts:31`), đặt hàng (`checkout/checkout-rate-limit.service.ts:33`), gợi ý tìm kiếm (`products/search/suggest-rate-limit.service.ts:32`) và tải ảnh (`uploads/uploads.service.ts:230`; số dòng trên nhánh này). Các đường dẫn còn lại không có giới hạn: một tài khoản hay một máy gọi lặp `GET /api/products` hoặc `POST` quản trị thì không bị chặn.
- Bốn chỗ trên tự dựng `HttpException` 429 với bốn câu thông báo khác nhau. Ở web chỉ màn đăng nhập hiểu 429; query mặc định còn thử lại một lần khi bị 429 (`core/queryClient.ts`, nay sửa ở dòng 22).
- Đợt tải ảnh lớn nhất là mỗi ảnh một `POST /admin/products/upload-tickets` (`product-media-action.tsx:600`, `AdminProductNewPage.tsx:414`), tệp đi thẳng tới kho ngoài. 30 ảnh là khoảng 31 lượt ghi trong một phút. Poll dày nhất là 5 giây (`OrderPage.tsx:44`).
- Staging: Vercel chuyển `/api/:path*` sang Render (`apps/web/vercel.json:8-11`), `TRUST_PROXY_HOPS=1` (`render.yaml:24`). Vì vậy `req.ip` trên Render có thể là IP ra của Vercel và nhiều khách dùng chung một bộ đếm IP (suy luận, chưa đo). Hạn chế này đã có sẵn với các giới hạn IP của Auth, ghi ở [ND-26](TECH_DEBT.md).
- Khách mở trang chủ một lần bắn 14 GET: `/categories` và `/cart` của khung trang, rồi 1 kệ mới, 4 ô dịp (`OccasionTiles.tsx:13`), 2 ô nam/nữ (`AudienceDuo.tsx:27-32`), 4 ô chất liệu (`MaterialStory.tsx:11`), 1 lưới nổi bật (`HomePage.tsx:23-26`). Trang chi tiết bắn 4 GET, thêm 2 khi cuộn tới đánh giá (`ProductReviews.tsx:193-201`). Nếu mọi khách chung một IP thì mức đọc 300 chỉ đủ khoảng 21 lượt mở trang chủ mỗi phút cho tất cả khách (suy luận từ ND-26).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ giữ giới hạn riêng | Không đổi gì | OWASP API4:2023 (tiêu thụ tài nguyên không giới hạn) còn hở ở mọi đường khác | — |
| **B. Guard toàn cục rộng tay, theo tài khoản nếu có JWT hợp lệ, không thì theo IP; tách đọc và ghi (chọn)** | Một lưới an toàn cho mọi đường dẫn mới mà không phải nhớ gắn; ngưỡng chỉnh bằng biến môi trường, `0` là tắt | Thêm một lượt Redis mỗi request; khách sau cùng một proxy dùng chung bộ đếm IP | Được: đặt cả bốn biến về `0` |
| C. Để tầng biên (Cloudflare, WAF) lo | Chặn được cả tấn công lớn | Render Free và Vercel chưa có WAF cấu hình được; không biết tài khoản nào đang gọi | Được |

**Chọn B.** Ngưỡng mặc định mỗi phút: tài khoản đọc 120, ghi 60; IP đọc 300, ghi 60. Đọc là `GET/HEAD/OPTIONS`. Ghi 60 chứ không 30, vì 30 ảnh đã là 31 lượt ghi. IP rộng hơn tài khoản vì nhiều người có thể đứng sau một IP.
- Guard chạy trước guard của đường dẫn nên chưa có `req.user`. Nó tự kiểm chữ ký và hạn của Bearer JWT, không truy vấn DB. Token thiếu hoặc sai thì đếm theo IP.
- Khoá Redis chỉ chứa HMAC của tài khoản hoặc IP, cùng khuôn với Auth.
- Redis lỗi thì cho qua, vì chặn cả trang do sự cố hạ tầng gây hại hơn kẻ gọi nhiều.
- Bỏ qua bằng `@SkipGlobalRateLimit()`: IPN của VNPAY và MoMo, webhook vận chuyển (bên thứ ba thử lại, 429 làm lệch trạng thái đơn), `healthz` (CD đợi nó), ba luồng SSE (`EventSource` không nối lại sau phản hồi khác 200), `POST /auth/refresh` (`AuthProvider.tsx:141-156` đăng xuất khi làm mới lỗi).
- Mọi 429 dùng `RateLimitedException` với một câu chung, `code` là `RATE_LIMITED`, số giây chờ ở header `Retry-After`. CORS mở `exposedHeaders: ['Retry-After']` để web đọc được.
- Web có `isRateLimited`, `rateLimitedMessage` (thêm "sau N giây/phút" khi đọc được header); query không thử lại 429.
- Không thêm thông báo 429 chung trên toàn giao diện, để khỏi chồng với bản vá thời gian chờ HTTP đang làm riêng.

Trade-off chấp nhận: thêm một lượt Redis cho mỗi request; trên staging khách có thể chung bộ đếm IP. Chống DDoS thật vẫn là việc của tầng biên.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo: "Tại sao phải giới hạn? Chuẩn prod phải làm vậy sao" | Trả lời: OWASP API4:2023 đòi giới hạn tài nguyên; lưới rộng tay để người dùng thật không chạm, không thay chống DDoS |
| AI gợi ý | Claude Opus 5.5: ghi 30/phút | sửa thành 60 sau khi đếm luồng tải 30 ảnh |
| AI gợi ý | Claude Opus 5.5: đánh số ADR-127 | sửa thành 128, vì `feature/ph-01-detail-gallery` đã dùng 126 và 127 |
| Người phản biện | Tài review | [TBD — hỏi Tài] |

**Kết luận:** thêm lưới giới hạn chung rộng tay, bỏ qua các đường mà 429 gây hỏng luồng, gom mọi 429 về một khuôn.
**Bằng chứng:** `npx vitest run --root apps/api --project http test/global-rate-limit.http.spec.ts` (CSDL thử riêng, Redis db 5) → `Tests 8 passed (8)`. Kiểm ngược: bỏ dòng `APP_GUARD` → 4 bài đỏ; guard bỏ qua dấu skip → bài IPN/webhook/healthz/refresh đỏ. Web: `npx vitest run src/core src/app/AuthRefinement.test.tsx src/features/returns src/features/reviews src/features/products/admin` → `Tests 287 passed (287)`.

### Kết quả mong đợi → thực tế
Mong đợi: người dùng thật trên staging không gặp 429 khi duyệt, đặt hàng, quản trị và tải 30 ảnh; một vòng lặp gọi API bị chặn trong vòng một phút.
Thực tế: [TBD — đo trên staging sau khi gộp].
- Áp lại 29/11 lên nhánh local `task/dot3-ratelimit-ghn`, gốc `52982a6` (đỉnh PR #173 gồm năm phần). Gỡ tay 4 tệp: thêm `@SkipGlobalRateLimit()` cho hai luồng SSE thông báo mới của PR #174, giữ import phân trang của checkout. Nợ đổi số từ ND-21 thành ND-26 vì các lane chưa gộp đã dùng ND-21 tới ND-25. `vitest run --project http test/global-rate-limit.http.spec.ts test/auth.http.spec.ts test/shipping-ghn.http.spec.ts` → `Tests 98 passed (98)`.

### Điều kiện xem lại
Có tầng biên (Cloudflare hay WAF) cấu hình được; staging đo ra khách chung một IP; người dùng thật báo gặp 429; chuyển sang Azure.

<a id="adr-215"></a>
## 2026-12-12 · ADR-215 — Cửa hàng dùng chuẩn giao diện V2.1; khu quản trị giữ giao diện cũ

**Loại:** quyết định · **Phạm vi:** mọi trang dưới `StoreLayout` và `AuthLayout`, `styles.css`, `ui/` · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bảo duyệt bản mẫu V2.1 ngày 12/12 sau ba vòng (sáu hướng, ba bản hội tụ, một bản chỉnh). Bản mẫu là HTML tĩnh ngoài kho mã, ở `work/freya-redesign-lab/phase2/v2b/`.
- Trước đợt này token ghi Playfair Display và Be Vietnam Pro, bo góc 2px cho mọi thứ; mỗi feature tự viết nút và ô nhập trong module riêng, không có lớp dùng chung cho cửa hàng (`rg -n "composes:" apps/web/src` chỉ ra `AdminKit`).
- Khu quản trị đọc chung bộ biến ở `:root` với cửa hàng.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Đổi phông và màu ở `:root`, để từng feature tự sửa nút, ô nhập | Ít tệp mới | Mỗi trang một kiểu nút như hiện nay | Được |
| **B. Đổi token ở `:root`, thêm `ui/StoreKit.module.css` cho cửa hàng, khu quản trị khai lại biến cũ ở gốc khung (chọn)** | Một nguồn cho nút, ô nhập, nhãn, tít; quản trị không đổi một điểm ảnh nào do token | Thêm một tệp dùng chung phải giữ; hai bộ phông cùng nằm trong một đường nạp | Được: xoá khối biến ở `AdminLayout.module.css` là quản trị theo cửa hàng |
| C. Đổi cả khu quản trị sang V2.1 | Một giọng cho cả sản phẩm | Tít in hoa hẹp làm bảng quản trị khó đọc; phải chụp kiểm lại 28 trang | Được |
| Không làm gì | Không tốn công | Bản mẫu đã duyệt không vào sản phẩm | — |

**Chọn B.** Phông cửa hàng: Big Shoulders Display (tít), Lexend (chữ đọc), Space Mono (nhãn). Logo và bảng màu giữ theo bộ nhận diện 04/10. Bảng luật ở [shared/design.md](shared/design.md). Trade-off chấp nhận: phông tít khác bộ nhận diện (Playfair Display); trình duyệt chỉ tải tệp phông nào trang thật sự dùng nên khách cửa hàng không tải Playfair.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude: phông V2.1 lệch bộ nhận diện, hỏi giữ hay đổi về Playfair và Be Vietnam Pro | Bảo trả lời 12/12: "Giữ phông V2.1" |
| AI gợi ý | Claude: dải khẩu hiệu khổ lớn cuối trang chủ | Bảo hỏi lý do tồn tại; bỏ vì lặp chân trang |
| Người phản biện | Duy, Tài (các trang giỏ, thanh toán, tài khoản đổi hình) | [TBD — hỏi Duy, Tài] |

**Kết luận:** token V2.1 ở `:root`, `StoreKit` cho cửa hàng, quản trị giữ nguyên.
**Bằng chứng:** trên nhánh cục bộ `task/storefront-v21` (gốc `cd1b6d7`, chưa commit), ngày 12/12: `npm run check` thoát mã 0, gồm 0 lỗi và 16 cảnh báo `no-console` có sẵn ở `apps/api/scripts/`, kiểm thử web 100 tệp / 990 bài, API 93 tệp / 1069 bài; `npm run docs:lint` trên các tệp tài liệu đã sửa đạt.

### Kết quả mong đợi → thực tế
Mong đợi: mọi trang cửa hàng dùng chung nút, ô nhập, tít; không tràn ngang từ 360px; khu quản trị không đổi.
Thực tế (12/12, nhánh cục bộ, chưa commit): mọi trang dưới `StoreLayout` và `AuthLayout` đã chuyển. Chụp bằng Playwright ở 360, 390, 768, 1440px (trang chủ, danh mục, tìm kiếm, sản phẩm, giỏ, thanh toán, đơn hàng, năm trang xác thực, tài khoản, thông báo, sáu trang chính sách, đánh giá, trả hàng): không tràn ngang, không ảnh hỏng, không lỗi console ngoài 401 khi chưa đăng nhập và 429 do giới hạn tần suất của API khi chụp dồn. Khu quản trị chụp lại `/admin`, `/admin/reviews`: giữ Playfair, nút `--accent`, bo 2px. Khác bản mẫu vì thiếu dữ liệu thật: không có khối phối đồ, số hiệu "No.", nút thêm nhanh, gợi ý mua thêm trong giỏ; gợi ý cỡ vẫn nhập rồi bấm thay vì thanh kéo. Thêm so với bản mẫu: thanh "còn thiếu bao nhiêu để miễn phí giao" ở giỏ đọc ngưỡng từ cài đặt cửa hàng; Bảo quyết giữ ngày 12/12. Mã không còn dùng: `features/products/detail/ArcGallery.*` (gắn [ADR-126](features/products/LOG.md#adr-126)), ảnh `public/images/home/category-*.webp`, ba công tắc trang chủ trong cài đặt quản trị [TBD — hỏi Bảo: dọn ở lượt riêng].

### Điều kiện xem lại
Bảo đổi bộ nhận diện; đo thấy phông làm chậm màn hình đầu; nhóm muốn quản trị cùng giọng với cửa hàng.

<a id="adr-216"></a>
## 2026-12-13 · ADR-216 — Catalog có số hiệu, dáng, dịp mặc, loại ảnh và mã của shop; dữ liệu suy ra ghi rõ nguồn

**Loại:** quyết định · **Phạm vi:** `products` (lược đồ, nạp, tìm kiếm, quản trị); `cart`, `checkout`, `inventory` thấy SKU mới · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Bản mẫu V2.1 ([ADR-215](#adr-215)) cần số hiệu "No.", dáng, dịp mặc, ảnh danh mục, loại ảnh; DB chưa có cột nào. Dáng và dịp chỉ nằm trong `products.attributes` (JSON, chưa lọc theo bảng được).
- DB cục bộ `fashion_shop` ngày 13/12 trước khi chuẩn hoá: 300 sản phẩm, 3.515 biến thể đều SKU `YODY-`; 252 màu, 246 mã `yody-`; `attributes.fit` có ở 93 món, `attributes.occasions` ở 130 món (đo bằng `scripts/normalize-catalog.ts` chạy thử). Mã nguồn lộ ra URL lọc màu, trang quản trị và SKU khách thấy.
- `order_items` có 16 dòng, 0 dòng chứa `YODY-` trong `product_snapshot` (truy vấn `product_snapshot::text LIKE '%YODY-%'`); giỏ và tồn kho trỏ `variant_id` nên không gãy khi SKU đổi.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Đọc thẳng `attributes` ở API, không thêm cột | Không migration | Không lọc, không sửa được bằng quản trị; mã YODY vẫn lộ | Được |
| **B. Cột và bảng mới (`style_number`, `fit` + `fit_source`, `occasions`, `product_occasions` có `source`, `product_images.kind`, ảnh danh mục, `looks`/`look_items`); đổi mã ở cửa nạp và bằng script chuẩn hoá chạy lại được (chọn)** | Lọc, facet, quản trị sửa được; nguồn từng giá trị rõ; tệp nguồn giữ nguyên | Một migration lớn; một script phải giữ đồng bộ với luật | Được: cột mới bỏ được; mã cũ vẫn trong `attributes.originalValues` |
| C. Đổi mã ngay trong crawler và tệp catalog | Nguồn và DB cùng mã | Mất dấu vết đối chiếu với nguồn; phải cào lại | Khó |

**Chọn B.** Migration `20261213100000_v21_catalog_enrichment` (một tệp): backfill `style_number` theo `created_at, id`; seed 4 dịp; `CHECK` cho `looks.audience`, `style_number > 0`, `fit`/`fit_source` cùng null; mở `products_admin_content_fields_allowed` thêm `fit`, `occasions`; trigger `catalog_revision` cho 4 bảng mới. Bảng `looks` chỉ có lược đồ; service và endpoint thuộc ADR-217 (đã giữ số, chưa viết).

**Không tải ảnh YODY về kho riêng:** ảnh giữ URL hiện tại; `kind` để `null` cho tới khi quản trị gắn, không đoán bằng máy. Quyền dùng ảnh vẫn theo [ADR-156](features/products/LOG.md#adr-156).

**Đổi mã:** SKU `YODY-x` thành `FRY-x`; mã màu bỏ tiền tố `yody-`. Mã đích chưa có thì đổi tên tại chỗ (giữ `id`, khoá ngoại không đổi). Mã đích đã có (`den`, `xam` của seed) thì gộp **theo từng sản phẩm, trọn hoặc không**: biến thể, ảnh, món phối trỏ sang màu sẵn có; một biến thể trùng `(product_id, color_id, size_id)` thì sản phẩm đó giữ mã `yody-…` và script báo `colorConflicts`; hết tham chiếu thì xoá màu nguồn. SKU đích đã có thì giữ SKU cũ và báo `skuConflicts`. `attributes.colors[].code`, `attributes.demoPriceSkus` đổi theo; `attributes.originalValues`, `attributes.source` giữ nguyên. Ghi `products` bằng SQL thô nên `updated_at` không đổi; biến thể đổi SKU thì tăng `updated_at` (token CAS quản trị). Tệp nguồn giữ mã YODY; `toShopCodes` ([catalog-codes.ts](../apps/api/src/modules/products/import/catalog-codes.ts)) đổi ở `importOne`, `import-curated-catalog.ts`, `refresh-approved-catalog.ts`; màu chuẩn của seed giữ tên và hex khi nạp.

**Luật `fit`** ([enrichment.ts](../apps/api/src/modules/products/enrichment.ts)): `attributes.fit` hợp lệ là `CRAWL`; trống thì `RULE` theo cụm từ nguyên từ trong tên, giữ dấu; khớp hai dáng khác nhau hoặc danh mục gốc `phu-kien` thì `null`.

| Dáng | Cụm từ trong tên |
|---|---|
| `SLIM` | slim, slimfit, skinny, body fit, ôm |
| `OVERSIZE` | oversize, oversized, over size |
| `RELAXED` | baggy, relax, relaxed, ống rộng, dáng rộng, phom rộng, form rộng, rộng rãi |
| `REGULAR` | regular, suông, ống thẳng, ống đứng, dáng cơ bản, phom vừa, form vừa, dáng vừa, vừa vặn |

"rộng" và "vừa" đứng một mình không tính: tên có "cổ mở rộng", "thắt lưng bản rộng" không nói về dáng.

**Luật dịp mặc:** chép `attributes.occasions` hợp lệ (`CRAWL`); `RULE` chỉ thêm mã CRAWL chưa có.

| Dịp | Luật |
|---|---|
| `CONG_SO` | `attributes.style` là `so-mi` hoặc `quan-tay`; tên có "công sở", "văn phòng", "đi làm" |
| `THE_THAO` | tên có "thể thao", "tập", "tập luyện", "gym", "chạy", "chạy bộ", "yoga", "pickleball", "tennis" ("sưu tập" bỏ trước khi so) |
| `DU_LICH` | tên có "du lịch", "dã ngoại", "đi biển" |
| `HANG_NGAY` | tên có "hằng ngày", "hàng ngày", "thường ngày" |

Quản trị sửa `fit` hoặc `occasionCodes` (khác hiện trạng) thì ghi nguồn `ADMIN` và đánh dấu `fit`/`occasions` trong `admin_content_fields`; importer và script bỏ qua trường đó. Món mới (quản trị tạo, importer) nhận `style_number = max + 1` sau khoá tư vấn trong cùng giao dịch ([style-number.ts](../apps/api/src/modules/products/style-number.ts)).

Lệch so với đặc tả đợt 1: thêm cột `fit_source` (đặc tả chỉ ghi `fit`) để luật không ghi đè quản trị và báo cáo được nguồn; facet dịp trả khoá URL `cong-so` như các facet thuộc tính có sẵn, bộ lọc `occasions`/`fits` nhận cả `CONG_SO`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude: gửi lại giá trị dáng cũ khi chỉ sửa tên không được khoá thành `ADMIN` | Giữ: chỉ trường khác hiện trạng mới đánh dấu |
| Người phản biện | Duy (SKU mới trong giỏ, đơn), Tài (nạp lại staging) | [TBD — hỏi Duy, Tài] |

**Kết luận:** catalog có cột và bảng cho V2.1, mã của shop thay mã YODY ở mọi chỗ trừ tệp nguồn và `originalValues`.
**Bằng chứng:** nhánh cục bộ `task/storefront-v21`, chưa commit, 13/12: `npm run db:deploy -w apps/api` áp migration; `npm run db:drift -w apps/api` → "No difference detected."; `npm run test -w apps/api` → 105 tệp, 1.049 bài đạt; `npx vitest run --project http` (trong `apps/api`) → 56/57 tệp, 880/888 bài đạt, 8 bài hỏng đều ở `test/shipping-ghn.http.spec.ts` (webhook trả 401, không chạm catalog; chưa đối chứng trên `develop` sạch); chạy lại `admin-product-create` và `products-import` sau lần sửa cuối → 27/27 đạt.

### Kết quả mong đợi → thực tế
Mong đợi: sau `npm run catalog:normalize -w apps/api -- --apply --confirm-db fashion_shop`, không còn SKU `YODY-` hay màu `yody-`; chạy lại thì kế hoạch rỗng.
Thực tế (13/12, DB cục bộ `fashion_shop`): đổi 3.515 SKU, 0 xung đột; đổi tên 244 màu; gộp `yody-den` vào `den` (98 sản phẩm, 421 biến thể, 688 ảnh) và `yody-xam` vào `xam` (7 sản phẩm, 33 biến thể, 51 ảnh), xoá cả hai màu nguồn, 0 xung đột màu; 300 dòng `attributes` đổi mã. Sau: 0 SKU `YODY-`, 250 màu, 0 mã `yody-`; 300/300 có số hiệu (1–300); `fit` 116 món (CRAWL 93, RULE 23; SLIM 32, REGULAR 63, RELAXED 7, OVERSIZE 14), 184 món `null`; dịp mặc 182 món, 250 dòng (CRAWL 197, RULE 53; CONG_SO 105, HANG_NGAY 71, THE_THAO 65, DU_LICH 9). Chạy thử lần hai: mọi mục thay đổi bằng 0. Staging chưa chạy.

### Điều kiện xem lại
Có catalog mới không từ YODY; quản trị muốn trả một trường đã sửa về cho luật; đo thấy luật dáng gắn sai trên catalog thật; giao diện cần khoá dịp dạng mã thay vì khoá URL.

<a id="adr-218"></a>
## 2026-12-13 · ADR-218 — Trang chủ đọc một lời gọi `GET /home`; cấu hình trang chủ lên v2, đọc được dạng cũ nhưng chỉ ghi dạng mới

**Loại:** quyết định · **Phạm vi:** `settings` (cấu hình trang chủ, chủ module là Tài), `products` (`GET /home`, ảnh danh mục quản trị), web trang chủ và quản trị cài đặt · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Trang chủ V2.1 ([ADR-215](#adr-215)) cần ô dịp mặc, bộ phối ([ADR-217](features/products/LOG.md#adr-217)), ô danh mục có ảnh và số liệu thật; web phải gọi cài đặt, cây danh mục, tìm kiếm có facet và từng khối sản phẩm riêng (suy luận từ `apps/web/src/features/home`).
- Cấu hình cũ trong `shop_settings.homepage_config` có bốn công tắc của giao diện cũ (`showCategoryBento`, `showAudienceDuo`, `showCategoryMarquee`, `showMaterialStory`) và ảnh hero `/images/home/hero.webp`; DB cục bộ 13/12 vẫn lưu dạng này.
- `inventory` import `settings`, `products` import `inventory`: `settings` không import ngược `products` được (vòng phụ thuộc).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Web tự gom từ các endpoint có sẵn | Không thêm API | 5–7 lời gọi mỗi lần mở trang chủ, luật chọn ảnh nằm ở web | Được |
| **B. `GET /home` trong `products`, cache bộ nhớ 60 giây; cấu hình v2 đọc chuyển dạng (chọn)** | Một lời gọi, luật ở máy chủ, có kiểm thử | Thêm một endpoint phải giữ khớp cấu hình | Được |
| C. Migration đổi dữ liệu cấu hình cũ | Không cần đọc chuyển dạng | Thêm migration cho dữ liệu JSON; staging phải chạy đúng lúc | Khó hơn |

**Chọn B.**

**Cấu hình v2** ([settings.defaults.ts:280](../apps/api/src/modules/settings/settings.defaults.ts#L280)): `visibility` gồm `showOccasionTiles`, `showLooks`, `showCategoryTiles`, `showAudienceLinks`; đọc dạng cũ `showCategoryBento` → `showCategoryTiles`, `showAudienceDuo` → `showAudienceLinks` (khoá mới thắng nếu có cả hai), bỏ `showCategoryMarquee`, `showMaterialStory`. `occasionTiles: [{id, occasionCode, label, imageUrl}]` tối đa 8, mặc định 4 dịp; `label` trống là tên dịp. `hero.imageUrl` trống nghĩa là dùng biểu tượng; giá trị cũ `/images/home/hero.webp` đọc thành trống. Chỉ ghi dạng v2; DTO vẫn nhận bốn khoá cũ (đánh dấu deprecated) để màn quản trị cũ không gãy; phản hồi cài đặt kèm bốn khoá cũ suy từ khoá mới ([withLegacyVisibility](../apps/api/src/modules/settings/settings.defaults.ts#L168)). `occasionCode` phải là dịp đang bật: 422 `OCCASION_NOT_FOUND`, trùng dịp 400 `DUPLICATE_OCCASION_TILE`. Để không có vòng phụ thuộc, `products` đăng ký nguồn dịp vào `settings` lúc khởi động (`ShopSettingsService.registerOccasionSource`, [shop-settings.service.ts:91](../apps/api/src/modules/settings/shop-settings.service.ts#L91)); chưa đăng ký mà gửi `occasionTiles` thì 503.

**`GET /home`** ([home.service.ts:92](../apps/api/src/modules/products/home/home.service.ts#L92)), công khai: `hero`, `summary` (tổng món và số món theo đối tượng, cùng số với facet tìm kiếm nên món `unisex` không đếm vào đối tượng nào), `occasionTiles` (ô của dịp tắt hay không có thì bỏ; ảnh cấu hình, không có thì ảnh người mặc `kind = MODEL` của món bán chạy trong dịp, không có nữa thì ảnh món bán chạy; hai ô không dùng cùng một món; `href` là `/tim-kiem?occasions=<khoá>`), `categoryTiles` (danh mục gốc có món; ảnh `categories.image_url`, không có thì ảnh như ô dịp, `imageAlt` chỉ có khi dùng ảnh danh mục), `looks` (tối đa 4), `blocks` (khối đang bật theo `productBlocks`, cùng luật tham số với web cũ; khối không có món vẫn trả `items: []`), `visibility`. Cache khoá theo `catalog_revision_seq` + `updatedAt` của cài đặt, sống 60 giây: sửa bộ phối, ảnh danh mục, sản phẩm (trigger catalog revision) hay cấu hình thì lần gọi sau dựng lại, kể cả khi script khác tiến trình ghi DB; tắt khi `NODE_ENV=test`.

**Ảnh ô danh mục từ quản trị:** `PATCH /admin/categories/:id` nhận thêm `imageKey` từ phiếu `POST /admin/products/upload-tickets` (thư mục `freya/products/<admin>`), kiểm ảnh trên kho trước giao dịch và gắn phiếu trong giao dịch sau CAS, như ảnh sản phẩm ([admin-categories.service.ts:513](../apps/api/src/modules/products/admin-categories.service.ts#L513)); `imageUrl` vẫn dùng được, gửi cả hai thì 400. Ảnh cũ không vào hàng xoá, cùng luật ảnh sản phẩm trong MVP. `seedCatalog` và các script nạp lại không ghi `image_url`/`image_alt` (seed chỉ cập nhật tên, thứ tự, cha), nên không thêm hai trường vào `admin_managed_fields`; [admin-category-image.http.spec.ts](../apps/api/test/admin-category-image.http.spec.ts) chặn hồi quy.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude: không thêm phiếu tải ảnh riêng cho danh mục; dùng chung phiếu quản trị ảnh sản phẩm để không thêm mục đích mới trong `uploads` | Giữ; tách khi cần dọn ảnh danh mục riêng |
| Người phản biện | Tài (module `settings`, nạp lại staging) | [TBD — hỏi Tài] |

**Kết luận:** trang chủ có một nguồn dữ liệu ở máy chủ; cấu hình cũ vẫn đọc được tới khi quản trị lưu lại.
**Bằng chứng:** nhánh cục bộ `task/storefront-v21`, chưa commit, 13/12: [settings.defaults.spec.ts](../apps/api/src/modules/settings/settings.defaults.spec.ts) 8 bài đọc dạng cũ; `shop-settings.service.spec.ts` thêm 4 bài ghi v2; HTTP [home.http.spec.ts](../apps/api/test/home.http.spec.ts) 2 bài, `settings.http.spec.ts` thêm 1 bài v2, `admin-category-image.http.spec.ts` 3 bài, đều đạt; `curl http://localhost:3001/api/home` trên DB cục bộ trả 300 món, 4 ô dịp, 3 ô danh mục, 4 bộ phối.

### Kết quả mong đợi → thực tế
Mong đợi: trang chủ web chuyển sang `GET /home`; quản trị lưu cài đặt một lần thì DB chỉ còn dạng v2.
Thực tế: [TBD — điền sau khi nhóm giao diện nối].

### Điều kiện xem lại
Trang chủ cần dữ liệu theo người dùng (không cache chung được); cache bộ nhớ không đủ khi chạy nhiều bản API; quản trị cần dọn ảnh danh mục cũ.

<a id="adr-227"></a>
## 2026-12-18 · ADR-227 — API tự gắn header bảo mật bằng một middleware nhỏ, web gắn header và CSP trong `vercel.json`

**Loại:** quyết định · **Phạm vi:** `apps/api` (mọi phản hồi), `apps/web` trên Vercel; #190 việc 17 · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
`curl -D -` ngày 18/12 trên staging: trang web chỉ có `strict-transport-security` do Vercel tự gắn, không có CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`; API (`/api/healthz` qua Vercel và gọi thẳng Render) không có header bảo mật nào và lộ `x-powered-by: Express`. Issue #190 ghi hướng "helmet cùng CSP, HSTS, X-Frame-Options ở API và trong `vercel.json`".

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Thêm thư viện `helmet` cho API | Bộ mặc định đầy đủ, người khác quen | Thêm phụ thuộc và đổi `package-lock.json` (dễ xung đột với PR đang mở); CSP mặc định của helmet viết cho trang web, API vẫn phải tự khai hai CSP (JSON và Swagger) | Được |
| **B. Middleware tự viết ở `common/http` (chọn)** | API chỉ trả JSON và trang Swagger nên bộ header ngắn, cố định; test giữ từng giá trị | Tự theo dõi header mới thay vì nhận qua bản nâng cấp helmet | Được, đổi sang helmet chỉ sửa một chỗ |
| Không làm gì | | Trang web nhúng khung được (clickjacking), không có lớp chặn script lạ khi lỡ có XSS | |

**Chọn B.** API: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`, riêng `/api/docs*` dùng CSP cho phép script, CSS, ảnh của chính nó và `<style>` nhúng sẵn của Swagger UI (không `unsafe-eval`); `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-site`; HSTS một năm chỉ trên `staging`, `production`; tắt `x-powered-by`. Middleware đặt ngay sau `setGlobalPrefix`, trước mọi middleware khác. Web: `vercel.json` gắn CSP (`script-src 'self'`, phông Google, ảnh và video `https:`, `connect-src` thêm `https://api.cloudinary.com` cho tải ảnh từ trình duyệt), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` tắt camera, micro, vị trí; luật chỉ áp cho đường dẫn không phải `/api` để không đè header của API. HSTS của web để Vercel gắn như cũ.

Trade-off chấp nhận: `style-src 'unsafe-inline'` vì `index.html` có khối `@layer` nhúng và Swagger UI có `<style>`; ảnh cho mọi nguồn `https:` vì ảnh sản phẩm đến từ CDN ngoài (staging 18/12: 5.313 ảnh `buggy.yodycdn.com`, ảnh đánh giá `res.cloudinary.com`) và quản trị có thể dán URL nguồn khác. Đường dẫn API không tồn tại vẫn rơi xuống trang 404 HTML của Express, trang này tự đặt CSP `default-src 'none'`.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| AI nêu | Claude Code (Opus 5.5): bỏ helmet để không đổi lock file; giới hạn ảnh `https:` thay vì liệt kê CDN | Giữ, chờ Bảo |
| Câu hỏi phản biện | Bảo hỏi (18/12): vì sao tự viết mà không dùng helmet như #190 ghi? | Bảo chọn giữ B |
| AI sai | Bản đầu của mục này ghi helmet mặc định `Cross-Origin-Resource-Policy: same-origin` làm hỏng web gọi API khác cổng khi phát triển. Sai: CORP chỉ áp cho yêu cầu `no-cors` (ảnh, script nhúng), không chặn `fetch` có CORS | Claude Code tự bắt khi Bảo hỏi lại; đã bỏ câu đó khỏi phương án A |
| Câu hỏi phản biện | Bật `VITE_ANALYTICS_SCRIPT_URL` (HT-06) thì script ngoài bị `script-src 'self'` chặn | Ai bật biến này phải thêm nguồn đó vào CSP trong `vercel.json` |
| Người phản biện | KickHuynh (người duyệt #190) | [TBD — hỏi khi mở PR] |

**Kết luận:** API và web có đủ header chống nhúng khung, đoán kiểu, lộ nguồn; CSP của web chặn script lạ mà không làm hỏng trang nào đã thử.
**Bằng chứng:** [security-headers.ts:10](../apps/api/src/common/http/security-headers.ts#L10), [app.setup.ts:37](../apps/api/src/app.setup.ts#L37), [vercel.json:15](../apps/web/vercel.json#L15). `npx vitest run src/common/http/security-headers.spec.ts` (API, 5 bài) và `npx vitest run src/app/security-headers.test.ts` (web, 5 bài): đỏ 5/5 trên mã cũ, xanh sau khi sửa. Trình duyệt Chrome 18/12, bản dựng `VITE_API_URL=/api` phục vụ với đúng header của `vercel.json`, `/api` chuyển sang API staging: trang chủ (video hero, 30 ảnh, phông Google), tìm kiếm, danh mục, chi tiết sản phẩm, đăng nhập hiện đủ, 0 ảnh hỏng, 0 vi phạm CSP; Swagger UI hiện 208 endpoint dưới CSP mới; chèn thử `<script>` nội dòng và script từ tên miền lạ thì cả hai bị chặn (`script-src-elem`).

### Kết quả mong đợi → thực tế
Mong đợi: sau khi gộp và CD chạy, `curl -I` staging thấy đủ header ở cả trang web và `/api/healthz` (tiêu chí đầu của #190).
Thực tế: [TBD — đo sau khi gộp].

### Điều kiện xem lại
Thêm nguồn script, kết nối hay khung ngoài (analytics, cổng thanh toán nhúng, bản đồ); tắt Swagger ở production thì CSP cho `/api/docs` chỉ còn dùng ở staging; chuyển web khỏi Vercel (image nginx ở [BUG-018](../apps/web/nginx.conf) chưa gắn bộ header này).

<a id="adr-236"></a>
## 2026-12-20 · ADR-236 — Khách mua được không cần tài khoản; chống bom COD đếm theo SĐT người nhận cho cả khách lẫn thành viên

**Loại:** quyết định · **Phạm vi:** `checkout`, `orders` (Bảo, Duy), `cart` (Duy), `auth` (Tài), web trang thanh toán và trang đơn · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Đo trên `develop` [97afcac](https://github.com/F-R-E-Y-A/fashion-shop/commit/97afcac), ngày 20/12:
- Bảng đơn đã cho phép đơn không gắn tài khoản: `userId String?`, `customerEmail` bắt buộc, địa chỉ chụp vào `shippingAddressSnapshot` ([orders.prisma:134-142](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/prisma/schema/orders.prisma#L134-L142)). Giỏ khách có `guestToken` ([orders.prisma:101](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/prisma/schema/orders.prisma#L101)).
- Nhưng thanh toán và đơn bắt đăng nhập: `@UseGuards(AuthGuard)` trên `checkout` và `orders` ([checkout.controller.ts:64](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/checkout/checkout.controller.ts#L64), [:93](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/checkout/checkout.controller.ts#L93)); route `/thanh-toan` nằm trong `RequireAuth` ([routes.tsx:163-166](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/src/app/routes.tsx#L163-L166)).
- Chống bom COD ([ADR-038](#adr-038), [ADR-040](#adr-040)) đếm theo tài khoản ([checkout.service.ts:317](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/checkout/checkout.service.ts#L317); ngưỡng ở [env.ts:137-140](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/infra/config/env.ts#L137-L140)). Tạo tài khoản bằng email khác là đếm lại từ đầu (suy luận từ khoá đếm `userId`).
- SĐT của tài khoản tuỳ chọn, không duy nhất ([identity.prisma:38](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/prisma/schema/identity.prisma#L38)); SĐT của địa chỉ bắt buộc ([identity.prisma:264](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/prisma/schema/identity.prisma#L264)).
- Chưa gửi email xác nhận đơn: `git grep -n -i -E "order.*(confirm|placed)|đặt hàng thành công" 97afcac -- apps/api/src/modules/notifications` không ra dòng nào.

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| **A. Mua không cần tài khoản đầy đủ: thanh toán, xem và tra cứu đơn, lưu đơn vào tài khoản sau (chọn)** | Bỏ rào lớn nhất ở thanh toán; dùng lại cột đã có | Thêm mã truy cập đơn, trang tra cứu, OTP tra cứu; chặn COD theo SĐT chặn chung người cùng nhà dùng một số | Được: bật lại guard là quay về |
| B. Chỉ rút gọn đăng ký ngay trong thanh toán (tạo tài khoản bằng OTP rồi mua) | Ít mã hơn A | Vẫn bắt tài khoản, vẫn là rào Baymard đo được | Được |
| Không làm gì (bắt tài khoản như Shopee) | Không tốn công | Giữ lý do bỏ đơn phổ biến; lý do của sàn không áp cho shop một thương hiệu (xem So sánh) | |

**Chọn A.** Luật chính:
1. Khách nhập email, họ tên, SĐT và địa chỉ ngay trong trang thanh toán; có ô đồng ý xử lý dữ liệu cá nhân, không tick sẵn, link `/chinh-sach/bao-mat` (Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15, hiệu lực 01/01/2026). Ô nhận khuyến mãi tách riêng, không tick sẵn.
2. Đơn khách có `userId` trống và một mã truy cập ngẫu nhiên; DB chỉ lưu bản băm. Xem đơn, huỷ đơn chờ, quay về từ VNPAY đều bằng mã này; web giữ mã trong `sessionStorage`, không đưa vào URL gửi cổng.
3. Tra cứu đơn: mã đơn + email → OTP qua email → mã truy cập ngắn hạn. Dùng lại chính sách OTP đang có (6 số, 10 phút, 5 lần thử, 60 giây mới gửi lại).
4. Đơn chỉ gắn vào tài khoản khi email đã xác minh (đăng ký + OTP, hoặc Google/Zalo có email đã xác minh).
5. Chống bom COD đếm theo SĐT người nhận **hoặc** theo tài khoản, bên nào chạm ngưỡng trước thì chặn. SĐT đọc từ bản chụp địa chỉ của đơn (`orders.shipping_address_snapshot->phone`) bằng bộ lọc JSON, không thêm cột: bảng `orders` thuộc Duy, thêm cột hay chỉ mục phải đề xuất kèm số đo ([CONTRIBUTING](CONTRIBUTING.md), luật 2). Dạng SĐT đã đồng nhất `0` + 9 số nhờ kiểm ở DTO ([contact-fields.ts:19](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/users/dto/contact-fields.ts#L19)). Chỉ mục biểu thức để sau, khi có số đo (`ND-30` ở PR A1). Ngưỡng giữ nguyên `COD_MAX_*`.
6. Mã voucher chỉ dành cho thành viên; khuyến mãi tự động áp cho mọi người.
7. Đổi trả và đánh giá yêu cầu lưu đơn vào tài khoản trước.
8. Mọi đơn (khách và thành viên) nhận email xác nhận kèm link xem đơn, ghi vào hàng đợi email trong cùng giao dịch tạo đơn ([email-outbox.service.ts:52](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/notifications/email-outbox.service.ts#L52)).

Trade-off chấp nhận: người cùng nhà dùng chung số bị tính chung lượt COD thất bại (cùng lý do `User.phone` không duy nhất); họ vẫn trả trước bằng VNPAY được.

### So sánh nền tảng: học gì, tránh gì, cải tiến gì
Nguồn đọc ngày 20/12/2026.

| Nền tảng | Làm thế nào | Học | Tránh |
|---|---|---|---|
| Shopee | Bắt tài khoản để mua ([blog Shopee](https://shopee.vn/blog/?p=37069)); đăng nhập bằng OTP qua SMS, Zalo, cuộc gọi ([blog](https://shopee.vn/blog/?p=191706)); tắt COD khi có 3 đơn giao thất bại trong 90 ngày ([blog](https://shopee.vn/blog/shopee-khong-cho-thanh-toan-khi-nhan-hang/)); giữ tiền tới khi người mua bấm "Đã nhận được hàng" hoặc ngày thứ 4 sau giao ([MISA eShop](https://www.misaeshop.vn/40941/shopee-tra-tien-cho-nguoi-ban-nhu-the-nao/)) | Chặn COD theo lịch sử giao thất bại; OTP thay mật khẩu | Bắt tài khoản: sàn cần tài khoản vì giữ tiền hộ và xử lý tranh chấp giữa người mua và nhiều người bán; shop một thương hiệu tự bán, tự giao, không có vai trung gian đó |
| Shopify | Mặc định cho mua không tài khoản ([help](https://help.shopify.com/manual/checkout-settings/checkout-form-options)); tài khoản kiểu mới đăng nhập bằng mã 6 số qua email, không mật khẩu ([help](https://help.shopify.com/en/manual/customers/customer-accounts)) | Khách vãng lai là đường mặc định; OTP email cho tra cứu đơn | |
| Baymard | 18% người bỏ đơn vì bị bắt tạo tài khoản (khảo sát 2025, 1.026 người Mỹ, [nguồn](https://baymard.com/blog/cart-abandonment-rate)); 62% site làm khuất lựa chọn mua không tài khoản ([nguồn](https://baymard.com/blog/current-state-of-checkout-ux)); mời tạo tài khoản ở trang cảm ơn ([nguồn](https://baymard.com/research-articles/delayed-account-creation)) | Báo trước ở đầu thanh toán, mời ở trang cảm ơn | Giấu nút khách vãng lai |

**Cải tiến của mình:** Shopee đếm COD thất bại theo tài khoản, mình đếm theo cả SĐT người nhận nên tạo tài khoản mới không lách được; khách vãng lai cũng bị áp cùng luật.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi 20/12: vì sao đề xuất B "chỉ vì chống bom COD", trong khi A vẫn chống bom COD được? | Đổi sang A; lý do thật của B là thời gian, không phải chống bom |
| AI sai | Claude Code (Opus 5.5) viết "cách bắt tài khoản của Shopee hợp với sàn có app" mà không có nguồn | Bảo bắt 20/12; viết lại bằng lý do có nguồn (sàn giữ tiền hộ). Chưa cấp mã `H` |
| AI sai | Bản kế hoạch đầu của Claude Code thêm cột `orders.customer_phone` kèm migration vào bảng của Duy, trái CONTRIBUTING luật 2 | Claude Code tự bắt 20/12 khi làm PR A1; đổi sang lọc JSON trên bản chụp địa chỉ, không migration. Chưa cấp mã `H` |
| Người phản biện | Duy (`cart`, `orders`), Tài (`auth`) | [TBD — hỏi khi mở PR] |

**Kết luận:** khách mua được bằng email và SĐT; luật COD chặt hơn hiện tại vì đếm theo SĐT.
**Bằng chứng:** hiện trạng ở trên (link theo `97afcac`). Mã thi hành: [TBD — PR A1, A2].

### Kết quả mong đợi → thực tế
Mong đợi: bài Playwright "khách thêm giỏ → thanh toán COD → trang đơn → tra cứu" xanh; bài HTTP "mã truy cập đơn A không đọc được đơn B", "hai tài khoản cùng SĐT bị chặn COD chung" xanh; staging đặt được đơn khách sau khi gộp.
Thực tế: [TBD — điền sau khi gộp].

### Điều kiện xem lại
Tỷ lệ đơn COD giao thất bại tăng sau khi mở cho khách; luật dữ liệu cá nhân hay nghị định hướng dẫn đổi yêu cầu đồng ý; shop ra ứng dụng di động.

<a id="adr-237"></a>
## 2026-12-20 · ADR-237 — Gộp giỏ khách vào giỏ tài khoản theo ý định: đang xem thì lấy số lớn hơn, đang thanh toán thì chỉ chọn món của phiên khách

**Loại:** quyết định · **Phạm vi:** `cart` (Duy), web `AuthProvider` và trang thanh toán · **Trạng thái:** đề xuất · **Người quyết:** Bảo, Duy · **Commit:** (điền khi thi hành)

### Hiện trạng
- `mergeCarts` cộng dồn món trùng (`quantity: { increment }`), `isSelected` và `acknowledgedPrice` giữ theo giỏ tài khoản; món chỉ có ở giỏ khách giữ `isSelected` của giỏ khách; không kiểm tồn, chỉ chặn tràn số ([cart.service.ts:551-597](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/cart/cart.service.ts#L551-L597)).
- Web gộp ngay khi có `user.id` và `guestToken`, không biết người dùng đăng nhập từ đâu ([AuthProvider.tsx:283-305](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/web/src/features/account/AuthProvider.tsx#L283-L305)).
- PR #247 (Duy, chưa gộp) thêm "Mua ngay": ghi đè số lượng dòng, bỏ chọn các dòng khác. Khách chưa đăng nhập bấm Mua ngay rồi phải đăng nhập ở thanh toán thì món đó bị cộng vào số cũ của tài khoản và các món cũ đang chọn vẫn được chọn (suy luận từ hai đoạn mã trên).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Cộng dồn (hiện tại) | Không mất món nào | Số lượng phình; Mua ngay rồi đăng nhập ra đơn sai | Được |
| B. Giỏ khách ghi đè dòng trùng | Đúng ý phiên vừa xong | Mất số lượng khách đã để trong tài khoản | Được |
| C. Lấy số lớn hơn | Không phình, không mất | Vẫn sai khi khách đang thanh toán một món | Được |
| **D. Theo ý định (chọn)** | Đúng cả hai tình huống | Web phải gửi thêm `intent` | Được |

**Chọn D:**
- `intent: 'browse'` (đăng nhập từ đầu trang, trang tài khoản): món trùng lấy số lớn hơn, kẹp theo tồn; trả số món đã gộp và món bị giảm vì tồn để web hiện "Đã gộp N món".
- `intent: 'checkout'` (đăng nhập từ trang thanh toán hoặc sau Mua ngay): chỉ chọn các món đang chọn ở phiên khách, đúng số lượng phiên khách; món cũ của tài khoản vẫn trong giỏ nhưng bỏ chọn.
- Không gửi `intent` thì coi là `browse`.

### So sánh nền tảng: học gì, tránh gì, cải tiến gì
| Nền tảng | Làm thế nào | Học | Tránh |
|---|---|---|---|
| commercetools | "two identical Line Items with different keys will be merged, with the higher quantity retained"; có hai chế độ `MergeWithExistingCustomerCart` và `UseAsNewActiveCustomerCart` ([docs](https://docs.commercetools.com/learning-implement-carts-and-shopping-lists/manage-signups-and-signins/cart-merge-strategies)) | Lấy số lớn hơn; tách chế độ theo tình huống | |
| Magento | Cộng dồn khi gộp quote (theo bản tóm tắt [Quote.php](https://raw.githubusercontent.com/magento/magento2/2.4-develop/app/code/Magento/Quote/Model/Quote.php), chưa đọc nguyên văn hàm `merge`) | | Cộng dồn làm phình số lượng |
| WooCommerce | Dòng của phiên khách đè dòng đã lưu, suy từ `array_merge($saved_cart, $cart)` trong [class-wc-cart-session.php](https://raw.githubusercontent.com/woocommerce/woocommerce/trunk/plugins/woocommerce/includes/class-wc-cart-session.php) | | Mất số lượng đã lưu |
| Shopify | Nút thanh toán nhanh bỏ qua giỏ, một biến thể ([help](https://help.shopify.com/en/manual/online-store/themes/dynamic-checkout)) | Ý định "mua ngay" khác "thêm vào giỏ" | Để giai đoạn sau (cần phiên thanh toán không qua giỏ) |

**Cải tiến của mình:** commercetools để người lập trình chọn một chế độ cho cả hệ thống; mình chọn theo chỗ khách bấm đăng nhập, và ở chế độ thanh toán không xoá món cũ, chỉ bỏ chọn.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi 20/12: gộp giỏ cộng dồn hay ghi đè, thiết kế nói lại rõ ràng | Ra D |
| Người phản biện | Duy (chủ `cart`, tác giả #247) | [TBD — hỏi khi mở PR] |

**Kết luận:** gộp giỏ không còn phình số lượng và không làm sai đơn Mua ngay.
**Bằng chứng:** hiện trạng ở trên. Mã thi hành: [TBD — PR A1].

### Kết quả mong đợi → thực tế
Mong đợi: bài kiểm thử "gộp trùng lấy số lớn", "vượt tồn bị kẹp", "intent checkout chỉ chọn món phiên khách" xanh.
Thực tế: [TBD].

### Điều kiện xem lại
Làm "Mua ngay bỏ qua giỏ" (lúc đó `intent: 'checkout'` có thể bỏ); khách phàn nàn mất món đã chọn.

<a id="adr-238"></a>
## 2026-12-20 · ADR-238 — Năm quyền lợi để khách muốn tạo tài khoản: freeship thấp hơn, lời mời ở trang cảm ơn, liệt kê quyền lợi, lưu số đo, mã chào mừng

**Loại:** quyết định · **Phạm vi:** `settings`, `auth` (Tài), `shipping`, `promotions` (Duy), `sizing`, `checkout` (Bảo), web · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
- Một ngưỡng freeship cho mọi người ([shipping.service.ts:642-645](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/shipping/shipping.service.ts#L642-L645)); staging 20/12: `GET /api/settings/public` trả `freeShipThreshold: 500000.00`.
- Không có câu nào về quyền lợi thành viên ở trang đăng ký, đăng nhập, tài khoản; không có lời mời sau khi mua (đọc `apps/web/src/features/account`, 20/12).
- Voucher có `perUserLimit` ([catalog.prisma:433](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/prisma/schema/catalog.prisma#L433)), không có điều kiện "đơn đầu" hay giới hạn theo SĐT.
- Gợi ý cỡ dùng được khi chưa đăng nhập (`OptionalSizingAuth`, [sizing.controller.ts:84](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/sizing/sizing.controller.ts#L84)); hồ sơ số đo `users/me/body-profile` cần đăng nhập ([sizing.controller.ts:41-43](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/sizing/sizing.controller.ts#L41-L43)).

### Quyết định
1. **Freeship thành viên:** thêm `memberFreeShipThreshold` vào cài đặt shop và trang cài đặt admin; khách giữ 500.000đ, thành viên 350.000đ (giả định theo tỉ lệ 50/75 của Nike, admin đổi được). Giỏ của khách hiện "Đăng nhập để được freeship từ …".
2. **Trang cảm ơn "Lưu đơn vào tài khoản":** tiêu đề tính theo chính đơn vừa đặt, chỉ hiện câu đúng với đơn đó: có phí giao và tổng đơn ≥ ngưỡng thành viên → "Là thành viên, đơn này đã được miễn 30.000đ phí giao"; còn lại → "Tạo tài khoản, nhận ngay mã 50.000đ cho đơn sau". Ba dòng quyền lợi lấy số từ cài đặt, trượt vào lần lượt **một lần** (tổng dưới 1 giây, không lặp, tắt khi `prefers-reduced-motion`). Form: email điền sẵn, một ô mật khẩu, hoặc Google/Zalo; dòng "Để sau" rõ ràng. Không dùng chữ xoay vòng.
3. **Liệt kê quyền lợi** ở trang đăng ký, đăng nhập, đầu trang thanh toán của khách và trang cảm ơn, số lấy từ cài đặt.
4. **Lưu số đo:** ở gợi ý cỡ, khách chưa đăng nhập thấy "Lưu số đo vào tài khoản để lần sau gợi ý ngay"; đăng nhập xong thì lưu số đo đang nhập.
5. **Mã chào mừng:** giảm 50.000đ cho đơn từ 300.000đ (giả định, mốc Shopee, admin đổi được), dùng cho đơn đầu tiên đặt bằng tài khoản; mỗi SĐT nhận hàng và mỗi tài khoản chỉ dùng một lần. Gửi trong email chào mừng sau khi xác minh email.

### So sánh nền tảng: học gì, tránh gì, cải tiến gì
Nguồn đọc ngày 20/12/2026.

| Nền tảng | Làm thế nào | Học | Tránh |
|---|---|---|---|
| Nike | Thành viên miễn phí giao từ $50, khách từ $75 ([help](https://www.nike.com/us/help/a/free-shipping), [quyền lợi](https://www.nike.com/help/a/member-benefits)) | Ngưỡng freeship riêng cho thành viên | |
| H&M | Tham gia miễn phí, tích điểm theo chi tiêu ([trang thành viên](https://www2.hm.com/en_au/member/info.html)) | | Tích điểm và hạng: để giai đoạn sau |
| Uniqlo Việt Nam | Giá ưu đãi chỉ cho thành viên ứng dụng ([trang](https://www.uniqlo.com/vn/vi/special-feature/app)) | Quyền lợi giá chỉ cho thành viên | |
| Shopee | Ưu đãi người mới: giảm cho đơn đầu và freeship ([blog](https://shopee.vn/blog/uu-dai-khach-hang-moi-shopee/)) | Mã chào mừng có điều kiện | |
| Baymard | Nêu 3–5 lợi ích cạnh lời mời tạo tài khoản ở trang cảm ơn; chỉ một ô mật khẩu khi email là tên đăng nhập ([1](https://baymard.com/research-articles/delayed-account-creation), [2](https://baymard.com/research-articles/order-confirmation-page)) | Bố cục trang cảm ơn | Chỉ để một ô mật khẩu với câu chung chung |
| NN/g, W3C | Nội dung tự xoay làm người dùng bỏ lỡ và bị tưởng là quảng cáo ([NN/g 2013](https://www.nngroup.com/articles/auto-forwarding/)); chuyển động tự chạy quá 5 giây cạnh nội dung khác phải có nút dừng ([WCAG 2.2 SC 2.2.2](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide)) | | Chữ xoay vòng ở trang cảm ơn |
| Coresight | 53% thương hiệu nêu cỡ, độ vừa là lý do trả hàng chính; tỷ lệ trả hàng online ngành may mặc trung bình 24,4% ([2023](https://coresight.com/research/the-true-cost-of-apparel-returns/)) | Số đo là quyền lợi có giá trị thật | |

**Cải tiến của mình:** tiêu đề trang cảm ơn là số tiền thật của chính đơn vừa đặt, không phải câu chung; lời mời lưu số đo gắn đúng chỗ khách đang cần gợi ý cỡ.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo hỏi 20/12: logic tăng tỷ lệ khách đăng ký là gì, hệ thống đã có gì đủ hấp dẫn chưa? | Chưa có; ra năm quyền lợi |
| Câu hỏi phản biện | Bảo 20/12: trang cảm ơn cần chữ ngắn bắt mắt, có thể chạy vào | Giữ hiệu ứng chạy vào một lần, bỏ xoay vòng (NN/g, WCAG) |
| AI sai | Bản kế hoạch đầu của Claude Code đặt điều kiện mã chào mừng "SĐT chưa có đơn": khách vừa đặt rồi tạo tài khoản ở trang cảm ơn sẽ mất mã vừa được hứa | Claude Code tự bắt 20/12; đổi thành "mỗi SĐT dùng một lần". Chưa cấp mã `H` |
| Người phản biện | Duy (`promotions`, `shipping`), Tài (`settings`, `auth`) | [TBD — hỏi khi mở PR] |

**Kết luận:** có năm lý do cụ thể để tạo tài khoản, con số do admin chỉnh.
**Bằng chứng:** hiện trạng ở trên. Mã thi hành: [TBD — PR A3].

### Kết quả mong đợi → thực tế
Mong đợi: bài kiểm thử ngưỡng freeship theo thành viên, tiêu đề trang cảm ơn theo đơn, mã chào mừng bị từ chối lần hai cùng SĐT xanh. Đo tỷ lệ khách lưu đơn vào tài khoản trên staging khi có dữ liệu.
Thực tế: [TBD].

### Điều kiện xem lại
Mã chào mừng bị lạm dụng dù đã chặn theo SĐT; làm tích điểm và hạng thành viên; số liệu cho thấy khách không bấm lời mời.

<a id="adr-239"></a>
## 2026-12-20 · ADR-239 — Kiểm địa chỉ với GHN ngay lúc nhập bằng Preview Order; câu lỗi dễ hiểu cho khách và admin

**Loại:** quyết định · **Phạm vi:** `shipping` (Duy), `users` (Tài), `checkout` admin đơn (Bảo), web form địa chỉ, thanh toán, chi tiết đơn admin · **Trạng thái:** đề xuất · **Người quyết:** Bảo · **Commit:** (điền khi thi hành)

### Hiện trạng
Bảo báo 20/12: nhập sai địa chỉ thì tới lúc admin tạo vận đơn mới thấy GHN báo lỗi, câu lỗi khó hiểu. Lần trong mã:
- Danh sách xã của form chỉ lọc "đang hoạt động", không lọc "đã có mã GHN" ([administrative-areas.service.ts:19-23](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/users/administrative-areas.service.ts#L19-L23)).
- Báo giá nuốt lỗi: xã chưa ánh xạ hay GHN trả lỗi thì lặng lẽ dùng bảng giá ([shipping.service.ts:567-608](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/shipping/shipping.service.ts#L567-L608)); khách vẫn đặt được.
- Lỗi chỉ lộ khi tạo vận đơn: `GHN Sandbox từ chối hoặc gặp lỗi: <nguyên văn GHN>` ([ghn.carrier.ts:625](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/shipping/ghn.carrier.ts#L625)), hoặc bảo admin chạy `npm run ghn:sync-areas -w apps/api` ([ghn.carrier.ts:92](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/shipping/ghn.carrier.ts#L92)).
- Kiểm tại chỗ lỏng: SĐT chỉ cần `^0\d{9}$` ([contact-fields.ts:19](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/users/dto/contact-fields.ts#L19)), nên `0000000000` qua; địa chỉ cụ thể 1–255 ký tự ([:36](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/users/dto/contact-fields.ts#L36)).
- `admin/orders` không có thao tác sửa địa chỉ giao (danh sách route ở [checkout.controller.ts:219-317](https://github.com/F-R-E-Y-A/fashion-shop/blob/97afcac/apps/api/src/modules/checkout/checkout.controller.ts#L219-L317)).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ đổi câu lỗi ở admin | Ít mã | Khách vẫn đặt được đơn không giao được | Được |
| **B. Kiểm bằng GHN Preview Order khi lưu địa chỉ và ở bước xem trước thanh toán, cộng câu lỗi mới; admin sửa địa chỉ để đợt sau (chọn)** | Bắt lỗi trước khi nhận đơn; đúng luật kiểm của chính GHN | Một lời gọi GHN khi lưu địa chỉ; phụ thuộc GHN trả lời | Được |
| C. Tự kiểm địa chỉ bằng dịch vụ địa chỉ bên thứ ba | Kiểm sâu số nhà | Thêm nhà cung cấp, khoá API, chi phí; vẫn không biết GHN có nhận không | Được |

**Chọn B:**
1. Danh sách xã chỉ trả xã đã có mã GHN khi GHN đang bật.
2. Gọi `POST /v2/shipping-order/preview` khi lưu địa chỉ (gói mẫu 200 g) và ở bước xem trước thanh toán, tạo đơn (giỏ thật). Preview chạy **song song** với API tính phí và chỉ dùng để kiểm; phí vẫn lấy từ `/fee` như Issue #194. Không thay `/fee` vì: Preview cần tên, số, địa chỉ người nhận nên không dùng được cache phí theo xã và khối lượng; Preview hỏng vì lý do không dính tới phí (ví dụ số điện thoại) sẽ kéo phí về bảng giá; và đường tính phí là phần của Duy đã gộp. Giá phải trả: thêm một lời gọi GHN mỗi lần xem trước, nhớ 5 phút theo băm người nhận.
3. GHN trả lỗi rõ thì chặn và chỉ ra ô cần sửa: `PHONE_INVALID` là ô số; `ROUTE_NOT_FOUND_SERVICE`, `SERVICE_NOT_FOUND_CONFIG_FEE` hay xã chưa có mã là ô xã; câu GHN nêu rõ `to_address` là ô địa chỉ. Lỗi phía người gửi, sai cấu hình shop, 5xx hay hết giờ thì không chặn khách, phí theo đường cũ. Tạo vận đơn bị GHN từ chối rõ trả 422 (GHN chưa tạo đơn), không còn 503 "có thể đã thực hiện".
4. Siết kiểm tại chỗ: SĐT của địa chỉ là số di động 10 số, đầu `03`, `05`, `07`, `08`, `09`, theo đợt chuyển mã mạng 2018 ([Quyết định 798/QĐ-BTTTT](https://thuvienphapluat.vn/van-ban/Cong-nghe-thong-tin/Quyet-dinh-798-QD-BTTTT-2018-Ke-hoach-chuyen-doi-ma-mang-383305.aspx), thực hiện quy hoạch kho số ở Thông tư 22/2014/TT-BTTTT); số cố định `02x` có 11 số nên không lọt. SĐT hồ sơ giữ luật cũ. Địa chỉ cụ thể tối thiểu 5 ký tự, có chữ cái (giả định, chưa có số đo).
5. Một bảng chuyển lỗi GHN sang câu tiếng Việt, hai giọng. Khách: "Đơn vị vận chuyển không nhận số điện thoại này. Nhập số di động 10 số của người nhận." Admin: "GHN từ chối số điện thoại người nhận. Liên hệ khách lấy số di động đúng rồi tạo lại vận đơn." Nguyên văn GHN và lệnh đồng bộ chỉ nằm ở trường `detail` của lỗi, trang admin gập trong khối "Chi tiết kỹ thuật".
6. **Để sau** ([ND-31](TECH_DEBT.md)): admin sửa địa chỉ giao khi đơn chưa có vận đơn (kiểm lại bằng Preview, phí khách giữ nguyên, ghi lịch sử đơn) và cờ "địa chỉ chưa được GHN kiểm" trên đơn khi GHN không trả lời lúc đặt. Cả hai cần đổi bảng và luồng của module orders, quá phạm vi đợt này; khách vẫn tự sửa được ngay ở trang thanh toán.

### So sánh nền tảng: học gì, tránh gì, cải tiến gì
Nguồn đọc ngày 20/12/2026.

| Nền tảng | Làm thế nào | Học | Tránh |
|---|---|---|---|
| GHN | Preview Order nhận cùng thân, cùng luật kiểm như Create Order, trả phí và ngày giao, không tạo đơn ([docs](https://developer.ghn.vn/en/docs/order/preview)); mã lỗi `PHONE_INVALID`, `ROUTE_NOT_FOUND_SERVICE` ([docs](https://developer.ghn.vn/en/docs/order/create)) | Kiểm bằng đúng luật của hãng giao | |
| Shopify | Tuỳ chọn "Validate shipping address" ở trang thanh toán ([help](https://help.shopify.com/en/manual/checkout-settings/address-collection-preferences)); admin sửa địa chỉ giao khi đơn chưa giao ([help](https://help.shopify.com/en/manual/fulfillment/managing-orders/editing-orders/customer-details)) | Kiểm trước khi đặt; sửa khi chưa giao | |
| Shopee | Người mua đổi địa chỉ một lần mỗi đơn, trước khi đơn vị vận chuyển lấy hàng, cùng tỉnh ([blog Shopee](https://shopee.vn/blog/cach-doi-dia-chi-tren-shopee/), [blog GHN](https://ghn.vn/blogs/tip-ban-hang/cach-doi-dia-chi-tren-shopee); chưa thấy trang chính sách chính thức) | Giới hạn thời điểm sửa | Khách tự sửa: để giai đoạn sau |
| Mình hiện tại | Báo lỗi sau khi đã nhận đơn; câu lỗi lộ "Sandbox" và lệnh `npm` | | Cả hai |

**Cải tiến của mình:** kiểm bằng đúng luật của GHN ngay ở form địa chỉ và ở trang thanh toán, khách sửa tại chỗ mà không rời trang; GHN không trả lời thì không chặn khách. Khác Shopify ở chỗ không thêm nhà cung cấp kiểm địa chỉ riêng.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Bảo 20/12: địa chỉ chưa được kiểm với GHN lúc nhập, câu báo lỗi kỹ thuật | Ra B |
| Người phản biện | Duy (`shipping`), Tài (`users`) | [TBD — hỏi khi mở PR] |

**Kết luận:** địa chỉ GHN không nhận bị chặn từ lúc nhập; admin thấy câu biết phải làm gì.
**Bằng chứng:** hiện trạng ở trên. Mã thi hành: [PR #252 (A-DC)](https://github.com/F-R-E-Y-A/fashion-shop/pull/252).

### Kết quả mong đợi → thực tế
Mong đợi: bài kiểm thử với GHN giả trả `PHONE_INVALID`, `ROUTE_NOT_FOUND_SERVICE`, mất mạng; xã chưa có mã không hiện trong danh sách; câu lỗi không còn "Sandbox", "npm". Trên staging: nhập SĐT `0000000000` bị chặn ở form.
Thực tế: [TBD].

### Điều kiện xem lại
GHN đổi hay bỏ Preview Order; đổi hãng vận chuyển; số lời gọi GHN chạm hạn mức.

<a id="adr-247"></a>
## 2026-12-24 · ADR-247 — Chuẩn hóa đồng nhất giao diện, token, bố cục và ngôn ngữ 33 trang quản trị (không đổi cửa hàng V2.1)

**Loại:** quyết định · **Phạm vi:** toàn bộ khu quản trị `apps/web/src/app/Admin*`, `apps/web/src/ui/AdminKit.module.css`, `apps/web/src/features/**` (33 trang quản trị); không chạm cửa hàng V2.1 và API · **Trạng thái:** đề xuất · **Người quyết:** Tài · **Commit:** (điền khi gộp PR #264, #265 và PR 3 của #263)

### Hiện trạng
Rà soát tĩnh toàn bộ `apps/web/src` tại nền `develop` (`960880f4`, Issue #263) ghi nhận năm nhóm lỗi gây thiếu nhất quán ở khu quản trị:
- **Thanh bên & khung quản trị** ([AdminNavigation.tsx:203-233](https://github.com/F-R-E-Y-A/fashion-shop/blob/960880f4/apps/web/src/app/AdminNavigation.tsx#L203-L233), [AdminLayout.module.css:200-237](https://github.com/F-R-E-Y-A/fashion-shop/blob/960880f4/apps/web/src/app/AdminLayout.module.css#L200-L237)): chấm tròn cam `navGroupDot` gây hiểu nhầm thành thông báo chưa đọc; số đếm mục tĩnh `navGroupCount` mờ (tương phản ~2.44:1 trên nền Espresso `#1e140c`, không đạt WCAG AA); lặp nhãn `Tổng quan`; 4 mục trùng biểu tượng `orders`/`products`; thiếu nút đăng xuất nhanh và breadcrumb cho một số trang con (`/admin/size-charts/*`, `/admin/notifications`).
- **Rò rỉ phông chữ cửa hàng & trộn 4 phông** ([styles.css:76-82](https://github.com/F-R-E-Y-A/fashion-shop/blob/960880f4/apps/web/src/styles.css#L76-L82)): quy tắc `@layer base` áp `Big Shoulders Display` in hoa lên mọi `h1, h2` tràn sang các trang quản trị không đặt lại `font-family` (`AdminSecurityPage`, `AdminAuditLogsPage`, `AdminSettingsPage`, `AdminPromotionsPage`), trong khi `AdminKit` dùng `Playfair Display` cho `h1` và `Be Vietnam Pro` cho nội dung.
- **Phân mảnh token & biến CSS chết**: kiểm tra tự động phát hiện 29 biến CSS không tồn tại được tham chiếu rải rác (`--color-*`, `--space-*`, `--surface-1/2`, `--font-sans`, `--border`), pha màu xanh/xám Tailwind rời rạc (`#0f172a`, `#2563eb`, `#64748b`), 3 chuẩn bo góc (`2px`, `8px`, `12px`) và 4 điểm gãy (`640px`, `720px`, `768px`, `900px`).
- **Trải nghiệm nội dung & tiếp cận**: `AdminSettingsPage` 4 khối dài thiếu thanh điều hướng nhanh và thanh lưu dính khi có thay đổi; `AdminOrdersPage` và `AdminInventoryPage` còn 2 khối `<details>` hướng dẫn thừa; `CsvImportDialog` thiếu phím `Escape`, bấm nền ngoài, khóa cuộn, trả focus và hiển thị badge lỗi màu xám `muted` thay vì `danger`.
- **Ngôn ngữ hiển thị bị "AI hoá"**: lộ thuật ngữ kỹ thuật, tên enum và văn phong dịch cứng trên nhiều màn hình (*"mà không cần sửa mã nguồn"*, *"máy chủ không xoá hẳn dữ liệu"*, `JsonB`, `Read-only`, `Cờ hoạt động`, `Dry-run`, `Snapshot`, `2FA TOTP`, `CMS trang chủ`, `Mã code`, `Ngưng`/`Ngừng` lẫn lộn, placeholder `"NCC Yody"`).

### Phương án
| Phương án | Được gì | Mất gì | Đảo ngược được không |
|---|---|---|---|
| A. Chỉ vá thanh bên và lỗi rò phông `h1/h2` | Nhỏ gọn, gộp nhanh trong 1 PR | Giữ nguyên 29 biến CSS chết, giao diện 33 trang vẫn lệch màu/bo góc và văn phong AI hoá | Được |
| **B. Chuẩn hóa toàn bộ khu quản trị tách làm 3 PR xếp chồng (chọn)** | Dứt điểm lỗi thanh bên, 1 phông `Be Vietnam Pro` + mono, dọn sạch 29 biến chết, tối ưu ergonomics/a11y và chuẩn hóa ngôn ngữ 33 trang; dễ review theo tầng | Khối lượng sửa rộng (~60 tệp), cần đồng bộ unit test và E2E | Được |
| C. Thay khung quản trị bằng thư viện UI bên thứ ba | Có sẵn bảng/modal chuẩn | Trái nguyên tắc tối giản dependency, lệch nhận diện F.R.E.Y.A., tốn công viết lại toàn bộ 33 trang | Khó |

**Chọn B** vì giải quyết triệt để đồng bộ UX/UI và ngôn ngữ cho cả 33 trang mà không thêm thư viện, không chạm cửa hàng V2.1 hay API, và tách thành 3 PR độc lập theo tầng (PR 1 khung & phông `#264`, PR 2 token & bảng `#265`, PR 3 nội dung, ngôn ngữ & tiếp cận) để nhóm dễ review. Trade-off chấp nhận: cần cập nhật lại các selector/chuỗi tiếng Việt trong bộ kiểm thử đơn vị và E2E tương ứng với từ điển mới.

### Phản biện
| Bên | Nội dung | Kết cục |
|---|---|---|
| Câu hỏi phản biện | Tài báo 24/12: thanh bên tự dưng có chấm cam và số đếm gây rối, phông chữ không đồng nhất, văn phong trên các màn hình bị "AI hoá" và có mục thừa nên xóa | Ra phương án B, duyệt bản mẫu giao diện và kế hoạch 11 bước |
| AI gợi ý | Bản nháp đầu dự định đổi toàn bộ bảng mobile của Promotions/Vouchers/Overview sang `td[data-label]` thay cho `.cardList` | Sửa: giữ `.cardList` / `.mobileCardList` đã đồng bộ token F.R.E.Y.A. ở `720px` để không vỡ bài kiểm thử E2E sẵn có |
| Người phản biện | Bảo (`ui`/`design.md`), Duy (`orders`/`promotions`) | [TBD — hỏi khi review 3 PR của #263] |

**Kết luận:** khu quản trị dùng thống nhất 1 phông `Be Vietnam Pro` + mono trên bảng màu ấm F.R.E.Y.A., thanh bên sạch không dấu chấm/số đếm, `CsvImportDialog` đủ tiếp cận và 33 trang sạch văn phong kỹ thuật/AI.
**Bằng chứng:** Issue [#263](https://github.com/F-R-E-Y-A/fashion-shop/issues/263), PR [#264](https://github.com/F-R-E-Y-A/fashion-shop/pull/264), PR [#265](https://github.com/F-R-E-Y-A/fashion-shop/pull/265) · `npm run docs:lint`, `npm run check`, `npm run build` (chạy trên PR 3).

### Kết quả mong đợi → thực tế
Mong đợi: `0` biến CSS chưa khai báo trong khu quản trị, `0` chuỗi AI hoá/enum kỹ thuật ở UI admin, `docs:lint`, `check` và `build` xanh 100%, giữ nguyên hành vi cửa hàng V2.1.
Thực tế: [TBD — điền sau khi gộp 3 PR và kiểm thử trên staging].

### Điều kiện xem lại
Khi dự án bổ sung chế độ tối (dark mode) cho khu quản trị hoặc tái cấu trúc bộ nhận diện vượt khỏi hệ F.R.E.Y.A. Espresso/Ivory/Copper.
