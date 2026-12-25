# 04 · Cài đặt trên VPS (Docker + Caddy)

Chạy HOLO Content trên một máy chủ riêng có tên miền, HTTPS tự động. Cả đội đăng nhập qua trình duyệt.

## Cần chuẩn bị

- VPS Ubuntu 22.04/24.04 hoặc Debian 12, tối thiểu 1 CPU, 1 GB RAM, 10 GB ổ đĩa.
- Một tên miền (vd. `content.congty.vn`) đã trỏ bản ghi **A** về IP của VPS.
- Mở cổng **80** và **443** trên tường lửa (Caddy cần cổng 80 để xin chứng chỉ HTTPS).

## Cài đặt nhanh

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/content_holoai/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Lệnh này:
1. Cài Docker nếu máy chưa có.
2. Tạo thư mục `/opt/content-holoai`, hỏi tên miền, tạo file `.env` với một `CH_SECRET` ngẫu nhiên.
3. Tải `docker-compose.yml`, `Caddyfile`, `backup-now.sh`, kéo ảnh `ghcr.io/sondv18/content_holoai` và khởi động.
4. In ra **mã khởi tạo lần đầu**.

Mở `https://<tên miền>`, nhập mã khởi tạo, tạo tài khoản chủ. Mã tự xóa sau khi dùng.

> **Giữ `CH_SECRET` cẩn thận.** Chuỗi này mã hóa các key AI. Chép nó ra trình quản lý mật khẩu. Mất hoặc đổi chuỗi này thì dữ liệu bài viết vẫn còn, nhưng phải nhập lại key AI.

## Thư mục trên VPS

```
/opt/content-holoai/
  .env                 cấu hình (tên miền, CH_SECRET, phiên bản)
  docker-compose.yml
  Caddyfile
  backup-now.sh        sao lưu ngay
  data/                cơ sở dữ liệu content.db, nhật ký
  backup/              bản sao lưu tự động
  caddy-data/          chứng chỉ HTTPS
```

## Cấu hình (`.env`)

| Biến | Ý nghĩa |
|---|---|
| `CH_DOMAIN` | Tên miền truy cập |
| `CH_SECRET` | Khóa mã hóa key AI |
| `CH_VERSION` | `latest`, hoặc ghim phiên bản như `0.2` / `0.2.1` |
| `CH_BACKUP_KEEP` | Số bản sao lưu hằng ngày giữ lại (mặc định 14) |
| `CH_ALLOW_PRIVATE_AI` | `1` để gọi AI ở địa chỉ nội bộ, vd. Ollama chạy cùng VPS |

Sửa xong chạy `docker compose up -d` để áp dụng.

## Việc thường làm

```bash
cd /opt/content-holoai
docker compose ps                         # trạng thái
docker compose logs -f app                # nhật ký
docker compose pull && docker compose up -d   # cập nhật bản mới
./backup-now.sh                           # sao lưu ngay
```

Chạy lại `sudo bash install.sh` cũng là cập nhật: giữ nguyên `.env` và dữ liệu.

## Sao lưu và khôi phục

- Tự sao lưu **mỗi ngày** vào `backup/` (`content-YYYYMMDD-HHMMSS-hang-ngay.db`), giữ 14 bản.
- Tự sao lưu **trước khi nâng cấp** cấu trúc dữ liệu (`…-truoc-nang-cap.db`).
- Nên chép thư mục `backup/` sang nơi khác (rclone lên Google Drive, S3…), kèm `CH_SECRET`.

Khôi phục:

```bash
cd /opt/content-holoai
docker compose stop app
mv data/content.db data/content.db.hong
rm -f data/content.db-wal data/content.db-shm
cp backup/content-20261215-030000-hang-ngay.db data/content.db
chown 1000:1000 data/content.db
docker compose start app
```

## Dùng Ollama trên cùng VPS

Đặt `CH_ALLOW_PRIVATE_AI=1` trong `.env`. Trong **Cài đặt → AI**, chọn loại "Tương thích OpenAI", địa chỉ `http://host.docker.internal:11434/v1`. Ollama phải lắng nghe được từ Docker (`OLLAMA_HOST=0.0.0.0`); chặn cổng 11434 từ Internet bằng tường lửa.

## Tự build ảnh thay vì kéo từ GHCR

```bash
git clone https://github.com/sondv18/content_holoai.git && cd content_holoai
docker build -t content-holoai .
```

Rồi đặt `CH_IMAGE=content-holoai` và `CH_VERSION=latest` trong `.env`.

## Bảo mật đã có sẵn

- Ứng dụng không mở cổng ra ngoài; chỉ Caddy (HTTPS) truy cập được.
- Chỉ nhận đúng tên miền khai báo (chống DNS rebinding); cookie chỉ gửi qua HTTPS.
- Cần mã khởi tạo để tạo tài khoản chủ đầu tiên.
- Key AI mã hóa AES-256-GCM, không trả về trình duyệt; chặn gọi AI tới địa chỉ nội bộ (trừ khi bật `CH_ALLOW_PRIVATE_AI`).
- Tiến trình chạy bằng người dùng thường (`node`), không phải root.

## Quên mật khẩu chủ hoặc quản trị

Trên máy chủ, vào thư mục cài đặt rồi chạy:

```bash
docker compose exec app node server/main.cjs reset-password
```

Lệnh in ra mật khẩu tạm. Đăng nhập bằng mật khẩu này rồi đổi ngay. Có nhiều tài khoản thì thêm tên đăng nhập ở cuối lệnh. Dữ liệu giữ nguyên.
