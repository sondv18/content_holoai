// SPDX-License-Identifier: GPL-3.0-or-later
// Nhà cung cấp AI và các thao tác AI trong quy trình viết bài.

export type AiProviderKind = 'openai' | 'gemini' | 'openai_compatible';

export const AI_PROVIDER_KINDS: { id: AiProviderKind; label: string; defaultBaseUrl: string; hint: string }[] = [
  { id: 'openai', label: 'OpenAI', defaultBaseUrl: 'https://api.openai.com/v1', hint: 'Lấy key tại platform.openai.com → API keys' },
  { id: 'gemini', label: 'Google Gemini', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', hint: 'Lấy key tại aistudio.google.com → Get API key' },
  {
    id: 'openai_compatible',
    label: 'Tương thích OpenAI (Ollama, OpenRouter…)',
    defaultBaseUrl: 'http://127.0.0.1:11434/v1',
    hint: 'Nhập địa chỉ API dạng …/v1. Ollama trên máy không cần key.',
  },
];

/** Các thao tác AI. */
export type AiTask =
  | 'titles' // gợi ý tiêu đề + góc tiếp cận
  | 'outline' // sinh dàn ý
  | 'write_all' // viết cả bài theo dàn ý
  | 'write_section' // viết một mục
  | 'rewrite' // sửa đoạn đang chọn theo yêu cầu
  | 'meta' // meta title + description
  | 'review' // kiểm tra bài theo quy tắc + giọng văn
  | 'brand_from_samples'; // đề xuất Brand Kit từ bài mẫu

export const AI_TASK_LABELS: Record<AiTask, string> = {
  titles: 'Gợi ý tiêu đề',
  outline: 'Lập dàn ý',
  write_all: 'Viết cả bài',
  write_section: 'Viết một mục',
  rewrite: 'Viết lại đoạn chọn',
  meta: 'Meta title & description',
  review: 'Kiểm tra bằng AI',
  brand_from_samples: 'Phân tích giọng văn từ bài mẫu',
};

/** Yêu cầu nhanh cho thanh AI khi chọn đoạn văn. */
export const REWRITE_PRESETS: { id: string; label: string; instruction: string }[] = [
  { id: 'improve', label: 'Viết hay hơn', instruction: 'Viết lại cho mượt, rõ ý và cuốn hút hơn, giữ nguyên ý.' },
  { id: 'shorter', label: 'Ngắn hơn', instruction: 'Rút gọn còn khoảng một nửa, giữ ý chính.' },
  { id: 'longer', label: 'Dài hơn', instruction: 'Viết dài hơn, thêm chi tiết, ví dụ cụ thể.' },
  { id: 'simpler', label: 'Dễ hiểu hơn', instruction: 'Viết lại bằng ngôn ngữ đơn giản, câu ngắn.' },
  { id: 'fix', label: 'Sửa chính tả', instruction: 'Chỉ sửa lỗi chính tả, ngữ pháp, dấu câu. Không đổi ý và giọng văn.' },
  { id: 'brand', label: 'Đúng giọng thương hiệu', instruction: 'Viết lại cho đúng giọng văn và quy tắc của thương hiệu.' },
];

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}
