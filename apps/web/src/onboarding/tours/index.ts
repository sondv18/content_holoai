// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Content. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền ('settings.manage'...) suy từ vai trò hệ thống ở adapter.ts (permissionsOf).
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Content',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, số liệu trong ngày và danh sách việc cần làm.',
  routes: ['/'],
  steps: [
    {
      route: '/',
      title: 'Chào mừng đến HOLO Content',
      body: 'Hướng dẫn sẽ đi lần lượt qua các màn theo thứ tự làm nội dung: cài AI, khai báo khách hàng và giọng văn, lên kế hoạch, viết bài, theo dõi tiến độ. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Tổng quan, Bài viết, Công ty & dự án và Cài đặt. Bạn chỉ thấy công ty, dự án và bài mà mình được thêm vào.',
      side: 'right',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'dash-stats',
      title: 'Số liệu nhanh',
      body: 'Số bài đang viết, chờ duyệt, đã duyệt / giao / nghiệm thu và lượt gọi AI trong tháng.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const aiSetup: TourDef = {
  id: 'ai-setup',
  title: 'Cài đặt AI và người dùng',
  screen: 'Cài đặt AI',
  summary: 'Nhập API key, chọn AI mặc định, giới hạn AI tự động, thêm người dùng.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Các thẻ cài đặt',
      body: 'AI & API key, Người dùng (thêm nhân viên, đặt quyền quản trị), Chi phí AI, Giao diện & ngôn ngữ, Tài khoản.',
      side: 'bottom',
    },
    {
      target: 'settings-ai-providers',
      optional: true,
      title: 'Nhà cung cấp AI',
      body: 'Bấm "+ Thêm AI", chọn ChatGPT, Claude, Gemini, DeepSeek hoặc Grok, dán API key rồi bấm thử. Key được mã hóa trên máy chủ; nhân viên dùng AI mà không thấy key.',
      side: 'bottom',
    },
    {
      target: 'settings-ai-auto',
      optional: true,
      title: 'AI tự động',
      body: 'Giới hạn số bài AI viết tự động mỗi người mỗi ngày và số bài chạy cùng lúc, để kiểm soát chi phí.',
      side: 'top',
    },
  ],
};

const companies: TourDef = {
  id: 'companies',
  title: 'Công ty, dự án và Brand Kit',
  screen: 'Công ty & Brand Kit',
  summary: 'Thêm khách hàng, khai báo giọng văn, quy tắc, bài mẫu; tạo dự án.',
  routes: ['/companies'],
  steps: [
    {
      target: 'companies-add',
      route: '/companies',
      optional: true,
      title: 'Thêm công ty',
      body: 'Mỗi công ty là một khách hàng hoặc thương hiệu bạn viết nội dung cho.',
      side: 'bottom',
    },
    {
      target: 'companies-list',
      optional: true,
      title: 'Mở một công ty',
      body: 'Bấm vào một công ty để xem dự án, Brand Kit và thành viên. Hướng dẫn sẽ tự đi tiếp khi công ty mở ra.',
      side: 'top',
      advanceWhen: { appear: 'company-tabs' },
    },
    {
      target: 'company-tabs',
      optional: true,
      title: 'Dự án, Brand Kit, Thành viên',
      body: 'Mở thẻ Brand Kit để khai báo giọng văn, quy tắc (cụm từ bắt buộc, từ cấm), thuật ngữ và bài mẫu. AI viết mọi bài của công ty theo Brand Kit này.',
      side: 'bottom',
      advanceWhen: { appear: 'brand-kit' },
    },
    {
      target: 'brand-kit',
      optional: true,
      title: 'Brand Kit',
      body: 'Điền giọng văn và quy tắc của khách. Bài thiếu cụm từ bắt buộc hoặc dùng từ cấm sẽ bị nhắc ở bước Kiểm tra và khi gửi duyệt.',
      side: 'top',
    },
    {
      target: 'company-projects',
      optional: true,
      title: 'Dự án',
      body: 'Dự án gom bài theo chiến dịch hoặc kênh (Blog SEO, Fanpage...). Trong dự án có Bảng tiến độ, Brand Kit riêng và thành viên với vai trò Quản lý, Biên tập, Người viết, Người xem.',
      side: 'top',
    },
  ],
};

