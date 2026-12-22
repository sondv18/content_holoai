# Sinh bộ điều khoản (miễn trừ trách nhiệm, điều khoản bổ sung GPL-3 §7, SECURITY) cho các dự án HOLO.
import sys, pathlib

P = {
    'pos_local': dict(
        name='HOLO POS', repo='sondv18/pos_holoai', pfx='POS_',
        what='phần mềm bán hàng cho cửa hàng bán lẻ nhỏ',
        secrets='mật khẩu tài khoản, mã PIN duyệt, mật khẩu sao lưu, mã khởi tạo `POS_SETUP_TOKEN` khi chạy trên máy chủ',
        extra=[
            'Hóa đơn, phiếu in từ Phần mềm là chứng từ nội bộ, **không phải hóa đơn điện tử** theo quy định về thuế. Số liệu tồn kho, công nợ, giá vốn, doanh thu cần được người dùng đối chiếu định kỳ.',
        ],
        third='mã VietQR và ngân hàng, dịch vụ lưu trữ đám mây nơi bạn chép bản sao lưu, máy in, đầu đọc mã vạch',
        secdesign=[
            'Bản sao lưu có thể đặt mật khẩu: tệp sao lưu được mã hóa AES-256-GCM bằng khóa suy ra từ mật khẩu đó.',
            'Mã PIN duyệt (giảm giá vượt hạn mức, hủy đơn) được lưu dạng băm như mật khẩu.',
        ],
    ),
    'content_holoai': dict(
        name='HOLO Content', repo='sondv18/content_holoai', pfx='CH_',
        what='phần mềm soạn nội dung với sự hỗ trợ của AI',
        secrets='file `secret.key` hoặc biến `CH_SECRET`, khóa API của nhà cung cấp AI, mã khởi tạo `CH_SETUP_TOKEN`',
        extra=[
            'Nội dung do AI tạo ra **có thể sai sự thật, trùng lặp, vi phạm bản quyền hoặc quy định về quảng cáo**. Người dùng phải tự kiểm tra, chỉnh sửa và chịu trách nhiệm về mọi nội dung trước khi đăng tải hay sử dụng.',
            'Chi phí gọi API AI do nhà cung cấp AI tính trực tiếp cho tài khoản của người dùng. Tác giả không chịu trách nhiệm về chi phí phát sinh, kể cả khi khóa API bị lộ.',
        ],
        third='nhà cung cấp AI (OpenAI, Google, Anthropic và các bên khác), mạng xã hội, dịch vụ lưu trữ đám mây',
        secdesign=[
            'Khóa API của nhà cung cấp AI được mã hóa AES-256-GCM trước khi ghi vào cơ sở dữ liệu. Khóa chính nằm trong file `secret.key` (tự sinh ngẫu nhiên khi chạy lần đầu, riêng cho từng máy) hoặc biến môi trường `CH_SECRET`, **không nằm trong mã nguồn**.',
        ],
    ),
    'salon_holoai': dict(
        name='HOLO Salon', repo='sondv18/holo_salon', pfx='SL_',
        what='phần mềm quản lý quán cắt tóc, salon',
        secrets='file `secret.key` hoặc biến `SL_SECRET`, mã khởi tạo `SL_SETUP_TOKEN`',
        extra=[
            'Phiếu dịch vụ in từ Phần mềm là chứng từ nội bộ, **không phải hóa đơn điện tử** theo quy định về thuế. Bảng tiền công, hoa hồng, sổ quỹ là số liệu tham khảo; chủ quán phải đối chiếu trước khi trả lương, nộp thuế.',
        ],
        third='mã VietQR và ngân hàng, máy in nhiệt, dịch vụ lưu trữ đám mây nơi bạn chép bản sao lưu',
        secdesign=[
            'Thông tin nhạy cảm được mã hóa AES-256-GCM. Khóa chính nằm trong file `secret.key` (tự sinh ngẫu nhiên khi chạy lần đầu, riêng cho từng máy) hoặc biến môi trường `SL_SECRET`, **không nằm trong mã nguồn**.',
        ],
    ),
}


