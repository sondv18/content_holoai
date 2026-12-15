# 02 · Đặc tả chức năng và kỹ thuật

## 1. Kiến trúc tổng quan

```
Trình duyệt (React)  ──HTTP/JSON + SSE──►  Server Fastify (Node.js)  ──►  SQLite (1 file)
                                                 │
                                                 ├──► OpenAI API
                                                 ├──► Google Gemini API
                                                 └──► (mở rộng) Claude, Ollama, OpenAI-compatible
```

- **Chỉ server gọi AI.** Trình duyệt không bao giờ giữ key. Server ghép prompt, gọi AI, rồi truyền chữ về từng đoạn (streaming SSE).
- **Chế độ `local`:** server nghe ở `127.0.0.1`, được bật bằng chương trình khởi động trên Windows (biểu tượng khay hệ thống, giống POS).
- **Chế độ `server`:** chạy trong Docker, Caddy đứng trước làm HTTPS và gắn tên miền.

### Công nghệ (dùng lại bộ khung của POS HoloAI)

| Phần | Công nghệ | Ghi chú |
|---|---|---|
| Ngôn ngữ | TypeScript | Một ngôn ngữ cho cả server và giao diện |
| Kho mã | pnpm workspace | `apps/server`, `apps/web`, `packages/shared` |
| Server | Node.js 26 + Fastify 5 | `@fastify/cookie`, `@fastify/static`, `@fastify/rate-limit` |
| Cơ sở dữ liệu | `node:sqlite` (chế độ WAL) + FTS5 | Tìm kiếm toàn văn, kể cả gõ không dấu |
| Kiểm tra dữ liệu | Zod 4 | Schema dùng chung server và web |
| Giao diện | React 19 + Vite + Tailwind CSS 4 | React Router, TanStack Query, Zustand, lucide-react |
| Trình soạn thảo | TipTap (dựa trên ProseMirror, giấy phép MIT) | Định dạng, bảng, ảnh, bình luận, đếm chữ |
| Xuất Word | thư viện `docx` (MIT) | Tự sinh file .docx có tiêu đề, danh sách, bảng |
| Xuất/nhập Excel | ExcelJS | Danh sách từ khóa, báo cáo |
| Trích nội dung URL | `@mozilla/readability` + `linkedom` | Phân tích bài đối thủ |
| AI | Gọi thẳng REST API bằng `fetch` | Không phụ thuộc SDK, dễ thêm nhà cung cấp |
| Windows | Chương trình khởi động C# .NET 4.8 + bộ cài NSIS | Giống POS |
| VPS | Docker + Docker Compose + Caddy | Ảnh Docker trên GHCR |
| Kiểm thử | Vitest, Playwright | CI bằng GitHub Actions |

**Vì sao vẫn là SQLite:** một agency vài chục người viết đồng thời vẫn dư sức với SQLite ở chế độ WAL. Đổi lại là cài đặt và sao lưu cực kỳ đơn giản: sao lưu chỉ là chép một file. Tầng truy cập dữ liệu viết tách riêng để sau này đổi sang PostgreSQL nếu cần.

## 2. Mô hình dữ liệu

Phân cấp: **Hệ thống → Công ty (khách hàng) → Dự án → Bài viết.**
Một công ty có nhiều dự án. Dự án **kế thừa** Brand Kit của công ty và được ghi đè từng phần. Ví dụ: công ty là "Ngân hàng A", dự án là "Thẻ tín dụng cho sinh viên" với giọng trẻ hơn.