const articles: TourDef = {
  id: 'articles',
  title: 'Kế hoạch nội dung và viết bài',
  screen: 'Kế hoạch & viết bài',
  summary: 'Lập kế hoạch bằng AI, tạo bài, viết theo 5 bước, gửi duyệt.',
  routes: ['/articles'],
  steps: [
    {
      target: 'articles-plan',
      route: '/articles',
      optional: true,
      title: 'Lập kế hoạch bằng AI',
      body: 'Nhập mong muốn và từ khóa: AI đề xuất danh sách bài cần viết (tiêu đề, từ khóa, dạng bài), bạn chọn bài nào tạo luôn.',
      side: 'bottom',
    },
    {
      target: 'articles-new',
      optional: true,
      title: 'Bài viết mới',
      body: 'Tạo một bài trong dự án: chủ đề hoặc tiêu đề dự kiến, loại nội dung, từ khóa chính.',
      side: 'bottom',
    },
    {
      target: 'articles-filter',
      title: 'Tìm và lọc',
      body: 'Tìm theo tiêu đề, từ khóa; lọc theo trạng thái, dự án hoặc chỉ bài của tôi.',
      side: 'bottom',
    },
    {
      target: 'articles-table',
      optional: true,
      title: 'Mở một bài',
      body: 'Bấm vào một bài để mở màn viết bài. Hướng dẫn sẽ tự đi tiếp khi bài mở ra.',
      side: 'top',
      advanceWhen: { appear: 'editor-steps' },
    },
    {
      target: 'editor-steps',
      optional: true,
      title: '5 bước làm một bài',
      body: 'Định hướng → Dàn ý → Viết bài → Kiểm tra → Xuất & giao. AI viết theo Brand Kit; bước Kiểm tra soát quy tắc và cho AI chấm bài.',
      side: 'bottom',
    },
    {
      target: 'editor-actions',
      optional: true,
      title: 'Chọn AI và gửi duyệt',
      body: 'Chọn AI dùng để viết, bật AI tự động hoặc "Viết tự động đến hết". Viết xong bấm "Gửi duyệt"; người biên tập duyệt hoặc yêu cầu sửa.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Tiến độ và báo cáo',
  screen: 'Tiến độ & báo cáo',
  summary: 'Báo cáo theo nhân viên, dự án; bài của tôi, bài chờ duyệt.',
  routes: ['/'],
  steps: [
    {
      target: 'dash-reports',
      route: '/',
      title: 'Báo cáo',
      body: 'Số bài tạo, nộp, duyệt, nghiệm thu và chi phí AI theo ngày, tuần, tháng; xem theo nhân viên hoặc theo dự án.',
      side: 'top',
    },
    {
      target: 'dash-mine',
      title: 'Bài của tôi',
      body: 'Các bài được giao cho bạn. Bài đang chờ duyệt hiện ngay bên dưới cho người có quyền duyệt.',
      side: 'top',
    },
  ],
};

const personal: TourDef = {
  id: 'personal',
  title: 'Chi phí AI, giao diện và tài khoản',
  screen: 'Cài đặt cá nhân',
  summary: 'Xem chi phí AI, đổi ngôn ngữ, màu, chế độ tối, mật khẩu.',
  routes: ['/settings'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Chi phí AI, giao diện, tài khoản',
      body: 'Thẻ Chi phí AI cho biết số lượt và tiền AI tháng này. Giao diện & ngôn ngữ: màu chủ đạo, chế độ tối, menu ngang hoặc dọc, bật/tắt hướng dẫn. Tài khoản: đổi mật khẩu.',
      side: 'bottom',
    },
    {
      target: 'lang-switch',
      title: 'Tiếng Việt / English',
      body: 'Đổi ngôn ngữ giao diện ngay tại đây.',
      side: 'top',
    },
  ],
};

export const TOURS: TourDef[] = [welcome, aiSetup, companies, articles, reports, personal];

/**
 * Hành trình đầy đủ theo thứ tự làm nội dung: cài AI → khách hàng & Brand Kit → kế hoạch, viết bài → tiến độ → cài đặt cá nhân.
 * Màn người dùng không có quyền thì tự bỏ qua (thành viên không thấy Cài đặt AI).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài AI, khai báo khách hàng tới viết bài và theo dõi tiến độ.',
  tourIds: ['welcome', 'ai-setup', 'companies', 'articles', 'reports', 'personal'],
  autoStartRoles: ['owner', 'admin'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho quản trị, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'ai', title: 'Thêm AI và API key', tourId: 'ai-setup', fact: 'hasAi' },
  { id: 'company', title: 'Thêm công ty (khách hàng)', tourId: 'companies', fact: 'hasCompany' },
  { id: 'project', title: 'Tạo dự án', tourId: 'companies', fact: 'hasProject' },
  { id: 'article', title: 'Tạo bài viết đầu tiên', tourId: 'articles', fact: 'hasArticle' },
  { id: 'review', title: 'Gửi duyệt một bài', tourId: 'articles', fact: 'hasReview' },
  { id: 'team', title: 'Thêm người dùng', tourId: 'ai-setup', fact: 'hasTeam' },
];

/** Quyền cần có để thấy checklist người mới (quản trị). */
export const CHECKLIST_PERM = 'settings.manage';