def disclaimer(c):
    extra = '\n'.join(f'- {x}' for x in c['extra'])
    return f"""# Miễn trừ trách nhiệm — {c['name']}

Văn bản này áp dụng cho **mọi người** tải về, cài đặt, sử dụng, sao chép, sửa đổi hoặc phân phối lại {c['name']} ({c['what']}, sau đây gọi là "Phần mềm"). Cài đặt hoặc sử dụng Phần mềm nghĩa là bạn đồng ý với các điều dưới đây. Nếu không đồng ý, xin đừng cài đặt và sử dụng.

Phần mềm phát hành theo giấy phép GNU GPL phiên bản 3 hoặc mới hơn (file `LICENSE`). Văn bản này nhắc lại, làm rõ Điều 15 và 16 của giấy phép đó, và là điều khoản bổ sung theo Điều 7 (xem `DIEU-KHOAN-BO-SUNG.md`). Không có gì ở đây giới hạn các quyền mà GPL-3 trao cho bạn.

## 1. Cung cấp nguyên trạng, không bảo hành

Phần mềm được cung cấp **"nguyên trạng" (as is)**, không có bất kỳ bảo hành nào, dù rõ ràng hay ngụ ý, bao gồm nhưng không giới hạn: bảo đảm không có lỗi, chạy liên tục, phù hợp với một mục đích cụ thể, số liệu chính xác, an toàn tuyệt đối trước tấn công. Toàn bộ rủi ro về chất lượng và hiệu năng của Phần mềm thuộc về người sử dụng.

## 2. Giới hạn trách nhiệm

Trong phạm vi tối đa pháp luật cho phép, tác giả và những người đóng góp **không chịu trách nhiệm** về bất kỳ thiệt hại trực tiếp, gián tiếp, ngẫu nhiên hay hệ quả nào phát sinh từ việc sử dụng hoặc không thể sử dụng Phần mềm, bao gồm: mất hoặc hỏng dữ liệu; sai lệch số liệu tiền, hàng, lương, thuế; mất doanh thu, lợi nhuận; gián đoạn kinh doanh; lộ lọt dữ liệu; bị truy cập trái phép; tranh chấp với khách hàng, nhân viên hay cơ quan nhà nước — kể cả khi đã được báo trước về khả năng xảy ra thiệt hại đó.

## 3. Bản sửa đổi và bản do bên khác phân phối

- Tác giả chỉ phát hành Phần mềm tại kho mã chính thức: https://github.com/{c['repo']} (và các bản cài đặt đính kèm trong mục Releases của kho mã đó).
- Bất kỳ ai cũng có quyền sửa đổi và phân phối lại Phần mềm theo GPL-3. Khi đó, **người sửa đổi, đóng gói lại hoặc phân phối hoàn toàn chịu trách nhiệm** về bản của mình và với người nhận bản đó.
- Tác giả **không chịu trách nhiệm** về bất kỳ bản nào đã bị sửa đổi, biên dịch lại, đóng gói lại hoặc tải từ nguồn khác ngoài kho mã chính thức, bao gồm: lỗ hổng bảo mật, mã độc, cửa hậu, việc gỡ bỏ hay làm yếu cơ chế bảo mật (mã hóa mật khẩu, khóa bí mật riêng từng máy, chống dò mật khẩu, chống giả mạo yêu cầu…), thu thập dữ liệu trái phép, hay mọi thiệt hại do các thay đổi đó gây ra.
- Bản sửa đổi không được mang tên, thương hiệu của Phần mềm và phải ghi rõ là bản sửa đổi (`DIEU-KHOAN-BO-SUNG.md`). Nếu bạn nhận được một bản mang tên {c['name']} từ nguồn không chính thức, hãy coi đó là bản không do tác giả phát hành.

## 4. Trách nhiệm của người sử dụng

Người cài đặt và vận hành Phần mềm (chủ cửa hàng, quản trị máy chủ) tự chịu trách nhiệm:

- Đặt mật khẩu mạnh, không dùng chung tài khoản, phân quyền đúng người, khóa tài khoản của người đã nghỉ việc.
- Giữ kín các thông tin bí mật: {c['secrets']}. Không đưa các thông tin này lên kho mã, mạng xã hội hay gửi cho người khác.
- Bảo vệ máy tính hoặc máy chủ chạy Phần mềm: cập nhật hệ điều hành, phần mềm diệt virus, tường lửa, dùng HTTPS khi mở ra Internet, không cài phần mềm không rõ nguồn gốc.
- **Sao lưu dữ liệu định kỳ**, cất bản sao lưu ở nơi khác máy đang chạy, và thử khôi phục để chắc bản sao lưu dùng được.
- Cập nhật lên bản phát hành mới nhất để nhận các bản sửa lỗi, kể cả lỗi bảo mật.
- Kiểm tra lại số liệu trước khi dùng cho kế toán, thuế, trả lương hay giao dịch với khách hàng.
- Tuân thủ pháp luật về bảo vệ dữ liệu cá nhân đối với dữ liệu của khách hàng, nhân viên lưu trong Phần mềm. Dữ liệu nằm trên máy hoặc máy chủ của bạn; tác giả không thu thập, không lưu giữ và không truy cập được dữ liệu đó.

## 5. Lưu ý riêng của {c['name']}

{extra}

## 6. Dịch vụ của bên thứ ba

Phần mềm có thể kết nối hoặc tạo dữ liệu cho dịch vụ của bên thứ ba ({c['third']}). Tác giả không kiểm soát và không chịu trách nhiệm về các dịch vụ đó, chi phí, điều khoản, sự cố hay dữ liệu của chúng.

## 7. Không phải tư vấn chuyên môn

Phần mềm và tài liệu đi kèm không phải là tư vấn pháp lý, thuế, kế toán hay an ninh mạng. Khi cần, hãy hỏi người có chuyên môn.

## 8. Hiệu lực từng phần

Nếu một phần của văn bản này không có hiệu lực theo pháp luật nơi bạn sử dụng, các phần còn lại vẫn có hiệu lực; phần không có hiệu lực được hiểu theo nghĩa gần nhất với ý định ban đầu mà pháp luật cho phép.

---

## English summary

{c['name']} is free software licensed under the GNU GPL v3 or later. It is provided **"as is", without warranty of any kind**. To the maximum extent permitted by law, the authors and contributors are not liable for any damages arising from its use, including data loss, incorrect figures, business interruption, data breaches or unauthorized access. The authors are responsible only for releases published at https://github.com/{c['repo']}. **Anyone who modifies, repackages or redistributes the software is solely responsible for their version**, including any security vulnerabilities, malware or weakened security they introduce. Operators are responsible for strong passwords, keeping secrets private, securing their machines, regular backups, updates and checking figures before relying on them. See `DIEU-KHOAN-BO-SUNG.md` for the additional terms under GPLv3 section 7.
"""


