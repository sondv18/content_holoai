// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm tra bài bằng máy (không tốn AI): từ cấm, câu bắt buộc, thuật ngữ, độ dài, từ khóa.
import { countWords, normalizeSearch } from './text.ts';
import type { RuleKind, RuleSeverity } from './brand.ts';

export interface CheckRule {
  id: string;
  kind: RuleKind;
  content: string;
  severity: RuleSeverity;
  enabled: boolean;
}
export interface CheckTerm {
  term: string;
  wrong: string;
}
export interface CheckInput {
  title: string;
  text: string;
  headings: { level: number; text: string }[];
  metaTitle?: string | null;
  metaDescription?: string | null;
  primaryKeyword?: string | null;
  targetWords?: number | null;
  rules: CheckRule[];
  glossary: CheckTerm[];
}
export interface CheckIssue {
  code: string;
  severity: RuleSeverity;
  message: string;
  /** Đoạn chữ cần tìm trong bài để bôi đậm / nhảy tới */
  match?: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Tìm cụm từ không phân biệt hoa thường, theo ranh giới chữ (Unicode). */
function findPhrase(text: string, phrase: string): string[] {
  const p = phrase.trim();
  if (!p) return [];
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(p)}(?![\\p{L}\\p{N}])`, 'giu');
  return text.match(re) ?? [];
}

function splitList(s: string): string[] {
  return s
    .split(/[\n,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function runChecks(i: CheckInput): CheckIssue[] {
  const issues: CheckIssue[] = [];
  const full = [i.title, i.text].join('\n');

  for (const r of i.rules) {
    if (!r.enabled) continue;
    if (r.kind === 'banned_word') {
      for (const w of splitList(r.content)) {
        const hits = findPhrase(full, w);
        if (hits.length) issues.push({ code: 'banned_word', severity: r.severity, message: `Có từ cấm "${w}" (${hits.length} lần)`, match: hits[0] });
      }
    } else if (r.kind === 'required_phrase') {
      if (!normalizeSearch(full).includes(normalizeSearch(r.content))) {
        issues.push({ code: 'required_phrase', severity: r.severity, message: `Thiếu câu bắt buộc: "${r.content.slice(0, 120)}"` });
      }
    }
  }

  for (const g of i.glossary) {
    for (const w of splitList(g.wrong)) {
      const hits = findPhrase(full, w).filter((h) => h !== g.term);
      if (hits.length) issues.push({ code: 'glossary', severity: 'warning', message: `Viết "${hits[0]}" → nên viết "${g.term}"`, match: hits[0] });
    }
  }

  const words = countWords(i.text);
  if (i.targetWords && i.targetWords > 0) {
    if (words < i.targetWords * 0.8) issues.push({ code: 'too_short', severity: 'warning', message: `Bài ${words} chữ, ngắn hơn mục tiêu ${i.targetWords} chữ` });
    if (words > i.targetWords * 1.5) issues.push({ code: 'too_long', severity: 'info', message: `Bài ${words} chữ, dài hơn nhiều so với mục tiêu ${i.targetWords} chữ` });
  }

  const kw = i.primaryKeyword?.trim();
  if (kw) {
    const nk = normalizeSearch(kw);
    if (!normalizeSearch(i.title).includes(nk)) issues.push({ code: 'kw_title', severity: 'warning', message: `Tiêu đề chưa có từ khóa chính "${kw}"` });
    if (i.headings.length && !i.headings.some((h) => h.level >= 2 && normalizeSearch(h.text).includes(nk)))
      issues.push({ code: 'kw_heading', severity: 'info', message: 'Chưa có tiêu đề mục (H2/H3) nào chứa từ khóa chính' });
    const firstPara = i.text.split(/\n{2,}/).find((p) => countWords(p) > 15) ?? '';
    if (firstPara && !normalizeSearch(firstPara).includes(nk)) issues.push({ code: 'kw_intro', severity: 'info', message: 'Đoạn mở đầu chưa có từ khóa chính' });
    const count = (normalizeSearch(i.text).match(new RegExp(esc(nk), 'g')) ?? []).length;
    const density = words ? (count * countWords(kw) * 100) / words : 0;
    if (words > 200 && density < 0.5) issues.push({ code: 'kw_density_low', severity: 'info', message: `Mật độ từ khóa ${density.toFixed(1)}% (nên 0,5–2%)` });
    if (density > 3) issues.push({ code: 'kw_density_high', severity: 'warning', message: `Mật độ từ khóa ${density.toFixed(1)}% quá cao, dễ bị coi là nhồi từ khóa` });
  }

  if (i.metaTitle) {
    const n = i.metaTitle.length;
    if (n < 30 || n > 65) issues.push({ code: 'meta_title', severity: 'info', message: `Meta title ${n} ký tự (nên 50–60)` });
  }
  if (i.metaDescription) {
    const n = i.metaDescription.length;
    if (n < 120 || n > 165) issues.push({ code: 'meta_desc', severity: 'info', message: `Meta description ${n} ký tự (nên 140–160)` });
  }

  const longPara = i.text.split(/\n+/).find((p) => countWords(p) > 150);
  if (longPara) issues.push({ code: 'long_paragraph', severity: 'info', message: 'Có đoạn văn dài hơn 150 chữ, nên tách nhỏ', match: longPara.slice(0, 40) });

  const order: Record<RuleSeverity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}
