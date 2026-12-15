# Content HoloAI — ghi chú cho Claude

- Monorepo pnpm: `apps/server` (Fastify 5 + node:sqlite), `apps/web` (React 19 + Vite 7 + Tailwind 4 + TipTap 3), `packages/shared` (alias `@ch/shared`).
- Node 26 portable trên máy dev: `export PATH="/d/ai_code/pos_local/.tools/node:$PATH"` (dạng `D:/` không chạy trong Git Bash).
- Kiểm tra trước khi commit: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Giao diện tiếng Việt qua `t()`; nội dung bài lưu dạng TipTap JSON, chuyển đổi ở `packages/shared/src/doc.ts`.
- Mọi route API nằm trong `apps/server/src/http/routes.ts`; kiểm quyền bằng `requireProject`/`requireArticle` trong `app/access.ts`. Không phải thành viên → 404.
- Key AI mã hóa (`core/crypto.ts`), không bao giờ trả về client. AI gọi bằng fetch thẳng (`ai/clients.ts`), không dùng SDK.
- Migration chỉ thêm mới trong `db/migrations.ts`, không sửa migration đã phát hành.
- Máy chủ đọc `index.html` một lần lúc khởi động: build lại web thì phải khởi động lại máy chủ.
- Test dùng máy chủ AI giả lập trong `tests/helpers.ts`; không gọi AI thật trong test.
- Tài liệu sản phẩm: `docs/`.
