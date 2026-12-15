// SPDX-License-Identifier: GPL-3.0-or-later
// Trình soạn thảo TipTap + thanh công cụ + thanh AI nổi khi chọn đoạn văn.
import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Sparkles,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import { REWRITE_PRESETS, type DocNode } from '@ch/shared';
import { t } from '../lib/i18n.ts';
import { cx } from '../components/ui.tsx';

export type { Editor };

export function useArticleEditor(initial: DocNode, editable: boolean, onChange: (doc: DocNode) => void) {
  const cb = useRef(onChange);
  cb.current = onChange;
  return useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false, autolink: true } }),
      Placeholder.configure({ placeholder: () => t('Bắt đầu viết, hoặc dùng AI ở khung bên phải…') }),
    ],
    content: initial as any,
    editable,
    immediatelyRender: true,
    editorProps: { attributes: { class: 'prose-ch' } },
    onUpdate: ({ editor, transaction }) => {
      if (transaction.getMeta('silent')) return;
      cb.current(editor.getJSON() as DocNode);
    },
  });
}

function TB({ on, active, children, label, disabled }: { on: () => void; active?: boolean; children: React.ReactNode; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={on}
      className={cx('rounded p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40', active && 'bg-brand-100 text-brand-800')}
    >
      {children}
    </button>
  );
}

export function Toolbar({ editor }: { editor: Editor }) {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    editor.on('transaction', f);
    return () => {
      editor.off('transaction', f);
    };
  }, [editor]);
  const c = () => editor.chain().focus();
  const link = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = prompt(t('Địa chỉ liên kết (để trống để bỏ liên kết)'), prev ?? 'https://');
    if (url === null) return;
    if (!url.trim()) c().extendMarkRange('link').unsetLink().run();
    else c().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-white px-2 py-1">
      <TB label={t('Hoàn tác')} on={() => c().undo().run()} disabled={!editor.can().undo()}>
        <Undo2 size={16} />
      </TB>
      <TB label={t('Làm lại')} on={() => c().redo().run()} disabled={!editor.can().redo()}>
        <Redo2 size={16} />
      </TB>
      <span className="mx-1 h-5 w-px bg-slate-200" />
      <TB label="H1" on={() => c().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })}>
        <Heading1 size={16} />
      </TB>
      <TB label="H2" on={() => c().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })}>
        <Heading2 size={16} />
      </TB>
      <TB label="H3" on={() => c().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })}>
        <Heading3 size={16} />
      </TB>
      <span className="mx-1 h-5 w-px bg-slate-200" />
      <TB label={t('In đậm')} on={() => c().toggleBold().run()} active={editor.isActive('bold')}>
        <Bold size={16} />
      </TB>
      <TB label={t('In nghiêng')} on={() => c().toggleItalic().run()} active={editor.isActive('italic')}>
        <Italic size={16} />
      </TB>
      <TB label={t('Gạch chân')} on={() => c().toggleUnderline().run()} active={editor.isActive('underline')}>
        <Underline size={16} />
      </TB>
      <TB label={t('Gạch ngang')} on={() => c().toggleStrike().run()} active={editor.isActive('strike')}>
        <Strikethrough size={16} />
      </TB>
      <TB label={t('Liên kết')} on={link} active={editor.isActive('link')}>
        <Link2 size={16} />
      </TB>
      <span className="mx-1 h-5 w-px bg-slate-200" />
      <TB label={t('Danh sách')} on={() => c().toggleBulletList().run()} active={editor.isActive('bulletList')}>
        <List size={16} />
      </TB>
      <TB label={t('Danh sách số')} on={() => c().toggleOrderedList().run()} active={editor.isActive('orderedList')}>
        <ListOrdered size={16} />
      </TB>
      <TB label={t('Trích dẫn')} on={() => c().toggleBlockquote().run()} active={editor.isActive('blockquote')}>
        <Quote size={16} />
      </TB>
      <TB label={t('Đường kẻ')} on={() => c().setHorizontalRule().run()}>
        <Minus size={16} />
      </TB>
    </div>
  );
}

/** Văn bản của đoạn đang chọn, giữ xuống dòng giữa các khối. */
export function selectedText(editor: Editor): { text: string; from: number; to: number } {
  const { from, to } = editor.state.selection;
  return { text: editor.state.doc.textBetween(from, to, '\n\n', '\n'), from, to };
}

/** Thanh AI nổi phía trên đoạn đang chọn. */
export function SelectionAiBar({ editor, container, onRun }: { editor: Editor; container: HTMLElement | null; onRun: (instruction: string, label: string) => void }) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [custom, setCustom] = useState('');
  useEffect(() => {
    let mouseDown = false;
    // Hiện thanh ngay dưới cuối đoạn chọn, sau khi thả chuột (kéo chọn không bị thanh che).
    const update = () => {
      const { from, to, empty } = editor.state.selection;
      if (empty || mouseDown || !editor.isEditable || !container || to - from < 3) return setPos(null);
      const end = editor.view.coordsAtPos(to);
      const start = editor.view.coordsAtPos(from);
      const box = container.getBoundingClientRect();
      setPos({ top: end.bottom - box.top + 8, left: Math.max(8, Math.min(Math.min(start.left, end.left) - box.left, box.width - 468)) });
    };
    const down = () => {
      mouseDown = true;
      setPos(null);
    };
    const up = () => {
      if (!mouseDown) return;
      mouseDown = false;
      setTimeout(update, 0);
    };
    const blur = () => setTimeout(() => !document.activeElement?.closest('[data-ai-bar]') && setPos(null), 150);
    const dom = editor.view.dom;
    dom.addEventListener('mousedown', down);
    document.addEventListener('mouseup', up);
    editor.on('selectionUpdate', update);
    editor.on('blur', blur);
    return () => {
      dom.removeEventListener('mousedown', down);
      document.removeEventListener('mouseup', up);
      editor.off('selectionUpdate', update);
      editor.off('blur', blur);
    };
  }, [editor, container]);
  if (!pos) return null;
  return (
    <div data-ai-bar className="absolute z-20 flex max-w-[460px] flex-wrap items-center gap-1 rounded-lg border border-violet-200 bg-white p-1 shadow-lg" style={{ top: pos.top, left: pos.left }}>
      <Sparkles size={14} className="mx-1 text-violet-600" />
      {REWRITE_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onRun(p.instruction, p.label);
            setPos(null);
          }}
          className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-violet-50 hover:text-violet-800"
        >
          {t(p.label)}
        </button>
      ))}
      <input
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && custom.trim()) {
            onRun(custom.trim(), custom.trim());
            setCustom('');
            setPos(null);
          }
        }}
        placeholder={t('Yêu cầu khác… (Enter)')}
        className="h-7 w-40 rounded border border-slate-200 px-2 text-xs outline-none focus:border-violet-400"
      />
    </div>
  );
}

export { EditorContent };

/** Tìm đoạn chữ trong bài, chọn và cuộn tới. Trả false nếu không thấy. */
export function findInEditor(editor: Editor, needle: string): boolean {
  const n = needle.trim();
  if (!n) return false;
  let found: { from: number; to: number } | null = null;
  const lower = n.toLowerCase();
  editor.state.doc.descendants((node, pos) => {
    if (found) return false;
    if (node.isTextblock) {
      const txt = node.textContent;
      const i = txt.toLowerCase().indexOf(lower);
      if (i >= 0) {
        found = { from: pos + 1 + i, to: pos + 1 + i + n.length };
        return false;
      }
    }
    return true;
  });
  if (!found) return false;
  editor.chain().focus().setTextSelection(found).scrollIntoView().run();
  return true;
}
