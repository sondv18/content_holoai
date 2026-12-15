// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung bài viết lưu dạng JSON của trình soạn thảo TipTap (ProseMirror).
// Các hàm ở đây chuyển JSON đó sang Markdown / HTML / văn bản thuần, và Markdown (AI trả về) sang HTML.
import { escapeHtml } from './text.ts';

export interface DocMark {
  type: string;
  attrs?: Record<string, any>;
}
export interface DocNode {
  type: string;
  attrs?: Record<string, any>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

export const EMPTY_DOC: DocNode = { type: 'doc', content: [{ type: 'paragraph' }] };

// ---------- Markdown -> HTML (đủ dùng cho văn bản AI sinh ra)

function inlineMd(s: string): string {
  let h = escapeHtml(s);
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  h = h.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  h = h.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  h = h.replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1<em>$2</em>');
  return h;
}

export function mdToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  let quote: string[] = [];
  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inlineMd).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li><p>${inlineMd(i)}</p></li>`).join('')}</${list.tag}>`);
    list = null;
  };
  const flushQuote = () => {
    if (quote.length) out.push(`<blockquote><p>${quote.map(inlineMd).join('<br>')}</p></blockquote>`);
    quote = [];
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^```/.test(line)) continue;
    let m: RegExpExecArray | null;
    if (!line.trim()) {
      flushAll();
    } else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      flushAll();
      const lv = Math.min(m[1]!.length, 4);
      out.push(`<h${lv}>${inlineMd(m[2]!.replace(/\s*#+\s*$/, ''))}</h${lv}>`);
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushAll();
      out.push('<hr>');
    } else if ((m = /^\s*[-*+•]\s+(.*)$/.exec(line))) {
      flushPara();
      flushQuote();
      if (list && list.tag !== 'ul') flushList();
      list ??= { tag: 'ul', items: [] };
      list.items.push(m[1]!);
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      flushQuote();
      if (list && list.tag !== 'ol') flushList();
      list ??= { tag: 'ol', items: [] };
      list.items.push(m[1]!);
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      flushPara();
      flushList();
      quote.push(m[1]!);
    } else {
      flushList();
      flushQuote();
      para.push(line.trim());
    }
  }
  flushAll();
  return out.join('\n');
}

// ---------- JSON -> các định dạng

function markText(n: DocNode, wrap: (text: string, mark: DocMark) => string): string {
  let t = n.text ?? '';
  for (const m of n.marks ?? []) t = wrap(t, m);
  return t;
}

function inlineChildren(n: DocNode, f: (c: DocNode) => string): string {
  return (n.content ?? []).map(f).join('');
}

export function docToHtml(doc: DocNode): string {
  const inl = (c: DocNode): string => {
    if (c.type === 'hardBreak') return '<br>';
    if (c.type !== 'text') return '';
    return markText({ ...c, text: escapeHtml(c.text ?? '') }, (t, m) => {
      switch (m.type) {
        case 'bold':
          return `<strong>${t}</strong>`;
        case 'italic':
          return `<em>${t}</em>`;
        case 'underline':
          return `<u>${t}</u>`;
        case 'strike':
          return `<s>${t}</s>`;
        case 'code':
          return `<code>${t}</code>`;
        case 'link':
          return `<a href="${escapeHtml(String(m.attrs?.href ?? ''))}">${t}</a>`;
        default:
          return t;
      }
    });
  };
  const blk = (n: DocNode): string => {
    switch (n.type) {
      case 'doc':
        return (n.content ?? []).map(blk).join('\n');
      case 'paragraph':
        return `<p>${inlineChildren(n, inl)}</p>`;
      case 'heading': {
        const lv = Math.min(Math.max(Number(n.attrs?.level ?? 2), 1), 6);
        return `<h${lv}>${inlineChildren(n, inl)}</h${lv}>`;
      }
      case 'bulletList':
        return `<ul>${(n.content ?? []).map(blk).join('')}</ul>`;
      case 'orderedList':
        return `<ol>${(n.content ?? []).map(blk).join('')}</ol>`;
      case 'listItem':
        return `<li>${(n.content ?? []).map((c) => (c.type === 'paragraph' ? inlineChildren(c, inl) : blk(c))).join('')}</li>`;
      case 'blockquote':
        return `<blockquote>${(n.content ?? []).map(blk).join('')}</blockquote>`;
      case 'horizontalRule':
        return '<hr>';
      case 'codeBlock':
        return `<pre><code>${escapeHtml(inlineChildren(n, (c) => c.text ?? ''))}</code></pre>`;
      default:
        return (n.content ?? []).map(blk).join('');
    }
  };
  return blk(doc);
}

export function docToMarkdown(doc: DocNode): string {
  const inl = (c: DocNode): string => {
    if (c.type === 'hardBreak') return '  \n';
    if (c.type !== 'text') return '';
    return markText(c, (t, m) => {
      switch (m.type) {
        case 'bold':
          return `**${t}**`;
        case 'italic':
          return `*${t}*`;
        case 'strike':
          return `~~${t}~~`;
        case 'code':
          return `\`${t}\``;
        case 'link':
          return `[${t}](${m.attrs?.href ?? ''})`;
        default:
          return t;
      }
    });
  };
  const blk = (n: DocNode, indent = ''): string => {
    switch (n.type) {
      case 'doc':
        return (n.content ?? []).map((c) => blk(c)).filter((s) => s !== '').join('\n\n');
      case 'paragraph':
        return indent + inlineChildren(n, inl);
      case 'heading':
        return '#'.repeat(Number(n.attrs?.level ?? 2)) + ' ' + inlineChildren(n, inl);
      case 'bulletList':
      case 'orderedList':
        return (n.content ?? [])
          .map((li, i) => {
            const bullet = n.type === 'bulletList' ? '- ' : `${i + 1}. `;
            const parts = (li.content ?? []).map((c, j) => (j === 0 && c.type === 'paragraph' ? inlineChildren(c, inl) : blk(c, indent + '   ')));
            return indent + bullet + parts.join('\n');
          })
          .join('\n');
      case 'blockquote':
        return (n.content ?? []).map((c) => '> ' + blk(c)).join('\n>\n');
      case 'horizontalRule':
        return '---';
      case 'codeBlock':
        return '```\n' + inlineChildren(n, (c) => c.text ?? '') + '\n```';
      default:
        return (n.content ?? []).map((c) => blk(c, indent)).join('\n');
    }
  };
  return blk(doc).trim() + '\n';
}

export interface PlainOptions {
  /** 'upper' = tiêu đề viết HOA (hợp Facebook/Zalo); 'plain' = giữ nguyên */
  headings?: 'upper' | 'plain';
  /** Ký tự đầu dòng cho danh sách */
  bullet?: string;
}

export function docToPlain(doc: DocNode, o: PlainOptions = {}): string {
  const bullet = o.bullet ?? '• ';
  const inl = (c: DocNode): string => (c.type === 'hardBreak' ? '\n' : (c.text ?? ''));
  const blk = (n: DocNode): string => {
    switch (n.type) {
      case 'doc':
        return (n.content ?? []).map(blk).filter((s) => s !== '').join('\n\n');
      case 'paragraph':
        return inlineChildren(n, inl);
      case 'heading': {
        const t = inlineChildren(n, inl);
        return o.headings === 'upper' ? t.toLocaleUpperCase('vi') : t;
      }
      case 'bulletList':
      case 'orderedList':
        return (n.content ?? [])
          .map((li, i) => (n.type === 'bulletList' ? bullet : `${i + 1}. `) + (li.content ?? []).map(blk).join('\n'))
          .join('\n');
      case 'horizontalRule':
        return '———';
      default:
        return (n.content ?? []).map(blk).join('\n');
    }
  };
  return blk(doc).trim();
}

/** Toàn bộ chữ trong bài (dùng để đếm chữ, kiểm tra quy tắc). */
export function docText(doc: DocNode | null | undefined): string {
  if (!doc) return '';
  return docToPlain(doc, { headings: 'plain', bullet: '' });
}

/** Danh sách tiêu đề trong bài: [{level, text}] */
export function docHeadings(doc: DocNode | null | undefined): { level: number; text: string }[] {
  const out: { level: number; text: string }[] = [];
  const walk = (n: DocNode) => {
    if (n.type === 'heading') out.push({ level: Number(n.attrs?.level ?? 2), text: (n.content ?? []).map((c) => c.text ?? '').join('') });
    (n.content ?? []).forEach(walk);
  };
  if (doc) walk(doc);
  return out;
}

// ---------- Markdown -> JSON TipTap (máy chủ tự viết bài, không qua trình soạn thảo)

function inlineDoc(s: string): DocNode[] {
  const out: DocNode[] = [];
  const re = /\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(?<![*\w])\*([^*\s][^*]*)\*(?!\*)|(?<!\w)_([^_\s][^_]*)_(?!\w)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  const text = (t: string, marks?: DocMark[]) => t && out.push(marks ? { type: 'text', text: t, marks } : { type: 'text', text: t });
  while ((m = re.exec(s))) {
    text(s.slice(last, m.index));
    if (m[1] ?? m[2]) text((m[1] ?? m[2])!, [{ type: 'bold' }]);
    else if (m[3]) text(m[3], [{ type: 'code' }]);
    else if (m[4]) text(m[4], [{ type: 'link', attrs: { href: m[5] } }]);
    else if (m[6] ?? m[7]) text((m[6] ?? m[7])!, [{ type: 'italic' }]);
    last = m.index + m[0].length;
  }
  text(s.slice(last));
  return out;
}

function paraDoc(lines: string[]): DocNode {
  const content: DocNode[] = [];
  lines.forEach((l, i) => {
    if (i) content.push({ type: 'hardBreak' });
    content.push(...inlineDoc(l));
  });
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
}

export function mdToDoc(md: string): DocNode {
  const blocks: DocNode[] = [];
  let para: string[] = [];
  let list: { type: 'bulletList' | 'orderedList'; items: string[] } | null = null;
  let quote: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(paraDoc(para));
    para = [];
    if (list) blocks.push({ type: list.type, content: list.items.map((i) => ({ type: 'listItem', content: [paraDoc([i])] })) });
    list = null;
    if (quote.length) blocks.push({ type: 'blockquote', content: [paraDoc(quote)] });
    quote = [];
  };
  for (const raw of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    if (/^```/.test(line)) continue;
    let m: RegExpExecArray | null;
    if (!line.trim()) flush();
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) {
      flush();
      blocks.push({ type: 'heading', attrs: { level: Math.min(m[1]!.length, 4) }, content: inlineDoc(m[2]!.replace(/\s*#+\s*$/, '')) });
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flush();
      blocks.push({ type: 'horizontalRule' });
    } else if ((m = /^\s*([-*+•]|\d+[.)])\s+(.*)$/.exec(line))) {
      const type = /\d/.test(m[1]!) ? 'orderedList' : 'bulletList';
      if (para.length || quote.length || (list && list.type !== type)) flush();
      list ??= { type, items: [] };
      list.items.push(m[2]!);
    } else if ((m = /^>\s?(.*)$/.exec(line))) {
      if (para.length || list) flush();
      quote.push(m[1]!);
    } else {
      if (list || quote.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
}