| Bảng | Trường chính |
|---|---|
| `users` | id, email, tên, mật khẩu băm (scrypt), vai trò hệ thống (`owner`/`admin`/`member`), trạng thái, ngôn ngữ |
| `companies` | id, tên, lĩnh vực, website, logo, ghi chú, lưu trữ (archived) |
| `projects` | id, company_id, tên, mô tả, mục tiêu, kênh, hạn, trạng thái |
| `memberships` | user_id, phạm vi (`company`/`project`), scope_id, vai trò (`manager`/`editor`/`writer`/`viewer`) |
| `brand_kits` | id, phạm vi (company hoặc project), giọng văn, chân dung khách hàng, USP, CTA, câu miễn trừ, quy tắc định dạng theo kênh (JSON) |
| `rules` | id, brand_kit_id, loại (xem mục 7), nội dung, mức độ (`error`/`warning`/`info`), bật/tắt |
| `glossary` | id, brand_kit_id, thuật ngữ đúng, các cách viết sai, ghi chú |
| `samples` | id, brand_kit_id, tiêu đề, loại nội dung, nội dung, nhận xét "vì sao đây là bài mẫu tốt", dùng làm ví dụ cho AI (bật/tắt) |
| `content_types` | id, tên (blog SEO, Facebook…), mẫu dàn ý, độ dài mặc định, quy tắc định dạng |
| `prompt_templates` | id, bước (outline/write/rewrite/review…), content_type_id, nội dung có biến `{{...}}`, phiên bản |
| `keywords` | id, project_id, từ khóa, lượng tìm kiếm, độ khó, ý định tìm kiếm, cụm (cluster), nguồn, trạng thái (chưa dùng/đã gán) |
| `articles` | id, project_id, tiêu đề, slug, content_type_id, bước hiện tại, trạng thái, người viết, người duyệt, hạn, từ khóa chính, từ khóa phụ, meta title, meta description, số chữ |
| `article_briefs` | article_id, mục tiêu, đối tượng, góc tiếp cận, ý chính bắt buộc, độ dài, ghi chú |
| `article_research` | article_id, URL đối thủ, nội dung trích, dàn ý đối thủ, ghi chú phân tích (JSON) |
| `article_versions` | id, article_id, nội dung (TipTap JSON + HTML), người lưu, nhãn ("Bản AI", "Bản gửi duyệt"…), thời điểm |
| `comments` | id, article_id, vị trí trong bài (anchor), nội dung, người viết, đã xử lý |
| `ai_providers` | id, loại (`openai`/`gemini`/`anthropic`/`openai_compatible`), tên hiển thị, key (mã hóa), base URL, model mặc định, phạm vi (hệ thống/công ty), bật/tắt |
| `ai_usage` | id, user_id, project_id, article_id, provider, model, bước, token vào, token ra, chi phí ước tính, thời điểm |
| `audit_log` | id, user_id, hành động, đối tượng, dữ liệu trước/sau tóm tắt, IP, thời điểm |
| `settings` | khóa/giá trị cấu hình hệ thống |

Mọi cột thời gian lưu UTC. Giao diện hiển thị theo múi giờ của trình duyệt.

## 3. Phân quyền

**Vai trò hệ thống:**
- `owner`: toàn quyền, gồm sao lưu/khôi phục, quản lý key AI và người dùng. Chỉ có một người.
- `admin`: như owner nhưng không xóa được owner.
- `member`: chỉ thấy những công ty/dự án được gán.

**Vai trò theo công ty hoặc dự án.** Gán ở cấp công ty thì có hiệu lực cho mọi dự án của công ty đó.

| Quyền | manager | editor | writer | viewer |
|---|:-:|:-:|:-:|:-:|
| Xem dự án, Brand Kit, bài viết | ✔ | ✔ | ✔ | ✔ |
| Sửa Brand Kit, quy tắc, bài mẫu | ✔ | ✔ | – | – |
| Tạo bài, giao bài, đặt hạn | ✔ | ✔ | – | – |
| Viết/sửa bài được giao cho mình | ✔ | ✔ | ✔ | – |
| Dùng AI | ✔ | ✔ | ✔ | – |
| Duyệt / trả bài | ✔ | ✔ | – | – |
| Bình luận | ✔ | ✔ | ✔ | ✔ |
| Xuất file, sao chép | ✔ | ✔ | ✔ | ✔ |
| Quản lý thành viên dự án | ✔ | – | – | – |
| Xem chi phí AI của dự án | ✔ | – | – | – |

- Mọi API kiểm tra quyền ở server theo `memberships`. Giao diện ẩn nút chỉ để tiện dùng, không thay cho kiểm tra quyền.
- Vai trò `viewer` sau này dùng cho **khách hàng duyệt bài**.
- Chế độ local: người dùng đầu tiên là `owner`, nên một người dùng vẫn đủ mọi tính năng.

## 4. Brand Kit (bộ nhận diện nội dung)

Mỗi công ty có một Brand Kit, mỗi dự án có thể có Brand Kit riêng. Nội dung của dự án **ghi đè** công ty theo từng mục: mục nào dự án để trống thì dùng của công ty.

