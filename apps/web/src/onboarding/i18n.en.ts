// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/.
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  'Có gì mới': "What's new",
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Thêm AI và API key': 'Add an AI and API key',
  'Thêm công ty (khách hàng)': 'Add a company (client)',
  'Tạo dự án': 'Create a project',
  'Tạo bài viết đầu tiên': 'Create your first article',
  'Gửi duyệt một bài': 'Submit an article for review',
  'Thêm người dùng': 'Add users',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Content': 'Welcome to HOLO Content',
  'Làm quen menu, số liệu trong ngày và danh sách việc cần làm.': 'Get to know the menu, today\'s numbers and the to-do list.',
  'Hướng dẫn sẽ đi lần lượt qua các màn theo thứ tự làm nội dung: cài AI, khai báo khách hàng và giọng văn, lên kế hoạch, viết bài, theo dõi tiến độ. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the screens in the order content is made: set up AI, describe clients and their voice, plan, write, track progress. Click "Next" to continue or "Skip" to stop; reopen and resume any time from the Guide page.',
  'Menu chính': 'Main menu',
  'Tổng quan, Bài viết, Công ty & dự án và Cài đặt. Bạn chỉ thấy công ty, dự án và bài mà mình được thêm vào.':
    'Overview, Articles, Companies & projects and Settings. You only see the companies, projects and articles you have been added to.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off when done (based on your real data). Click a task for a step-by-step walkthrough.',
  'Số liệu nhanh': 'Quick numbers',
  'Số bài đang viết, chờ duyệt, đã duyệt / giao / nghiệm thu và lượt gọi AI trong tháng.':
    'Articles in progress, awaiting review, approved / delivered / accepted, and AI calls this month.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner runs the guide from the current screen to the end, or just that screen. The Guide page in the menu replays everything or resumes where you stopped.',
  // Tour: Cài đặt AI
  'Cài đặt AI và người dùng': 'AI and user settings',
  'Nhập API key, chọn AI mặc định, giới hạn AI tự động, thêm người dùng.': 'Enter API keys, pick the default AI, limit automatic AI, add users.',
  'Các thẻ cài đặt': 'Settings tabs',
  'AI & API key, Người dùng (thêm nhân viên, đặt quyền quản trị), Chi phí AI, Giao diện & ngôn ngữ, Tài khoản.':
    'AI & API keys, Users (add staff, grant admin rights), AI cost, Appearance & language, Account.',
  'Nhà cung cấp AI': 'AI providers',
  'Bấm "+ Thêm AI", chọn ChatGPT, Claude, Gemini, DeepSeek hoặc Grok, dán API key rồi bấm thử. Key được mã hóa trên máy chủ; nhân viên dùng AI mà không thấy key.':
    'Click "+ Add AI", pick ChatGPT, Claude, Gemini, DeepSeek or Grok, paste the API key and test it. Keys are encrypted on the server; staff use AI without seeing the key.',
  'AI tự động': 'Automatic AI',
  'Giới hạn số bài AI viết tự động mỗi người mỗi ngày và số bài chạy cùng lúc, để kiểm soát chi phí.':
    'Limit how many articles AI writes automatically per person per day and how many run at once, to keep costs under control.',
  // Tour: Công ty & Brand Kit
  'Công ty, dự án và Brand Kit': 'Companies, projects and Brand Kit',
  'Thêm khách hàng, khai báo giọng văn, quy tắc, bài mẫu; tạo dự án.': 'Add clients, describe their voice, rules and sample posts; create projects.',
  'Thêm công ty': 'Add a company',
  'Mỗi công ty là một khách hàng hoặc thương hiệu bạn viết nội dung cho.': 'Each company is a client or brand you write content for.',
  'Mở một công ty': 'Open a company',
  'Bấm vào một công ty để xem dự án, Brand Kit và thành viên. Hướng dẫn sẽ tự đi tiếp khi công ty mở ra.':
    'Click a company to see its projects, Brand Kit and members. The guide continues once the company opens.',
  'Dự án, Brand Kit, Thành viên': 'Projects, Brand Kit, Members',
  'Mở thẻ Brand Kit rồi bấm Tiếp để xem cách khai báo giọng văn, quy tắc (cụm từ bắt buộc, từ cấm), thuật ngữ và bài mẫu. AI viết mọi bài của công ty theo Brand Kit này.':
    'Open the Brand Kit tab and click Next to see how to describe the voice, rules (required phrases, banned words), terms and sample posts. AI writes every article for this company by this Brand Kit.',
  'Brand Kit': 'Brand Kit',
  'Điền giọng văn và quy tắc của khách. Bài thiếu cụm từ bắt buộc hoặc dùng từ cấm sẽ bị nhắc ở bước Kiểm tra và khi gửi duyệt.':
    'Fill in the client\'s voice and rules. Articles missing a required phrase or using a banned word are flagged in the Check step and when submitted for review.',
  'Dự án': 'Projects',
  'Dự án gom bài theo chiến dịch hoặc kênh (Blog SEO, Fanpage...). Trong dự án có Bảng tiến độ, Brand Kit riêng và thành viên với vai trò Quản lý, Biên tập, Người viết, Người xem.':
    'Projects group articles by campaign or channel (SEO blog, Facebook page...). Each project has a progress board, its own Brand Kit and members with Manager, Editor, Writer or Viewer roles.',
  // Tour: Kế hoạch & viết bài
  'Kế hoạch nội dung và viết bài': 'Content planning and writing',
  'Lập kế hoạch bằng AI, tạo bài, viết theo 5 bước, gửi duyệt.': 'Plan with AI, create articles, write in 5 steps, submit for review.',
  'Lập kế hoạch bằng AI': 'Plan with AI',
  'Nhập mong muốn và từ khóa: AI đề xuất danh sách bài cần viết (tiêu đề, từ khóa, dạng bài), bạn chọn bài nào tạo luôn.':
    'Describe your goals and keywords: AI suggests a list of articles to write (title, keyword, format) and you pick which ones to create.',
  'Bài viết mới': 'New article',
  'Tạo một bài trong dự án: chủ đề hoặc tiêu đề dự kiến, loại nội dung, từ khóa chính.':
    'Create an article in a project: topic or working title, content type, main keyword.',
  'Tìm và lọc': 'Search and filter',
  'Tìm theo tiêu đề, từ khóa; lọc theo trạng thái, dự án hoặc chỉ bài của tôi.': 'Search by title or keyword; filter by status, project or only your articles.',
  'Mở một bài': 'Open an article',
  'Bấm vào một bài để mở màn viết bài. Hướng dẫn sẽ tự đi tiếp khi bài mở ra.': 'Click an article to open the writing screen. The guide continues once it opens.',
  '5 bước làm một bài': 'Five steps per article',
  'Định hướng → Dàn ý → Viết bài → Kiểm tra → Xuất & giao. AI viết theo Brand Kit; bước Kiểm tra soát quy tắc và cho AI chấm bài.':
    'Brief → Outline → Write → Check → Export & deliver. AI writes by the Brand Kit; the Check step tests the rules and lets AI score the article.',
  'Chọn AI và gửi duyệt': 'Pick an AI and submit',
  'Chọn AI dùng để viết, bật AI tự động hoặc "Viết tự động đến hết". Viết xong bấm "Gửi duyệt"; người biên tập duyệt hoặc yêu cầu sửa.':
    'Choose which AI writes, turn on automatic AI or "Write automatically to the end". When done click "Submit for review"; an editor approves or asks for changes.',
  // Tour: Tiến độ & báo cáo
  'Tiến độ và báo cáo': 'Progress and reports',
  'Báo cáo theo nhân viên, dự án; bài của tôi, bài chờ duyệt.': 'Reports by staff and project; my articles, articles awaiting review.',
  'Báo cáo': 'Reports',
  'Số bài tạo, nộp, duyệt, nghiệm thu và chi phí AI theo ngày, tuần, tháng; xem theo nhân viên hoặc theo dự án.':
    'Articles created, submitted, approved, accepted and AI cost by day, week or month; view by staff or by project.',
  'Bài của tôi': 'My articles',
  'Các bài được giao cho bạn. Bài đang chờ duyệt hiện ngay bên dưới cho người có quyền duyệt.':
    'Articles assigned to you. Articles awaiting review show right below for people who can review.',
  // Tour: Cài đặt cá nhân
  'Chi phí AI, giao diện và tài khoản': 'AI cost, appearance and account',
  'Xem chi phí AI, đổi ngôn ngữ, màu, chế độ tối, mật khẩu.': 'See AI cost; change language, colours, dark mode, password.',
  'Chi phí AI, giao diện, tài khoản': 'AI cost, appearance, account',
  'Thẻ Chi phí AI cho biết số lượt và tiền AI tháng này. Giao diện & ngôn ngữ: màu chủ đạo, chế độ tối, menu ngang hoặc dọc, bật/tắt hướng dẫn. Tài khoản: đổi mật khẩu.':
    'The AI cost tab shows AI calls and spend this month. Appearance & language: accent colour, dark mode, horizontal or vertical menu, guide on/off. Account: change your password.',
  'Tiếng Việt / English': 'Tiếng Việt / English',
  'Đổi ngôn ngữ giao diện ngay tại đây.': 'Switch the interface language right here.',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài AI, khai báo khách hàng tới viết bài và theo dõi tiến độ.':
    'Goes through the main screens in order, from setting up AI and your clients to writing articles and tracking progress.',
  'Tổng quan': 'Overview',
  'Cài đặt AI': 'AI settings',
  'Công ty & Brand Kit': 'Companies & Brand Kit',
  'Kế hoạch & viết bài': 'Planning & writing',
  'Tiến độ & báo cáo': 'Progress & reports',
  'Cài đặt cá nhân': 'Personal settings',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
