# Khuôn dự án HOLO: web app chạy trên máy (Windows, không cần mạng) và trên VPS

Dùng khi làm một ứng dụng mới cùng kiểu HOLO POS / HOLO Content:
- **Ngôn ngữ** tiếng Việt / tiếng Anh, đổi ngay trên giao diện.
- **Giao diện** tùy chỉnh: sáng / tối, màu chủ đạo, màu nền menu, menu ngang / dọc.
- **Bản Windows** chạy offline: bộ cài `Setup.exe` + bản `portable.zip`, biểu tượng khay hệ thống, tự sao lưu.
- **Bản VPS**: ảnh Docker + Caddy (HTTPS tự động), cài bằng một lệnh `install.sh`.
- **Phát hành** bằng một tag `vX.Y.Z`: CI tự build và đính tất cả vào trang GitHub Release.

Cách làm: sao chép dự án này (repo mới nhất, đủ các phần), xóa phần nghiệp vụ, đổi tên theo bảng ở mục 2.

## 1. Kiến trúc

```
apps/server     Fastify 5 + node:sqlite (Node 26, không cần build native), esbuild ra 1 file dist/main.cjs
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query, build ra apps/web/dist
packages/shared mã dùng chung: kiểu dữ liệu, zod schema, quyền, bản dịch (i18n)
launcher/       C# WinForms (.NET Framework 4.8 có sẵn trong Windows), build bằng csc, không cần Visual Studio
installer/      NSIS (.nsi), cài theo người dùng, không cần quyền quản trị
deploy/         docker-compose.yml + Caddyfile + install.sh + backup-now.sh cho VPS
scripts/        package.mjs (đóng gói Windows), check-licenses.mjs, i18n.mjs
tests/          vitest: API (fastify inject), i18n đủ bản dịch, launcher
```

Một mã máy chủ, ba cách chạy, chọn bằng biến môi trường (xem đầu `apps/server/src/main.ts`):

| Cách chạy | Biến | Lắng nghe | Ghi chú |
|---|---|---|---|
| Trên máy (mặc định) | `CH_DATA_DIR`, `CH_WEB_DIR` | 127.0.0.1, cổng bận thì tự tìm cổng kế | ghi `server.port`, `launcher.token` vào thư mục dữ liệu cho launcher |
| Máy + mạng LAN | `CH_ALLOW_LAN=1` | 0.0.0.0 | |
| VPS | `CH_MODE=server`, `CH_PUBLIC_HOSTS=tên.miền` | 0.0.0.0 sau Caddy | mã khởi tạo lần đầu in ra log; chặn Host lạ (421) chống DNS rebinding; cookie Secure |

Dữ liệu: một file SQLite + `secret.key` (mã hóa khóa bí mật, ví dụ key AI) + `backups/` + `logs/` trong thư mục dữ liệu. Có `server.lock` chống hai máy chủ dùng chung dữ liệu. Sao lưu tự động mỗi ngày, trước khi nâng cấp cấu trúc, và khi thoát từ launcher.

## 2. Đổi tên khi tạo dự án mới

| Trong HOLO Content | Đổi thành (ví dụ) | Ở đâu |
|---|---|---|
| `HOLO Content` (tên hiển thị) | `HOLO Xyz` | index.html, Layout, Login, main.ts, launcher .cs, .nsi, README, i18n |
| `ContentHoloAI` (tên kỹ thuật: exe, thư mục `%LOCALAPPDATA%`, registry, mutex) | `XyzHoloAI` | launcher, installer, package.mjs, main.ts `defaultDataDir` |
| tiền tố biến môi trường `CH_` | `XY_` | main.ts, Dockerfile, deploy/, launcher (`CH_DATA_DIR`, `CH_WEB_DIR`) |
| khóa localStorage `ch.` (`ch.lang`, `ch.mode`, `ch.accent`, `ch.menu`, `ch.nav`) | `xy.` | apps/web/src/lib |
| gói `@ch/shared`, `@ch/web`, `@ch/server` | `@xy/...` | package.json các gói, import |
| cổng 47900 | cổng khác (POS dùng 47820) | main.ts, Dockerfile, compose |
| ảnh `ghcr.io/sondv18/content_holoai` | repo mới | ci.yml (tự lấy theo repo), docker-compose.yml, install.sh |