| Mục | Nội dung |
|---|---|
| Giọng văn | Mô tả tự do + thang chọn nhanh: trang trọng ↔ thân mật, chuyên môn ↔ phổ thông, nghiêm túc ↔ hài hước; xưng hô ("chúng tôi – quý khách", "mình – bạn"…) |
| Chân dung khách hàng | Độ tuổi, nghề, nỗi đau, mong muốn, rào cản mua |
| Thông điệp | USP, giá trị cốt lõi, khẩu hiệu, CTA được phép dùng |
| Bài mẫu | Nhiều bài, gắn loại nội dung. Đánh dấu bài nào được đưa cho AI làm ví dụ |
| Quy tắc | Danh sách có cấu trúc, xem mục 7 |
| Thuật ngữ | Cách viết đúng của tên thương hiệu, sản phẩm, thuật ngữ ngành |
| Câu miễn trừ / pháp lý | Câu bắt buộc theo loại nội dung (ví dụ: tài chính, y tế, mỹ phẩm) |
| Định dạng theo kênh | Ví dụ Facebook: dưới 300 chữ, tối đa 3 emoji, có hashtag; blog: H2 mỗi 300 chữ |

**Tự sinh Brand Kit bằng AI:** dán 3–5 bài cũ của khách hoặc URL website → AI đề xuất giọng văn, xưng hô, thuật ngữ và quy tắc → người dùng sửa rồi lưu.

## 5. Quy trình làm một bài

Mỗi bài đi qua các bước sau. Bước nào cũng **bỏ qua được**, ví dụ bài Facebook ngắn không cần từ khóa hay phân tích đối thủ. Bước hiện tại hiển thị dạng thanh tiến trình trên đầu màn hình bài viết.

| # | Bước | Người dùng làm | AI hỗ trợ | Kết quả |
|---|---|---|---|---|
| 1 | **Định hướng (Brief)** | Chọn loại nội dung, mục tiêu, đối tượng, độ dài, ý bắt buộc | Gợi ý góc tiếp cận, 5–10 tiêu đề | `article_briefs` |
| 2 | **Từ khóa** | Chọn từ khóa chính/phụ từ kho từ khóa dự án hoặc gõ mới | Gợi ý từ khóa liên quan, câu hỏi người dùng hay tìm, phân loại ý định tìm kiếm | Từ khóa gắn vào bài |
| 3 | **Phân tích** | Dán URL bài đối thủ (tối đa 5) | Trích dàn ý, tóm tắt, tìm ý còn thiếu (content gap), đề xuất điểm khác biệt | `article_research` |
| 4 | **Dàn ý** | Sửa, kéo thả thứ tự các mục | Sinh dàn ý H2/H3 theo brief, từ khóa, phân tích và mẫu dàn ý của loại nội dung | Dàn ý đã chốt |
| 5 | **Viết** | Soạn trong trình soạn thảo | Viết cả bài hoặc **từng mục**; viết lại, kéo dài, rút gọn, đổi giọng đoạn đang chọn; sinh meta title/description, sapo, CTA | Bản nháp + phiên bản "Bản AI" |
| 6 | **Kiểm tra** | Xem danh sách lỗi, bấm để nhảy tới chỗ lỗi | Chấm điểm theo quy tắc, chỉ ra câu lệch giọng, đề xuất sửa | Báo cáo kiểm tra |
| 7 | **Duyệt** | Gửi duyệt → biên tập bình luận → trả sửa hoặc duyệt | Tóm tắt các góp ý | Trạng thái `approved` |
| 8 | **Xuất / bàn giao** | Xuất file, sao chép, đánh dấu đã giao | – | File, trạng thái `delivered` |

**Trạng thái bài:** `idea` → `drafting` → `in_review` → `changes_requested` → `approved` → `delivered` (và `archived`). Mỗi lần đổi trạng thái đều ghi vào `audit_log`.

**Kho từ khóa của dự án:** nhập CSV/Excel từ Ahrefs, SEMrush, Google Keyword Planner (tự nhận cột). AI gom cụm từ khóa. Đánh dấu từ khóa đã có bài để **tránh hai bài tranh cùng từ khóa**.

**Viết hàng loạt (giai đoạn sau):** chọn nhiều từ khóa → tạo nhiều bài cùng lúc ở bước dàn ý → người viết hoàn thiện từng bài.

## 6. Trình soạn thảo

