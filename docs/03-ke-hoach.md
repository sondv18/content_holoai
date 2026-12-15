# 03 · Kế hoạch triển khai

Nguyên tắc:
- **Dùng lại bộ khung POS HoloAI**: monorepo, Fastify, SQLite, đăng nhập, i18n, giao diện, chương trình khởi động, bộ cài, Docker, CI. Phần khung này coi như có sẵn.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được**, không làm dở dang nhiều phần cùng lúc.
- Thời gian dưới đây là ước lượng cho **1 người làm chính có AI hỗ trợ viết mã**. Có thể co giãn tùy mức hoàn thiện mong muốn.

## Giai đoạn 0 — Dựng khung (≈ 1 tuần)

- Tạo repo mới từ khung POS: bỏ phần bán hàng, giữ đăng nhập, cài đặt, giao diện, i18n, sao lưu.
- Bảng `users`, `companies`, `projects`, `settings` và cơ chế migration.
- Bố cục giao diện: menu Tổng quan, Công ty, Dự án, Bài viết, Cài đặt.
- CI: typecheck, lint, test.

**Xong khi:** đăng nhập được, tạo công ty và dự án, chạy được ở cả local và Docker.

## Giai đoạn 1 — MVP cho 1 người viết (≈ 3–4 tuần) → bản 0.1

Mục tiêu: một freelancer dùng hằng ngày được.

1. **Brand Kit** cấp công ty và dự án: giọng văn, chân dung khách hàng, bài mẫu, quy tắc dạng chữ, thuật ngữ. Có cơ chế kế thừa.
2. **Bài viết**: danh sách, trạng thái, trình soạn thảo TipTap, tự lưu, lịch sử phiên bản.
3. **AI**: nhà cung cấp OpenAI và Gemini; nhập key, mã hóa, kiểm tra kết nối, lấy danh sách model; streaming SSE; nút Dừng; ghi `ai_usage`.
4. **Bộ ghép ngữ cảnh** + mẫu prompt mặc định cho 4 loại: blog SEO, bài Facebook, mô tả sản phẩm, email.
5. **Quy trình rút gọn**: Brief → Dàn ý → Viết (cả bài và từng mục) → thanh AI khi chọn đoạn.
6. **Xuất**: sao chép định dạng, sao chép văn bản thuần, Markdown, .docx.

**Xong khi:** tạo được một bài blog đúng giọng khách từ brief đến file .docx, không cần dán gì vào ChatGPT.

## Giai đoạn 2 — Làm việc nhóm và VPS (≈ 2–3 tuần) → bản 0.2

1. Người dùng, vai trò hệ thống, `memberships` theo công ty và dự án; ma trận quyền kèm test tự động.
2. Giao bài, người duyệt, hạn; luồng trạng thái `in_review` → `changes_requested` → `approved` → `delivered`.
3. Bình luận gắn vào đoạn văn; khóa bài khi người khác đang sửa.
4. Màn hình **Kanban** và **Tổng quan** (bài của tôi, chờ duyệt, sắp hạn).
5. Nhật ký hoạt động; hạn mức token theo người dùng hoặc dự án; báo cáo chi phí AI.
6. Đóng gói Docker + Caddy + `install.sh`, sao lưu tự động hằng ngày.

**Xong khi:** một agency 5 người làm việc trên VPS có tên miền, mỗi người chỉ thấy đúng dự án của mình.

## Giai đoạn 3 — SEO, phân tích và kiểm tra (≈ 2–3 tuần) → bản 0.3

1. **Kho từ khóa**: nhập CSV/Excel, AI gợi ý và gom cụm, đánh dấu đã dùng, cảnh báo hai bài tranh cùng từ khóa.
2. **Phân tích đối thủ**: tải URL (có chống SSRF), trích dàn ý, tìm ý còn thiếu.
3. **Rule engine máy**: từ cấm, câu bắt buộc, thuật ngữ, độ dài, cấu trúc, từ khóa, trùng lặp nội bộ. Bấm vào lỗi để nhảy tới vị trí trong bài.
4. **Kiểm tra bằng AI** theo quy tắc dạng lời, có điểm giọng văn.
5. Meta title/description, chấm điểm SEO trên trang.
6. **Tự sinh Brand Kit** từ bài cũ hoặc website của khách.

**Xong khi:** quy trình đủ 8 bước chạy trọn cho một bài SEO.

## Giai đoạn 4 — Hoàn thiện và phát hành 1.0 (≈ 2 tuần)

1. Bộ cài Windows và bản portable, chương trình khởi động có biểu tượng khay.
2. Xuất hàng loạt (.zip), xuất PDF, xuất/nhập cả một công ty.
3. Lịch nội dung; báo cáo năng suất.
4. Giao diện điện thoại cho việc duyệt bài; tiếng Anh đầy đủ.
5. Thêm nhà cung cấp `openai_compatible` (Ollama, OpenRouter…), nhà cung cấp dự phòng.
6. Tài liệu hướng dẫn sử dụng, ảnh giới thiệu, ghi chú phát hành; kiểm thử Playwright trên nhiều kích thước màn hình.

**Xong khi:** phát hành 1.0 trên GitHub Release + ảnh Docker GHCR, giống quy trình của POS.

## Sau 1.0 (tùy nhu cầu)

- Đăng nháp lên WordPress.
- Cổng cho khách hàng xem và duyệt bài.
- Viết hàng loạt từ danh sách từ khóa.
- Gắn API SERP hoặc công cụ từ khóa có trả phí (dùng key của người dùng).
- Tạo ảnh minh họa bằng AI cho bài.
- Soạn thảo đồng thời nhiều người kiểu Google Docs.
- Xác thực hai lớp, đăng nhập Google.
- Đổi sang PostgreSQL khi đội rất đông.

## Tổng thời gian ước lượng

| Mốc | Thời gian cộng dồn |
|---|---|
| 0.1 — dùng được cho 1 người | ~4–5 tuần |
| 0.2 — làm việc nhóm trên VPS | ~7–8 tuần |
| 0.3 — đủ quy trình SEO | ~10 tuần |
| 1.0 — phát hành | ~12 tuần |

## Rủi ro và cách xử lý

| Rủi ro | Cách xử lý |
|---|---|
| AI viết sai giọng dù có Brand Kit | Cho xem prompt đã gửi; chọn bài mẫu tốt; chấm điểm giọng văn; cho sửa mẫu prompt |
| API của OpenAI/Gemini thay đổi, model cũ bị bỏ | Gọi REST trực tiếp qua lớp provider riêng; lấy danh sách model động; có nhà cung cấp dự phòng |
| Chi phí AI vượt kiểm soát | Hạn mức theo người dùng/dự án, model rẻ cho bước phụ, báo cáo chi phí |
| Khách lo lộ dữ liệu khi gửi cho AI | Tắt AI theo dự án; hỗ trợ Ollama chạy trên máy; dữ liệu nằm trên máy hoặc VPS riêng |
| Lộ key AI | Mã hóa khi lưu, không trả về trình duyệt, khóa mã hóa tách khỏi file dữ liệu |
| Trang đối thủ chặn tải nội dung | Cho dán nội dung tay thay cho URL |
| Trình soạn thảo phức tạp làm chậm tiến độ | Dùng TipTap có sẵn, chưa làm soạn đồng thời ở 1.0 |
