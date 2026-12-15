// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất bài viết (JSON TipTap) ra file Word .docx.
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  TextRun,
  BorderStyle,
  type ParagraphChild,
} from 'docx';
import type { DocNode } from '@ch/shared';

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4];
const FONT = 'Arial';

function runs(nodes: DocNode[] | undefined): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const n of nodes ?? []) {
    if (n.type === 'hardBreak') {
      out.push(new TextRun({ text: '', break: 1 }));
      continue;
    }
    if (n.type !== 'text') continue;
    const marks = new Set((n.marks ?? []).map((m) => m.type));
    const link = n.marks?.find((m) => m.type === 'link')?.attrs?.href as string | undefined;
    const run = new TextRun({
      text: n.text ?? '',
      bold: marks.has('bold'),
      italics: marks.has('italic'),
      strike: marks.has('strike'),
      underline: marks.has('underline') || link ? {} : undefined,
      color: link ? '1D4ED8' : undefined,
      font: marks.has('code') ? 'Consolas' : undefined,
    });
    out.push(link ? new ExternalHyperlink({ link, children: [run] }) : run);
  }
  return out;
}

export interface DocxMeta {
  title: string;
  primaryKeyword?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  company?: string;
  project?: string;
}

export async function docToDocx(doc: DocNode, meta: DocxMeta, withMeta: boolean): Promise<Buffer> {
  const children: Paragraph[] = [];
  let olInstance = 0;

  if (withMeta) {
    const info: [string, string | null | undefined][] = [
      ['Công ty / dự án', [meta.company, meta.project].filter(Boolean).join(' / ')],
      ['Từ khóa chính', meta.primaryKeyword],
      ['Meta title', meta.metaTitle],
      ['Meta description', meta.metaDescription],
    ];
    for (const [k, v] of info) {
      if (!v) continue;
      children.push(new Paragraph({ children: [new TextRun({ text: `${k}: `, bold: true, color: '475569' }), new TextRun({ text: v, color: '475569' })] }));
    }
    children.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 } }, spacing: { after: 240 } }));
  }

  const block = (n: DocNode, listLevel = 0) => {
    switch (n.type) {
      case 'paragraph':
        children.push(new Paragraph({ children: runs(n.content), spacing: { after: 160 } }));
        break;
      case 'heading': {
        const lv = Math.min(Math.max(Number(n.attrs?.level ?? 2), 1), 4);
        children.push(new Paragraph({ heading: HEADINGS[lv - 1], children: runs(n.content) }));
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const instance = n.type === 'orderedList' ? ++olInstance : 0;
        for (const li of n.content ?? []) {
          for (const [j, c] of (li.content ?? []).entries()) {
            if (c.type === 'paragraph') {
              children.push(
                new Paragraph({
                  children: runs(c.content),
                  ...(j === 0
                    ? n.type === 'orderedList'
                      ? { numbering: { reference: 'ol', level: Math.min(listLevel, 2), instance } }
                      : { numbering: { reference: 'ul', level: Math.min(listLevel, 2) } }
                    : { indent: { left: 720 * (listLevel + 1) } }),
                  spacing: { after: 80 },
                }),
              );
            } else block(c, listLevel + 1);
          }
        }
        break;
      }
      case 'blockquote':
        for (const c of n.content ?? []) {
          children.push(
            new Paragraph({
              children: runs(c.content).map((r) => r),
              indent: { left: 567 },
              border: { left: { style: BorderStyle.SINGLE, size: 18, color: 'A5B4FC', space: 8 } },
              spacing: { after: 160 },
            }),
          );
        }
        break;
      case 'horizontalRule':
        children.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'CBD5E1', space: 4 } } }));
        break;
      case 'codeBlock':
        children.push(new Paragraph({ children: [new TextRun({ text: (n.content ?? []).map((c) => c.text ?? '').join(''), font: 'Consolas' })] }));
        break;
      default:
        for (const c of n.content ?? []) block(c, listLevel);
    }
  };
  for (const n of doc.content ?? []) block(n);

  const lvl = (format: (typeof LevelFormat)[keyof typeof LevelFormat], texts: string[]) =>
    texts.map((text, level) => ({
      level,
      format,
      text,
      alignment: AlignmentType.START,
      style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
    }));

  const d = new Document({
    creator: 'Content HoloAI',
    title: meta.title,
    styles: {
      default: { document: { run: { font: FONT, size: 24 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 36, bold: true }, paragraph: { spacing: { before: 240, after: 160 }, keepNext: true } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 30, bold: true }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true } },
        { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONT, size: 24, bold: true }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true } },
      ],
    },
    numbering: {
      config: [
        { reference: 'ul', levels: lvl(LevelFormat.BULLET, ['•', '◦', '▪']) },
        { reference: 'ol', levels: lvl(LevelFormat.DECIMAL, ['%1.', '%2.', '%3.']) },
      ],
    },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children }],
  });
  return Packer.toBuffer(d);
}