- TipTap với: H1–H4, in đậm/nghiêng/gạch chân, danh sách, trích dẫn, bảng, liên kết, ảnh (tải lên hoặc URL), đường kẻ.
- **Thanh AI nổi khi chọn đoạn:** viết lại, ngắn hơn, dài hơn, đổi giọng, sửa chính tả, thêm từ khóa, dịch.
- Đếm chữ, ký tự, thời gian đọc; hiện mật độ từ khóa ngay bên cạnh.
- Tự lưu mỗi vài giây, có lịch sử phiên bản: xem khác biệt giữa hai bản và khôi phục bản cũ.
- Bình luận gắn vào đoạn văn (giai đoạn 2).
- **Khóa bài khi có người khác đang sửa:** hiển thị "Đang được Lan sửa". Bản 1.0 chưa làm soạn đồng thời kiểu Google Docs.

## 7. Kiểm tra bài (rule engine)

Quy tắc có hai nhóm:

**Quy tắc máy kiểm tra được (nhanh, không tốn AI):**

| Loại | Ví dụ |
|---|---|
| `banned_word` | Không dùng "tốt nhất", "số 1", "cam kết 100%" |
| `required_phrase` | Bài tài chính phải có câu miễn trừ X |
| `glossary` | "Iphone" → phải viết "iPhone" |
| `regex` | Không có số điện thoại lạ, không có link ngoài domain |
| `length` | Tiêu đề 50–60 ký tự, meta description 140–160, bài 1.200–1.500 chữ |
| `structure` | Có ít nhất 3 H2, đoạn văn không quá 120 chữ |
| `keyword` | Từ khóa chính có trong tiêu đề, sapo, ít nhất 1 H2; mật độ 0,5–2% |
| `duplicate` | Trùng trên X% với bài khác trong hệ thống |

**Quy tắc AI đánh giá (tốn token, chạy khi bấm "Kiểm tra bằng AI"):**
Các quy tắc mô tả bằng lời, ví dụ "không so sánh trực tiếp với đối thủ", "giọng gần gũi nhưng không suồng sã". AI đọc bài cùng quy tắc, trả về JSON gồm danh sách vi phạm (vị trí, lý do, đề xuất sửa) và điểm phù hợp giọng văn 0–100.

Lỗi mức `error` chặn việc gửi duyệt, trừ khi người viết ghi lý do bỏ qua.

## 8. Xuất file và sao chép

| Định dạng | Cách làm |
|---|---|
| **Sao chép định dạng** | Ghi HTML vào clipboard, dán vào Word, Google Docs, WordPress vẫn giữ tiêu đề và in đậm |
| **Sao chép văn bản thuần** | Cho Facebook, Zalo: chuyển H2 thành dòng in hoa hoặc emoji theo quy tắc kênh, bỏ thẻ HTML |
| **Sao chép Markdown** | Cho CMS dùng Markdown |
| **Word (.docx)** | Sinh ở server bằng thư viện `docx`. Tùy chọn kèm trang đầu (meta, từ khóa, brief) |
| **HTML** | File .html sạch, không kèm style rác |
| **PDF** | In từ trình duyệt với giao diện in riêng |
| **Xuất hàng loạt** | Chọn nhiều bài → một file .zip chứa .docx |
| **Đăng WordPress** (giai đoạn sau) | Qua REST API + Application Password, đăng ở dạng bản nháp |

## 9. Tích hợp AI

### 9.1 Nhà cung cấp

| Loại | Dùng cho | Ghi chú |
|---|---|---|
| `openai` | OpenAI | Gọi API chính thức, có streaming |
| `gemini` | Google Gemini | Gọi API Gemini, có streaming |
| `anthropic` | Claude (tùy chọn) | Thêm sau nếu cần |
| `openai_compatible` | Ollama trên máy, OpenRouter, DeepSeek… | Chỉ cần nhập base URL + key |

- **Danh sách model không cố định trong mã nguồn:** server gọi API "list models" của từng nhà cung cấp để lấy model mới nhất, người dùng chọn model mặc định cho từng bước. Ví dụ dùng model rẻ cho gợi ý tiêu đề, model mạnh cho viết bài.
- Mỗi bước có thể đặt **nhà cung cấp/model riêng**: cấu hình ở cấp hệ thống, công ty có thể ghi đè.
- Người viết có thể đổi AI ngay trên màn hình viết bài, nếu admin cho phép.

### 9.2 Quản lý key