**Đã phát hành rồi thì không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry): máy đã cài sẽ mất dữ liệu hoặc bị cài đôi. Chỉ đổi tên hiển thị.

## 3. Ngôn ngữ (i18n)

- Khóa dịch là **câu tiếng Việt gốc**: viết `t('Lưu bài')` thẳng trong giao diện, có tham số `t('Đã xóa {n} bài', { n })`.
- Bản tiếng Anh: `packages/shared/src/i18n/en.ts` (`'câu Việt': 'English'`). `translate()` / `translateMessage()` ở `i18n/index.ts`.
- Web: `apps/web/src/lib/i18n.ts` (`t`, `tMsg`, `setLang`, lưu `localStorage`), nút cờ `components/LangSwitch.tsx`. API gửi header `X-Lang`, máy chủ dịch thông báo lỗi theo đó.
- Chỉ gọi `t()` lúc render, không ở cấp module (giá trị cấp module chỉ tính một lần, đổi ngôn ngữ không cập nhật).
- Quy trình khi thêm câu mới:
  ```
  node scripts/i18n.mjs missing thieu.json      # liệt kê câu chưa dịch
  # điền bản dịch vào thieu.json
  node scripts/i18n.mjs merge thieu.json "Tên nhóm"
  ```
  `tests/i18n.test.ts` làm CI đỏ nếu còn câu `t('...')` chưa có bản tiếng Anh.

## 4. Giao diện: sáng / tối, màu chủ đạo, màu menu, menu ngang / dọc

- `apps/web/src/lib/theme.ts`: bảng màu `ACCENTS` (sắc độ Tailwind), `MENU_COLORS`, `getMode/setMode`, `setAccent`, `setMenu`, `setNavLayout`. `applyTheme()` gọi một lần trong `main.tsx` trước khi vẽ để không nháy màu. Lưu riêng trên từng máy (`localStorage`).
- `apps/web/src/index.css`:
  - `brand-*` trỏ tới biến `--accent-raw-*` (applyTheme ghi lúc chạy); `brand-50/100/200` đi qua `--accent-*` để chế độ tối pha lại.
  - Menu dùng màu riêng `bg-menu-950/900/800/700` (biến `--menu-*`), chữ trắng, nên không bị chế độ tối đảo màu.
  - Chế độ tối = `[data-theme='dark']` trên `<html>`: đảo thang `slate`, làm tối nền 50/100/200 của các màu (red, amber, emerald, teal, sky, blue, violet), làm sáng chữ 600–900, `.bg-white` thành `--surface`. Chỉ trong `@media screen`, bản in luôn nền trắng.
  - Thêm màu Tailwind mới vào giao diện thì thêm vào danh sách màu trong khối chế độ tối.
- Màn cài đặt: `components/Appearance.tsx` (ngôn ngữ, chế độ màu, bố cục menu, màu chủ đạo, màu menu).

## 5. Bản Windows chạy offline

