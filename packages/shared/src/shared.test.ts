// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { countWords, docToMarkdown, docToPlain, mdToHtml, mergeBrand, normalizeSearch, runChecks } from './index.ts';
import { higherRole, roleAllows } from './roles.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Máy lọc nước RO, 10 lõi — rất tốt!')).toBe(8);
  });

  it('Markdown → HTML', () => {
    const h = mdToHtml('# Tiêu đề\n\nĐoạn **đậm** và *nghiêng* <script>.\n\n- a\n- b\n\n1. x\n2. y\n\n> trích\n\n[link](https://a.vn)');
    expect(h).toContain('<h1>Tiêu đề</h1>');
    expect(h).toContain('<strong>đậm</strong>');
    expect(h).toContain('<em>nghiêng</em>');
    expect(h).toContain('&lt;script&gt;');
    expect(h).toContain('<ul><li><p>a</p></li><li><p>b</p></li></ul>');
    expect(h).toContain('<ol>');
    expect(h).toContain('<blockquote>');
    expect(h).toContain('<a href="https://a.vn">link</a>');
  });

  it('JSON → Markdown / văn bản thuần', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Lợi ích' }] },
        { type: 'orderedList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Một' }] }] }] },
      ],
    };
    expect(docToMarkdown(doc)).toBe('## Lợi ích\n\n1. Một\n');
    expect(docToPlain(doc, { headings: 'upper' })).toBe('LỢI ÍCH\n\n1. Một');
  });

  it('gộp Brand Kit: dự án ghi đè mục có giá trị', () => {
    const m = mergeBrand({ voice: 'A', pronoun: 'tôi – bạn', formality: 2 }, { voice: '', pronoun: 'mình – bạn', formality: 0 });
    expect(m).toMatchObject({ voice: 'A', pronoun: 'mình – bạn', formality: 2 });
  });

  it('phân quyền', () => {
    expect(roleAllows('writer', 'write')).toBe(true);
    expect(roleAllows('writer', 'review')).toBe(false);
    expect(roleAllows('editor', 'review')).toBe(true);
    expect(roleAllows('viewer', 'use_ai')).toBe(false);
    expect(higherRole('writer', 'editor')).toBe('editor');
    expect(higherRole(null, 'viewer')).toBe('viewer');
  });

  it('kiểm tra quy tắc: từ cấm theo ranh giới chữ, câu bắt buộc, thuật ngữ, từ khóa', () => {
    const issues = runChecks({
      title: 'Bí quyết chăm da',
      text: 'Sản phẩm số 1 thị trường. Số 10 không tính. Dùng Iphone.',
      headings: [],
      primaryKeyword: 'kem chống nắng',
      rules: [
        { id: '1', kind: 'banned_word', content: 'số 1', severity: 'error', enabled: true },
        { id: '2', kind: 'required_phrase', content: 'Sản phẩm không phải là thuốc', severity: 'error', enabled: true },
        { id: '3', kind: 'banned_word', content: 'tắt', severity: 'error', enabled: false },
      ],
      glossary: [{ term: 'iPhone', wrong: 'Iphone' }],
    });
    const codes = issues.map((i) => i.code);
    expect(issues.filter((i) => i.code === 'banned_word')).toHaveLength(1);
    expect(issues.find((i) => i.code === 'banned_word')!.message).toContain('(1 lần)');
    expect(codes).toContain('required_phrase');
    expect(codes).toContain('glossary');
    expect(codes).toContain('kw_title');
    expect(issues[0]!.severity).toBe('error');
  });
});