- Màn hình **Cài đặt → AI**: thêm nhà cung cấp, dán key, bấm "Kiểm tra kết nối".
- Key được **mã hóa AES-256-GCM** trước khi lưu. Khóa mã hóa nằm trong file `secret.key` cạnh dữ liệu (local) hoặc biến môi trường `APP_SECRET` (VPS), không nằm trong file SQLite.
- Sau khi lưu, chỉ hiện dạng `sk-…a1b2`. Không có API nào trả key về trình duyệt.
- Key ở cấp hệ thống dùng chung. Có thể gắn key riêng cho một công ty để tính chi phí riêng cho từng khách.
- **Hạn mức:** giới hạn token hoặc chi phí theo tháng cho mỗi người dùng hoặc dự án. Hết hạn mức thì chặn và báo admin.
- **Khi máy chủ AI lỗi:** có thể đặt nhà cung cấp dự phòng, ví dụ OpenAI lỗi thì chuyển sang Gemini.

### 9.3 Ghép ngữ cảnh (prompt)

Khi gọi AI, server ghép theo thứ tự:

1. **System:** vai trò ("Bạn là copywriter của {{company}}"), giọng văn, xưng hô, chân dung khách hàng.
2. **Quy tắc:** quy tắc bắt buộc và thuật ngữ đúng.
3. **Bài mẫu:** 1–3 bài mẫu cùng loại nội dung, chọn bài được đánh dấu. Nếu dài thì cắt bớt.
4. **Nhiệm vụ:** mẫu prompt của bước hiện tại + brief + từ khóa + phân tích + dàn ý.
5. **Nội dung đang sửa** (khi viết lại một đoạn).

- Có **ngân sách token**: khi vượt, cắt bài mẫu trước, sau đó rút gọn phân tích, không bao giờ cắt quy tắc.
- Người dùng có nút **"Xem prompt đã gửi"** để hiểu vì sao AI viết như vậy và sửa mẫu prompt cho đúng ý.
- Mẫu prompt sửa được trong **Cài đặt → Mẫu prompt**, có phiên bản và nút "về mặc định".

### 9.4 Streaming và ghi nhận

- Server truyền chữ về trình duyệt bằng **SSE**. Người dùng thấy AI viết dần và có nút **Dừng**.
- Mỗi lần gọi ghi `ai_usage`: token vào/ra, model, chi phí ước tính theo bảng giá admin nhập.
- Báo cáo chi phí AI theo tháng, theo công ty, dự án, người dùng.

## 10. Danh sách màn hình

| Màn hình | Nội dung chính |
|---|---|
| Đăng nhập / tạo tài khoản chủ lần đầu | |
| **Tổng quan** | Bài của tôi, bài chờ duyệt, bài sắp đến hạn, chi phí AI tháng này |
| **Công ty** | Danh sách thẻ, thêm/sửa, Brand Kit cấp công ty |
| **Dự án** | Danh sách dự án, thành viên, Brand Kit cấp dự án, kho từ khóa |
| **Bài viết** | Dạng bảng hoặc **Kanban theo trạng thái**, lọc theo dự án, người viết, hạn, trạng thái |
| **Màn hình bài viết** | Thanh 8 bước ở trên; trình soạn thảo ở giữa; khung phải gồm brief, từ khóa, kiểm tra, bình luận, lịch sử |
| **Lịch nội dung** | Bài theo hạn hoặc ngày đăng dự kiến |
| **Thư viện** | Bài mẫu, mẫu prompt, loại nội dung dùng chung |
| **Báo cáo** | Năng suất theo người viết, số bài theo trạng thái, chi phí AI |
| **Cài đặt** | AI & key, người dùng, giao diện, ngôn ngữ, sao lưu, nhật ký hoạt động |

Giao diện tiếng Việt trước, có tiếng Anh. Có giao diện sáng/tối, chọn màu chủ đạo, dùng được trên điện thoại để duyệt bài.

## 11. API chính (REST, JSON)

