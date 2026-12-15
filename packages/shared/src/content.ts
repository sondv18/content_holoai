// SPDX-License-Identifier: GPL-3.0-or-later
// Loại nội dung, trạng thái bài, các bước quy trình.

export type ContentTypeId = 'blog_seo' | 'facebook' | 'product' | 'email' | 'landing' | 'press';

export interface ContentTypeDef {
  id: ContentTypeId;
  name: string;
  /** Độ dài gợi ý (số chữ) */
  words: number;
  /** Gợi ý cấu trúc cho AI */
  structure: string;
}

export const CONTENT_TYPES: ContentTypeDef[] = [
  {
    id: 'blog_seo',
    name: 'Bài blog chuẩn SEO',
    words: 1200,
    structure: 'Tiêu đề H1 chứa từ khóa chính; sapo 2-3 câu; 4-7 mục H2, có H3 khi cần; đoạn văn ngắn 2-4 câu; kết bài có CTA.',
  },
  {
    id: 'facebook',
    name: 'Bài Facebook / mạng xã hội',
    words: 200,
    structure: 'Câu mở đầu gây chú ý (hook); 3-5 đoạn rất ngắn; có thể dùng gạch đầu dòng; CTA rõ ràng; 3-5 hashtag cuối bài.',
  },
  {
    id: 'product',
    name: 'Mô tả sản phẩm',
    words: 300,
    structure: 'Câu giới thiệu lợi ích chính; danh sách đặc điểm nổi bật; thông số; ai nên dùng; CTA mua hàng.',
  },
  {
    id: 'email',
    name: 'Email marketing',
    words: 250,
    structure: 'Gợi ý 3 dòng tiêu đề email; lời chào; nội dung chính ngắn gọn; một CTA duy nhất; chữ ký.',
  },
  {
    id: 'landing',
    name: 'Landing page',
    words: 600,
    structure: 'Tiêu đề lớn + tiêu đề phụ; vấn đề của khách; giải pháp; lợi ích; bằng chứng xã hội; câu hỏi thường gặp; CTA lặp lại.',
  },
  {
    id: 'press',
    name: 'Thông cáo báo chí',
    words: 600,
    structure: 'Tiêu đề; địa điểm và ngày; đoạn mở đầu trả lời Ai-Cái gì-Khi nào-Ở đâu-Tại sao; trích dẫn người đại diện; thông tin doanh nghiệp.',
  },
];

export const contentType = (id: string): ContentTypeDef => CONTENT_TYPES.find((c) => c.id === id) ?? CONTENT_TYPES[0]!;

export type ArticleStatus = 'idea' | 'drafting' | 'in_review' | 'changes_requested' | 'approved' | 'delivered' | 'accepted' | 'archived';

export const ARTICLE_STATUSES: { id: ArticleStatus; label: string; color: string }[] = [
  { id: 'idea', label: 'Ý tưởng', color: 'slate' },
  { id: 'drafting', label: 'Đang viết', color: 'blue' },
  { id: 'in_review', label: 'Chờ duyệt', color: 'amber' },
  { id: 'changes_requested', label: 'Cần sửa', color: 'red' },
  { id: 'approved', label: 'Đã duyệt', color: 'emerald' },
  { id: 'delivered', label: 'Đã giao', color: 'violet' },
  { id: 'accepted', label: 'Đã nghiệm thu', color: 'teal' },
  { id: 'archived', label: 'Lưu trữ', color: 'slate' },
];

/** Trạng thái được nghiệm thu (bài đã viết xong). */
export const ACCEPTABLE_STATUSES: ArticleStatus[] = ['in_review', 'approved', 'delivered'];

export const statusLabel = (s: string) => ARTICLE_STATUSES.find((x) => x.id === s)?.label ?? s;

/** Các bước làm bài (giai đoạn 1 dùng 5 bước; Từ khóa, Phân tích, Kiểm tra mở rộng ở giai đoạn 3). */
export type ArticleStep = 'brief' | 'outline' | 'write' | 'check' | 'export';

export const ARTICLE_STEPS: { id: ArticleStep; label: string }[] = [
  { id: 'brief', label: 'Định hướng' },
  { id: 'outline', label: 'Dàn ý' },
  { id: 'write', label: 'Viết bài' },
  { id: 'check', label: 'Kiểm tra' },
  { id: 'export', label: 'Xuất & giao' },
];
