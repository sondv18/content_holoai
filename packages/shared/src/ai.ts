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

/**
 * AI mẫu cài sẵn (chưa có key). Mỗi AI hai model: model chính (viết bài) và model nhanh, rẻ (gợi ý tiêu đề, meta);
 * người viết chọn được cả hai. Tên model đổi theo thời gian: quản trị bấm "Lấy danh sách model" để cập nhật.
 * Giá để 0: quản trị nhập theo bảng giá hiện hành của nhà cung cấp.
 */
export const AI_PRESETS: { kind: AiProviderKind; name: string; baseUrl: string | null; defaultModel: string; fastModel: string; hint: string }[] = [
  { kind: 'openai', name: 'ChatGPT (OpenAI)', baseUrl: null, defaultModel: 'gpt-5', fastModel: 'gpt-5-mini', hint: 'Lấy key tại platform.openai.com → API keys' },
  { kind: 'gemini', name: 'Google Gemini', baseUrl: null, defaultModel: 'gemini-2.5-pro', fastModel: 'gemini-2.5-flash', hint: 'Lấy key tại aistudio.google.com → Get API key' },
  { kind: 'openai_compatible', name: 'Claude (Anthropic)', baseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-5-5', fastModel: 'claude-haiku-5-5', hint: 'Lấy key tại console.anthropic.com → API keys' },
  { kind: 'openai_compatible', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat', fastModel: 'deepseek-reasoner', hint: 'Lấy key tại platform.deepseek.com → API keys' },
  { kind: 'openai_compatible', name: 'Grok (xAI)', baseUrl: 'https://api.x.ai/v1', defaultModel: 'grok-4', fastModel: 'grok-3-mini', hint: 'Lấy key tại console.x.ai → API keys' },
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
  | 'brand_from_samples' // đề xuất Brand Kit từ bài mẫu
  | 'plan' // lập kế hoạch nội dung: danh sách bài cần viết + từ khóa
  | 'fix'; // AI tự động: sửa các lỗi quy tắc còn lại trong cả bài

export const AI_TASK_LABELS: Record<AiTask, string> = {
  titles: 'Gợi ý tiêu đề',
  outline: 'Lập dàn ý',
  write_all: 'Viết cả bài',
  write_section: 'Viết một mục',
  rewrite: 'Viết lại đoạn chọn',
  meta: 'Meta title & description',
  review: 'Kiểm tra bằng AI',
  brand_from_samples: 'Phân tích giọng văn từ bài mẫu',
  plan: 'Lập kế hoạch nội dung',
  fix: 'Sửa lỗi quy tắc',
};

/** Ý định tìm kiếm của một bài trong kế hoạch nội dung. */
export const SEARCH_INTENTS = ['thông tin', 'so sánh', 'mua hàng', 'điều hướng'] as const;

/** Một bài AI đề xuất trong kế hoạch nội dung. */
export interface PlanItem {
  title: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  contentType: string;
  intent: string;
  pillar: string;
  angle: string;
  goal: string;
  priority: number;
}

/** Chuẩn hóa kết quả JSON AI trả về (thiếu trường, sai kiểu) thành danh sách bài dùng được. */
export function normalizePlan(json: unknown, validTypes: string[]): { summary: string; items: PlanItem[] } {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, any>;
  const s = (v: unknown, n = 500) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const raw: any[] = Array.isArray(o.articles) ? o.articles : Array.isArray(json) ? (json as any[]) : [];
  const items = raw
    .map((x): PlanItem => {
      const kws = Array.isArray(x?.secondaryKeywords) ? x.secondaryKeywords : typeof x?.secondaryKeywords === 'string' ? x.secondaryKeywords.split(',') : [];
      const ct = s(x?.contentType, 40);
      const pr = Number(x?.priority);
      return {
        title: s(x?.title, 300),
        primaryKeyword: s(x?.primaryKeyword, 200),
        secondaryKeywords: kws.map((k: unknown) => s(k, 100)).filter(Boolean).slice(0, 12),
        contentType: validTypes.includes(ct) ? ct : validTypes[0]!,
        intent: s(x?.intent, 40),
        pillar: s(x?.pillar, 120),
        angle: s(x?.angle, 1000),
        goal: s(x?.goal, 1000),
        priority: pr >= 1 && pr <= 3 ? Math.round(pr) : 2,
      };
    })
    .filter((x) => x.title);
  return { summary: s(o.summary, 3000), items };
}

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
