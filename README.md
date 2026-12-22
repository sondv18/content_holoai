# HOLO Content

Phần mềm quản lý và sản xuất nội dung có AI cho copywriter và agency. Mỗi công ty (khách hàng) và dự án có giọng văn, bài mẫu, quy tắc riêng; AI viết theo đúng các quy định đó. Chạy trên máy qua trình duyệt (không cần cài cơ sở dữ liệu) hoặc trên VPS gắn tên miền.

Giấy phép: GPL-3.0-or-later.

## Tính năng (bản 0.1)

- **Công ty → Dự án**, phân quyền theo từng công ty/dự án: quản lý, biên tập, người viết, chỉ xem.
- **Brand Kit**: giọng văn, mức trang trọng/chuyên môn/hài hước, cách xưng hô, chân dung khách hàng, USP, lời kêu gọi; quy tắc (từ cấm, câu bắt buộc, chỉ dẫn), thuật ngữ, bài mẫu. Dự án kế thừa từ công ty, ghi đè từng mục. AI tự rút Brand Kit từ bài mẫu.
- **Quy trình 5 bước** cho mỗi bài: Định hướng (brief, gợi ý tiêu đề) → Dàn ý → Viết bài (cả bài hoặc từng mục, sửa đoạn chọn) → Kiểm tra (quy tắc máy, biên tập bằng AI, meta SEO) → Xuất & giao.
- **Trình soạn thảo** TipTap, tự lưu, lịch sử phiên bản, khôi phục bản cũ, phát hiện xung đột khi hai nơi cùng sửa.
- **Trạng thái bài**: ý tưởng → đang viết → chờ duyệt → cần sửa → đã duyệt → đã giao; bảng Kanban theo dự án.
- **AI**: OpenAI, Google Gemini, và loại tương thích OpenAI (Ollama, OpenRouter…). Key mã hóa AES-256-GCM, không bao giờ trả về trình duyệt. Chữ hiện dần (streaming), nút Dừng, xem prompt trước khi gửi, thống kê token và chi phí theo người/dự án/model.
- **Xuất**: sao chép giữ định dạng, sao chép cho Facebook/Zalo, Markdown, văn bản thuần; tải Word (.docx), MD, HTML, TXT.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :47900 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
CH_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ, vào **Cài đặt → AI** để nhập key.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/content_holoai/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `CH_DATA_DIR` | Thư mục dữ liệu (`content.db`, `secret.key`, log) | `%LOCALAPPDATA%\ContentHoloAI\data` hoặc `~/.local/share/ContentHoloAI/data` |
| `CH_PORT` | Cổng | 47900 (chế độ máy tự tìm cổng trống) |
| `CH_WEB_DIR` | Thư mục giao diện đã build | — |
| `CH_SECRET` | Chuỗi bí mật để mã hóa key AI (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `CH_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `CH_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `CH_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `CH_HOST`, `CH_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `CH_SECURE_COOKIE`, `CH_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `CH_ALLOW_PRIVATE_AI` | Cho phép địa chỉ AI nội bộ (Ollama) ở chế độ server | 0 |
| `CH_BACKUP_DIR`, `CH_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1, gọi AI, xuất docx
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query + TipTap 3
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, Brand Kit, chuyển đổi tài liệu, kiểm tra bài
tests           Test API bằng vitest (máy chủ AI giả lập)
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Content được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