```
POST   /api/auth/login | /logout          GET /api/auth/me
GET    /api/companies                     POST/PATCH/DELETE /api/companies/:id
GET    /api/projects?company=             POST/PATCH/DELETE /api/projects/:id
GET    /api/projects/:id/members          PUT /api/projects/:id/members
GET    /api/brand-kits/:scope/:id         PUT (lưu) · GET .../resolved (đã gộp công ty + dự án)
CRUD   /api/rules  /api/glossary  /api/samples
GET    /api/projects/:id/keywords         POST .../import (CSV/Excel) · POST .../cluster (AI)
GET    /api/articles?project=&status=&assignee=
POST   /api/articles                      GET/PATCH/DELETE /api/articles/:id
PUT    /api/articles/:id/brief | /research | /outline | /content
GET    /api/articles/:id/versions         POST .../versions/:vid/restore
POST   /api/articles/:id/check            (quy tắc máy)   POST .../check-ai (AI)
POST   /api/articles/:id/transition       { to: 'in_review' | 'approved' | ... }
GET    /api/articles/:id/export?format=docx|html|md|txt
POST   /api/ai/run                        (SSE) { step, articleId, selection?, provider?, model? }
POST   /api/research/fetch                { url } → nội dung đã trích
CRUD   /api/ai/providers                  POST .../:id/test · GET .../:id/models
GET    /api/reports/usage | /productivity
POST   /api/backup                        POST /api/restore
```

## 12. Bảo mật

- Mật khẩu băm bằng `scrypt` (có sẵn trong Node). Phiên đăng nhập dùng cookie `HttpOnly`, `SameSite=Lax`, `Secure` khi có HTTPS.
- Giới hạn số lần đăng nhập sai; tùy chọn bật xác thực hai lớp TOTP (giai đoạn sau).
- **Chống SSRF** khi tải URL đối thủ: chỉ cho `http/https`, chặn IP nội bộ (127.x, 10.x, 192.168.x, 169.254.x…), giới hạn kích thước và thời gian chờ.
- Lọc HTML khi lưu và khi hiển thị nội dung trích từ web.
- Key AI mã hóa (mục 9.2). Nhật ký hoạt động ghi mọi thao tác quan trọng: đăng nhập, đổi quyền, sửa key, xóa bài, khôi phục.
- Mọi API kiểm tra quyền theo `memberships`. Có test tự động cho ma trận quyền.
- Nhắc trong giao diện: **nội dung bài sẽ được gửi tới nhà cung cấp AI** khi dùng AI. Có thể tắt AI cho từng dự án nếu khách yêu cầu bảo mật.

## 13. Sao lưu và chuyển dữ liệu

- Sao lưu = một file `.zip` gồm file SQLite (sao chụp an toàn bằng `VACUUM INTO`) và thư mục ảnh tải lên.
- Chế độ VPS: tự sao lưu hằng ngày, giữ N bản, tùy chọn chép ra thư mục ngoài.
- Khôi phục từ file `.zip` ngay trong Cài đặt (chỉ `owner`).
- **Xuất/nhập một công ty**, kèm dự án, Brand Kit và bài viết, để chuyển từ máy sang VPS hoặc bàn giao cho khách.

## 14. Yêu cầu phi chức năng

- Mở màn hình bài viết dưới 1 giây với bài 5.000 chữ.
- Tìm kiếm bài trong 10.000 bài dưới 300 ms (FTS5).
- Chạy tốt trên VPS 1 vCPU / 1 GB RAM cho đội 20 người.
- Bộ cài Windows dưới 50 MB, không cần cài Node hay cơ sở dữ liệu.
- Không mất dữ liệu khi tắt máy đột ngột (SQLite WAL + tự lưu).

## 15. Cấu trúc mã nguồn dự kiến

```
content_holoai/
├─ apps/
│  ├─ server/src/
│  │  ├─ routes/        (auth, companies, projects, articles, ai, export, reports…)
│  │  ├─ ai/            (providers/openai.ts, gemini.ts, compatible.ts; context-builder.ts; usage.ts)
│  │  ├─ rules/         (bộ kiểm tra quy tắc máy)
│  │  ├─ export/        (docx.ts, html.ts, markdown.ts, plaintext.ts)
│  │  ├─ db/            (migrations/, repo theo bảng)
│  │  └─ security/      (crypto.ts, permissions.ts, ssrf.ts)
│  └─ web/src/
│     ├─ pages/         (dashboard, companies, projects, articles, editor, settings…)
│     ├─ editor/        (TipTap + thanh AI)
│     └─ components/
├─ packages/shared/     (schema Zod, kiểu dữ liệu, i18n, mẫu prompt mặc định)
├─ launcher/            (C# – biểu tượng khay Windows)
├─ installer/           (NSIS)
├─ deploy/              (docker-compose.yml, Caddyfile, install.sh)
└─ docs/
```