def terms(c):
    return f"""# Điều khoản bổ sung theo Điều 7 GPL-3 — {c['name']}

{c['name']} phát hành theo GNU General Public License phiên bản 3 hoặc mới hơn (file `LICENSE`), **kèm các điều khoản bổ sung dưới đây**, là những loại điều khoản mà Điều 7 của GPL-3 cho phép. Các điều khoản này áp dụng cho Phần mềm và mọi bản sửa đổi, và phải được giữ nguyên khi phân phối lại.

1. **Miễn trừ bảo hành và giới hạn trách nhiệm (Điều 7a).** Áp dụng nội dung tại `MIEN-TRU-TRACH-NHIEM.md`, bổ sung cho Điều 15 và 16 của GPL-3.

2. **Ghi rõ bản sửa đổi (Điều 7c).** Ai phân phối bản đã sửa đổi phải ghi rõ đó là bản sửa đổi một cách dễ thấy: trong README, trong màn hình Giới thiệu hoặc màn hình đăng nhập của phần mềm, và trong bộ cài đặt; kèm tên người hoặc tổ chức sửa đổi và ngày sửa đổi. Không được trình bày bản sửa đổi như thể đó là bản chính thức của tác giả.

3. **Không cấp quyền dùng tên và thương hiệu (Điều 7e).** Giấy phép không cấp quyền sử dụng tên "HOLO", "{c['name']}", biểu tượng (logo) hay thương hiệu liên quan để đặt tên, quảng bá hoặc bán bản sửa đổi. Bản sửa đổi phải dùng tên khác. Bạn vẫn được ghi đúng sự thật rằng bản của mình "dựa trên {c['name']}".

4. **Bồi hoàn (Điều 7f).** Ai phân phối Phần mềm hoặc bản sửa đổi kèm theo cam kết trách nhiệm với người nhận (ví dụ hợp đồng bán, cài đặt, bảo hành, cho thuê dịch vụ) phải bồi hoàn cho tác giả và những người đóng góp mọi trách nhiệm mà cam kết đó trực tiếp gây ra cho họ.

---

## Additional terms under GPLv3 section 7 (English, authoritative for the license)

{c['name']} is licensed under the GNU GPL v3 or later with the following additional terms, as permitted by section 7:

a. Disclaimer of warranty and limitation of liability as set out in `MIEN-TRU-TRACH-NHIEM.md`, supplementing sections 15 and 16 (section 7a).

b. Modified versions must be marked in reasonable ways as different from the original version: prominently in the README, in the software's About or sign-in screen and in any installer, naming who made the changes and when. A modified version must not be represented as an official release of the original authors (section 7c).

c. No rights are granted to use the names "HOLO", "{c['name']}", their logos or related trademarks to name, promote or sell modified versions; modified versions must use a different name. Truthful statements that a work is "based on {c['name']}" are allowed (section 7e).

d. Anyone who conveys the software or a modified version with contractual assumptions of liability to the recipient must indemnify the licensors and authors for any liability that these contractual assumptions directly impose on them (section 7f).
"""


