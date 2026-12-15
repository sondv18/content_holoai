// SPDX-License-Identifier: GPL-3.0-or-later
// Brand Kit: bộ nhận diện nội dung của công ty / dự án. Dự án ghi đè công ty theo từng mục.
import { z } from 'zod';

export const BrandKitSchema = z.object({
  /** Mô tả giọng văn tự do */
  voice: z.string().max(4000).default(''),
  /** Thang 1..5: 1 = trang trọng, 5 = thân mật */
  formality: z.number().int().min(0).max(5).default(0),
  /** Thang 1..5: 1 = phổ thông, 5 = chuyên môn */
  expertise: z.number().int().min(0).max(5).default(0),
  /** Thang 1..5: 1 = nghiêm túc, 5 = hài hước */
  humor: z.number().int().min(0).max(5).default(0),
  /** Xưng hô, vd. "chúng tôi – bạn" */
  pronoun: z.string().max(200).default(''),
  /** Chân dung khách hàng */
  audience: z.string().max(4000).default(''),
  /** USP, thông điệp chính */
  usp: z.string().max(4000).default(''),
  /** CTA được phép dùng */
  ctas: z.string().max(2000).default(''),
  /** Câu miễn trừ / pháp lý bắt buộc */
  disclaimer: z.string().max(2000).default(''),
  /** Quy tắc định dạng theo kênh */
  channelRules: z.string().max(4000).default(''),
});
export type BrandKit = z.infer<typeof BrandKitSchema>;

export const EMPTY_BRAND: BrandKit = BrandKitSchema.parse({});

/** Gộp Brand Kit: mục nào dự án để trống (chuỗi rỗng / 0) thì lấy của công ty. */
export function mergeBrand(company: Partial<BrandKit> | null, project: Partial<BrandKit> | null): BrandKit {
  const c = BrandKitSchema.parse(company ?? {});
  const p = BrandKitSchema.parse(project ?? {});
  const out = { ...c };
  for (const k of Object.keys(p) as (keyof BrandKit)[]) {
    const v = p[k];
    if (typeof v === 'string' ? v.trim() !== '' : v !== 0) (out as any)[k] = v;
  }
  return out;
}

export const SCALE_LABELS = {
  formality: ['', 'Rất trang trọng', 'Trang trọng', 'Cân bằng', 'Gần gũi', 'Rất thân mật'],
  expertise: ['', 'Rất phổ thông', 'Phổ thông', 'Cân bằng', 'Chuyên môn', 'Rất chuyên sâu'],
  humor: ['', 'Rất nghiêm túc', 'Nghiêm túc', 'Cân bằng', 'Vui vẻ', 'Hài hước'],
} as const;

export type RuleKind = 'banned_word' | 'required_phrase' | 'instruction';
export type RuleSeverity = 'error' | 'warning' | 'info';

export const RULE_KIND_LABELS: Record<RuleKind, string> = {
  banned_word: 'Từ / cụm từ cấm',
  required_phrase: 'Câu bắt buộc có',
  instruction: 'Quy tắc viết (AI đọc)',
};