- `launcher/ContentHoloAI.cs`: một instance (mutex), chạy `runtime\node.exe server\main.cjs` ẩn với `CH_DATA_DIR`/`CH_WEB_DIR`, chờ `/api/v1/health`, mở Edge `--app` (hồ sơ riêng), biểu tượng khay (mở, mở bằng trình duyệt, sao chép địa chỉ, sao lưu ngay, mở thư mục dữ liệu / sao lưu, thoát), tự khởi động lại máy chủ khi lỗi (quá 3 lần trong 5 phút thì báo).
- Thoát an toàn: launcher gọi `POST /api/v1/launcher/shutdown` với header `X-Launcher-Token` (token máy chủ ghi ra file `launcher.token` lúc khởi động; bản VPS không có token nên API này luôn 401). Máy chủ sao lưu, đóng DB, thoát.
- Bản portable: có file `portable.txt` cạnh exe thì dữ liệu nằm trong `data\` cạnh exe.
- `launcher/build.ps1`: build bằng `csc.exe` của .NET Framework; số phiên bản lấy từ `package.json`. Icon `launcher/assets/app.ico` (vẽ từ favicon bằng Pillow, nhiều kích thước 16–256).
- `scripts/package.mjs` (`pnpm package` sau `pnpm build`): ghép `release/<App>/` (exe + `runtime/node.exe` + `server/` + `web/` + LICENSE + giấy phép bên thứ ba + hướng dẫn nhanh), nén portable.zip, gọi `makensis` nếu có ra `Setup.exe`.
- `installer/*.nsi`: cài vào `%LOCALAPPDATA%\Programs\<App>`, lối tắt Start menu + màn hình, gỡ cài đặt hỏi có xóa dữ liệu không, chặn cài khi ứng dụng đang chạy.
- **Quy tắc xóa của bộ cài (BẮT BUỘC)**: người dùng có thể gõ thư mục cài là một thư mục đang có dữ liệu (ví dụ `D:\Data`), nên:
  - Không bao giờ viết `RMDir /r "$INSTDIR"`. `Section "Uninstall"` chỉ xóa đúng file và thư mục con mà `scripts/package.mjs` đã đặt vào `release/<App>/`, cộng `Uninstall.exe`, rồi `RMDir "$INSTDIR"` không có `/r` (chỉ xóa khi đã trống).
  - Thêm file hay thư mục vào `package.mjs` (ví dụ `skills`) thì phải thêm vào danh sách xóa trong `.nsi`; thư mục con mới thì thêm cả vào `CheckInstDir`.
  - `RMDir /r "$INSTDIR\web"`, `server`, `runtime` trong `Section "Install"` chỉ an toàn nhờ hàm `CheckInstDir`: chưa có exe của ứng dụng mà đã có thư mục trùng tên thì từ chối cài vào đó. Không bỏ hàm này; gọi ở cả trang chọn thư mục lẫn đầu `Section "Install"` (cài im lặng `/S` không qua trang chọn thư mục).
  - File `.nsi` lưu UTF-8 có BOM để tiếng Việt hiện đúng.
- `scripts/check-licenses.mjs`: chỉ cho phép giấy phép tương thích GPL-3.0 trong dependency production, sinh `THIRD_PARTY_LICENSES.txt`.
- Exe chưa ký số: Windows hiện SmartScreen, ghi hướng dẫn "Thông tin thêm → Vẫn chạy" trong release notes.

## 6. Bản VPS

- `Dockerfile` 2 tầng (node:26-bookworm-slim; cài pnpm bằng npm vì Node 25+ không còn corepack), `CH_MODE=server`, dữ liệu ở volume `/data`.
- `deploy/install.sh`: cài Docker, tạo `/opt/<app>`, hỏi tên miền, sinh `.env` với secret ngẫu nhiên, tải compose + Caddyfile, chạy, in mã khởi tạo.
- Cập nhật: `docker compose pull && docker compose up -d`; máy chủ tự sao lưu trước khi nâng cấp cấu trúc DB.

## 7. CI và phát hành (`.github/workflows/ci.yml`)

- Mỗi lần đẩy `main`: typecheck, lint, test, build; build ảnh Docker và chạy thử (health, chặn Host lạ, khởi động lại).
- Đẩy tag `vX.Y.Z`:
  1. job `windows` (windows-latest, cài NSIS bằng choco) chạy `pnpm package` ra `.exe` + `.zip`;
  2. job `docker` đẩy ảnh lên GHCR (`X.Y.Z`, `X.Y`, `latest`);
  3. job `release` tạo GitHub Release, nội dung từ `docs/release-notes/vX.Y.Z.md`, đính `.exe`, `.zip` và các file trong `deploy/`.
- Các bước phát hành: tăng `version` trong 4 file `package.json` → viết `docs/release-notes/vX.Y.Z.md` → commit, đẩy `main` → `git tag -a vX.Y.Z -m "..." && git push origin vX.Y.Z`.
- Lần đầu đẩy ảnh lên GHCR: kiểm tra gói đã để Public để VPS kéo được không cần đăng nhập.

## 8. Lệnh hay dùng

```
pnpm install
pnpm dev                       # chạy thử khi phát triển
pnpm typecheck && pnpm lint && pnpm test && pnpm build
pnpm package                   # đóng gói Windows (cần Windows; có NSIS thì ra cả Setup.exe)
node scripts/i18n.mjs missing  # câu giao diện chưa dịch
```

## 9. Điều khoản, miễn trừ trách nhiệm, bảo mật (BẮT BUỘC cho mọi dự án mới)

Mỗi dự án phát hành mã nguồn phải có đủ:

- `MIEN-TRU-TRACH-NHIEM.md`: nguyên trạng, không bảo hành; giới hạn trách nhiệm; **tác giả chỉ chịu trách nhiệm bản chính thức trên kho mã, bản người khác sửa/đóng gói lại/tải nơi khác (kể cả lỗi bảo mật, mã độc họ gây ra) do họ chịu**; trách nhiệm người vận hành; lưu ý riêng sản phẩm; tóm tắt tiếng Anh.
- `DIEU-KHOAN-BO-SUNG.md`: điều khoản bổ sung GPL-3 Điều 7: 7a miễn trừ, 7c bản sửa đổi phải ghi rõ, 7e không cấp quyền dùng tên/thương hiệu HOLO, 7f bồi hoàn. Không thêm hạn chế nào ngoài Điều 7 (ví dụ cấm sửa code là trái GPL).
- `SECURITY.md`: báo lỗ hổng riêng qua GitHub Security Advisories; liệt kê cơ chế bảo mật có thật trong code; khuyến nghị người dùng; nghĩa vụ người fork.
- Mục "Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật" cuối README.
- `apps/web/src/components/Terms.tsx`: `LegalSummary` (màn Giới thiệu / tab Cài đặt "Giới thiệu & điều khoản") và `AcceptTerms` (ô đồng ý **bắt buộc** ở màn Thiết lập lần đầu, nút tạo tài khoản bị khóa tới khi tích).
- `scripts/package.mjs`: `LICENSE.txt` của bộ cài = miễn trừ + điều khoản bổ sung + GPL (có BOM để NSIS hiện tiếng Việt), chép kèm 3 file .md vào thư mục cài.

Nguyên tắc bảo mật: mã nguồn công khai nên **không bao giờ** nhúng khóa, mật khẩu, tài khoản mặc định vào code. Mỗi bản cài tự sinh bí mật (`secret.key` / biến `*_SECRET`), mật khẩu băm scrypt + muối, cookie HttpOnly/SameSite + CSRF, chống dò mật khẩu, kiểm tra quyền ở máy chủ, kiểm tra Host/Origin, CSP. Nếu sau này có tự cập nhật thì bản cập nhật phải ký số.

Bộ sinh mẫu: `docs/khuon-dieu-khoan/gen_docs.py` (thêm một mục vào bảng `P`: tên, kho mã, tiền tố biến môi trường, bí mật cần giữ, lưu ý riêng, dịch vụ bên thứ ba, cơ chế bảo mật riêng) và `gen_ui.py` (Terms.tsx + bước đóng gói). Sau đó gắn `AcceptTerms` vào Setup, `LegalSummary` vào Cài đặt/Giới thiệu, dịch 14 câu sang tiếng Anh. Kiểm lại từng câu trong SECURITY.md cho khớp code thật của dự án.