def security(c):
    design = '\n'.join(f'- {x}' for x in c['secdesign'])
    return f"""# Bảo mật — {c['name']}

## Báo lỗ hổng bảo mật

Nếu phát hiện lỗ hổng (vượt quyền, lộ dữ liệu, đăng nhập không cần mật khẩu, truy cập API từ trang web khác…), xin **đừng mở issue công khai**. Hãy báo riêng qua tính năng "Report a vulnerability" (GitHub Security Advisories) của kho mã:

https://github.com/{c['repo']}/security/advisories/new

Xin mô tả cách tái hiện, phiên bản đang dùng và mức ảnh hưởng. Nhóm phát triển sẽ phản hồi trong khả năng của mình và ghi công người báo khi phát hành bản sửa (nếu bạn muốn). Chỉ bản phát hành mới nhất được sửa lỗi bảo mật.

## Cơ chế bảo mật có sẵn

Nguyên tắc: **mã nguồn mở công khai, nên an toàn không được dựa vào việc giấu mã**. Không có mật khẩu, khóa bí mật hay tài khoản mặc định nào nằm trong mã nguồn. Mỗi máy cài đặt tự sinh bí mật riêng, nên lộ dữ liệu của một nơi không mở được nơi khác.

- Mật khẩu được băm bằng scrypt với muối ngẫu nhiên riêng cho từng tài khoản; không ai, kể cả tác giả, đọc ngược ra được mật khẩu.
- Không có tài khoản mặc định: người cài đặt tự tạo tài khoản chủ ở lần chạy đầu. Khi chạy trên máy chủ, việc tạo tài khoản chủ cần mã khởi tạo sinh ngẫu nhiên, chỉ in ra trên máy chủ.
- Phiên đăng nhập dùng cookie `HttpOnly`, `SameSite`, chỉ gửi qua HTTPS khi chạy trên máy chủ; mỗi phiên có mã chống giả mạo yêu cầu (CSRF).
- Đăng nhập sai nhiều lần thì bị tạm khóa, chống dò mật khẩu.
- Phân quyền theo vai trò được kiểm tra ở máy chủ cho từng thao tác, không chỉ ẩn nút trên giao diện.
- Kiểm tra Host và Origin của yêu cầu; tiêu đề Content-Security-Policy, X-Frame-Options chống chèn mã và nhúng trang.
- Bản chạy trên máy tính chỉ mở cho máy khác trong mạng nội bộ khi người dùng bật; bản máy chủ chỉ nhận tên miền đã khai báo (`{c['pfx']}PUBLIC_HOSTS`).
- Mỗi cửa hàng chạy trên máy hoặc máy chủ riêng; không có máy chủ trung tâm giữ dữ liệu của mọi người dùng.
- Nhật ký thao tác ghi lại các thay đổi quan trọng.
{design}

## Khuyến nghị cho người dùng

- Dùng mật khẩu dài, không dùng lại mật khẩu của dịch vụ khác; mỗi người một tài khoản, đúng vai trò.
- Giữ kín: {c['secrets']}.
- Khi chạy trên VPS: dùng HTTPS (bộ cài đã kèm Caddy), đặt `{c['pfx']}SECRET`, cập nhật hệ điều hành, chỉ mở cổng 80/443.
- Sao lưu định kỳ, cất bản sao lưu ở nơi khác; đặt mật khẩu cho bản sao lưu khi chép lên đám mây.
- Khóa máy tính khi rời quầy; cập nhật lên bản mới nhất.
- Chỉ tải Phần mềm từ https://github.com/{c['repo']}.

## Dành cho người sửa đổi và phân phối lại

Bạn có quyền sửa đổi theo GPL-3, nhưng **bạn chịu trách nhiệm hoàn toàn** về bảo mật của bản mình phát hành (`MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`). Tối thiểu:

- Không đưa mật khẩu, khóa API, `secret.key`, cơ sở dữ liệu hay bản sao lưu thật vào kho mã.
- Không nhúng khóa bí mật dùng chung cho mọi bản cài; không tạo tài khoản hay mật khẩu mặc định.
- Không gỡ bỏ hay làm yếu các cơ chế ở trên (băm mật khẩu, CSRF, chống dò mật khẩu, kiểm tra quyền ở máy chủ, kiểm tra Host/Origin).
- Nếu thêm tính năng tự cập nhật, bản cập nhật phải được ký số và kiểm tra chữ ký trước khi cài.
- Đổi tên sản phẩm và ghi rõ là bản sửa đổi.

---

**English:** Report vulnerabilities privately via https://github.com/{c['repo']}/security/advisories/new — please do not open public issues. No passwords, keys or default accounts ship in the source; each installation generates its own secrets. Forks are solely responsible for the security of their versions.
"""


def readme_section(c):
    return f"""
## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

{c['name']} được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
"""


root = pathlib.Path('D:/ai_code')
for proj, c in P.items():
    d = root / proj
    (d / 'MIEN-TRU-TRACH-NHIEM.md').write_text(disclaimer(c), encoding='utf-8', newline='\n')
    (d / 'DIEU-KHOAN-BO-SUNG.md').write_text(terms(c), encoding='utf-8', newline='\n')
    (d / 'SECURITY.md').write_text(security(c), encoding='utf-8', newline='\n')
    r = (d / 'README.md').read_text(encoding='utf-8')
    if 'MIEN-TRU-TRACH-NHIEM.md' not in r:
        (d / 'README.md').write_text(r.rstrip('\n') + '\n' + readme_section(c), encoding='utf-8', newline='\n')
    print('ok', proj)
