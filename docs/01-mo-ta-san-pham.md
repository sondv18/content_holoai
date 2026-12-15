# 01 · Mô tả sản phẩm — Content HoloAI

> Tên tạm, có thể đổi. Phần mềm quản lý và sản xuất nội dung có AI hỗ trợ, dành cho copywriter, agency và đội content nội bộ.

## 1. Vấn đề

Copywriter và agency thường viết cho nhiều công ty hoặc dự án cùng lúc. Mỗi nơi có giọng văn, bài mẫu, từ cấm và quy định riêng. Hiện tại những thứ này nằm rải rác:

- Quy định thương hiệu ở file Word hoặc PDF, bài mẫu ở Google Drive, từ khóa ở Excel, bài viết ở Google Docs.
- Mỗi lần dùng ChatGPT hoặc Gemini phải dán lại brief, giọng văn, bài mẫu, quy tắc. Dán thiếu thì AI viết lệch.
- Kiểm tra bài theo quy tắc từng khách bằng mắt, nên dễ sót từ cấm, sai tên sản phẩm hoặc thiếu câu miễn trừ.
- Không biết bài nào đang ở bước nào, ai viết, ai duyệt, đã giao chưa.
- Trưởng nhóm phải đưa key AI cho cả team, không kiểm soát được chi phí.

## 2. Giải pháp

**Một chỗ duy nhất** cho từng công ty hoặc dự án, chứa:

1. **Bộ nhận diện nội dung (Brand Kit):** giọng văn, chân dung khách hàng, bài mẫu, quy tắc, thuật ngữ, từ cấm, CTA, câu miễn trừ.
2. **Quy trình làm bài đầy đủ:** định hướng → từ khóa → phân tích → dàn ý → viết → kiểm tra → duyệt → xuất file hoặc sao chép.
3. **AI tự nạp đúng ngữ cảnh:** khi bấm "Viết bằng AI", hệ thống tự ghép Brand Kit, bài mẫu và brief vào prompt. Người viết không phải dán lại gì.
4. **Kiểm tra tự động theo quy tắc riêng** của từng khách, trước khi gửi duyệt.
5. **Chọn AI và tự nhập key:** OpenAI, Google Gemini, có thể mở rộng sang Claude hoặc AI chạy trên máy (Ollama). Key được mã hóa và nằm trên server, nhân viên không thấy key.
6. **Phân quyền theo công ty và dự án:** nhân sự chỉ thấy những dự án được giao.

## 3. Hai cách chạy (giống POS HoloAI)

| | Chạy trên máy (local) | Chạy trên VPS (server) |
|---|---|---|
| Dành cho | Freelancer, 1 người | Agency, đội content nhiều người |
| Cài đặt | Bộ cài Windows hoặc bản portable, mở trình duyệt là dùng | Docker 1 lệnh, gắn tên miền, HTTPS tự động |
| Internet | Chỉ cần khi gọi AI. Soạn, sửa, quản lý, xuất file đều làm được khi mất mạng | Bắt buộc |
| Người dùng | 1 tài khoản chủ, có thể mở cho máy khác trong mạng LAN | Nhiều tài khoản, phân quyền theo dự án |
| Dữ liệu | 1 file SQLite trên máy, sao lưu bằng 1 nút | 1 file SQLite trên VPS, sao lưu tự động |

Cùng một mã nguồn cho cả hai chế độ. Dữ liệu chuyển qua lại được: làm local rồi đưa lên VPS khi có team.

## 4. Đối tượng người dùng

| Vai trò | Họ cần gì |
|---|---|
| **Freelancer copywriter** | Quản lý nhiều khách, viết nhanh mà vẫn đúng giọng từng khách, xuất file giao bài |
| **Trưởng nhóm content / agency** | Giao việc, theo dõi tiến độ, duyệt bài, kiểm soát chi phí AI, giữ chuẩn chất lượng |
| **Biên tập viên** | Duyệt, sửa, góp ý trên bài, kiểm tra quy tắc |
| **Người viết (cộng tác viên)** | Chỉ thấy dự án được giao, viết theo brief, dùng AI mà không cần key riêng |
| **Khách hàng (giai đoạn sau)** | Xem và duyệt bài của dự án mình, để lại góp ý |

## 5. Loại nội dung hỗ trợ

Bài blog chuẩn SEO, bài Facebook hoặc mạng xã hội, landing page, mô tả sản phẩm, email marketing, thông cáo báo chí, kịch bản video ngắn, quảng cáo (Facebook Ads hoặc Google Ads). Mỗi loại có mẫu prompt và quy tắc định dạng riêng, người dùng có thể thêm loại mới.

## 6. Điểm khác biệt so với dùng thẳng ChatGPT / Gemini

- **Nhớ khách hàng:** Brand Kit gắn với dự án, không phải dán lại mỗi lần.
- **Đúng quy trình agency:** brief, từ khóa, dàn ý, duyệt, giao bài. Không chỉ là một khung chat.
- **Kiểm tra quy tắc** trước khi giao, kể cả quy tắc riêng của từng khách.
- **Quản lý team và chi phí AI:** một key chung, phân quyền, thống kê token và chi phí theo dự án hoặc người dùng.
- **Dữ liệu của mình:** chạy trên máy hoặc VPS riêng, không lưu ở dịch vụ bên thứ ba (trừ nội dung gửi sang nhà cung cấp AI khi gọi AI).
- **Không khóa vào một AI:** đổi OpenAI sang Gemini hoặc ngược lại chỉ bằng một lựa chọn.

## 7. Ngoài phạm vi (ít nhất ở bản 1.0)

- Không tự đăng lên mạng xã hội. Đăng WordPress để ở giai đoạn sau.
- Không có công cụ nghiên cứu từ khóa trả phí riêng. Bản 1.0 nhận file CSV từ Ahrefs, SEMrush, Google Keyword Planner, kèm gợi ý từ khóa bằng AI. Có thể gắn API SERP sau.
- Không kiểm tra đạo văn trên Internet. Bản 1.0 chỉ so trùng với các bài trong hệ thống.
- Không thanh toán hoặc bán gói trong phần mềm.
