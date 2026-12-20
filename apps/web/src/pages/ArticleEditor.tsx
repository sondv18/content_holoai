// SPDX-License-Identifier: GPL-3.0-or-later
// Màn hình làm một bài: Định hướng → Dàn ý → Viết bài → Kiểm tra → Xuất & giao.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, BadgeCheck, Bot, Check, CircleStop, Copy, Download, Eye, History, ListChecks, Sparkles, Wand2 } from 'lucide-react';
import {
  ACCEPTABLE_STATUSES,
  ARTICLE_STEPS,
  CONTENT_TYPES,
  contentType,
  countWords,
  docText,
  docToHtml,
  docToMarkdown,
  docToPlain,
  mdToHtml,
  type AiJobDto,
  type AiProviderDto,
  type AiTask,
  type ArticleDto,
  type ArticleStep,
  type Brief,
  type CheckIssue,
  type DocNode,
  type UserDto,
  type VersionDto,
} from '@ch/shared';
import { api, ApiError, download, errMsg } from '../lib/api.ts';
import { runAi, type AiDone, type AiRunParams } from '../lib/ai.ts';
import { AiPicker, useCurrentAi, useProviders } from '../components/AiPicker.tsx';
import { jobLabel, startAiJobs, useAiJobs } from '../components/AiJobs.tsx';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDateTime, fmtNum } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { EditorContent, findInEditor, SelectionAiBar, selectedText, Toolbar, useArticleEditor, type Editor } from '../editor/Editor.tsx';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, Select, StatusBadge, Textarea, cx } from '../components/ui.tsx';

export default function ArticleEditor() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['article', id], queryFn: () => api.get<ArticleDto>(`/articles/${id}`), staleTime: Infinity });
  const jobs = useAiJobs({ articleId: id });
  const active = jobs.data?.find((j) => ['queued', 'running', 'paused'].includes(j.status)) ?? null;
  const failed = !active && jobs.data?.[0]?.status === 'failed' ? jobs.data[0] : null;
  // AI chạy nền xong: tải lại bài rồi mở lại trình soạn thảo với nội dung mới
  const wasActive = useRef(false);
  const { refetch } = q;
  useEffect(() => {
    if (active) wasActive.current = true;
    else if (wasActive.current) {
      wasActive.current = false;
      void refetch();
    }
  }, [active, refetch]);
  if (q.error) return <div className="p-6">{<Empty title={errMsg(q.error)} />}</div>;
  if (!q.data) return <Loading />;
  if (active) return <AutoRunView a={q.data} job={active} />;
  return <Workspace key={`${id}:${q.data.revision}`} initial={q.data} failedJob={failed} />;
}

type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

interface AiRun {
  task: AiTask;
  label: string;
  text: string;
  abort: AbortController;
  model?: string;
}

function Workspace({ initial, failedJob }: { initial: ArticleDto; failedJob: AiJobDto | null }) {
  const qc = useQueryClient();
  const [a, setA] = useState(initial);
  const [step, setStepState] = useState<ArticleStep>((initial.step as ArticleStep) || 'brief');
  const [save, setSave] = useState<SaveState>('saved');
  const [savedAt, setSavedAt] = useState(initial.updatedAt);
  const [words, setWords] = useState(initial.wordCount);
  const [ai, setAi] = useState<AiRun | null>(null);
  const [preview, setPreview] = useState<{ system: string; user: string } | null>(null);
  const revision = useRef(initial.revision);
  const streaming = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const editorBox = useRef<HTMLDivElement>(null);
  const [boxEl, setBoxEl] = useState<HTMLElement | null>(null);

  const canWrite = a.can.includes('write');
  const canAi = a.can.includes('use_ai');
  const providers = useProviders();
  const [autoOn, setAutoOn] = useState(() => localStorage.getItem('ch.aiAuto') === '1');
  const [outlineKey, setOutlineKey] = useState(0);
  const activeProviders = (providers.data ?? []).filter((p) => p.enabled && p.usable);

  // ---------- lưu nội dung
  const saveNow = useCallback(
    async (label?: string): Promise<boolean> => {
      if (!editorRef.current) return false;
      window.clearTimeout(timer.current);
      setSave('saving');
      try {
        const r = await api.put<{ revision: number; wordCount: number }>(`/articles/${a.id}/content`, {
          doc: editorRef.current.getJSON(),
          baseRevision: revision.current,
          versionLabel: label,
        });
        revision.current = r.revision;
        setWords(r.wordCount);
        setSave('saved');
        setSavedAt(Date.now());
        setA((x) => (x.status === 'idea' ? { ...x, status: 'drafting' } : x));
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === 'REVISION_CONFLICT') setSave('conflict');
        else {
          setSave('error');
          toast(errMsg(e), 'error');
        }
        return false;
      }
    },
    [a.id],
  );

  const onDocChange = useCallback(
    (doc: DocNode) => {
      if (streaming.current) return;
      setWords(countWords(docText(doc)));
      setSave((s) => (s === 'conflict' ? s : 'dirty'));
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void saveNow(), 1500);
    },
    [saveNow],
  );
  const editor = useArticleEditor(initial.doc, canWrite, onDocChange);
  const editorRef = useRef<Editor | null>(null);
  editorRef.current = editor;

  // Lưu trước khi rời trang
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (save === 'dirty' || save === 'saving') e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [save]);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  // ---------- sửa thông tin bài
  const patch = async (p: Record<string, unknown>, quiet = true) => {
    try {
      const r = await api.patch<ArticleDto>(`/articles/${a.id}`, p);
      setA((x) => ({ ...r, doc: x.doc, revision: x.revision, wordCount: x.wordCount }));
      qc.invalidateQueries({ queryKey: ['articles'] });
      if (!quiet) toast(t('Đã lưu'));
      return r;
    } catch (e) {
      toast(errMsg(e), 'error');
      return null;
    }
  };
  const setStep = (s: ArticleStep) => {
    setStepState(s);
    if (canWrite) void patch({ step: s });
  };

  // ---------- AI
  const stream = async (params: Omit<AiRunParams, 'articleId'>, label: string, onText?: (full: string) => void): Promise<AiDone | null> => {
    if (ai) return null;
    const abort = new AbortController();
    const run: AiRun = { task: params.task, label, text: '', abort };
    setAi(run);
    try {
      const d = await runAi(
        { ...params, articleId: a.id },
        (full) => {
          run.text = full;
          setAi({ ...run });
          onText?.(full);
        },
        abort.signal,
        (info) => {
          run.model = `${info.provider} · ${info.model}`;
          setAi({ ...run });
        },
      );
      return d;
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast(errMsg(e), 'error');
      return null;
    } finally {
      setAi(null);
    }
  };

  /** Viết vào trình soạn thảo, hiện chữ dần. mode=append: thêm vào cuối. */
  const streamIntoEditor = async (params: Omit<AiRunParams, 'articleId'>, label: string, mode: 'replace' | 'append') => {
    if (!editor) return;
    if (save === 'dirty') await saveNow();
    const baseHtml = mode === 'append' ? docToHtml(editor.getJSON() as DocNode) : '';
    let last = 0;
    const render = (full: string) => {
      editor.commands.setContent(baseHtml + mdToHtml(full), { emitUpdate: false });
    };
    streaming.current = true;
    try {
      const d = await stream(params, label, (full) => {
        const now = performance.now();
        if (now - last > 200) {
          last = now;
          render(full);
        }
      });
      if (d) render(d.text);
    } finally {
      streaming.current = false;
    }
    setWords(countWords(docText(editor.getJSON() as DocNode)));
    await saveNow(t('Bản AI') + ': ' + t(label));
  };

  const [rewrite, setRewrite] = useState<{ from: number; to: number; original: string; result: string; label: string } | null>(null);
  const runRewrite = async (instruction: string, label: string) => {
    if (!editor) return;
    const sel = selectedText(editor);
    if (!sel.text.trim()) return;
    setRewrite({ ...sel, original: sel.text, result: '', label });
    const d = await stream({ task: 'rewrite', selection: sel.text, instruction }, label, (full) => setRewrite((r) => (r ? { ...r, result: full } : r)));
    if (!d) setRewrite(null);
    else setRewrite((r) => (r ? { ...r, result: d.text.trim() } : r));
  };
  const applyRewrite = (how: 'replace' | 'below') => {
    if (!editor || !rewrite) return;
    const txt = rewrite.result.trim();
    const block = /\n/.test(txt) || /^(#|[-*]\s|\d+\.\s|>)/.test(txt);
    const content = block ? mdToHtml(txt) : { type: 'text', text: txt.replace(/^\*\*(.*)\*\*$/, '$1') };
    if (how === 'replace') editor.chain().focus().insertContentAt({ from: rewrite.from, to: rewrite.to }, content as any).run();
    else {
      const $to = editor.state.doc.resolve(rewrite.to);
      const after = $to.after(1);
      editor.chain().focus().insertContentAt(after, block ? (content as string) : `<p>${mdToHtml(txt).replace(/^<p>|<\/p>$/g, '')}</p>`).run();
    }
    setRewrite(null);
  };

  const showPrompt = async (params: Omit<AiRunParams, 'articleId'>) => {
    try {
      setPreview(await api.post('/ai/preview', { ...params, articleId: a.id }));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  // ---------- AI tự động: sang bước nào thì AI chạy luôn bước đó (nếu bước đó còn trống)
  const autoRan = useRef(new Set<string>());
  useEffect(() => {
    if (!autoOn || !canAi || !canWrite || ai) return;
    if (step === 'outline' && !a.outline.trim() && !autoRan.current.has('outline')) {
      autoRan.current.add('outline');
      void (async () => {
        const d = await stream({ task: 'outline' }, 'Lập dàn ý');
        if (d && (await patch({ outline: d.text.trim() }))) setOutlineKey((k) => k + 1);
      })();
    } else if (step === 'write' && editor && !docText(editor.getJSON() as DocNode).trim() && !autoRan.current.has('write')) {
      autoRan.current.add('write');
      void streamIntoEditor({ task: 'write_all' }, 'Viết cả bài', 'replace');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, autoOn, editor, canAi, canWrite]);
  const toggleAuto = (v: boolean) => {
    setAutoOn(v);
    try {
      localStorage.setItem('ch.aiAuto', v ? '1' : '0');
    } catch {
      /* bỏ qua */
    }
  };
  const runToEnd = async () => {
    if (!confirm(t('AI sẽ tự làm tiếp các bước còn lại trên máy chủ (dàn ý, viết, sửa lỗi quy tắc, meta) rồi để Chờ duyệt. Trong lúc AI viết, bài bị khóa sửa. Tiếp tục?'))) return;
    if (save === 'dirty' && !(await saveNow())) return;
    try {
      await startAiJobs([a.id], 'draft');
      await qc.invalidateQueries({ queryKey: ['ai-jobs'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const jobAct = async (url: string) => {
    try {
      await api.post(url, {});
      await qc.invalidateQueries({ queryKey: ['ai-jobs'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const ct = contentType(a.contentType);
  const target = a.brief.targetWords || ct.words;
  const editorMode = step === 'write' || step === 'check' || step === 'export';

  return (
    <div className="flex h-full flex-col">
      {/* thanh trên */}
      <div className="border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/projects/${a.projectId}`} className="truncate text-sm text-brand-700 hover:underline">
            ← {a.companyName} / {a.projectName}
          </Link>
          <StatusBadge status={a.status} />
          <SaveIndicator state={save} at={savedAt} onRetry={() => void saveNow()} />
          <div className="ml-auto flex flex-wrap items-center gap-2" data-tour="editor-actions">
            {canAi && <AiPicker className={cx(ai && 'pointer-events-none opacity-60')} />}
            {canAi && canWrite && (
              <>
                <label
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-violet-200 px-2 py-1.5 text-sm text-violet-900 hover:bg-violet-50"
                  title={t('Bật: sang bước Dàn ý / Viết bài mà bước đó còn trống thì AI tự chạy luôn. Lưu trên máy này.')}
                >
                  <input type="checkbox" checked={autoOn} onChange={(e) => toggleAuto(e.target.checked)} />
                  {t('AI tự động')}
                </label>
                {['idea', 'drafting', 'changes_requested'].includes(a.status) && (
                <Button size="sm" variant="ai" disabled={!!ai} onClick={runToEnd} title={t('AI làm nốt các bước còn lại trên máy chủ, đóng trang vẫn chạy')}>
                  <Bot size={14} /> {t('Viết tự động đến hết')}
                </Button>
                )}
              </>
            )}
            <StatusActions a={a} onChange={(x) => setA((cur) => ({ ...x, doc: cur.doc, revision: cur.revision }))} beforeSubmit={() => (save === 'dirty' ? saveNow() : Promise.resolve(true))} />
          </div>
        </div>
        <input
          key={a.title}
          className="mt-1 w-full bg-transparent text-xl font-bold text-slate-900 outline-none placeholder:text-slate-300"
          defaultValue={a.title}
          disabled={!canWrite}
          onBlur={(e) => e.target.value.trim() && e.target.value !== a.title && void patch({ title: e.target.value.trim() })}
          placeholder={t('Tiêu đề bài viết')}
        />
        <nav className="mt-2 flex gap-1 overflow-x-auto" data-tour="editor-steps">
          {ARTICLE_STEPS.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setStep(s.id)}
              className={cx(
                'flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium',
                step === s.id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              <span className={cx('flex h-5 w-5 items-center justify-center rounded-full text-xs', step === s.id ? 'bg-white/20' : 'bg-slate-200')}>{i + 1}</span>
              {t(s.label)}
            </button>
          ))}
        </nav>
      </div>

      {a.status === 'accepted' && (
        <div className="flex items-center gap-2 bg-teal-50 px-4 py-2 text-sm text-teal-900">
          <BadgeCheck size={16} /> {canWrite ? t('Bài đã nghiệm thu. Bạn là Quản lý dự án nên vẫn sửa được; người khác chỉ xem.') : t('Bài đã nghiệm thu: chỉ Quản lý dự án mới sửa được.')}
        </div>
      )}
      {failedJob && (
        <div className="flex flex-wrap items-center gap-3 bg-red-50 px-4 py-2 text-sm text-red-800">
          <Bot size={16} /> {t('AI tự động bị lỗi')}: {failedJob.error}
          <Button size="xs" variant="outline" onClick={() => jobAct(`/ai/jobs/${failedJob.id}/retry`)}>
            {t('Thử lại')}
          </Button>
          <Button size="xs" variant="ghost" onClick={() => jobAct(`/ai/jobs/${failedJob.id}/cancel`)}>
            {t('Ẩn')}
          </Button>
        </div>
      )}
      {save === 'conflict' && (
        <div className="flex items-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-900">
          {t('Bài đã được sửa ở nơi khác (tab khác hoặc người khác). Thay đổi mới nhất ở đây chưa được lưu.')}
          <Button size="xs" variant="outline" onClick={() => location.reload()}>
            {t('Tải lại bài')}
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {step === 'brief' && (
          <BriefStep a={a} canWrite={canWrite} canAi={canAi} patch={patch} stream={stream} ai={ai} onNext={() => setStep('outline')} onPreview={showPrompt} />
        )}
        {step === 'outline' && (
          <OutlineStep key={outlineKey} a={a} canWrite={canWrite} canAi={canAi} patch={patch} stream={stream} ai={ai} onNext={() => setStep('write')} onPreview={showPrompt} />
        )}
        <div className={cx('grid min-h-full gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_380px]', !editorMode && 'hidden')}>
          <div className="min-w-0">
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
              {editor && canWrite && (
                <div className="sticky top-0 z-10 rounded-t-xl">
                  <Toolbar editor={editor} />
                </div>
              )}
              <div
                ref={(el) => {
                  editorBox.current = el;
                  setBoxEl(el);
                }}
                className="relative px-6 py-5 sm:px-10"
              >
                {editor && <EditorContent editor={editor} />}
                {editor && canAi && canWrite && !ai && <SelectionAiBar editor={editor} container={boxEl} onRun={runRewrite} />}
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
                <span>
                  {fmtNum(words)} / {fmtNum(target)} {t('chữ')} · {Math.max(1, Math.round(words / 220))} {t('phút đọc')}
                </span>
                <div className="h-1.5 w-40 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-brand-500" style={{ width: `${Math.min(100, (words / target) * 100)}%` }} />
                </div>
              </div>
            </div>
          </div>
          <aside className="min-w-0 space-y-4">
            {(canAi || ai) && (
              <AiStatus ai={ai} providers={activeProviders} />
            )}
            {rewrite && (
              <Card title={<span className="flex items-center gap-2"><Wand2 size={16} className="text-violet-600" />{t(rewrite.label)}</span>}>
                <div className="max-h-60 overflow-y-auto rounded bg-slate-50 p-2 text-sm text-slate-500 line-through decoration-slate-300">{rewrite.original}</div>
                <div className="prose-ch mt-2 max-h-80 overflow-y-auto rounded border border-violet-200 bg-violet-50/40 p-2 text-sm" dangerouslySetInnerHTML={{ __html: mdToHtml(rewrite.result || '…') }} />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" disabled={!!ai || !rewrite.result} onClick={() => applyRewrite('replace')}>
                    {t('Thay thế')}
                  </Button>
                  <Button size="sm" variant="outline" disabled={!!ai || !rewrite.result} onClick={() => applyRewrite('below')}>
                    {t('Chèn bên dưới')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => (ai ? ai.abort.abort() : setRewrite(null))}>
                    {t('Bỏ')}
                  </Button>
                </div>
              </Card>
            )}
            {step === 'write' && (
              <WritePanel
                a={a}
                editor={editor}
                canAi={canAi && canWrite}
                busy={!!ai}
                onWriteAll={(mode) => streamIntoEditor({ task: 'write_all' }, 'Viết cả bài', mode)}
                onWriteSection={(h) => streamIntoEditor({ task: 'write_section', selection: h }, 'Viết một mục', 'append')}
                onPreview={showPrompt}
              />
            )}
            {step === 'check' && editor && <CheckPanel a={a} editor={editor} canWrite={canWrite} canAi={canAi} patch={patch} stream={stream} busy={!!ai} saveNow={saveNow} save={save} />}
            {step === 'export' && editor && <ExportPanel a={a} editor={editor} canWrite={canWrite} saveNow={saveNow} />}
          </aside>
        </div>
      </div>

      {preview && (
        <Modal open wide onClose={() => setPreview(null)} title={t('Prompt sẽ gửi cho AI')}>
          <div className="space-y-3 text-sm">
            <div>
              <div className="mb-1 font-semibold">{t('Hướng dẫn hệ thống (Brand Kit, quy tắc, bài mẫu)')}</div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{preview.system}</pre>
            </div>
            <div>
              <div className="mb-1 font-semibold">{t('Nhiệm vụ')}</div>
              <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs">{preview.user}</pre>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SaveIndicator({ state, at, onRetry }: { state: SaveState; at: number; onRetry: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(i);
  }, []);
  if (state === 'saving') return <span className="text-xs text-slate-500">{t('Đang lưu…')}</span>;
  if (state === 'dirty') return <span className="text-xs text-slate-500">{t('Chưa lưu')}</span>;
  if (state === 'error')
    return (
      <button className="text-xs font-semibold text-red-600 underline" onClick={onRetry}>
        {t('Lưu lỗi — thử lại')}
      </button>
    );
  if (state === 'conflict') return <span className="text-xs font-semibold text-amber-700">{t('Xung đột phiên bản')}</span>;
  return (
    <span className="flex items-center gap-1 text-xs text-slate-500">
      <Check size={12} /> {t('Đã lưu')} {fmtAgo(at)}
    </span>
  );
}

function AiStatus({ ai, providers }: { ai: AiRun | null; providers: AiProviderDto[] }) {
  const cur = useCurrentAi();
  if (!ai && providers.length === 0)
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        {t('Chưa cấu hình AI. Quản trị vào Cài đặt → AI để nhập key OpenAI hoặc Gemini.')}
      </div>
    );
  return (
    <div className={cx('rounded-xl border p-3', ai ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white')}>
      {ai ? (
        <div className="flex items-center gap-2 text-sm">
          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-violet-900">
              {t(ai.label)}… <span className="font-normal text-violet-700">{fmtNum(countWords(ai.text))} {t('chữ')}</span>
            </span>
            {ai.model && <span className="block truncate text-xs text-violet-700">{ai.model}</span>}
          </span>
          <Button size="xs" variant="outline" onClick={() => ai.abort.abort()}>
            <CircleStop size={14} /> {t('Dừng')}
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Sparkles size={16} className="shrink-0 text-violet-600" />
          <span className="min-w-0 flex-1 truncate">
            {t('AI viết bài')}: <b className="text-slate-900">{cur?.label}</b>
            {cur?.auto && <span className="text-slate-500"> ({t('tự động')})</span>}
          </span>
        </div>
      )}
    </div>
  );
}

type Stream = (params: Omit<AiRunParams, 'articleId'>, label: string, onText?: (full: string) => void) => Promise<AiDone | null>;
type Patch = (p: Record<string, unknown>, quiet?: boolean) => Promise<ArticleDto | null>;

// ---------- Bước 1: Định hướng
function BriefStep({
  a,
  canWrite,
  canAi,
  patch,
  stream,
  ai,
  onNext,
  onPreview,
}: {
  a: ArticleDto;
  canWrite: boolean;
  canAi: boolean;
  patch: Patch;
  stream: Stream;
  ai: AiRun | null;
  onNext: () => void;
  onPreview: (p: Omit<AiRunParams, 'articleId'>) => void;
}) {
  const [b, setB] = useState<Brief>(a.brief);
  const [kw, setKw] = useState(a.primaryKeyword ?? '');
  const [ideas, setIdeas] = useState('');
  const canAssign = a.can.includes('create_article');
  const users = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users'), enabled: canAssign });
  const saveBrief = (next: Partial<Brief>) => {
    const nb = { ...b, ...next };
    setB(nb);
    return nb;
  };
  const commit = () => void patch({ brief: b, primaryKeyword: kw || null });
  const titles = ideas
    .split('\n')
    .map((l) => /^\s*\d+[.)]\s+(.+)$/.exec(l)?.[1]?.replace(/\*\*/g, '').replace(/^["“]|["”]$/g, '').trim())
    .filter((x): x is string => !!x);

  const field = (k: keyof Brief, label: string, ph: string, rows = 3) => (
    <Field label={t(label)}>
      <Textarea rows={rows} disabled={!canWrite} value={String(b[k] ?? '')} placeholder={t(ph)} onChange={(e) => saveBrief({ [k]: e.target.value })} onBlur={commit} />
    </Field>
  );
  const activeUsers = (users.data ?? []).filter((u) => u.active);

  // Bố cục gọn để thấy hết trên một màn hình: các ô ngắn xếp hàng ngang, ô dài chia cột.
  return (
    <div className="mx-auto grid max-w-[1400px] gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Card
        title={t('Định hướng bài viết')}
        actions={
          <Button size="sm" onClick={onNext}>
            {t('Sang bước Dàn ý')} <ArrowRight size={16} />
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_0.6fr_1fr_1.4fr]">
          <Field label={t('Loại nội dung')}>
            <Select
              disabled={!canWrite}
              value={a.contentType}
              onChange={(e) => {
                const c = contentType(e.target.value);
                setB({ ...b, targetWords: c.words });
                void patch({ contentType: c.id, brief: { ...b, targetWords: c.words } });
              }}
            >
              {CONTENT_TYPES.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(c.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Độ dài (chữ)')}>
            <Input type="number" min={0} disabled={!canWrite} value={b.targetWords} onChange={(e) => saveBrief({ targetWords: Number(e.target.value) || 0 })} onBlur={commit} />
          </Field>
          <Field label={t('Từ khóa chính')}>
            <Input disabled={!canWrite} value={kw} onChange={(e) => setKw(e.target.value)} onBlur={commit} />
          </Field>
          <Field label={t('Từ khóa phụ (cách nhau dấu phẩy)')}>
            <Input disabled={!canWrite} value={b.secondaryKeywords} onChange={(e) => saveBrief({ secondaryKeywords: e.target.value })} onBlur={commit} />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {field('goal', 'Mục tiêu bài viết', 'vd. Giúp người đọc hiểu cách chọn máy lọc nước, dẫn về trang sản phẩm')}
          {field('audience', 'Người đọc của bài này', 'Để trống nếu giống chân dung khách hàng trong Brand Kit')}
          {field('angle', 'Góc tiếp cận', 'vd. So sánh 3 công nghệ lọc, kể từ trải nghiệm một gia đình')}
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {field('mustInclude', 'Ý bắt buộc phải có', 'Mỗi ý một dòng', 4)}
          {field('notes', 'Ghi chú thêm', 'Thông tin sản phẩm, số liệu thật, khuyến mãi…', 4)}
        </div>
        {canAssign && (
          <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
            <Field label={t('Người viết')}>
              <Select value={a.assigneeId ?? ''} onChange={(e) => void patch({ assigneeId: e.target.value || null }, false)}>
                <option value="">—</option>
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Người duyệt')}>
              <Select value={a.reviewerId ?? ''} onChange={(e) => void patch({ reviewerId: e.target.value || null }, false)}>
                <option value="">—</option>
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('Hạn')}>
              <Input type="date" defaultValue={a.dueDate ?? ''} onBlur={(e) => e.target.value !== (a.dueDate ?? '') && void patch({ dueDate: e.target.value || null }, false)} />
            </Field>
          </div>
        )}
      </Card>
      <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-13rem)] lg:self-start lg:overflow-y-auto">
        {canAi && (
          <Card
            title={t('Gợi ý tiêu đề & góc tiếp cận')}
            actions={
              <button className="text-xs text-slate-500 underline" onClick={() => onPreview({ task: 'titles' })}>
                <Eye size={12} className="inline" /> {t('Xem prompt')}
              </button>
            }
          >
            <Button
              variant="ai"
              className="w-full"
              loading={ai?.task === 'titles'}
              disabled={!!ai}
              onClick={async () => {
                commit();
                await new Promise((r) => setTimeout(r, 300));
                setIdeas('');
                const d = await stream({ task: 'titles' }, 'Gợi ý tiêu đề', setIdeas);
                if (d) setIdeas(d.text);
              }}
            >
              <Sparkles size={16} /> {t('AI gợi ý')}
            </Button>
            {titles.length > 0 && !ai && (
              <div className="mt-3 space-y-1">
                <div className="text-xs text-slate-500">{t('Bấm để dùng làm tiêu đề')}</div>
                {titles.map((x) => (
                  <button
                    key={x}
                    disabled={!canWrite}
                    className={cx('block w-full rounded-md border px-2 py-1.5 text-left text-sm hover:border-brand-400 hover:bg-brand-50', x === a.title ? 'border-brand-500 bg-brand-50' : 'border-slate-200')}
                    onClick={() => void patch({ title: x }, false)}
                  >
                    {x}
                  </button>
                ))}
              </div>
            )}
            {ideas && <div className="prose-ch mt-3 text-sm" dangerouslySetInnerHTML={{ __html: mdToHtml(ideas.replace(/^##\s*Tiêu đề[\s\S]*?(?=##\s*Góc)/m, titles.length && !ai ? '' : '$&')) }} />}
          </Card>
        )}
      </aside>
    </div>
  );
}

// ---------- Bước 2: Dàn ý
function OutlineStep({
  a,
  canWrite,
  canAi,
  patch,
  stream,
  ai,
  onNext,
  onPreview,
}: {
  a: ArticleDto;
  canWrite: boolean;
  canAi: boolean;
  patch: Patch;
  stream: Stream;
  ai: AiRun | null;
  onNext: () => void;
  onPreview: (p: Omit<AiRunParams, 'articleId'>) => void;
}) {
  const [o, setO] = useState(a.outline);
  const dirty = o !== a.outline;
  return (
    <div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card
        title={t('Dàn ý')}
        actions={
          <>
            {canAi && (
              <>
                <button className="text-xs text-slate-500 underline" onClick={() => onPreview({ task: 'outline' })}>
                  {t('Xem prompt')}
                </button>
                <Button
                  size="sm"
                  variant="ai"
                  loading={ai?.task === 'outline'}
                  disabled={!!ai || !canWrite}
                  onClick={async () => {
                    if (o.trim() && !confirm(t('Thay dàn ý hiện tại bằng dàn ý AI mới?'))) return;
                    const d = await stream({ task: 'outline' }, 'Lập dàn ý', setO);
                    if (d) {
                      setO(d.text.trim());
                      void patch({ outline: d.text.trim() });
                    }
                  }}
                >
                  <Sparkles size={14} /> {t('AI lập dàn ý')}
                </Button>
              </>
            )}
            {dirty && canWrite && (
              <Button size="sm" onClick={() => void patch({ outline: o }, false)}>
                {t('Lưu')}
              </Button>
            )}
          </>
        }
      >
        <Textarea
          rows={22}
          disabled={!canWrite || !!ai}
          className="font-mono text-[13px]"
          value={o}
          onChange={(e) => setO(e.target.value)}
          onBlur={() => dirty && void patch({ outline: o })}
          placeholder={t('# Tiêu đề bài\n## Mục 1\n- ý chính\n## Mục 2\n### Mục con\n- ý chính')}
        />
        <p className="mt-2 text-xs text-slate-500">{t('Dùng # cho tiêu đề, ## cho mục chính, ### cho mục con, - cho ý chính.')}</p>
      </Card>
      <Card
        title={t('Xem trước')}
        actions={
          <Button
            size="sm"
            onClick={async () => {
              if (dirty) await patch({ outline: o });
              onNext();
            }}
          >
            {t('Sang bước Viết bài')} <ArrowRight size={14} />
          </Button>
        }
      >
        {o.trim() ? <div className="prose-ch text-sm" dangerouslySetInnerHTML={{ __html: mdToHtml(o) }} /> : <div className="text-sm text-slate-400">{t('Chưa có dàn ý')}</div>}
      </Card>
    </div>
  );
}

function outlineSections(outline: string): string[] {
  return outline
    .split('\n')
    .map((l) => /^(#{2,3})\s+(.+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => `${m[1]} ${m[2]!.trim()}`);
}

// ---------- Bước 3: Viết bài
function WritePanel({
  a,
  editor,
  canAi,
  busy,
  onWriteAll,
  onWriteSection,
  onPreview,
}: {
  a: ArticleDto;
  editor: Editor | null;
  canAi: boolean;
  busy: boolean;
  onWriteAll: (mode: 'replace' | 'append') => void;
  onWriteSection: (heading: string) => void;
  onPreview: (p: Omit<AiRunParams, 'articleId'>) => void;
}) {
  const sections = outlineSections(a.outline);
  const written = new Set((editor?.getJSON().content ?? []).filter((n: any) => n.type === 'heading').map((n: any) => (n.content ?? []).map((c: any) => c.text).join('').trim().toLowerCase()));
  if (!canAi)
    return (
      <Card title={t('Viết bài')}>
        <p className="text-sm text-slate-500">{t('Bạn có thể xem bài. Quyền viết/AI dành cho người được giao bài.')}</p>
      </Card>
    );
  const empty = !editor || docText(editor.getJSON() as DocNode).trim().length === 0;
  return (
    <Card
      title={t('Viết bằng AI')}
      actions={
        <button className="text-xs text-slate-500 underline" onClick={() => onPreview({ task: 'write_all' })}>
          {t('Xem prompt')}
        </button>
      }
    >
      <div className="space-y-2">
        <Button
          variant="ai"
          className="w-full"
          disabled={busy}
          onClick={() => {
            if (!empty && !confirm(t('Viết lại cả bài sẽ thay nội dung hiện tại (bản cũ vẫn còn trong Lịch sử phiên bản). Tiếp tục?'))) return;
            onWriteAll('replace');
          }}
        >
          <Sparkles size={16} /> {empty ? t('Viết cả bài theo dàn ý') : t('Viết lại cả bài')}
        </Button>
        {!a.outline.trim() && <p className="text-xs text-amber-700">{t('Chưa có dàn ý: AI sẽ tự lập dàn ý. Nên làm bước Dàn ý trước để bài đúng ý hơn.')}</p>}
      </div>
      {sections.length > 0 && (
        <div className="mt-4">
          <div className="mb-1 text-sm font-semibold text-slate-700">{t('Viết từng mục (thêm vào cuối bài)')}</div>
          <div className="space-y-1">
            {sections.map((s) => {
              const name = s.replace(/^#+\s*/, '');
              const done = written.has(name.toLowerCase());
              return (
                <button
                  key={s}
                  disabled={busy}
                  onClick={() => onWriteSection(s)}
                  className={cx(
                    'flex items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm hover:border-violet-400 hover:bg-violet-50 disabled:opacity-50',
                    // Mục con (H3) thụt vào 1rem: chỉ dùng MỘT lớp độ rộng. Có cả w-full thì w-full thắng (Tailwind xếp sau)
                    // và nút tràn ra ngoài khung đúng 1rem (scripts/editor-layout-e2e.ts đo lại).
                    s.startsWith('###') ? 'ml-4 w-[calc(100%-1rem)]' : 'w-full',
                    done ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200',
                  )}
                >
                  {done ? <Check size={14} className="text-emerald-600" /> : <Sparkles size={14} className="text-violet-500" />}
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <p className="mt-4 rounded-md bg-slate-50 p-2 text-xs text-slate-500">{t('Mẹo: bôi đen một đoạn trong bài để AI viết lại, rút gọn, kéo dài hoặc sửa theo yêu cầu riêng.')}</p>
    </Card>
  );
}

// ---------- Bước 4: Kiểm tra
const SEV = { error: { c: 'red', l: 'Lỗi' }, warning: { c: 'amber', l: 'Cảnh báo' }, info: { c: 'slate', l: 'Gợi ý' } } as const;

function CheckPanel({
  a,
  editor,
  canWrite,
  canAi,
  patch,
  stream,
  busy,
  saveNow,
  save,
}: {
  a: ArticleDto;
  editor: Editor;
  canWrite: boolean;
  canAi: boolean;
  patch: Patch;
  stream: Stream;
  busy: boolean;
  saveNow: (label?: string) => Promise<boolean>;
  save: SaveState;
}) {
  const [issues, setIssues] = useState<CheckIssue[] | null>(null);
  const [review, setReview] = useState<{ score?: number; summary?: string; issues?: { quote: string; problem: string; suggestion: string }[] } | null>(null);
  const [meta, setMeta] = useState({ metaTitle: a.metaTitle ?? '', metaDescription: a.metaDescription ?? '' });
  const runCheck = useCallback(async () => {
    try {
      if (save === 'dirty') await saveNow();
      setIssues(await api.get<CheckIssue[]>(`/articles/${a.id}/check`));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id]);
  useEffect(() => {
    void runCheck();
  }, [runCheck]);
  const jump = (s?: string) => {
    if (s && !findInEditor(editor, s)) toast(t('Không tìm thấy đoạn này trong bài (có thể đã sửa)'), 'info');
  };
  const applyFix = (quote: string, suggestion: string) => {
    if (!findInEditor(editor, quote)) return toast(t('Không tìm thấy đoạn này trong bài (có thể đã sửa)'), 'info');
    editor.chain().focus().insertContent({ type: 'text', text: suggestion }).run();
  };
  return (
    <>
      <Card
        title={
          <span className="flex items-center gap-2">
            <ListChecks size={16} /> {t('Kiểm tra theo quy tắc')}
          </span>
        }
        actions={
          <Button size="sm" variant="outline" onClick={runCheck}>
            {t('Kiểm tra lại')}
          </Button>
        }
      >
        {!issues ? (
          <Loading />
        ) : issues.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-700">
            <Check size={16} /> {t('Không phát hiện vấn đề')}
          </div>
        ) : (
          <div className="space-y-1.5">
            {issues.map((i, n) => (
              <button key={n} onClick={() => jump(i.match)} className="flex w-full items-start gap-2 rounded-md p-1.5 text-left text-sm hover:bg-slate-50">
                <Badge color={SEV[i.severity].c}>{t(SEV[i.severity].l)}</Badge>
                <span className="min-w-0 flex-1">{i.message}</span>
              </button>
            ))}
          </div>
        )}
      </Card>
      {canAi && (
        <Card
          title={t('Biên tập bằng AI')}
          actions={
            <Button
              size="sm"
              variant="ai"
              disabled={busy}
              onClick={async () => {
                if (save === 'dirty') await saveNow();
                const d = await stream({ task: 'review' }, 'Kiểm tra bằng AI');
                if (d?.json) setReview(d.json);
                else if (d) toast(t('AI trả về không đúng định dạng, hãy thử lại'), 'error');
              }}
            >
              <Sparkles size={14} /> {t('Kiểm tra')}
            </Button>
          }
        >
          {!review ? (
            <p className="text-sm text-slate-500">{t('AI đối chiếu bài với giọng văn, quy tắc và brief; chỉ ra câu lệch giọng, sai thuật ngữ, thông tin có vẻ bịa.')}</p>
          ) : (
            <div className="space-y-3 text-sm">
              {review.score !== undefined && (
                <div className="flex items-center gap-3">
                  <div className={cx('text-3xl font-bold', review.score >= 80 ? 'text-emerald-600' : review.score >= 60 ? 'text-amber-600' : 'text-red-600')}>{review.score}</div>
                  <div className="text-slate-600">{review.summary}</div>
                </div>
              )}
              {(review.issues ?? []).map((x, n) => (
                <div key={n} className="rounded-md border border-slate-200 p-2">
                  <button className="text-left text-slate-500 italic hover:text-brand-700" onClick={() => jump(x.quote)}>
                    “{x.quote}”
                  </button>
                  <div className="mt-1 text-slate-800">{x.problem}</div>
                  {x.suggestion && (
                    <div className="mt-1 flex items-start gap-2 rounded bg-emerald-50 p-1.5 text-emerald-900">
                      <span className="min-w-0 flex-1">{x.suggestion}</span>
                      {canWrite && (
                        <Button size="xs" variant="outline" onClick={() => applyFix(x.quote, x.suggestion)}>
                          {t('Áp dụng')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
      <Card
        title={t('Meta SEO')}
        actions={
          canAi &&
          canWrite && (
            <Button
              size="sm"
              variant="ai"
              disabled={busy}
              onClick={async () => {
                if (save === 'dirty') await saveNow();
                const d = await stream({ task: 'meta' }, 'Meta title & description');
                if (d?.json) {
                  const m = { metaTitle: String(d.json.metaTitle ?? ''), metaDescription: String(d.json.metaDescription ?? '') };
                  setMeta(m);
                  void patch(m);
                }
              }}
            >
              <Sparkles size={14} /> {t('AI viết')}
            </Button>
          )
        }
      >
        <div className="space-y-3">
          <Field label={<span className="flex justify-between">Meta title <Counter n={meta.metaTitle.length} lo={50} hi={60} /></span>}>
            <Input disabled={!canWrite} value={meta.metaTitle} onChange={(e) => setMeta({ ...meta, metaTitle: e.target.value })} onBlur={() => void patch({ metaTitle: meta.metaTitle || null })} />
          </Field>
          <Field label={<span className="flex justify-between">Meta description <Counter n={meta.metaDescription.length} lo={140} hi={160} /></span>}>
            <Textarea rows={3} disabled={!canWrite} value={meta.metaDescription} onChange={(e) => setMeta({ ...meta, metaDescription: e.target.value })} onBlur={() => void patch({ metaDescription: meta.metaDescription || null })} />
          </Field>
        </div>
      </Card>
    </>
  );
}

const Counter = ({ n, lo, hi }: { n: number; lo: number; hi: number }) => (
  <span className={cx('text-xs font-normal', n === 0 ? 'text-slate-400' : n >= lo && n <= hi ? 'text-emerald-600' : 'text-amber-600')}>
    {n} / {lo}–{hi}
  </span>
);

// ---------- Bước 5: Xuất & giao
function ExportPanel({ a, editor, canWrite, saveNow }: { a: ArticleDto; editor: Editor; canWrite: boolean; saveNow: (label?: string) => Promise<boolean> }) {
  const [withMeta, setWithMeta] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const doc = () => editor.getJSON() as DocNode;
  const copy = async (kind: 'rich' | 'social' | 'md' | 'plain') => {
    try {
      if (kind === 'rich') {
        const html = docToHtml(doc());
        const plain = docToPlain(doc());
        if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
        } else await copyText(plain);
      } else if (kind === 'social') await copyText(docToPlain(doc(), { headings: 'upper', bullet: '👉 ' }));
      else if (kind === 'md') await copyText(docToMarkdown(doc()));
      else await copyText(docToPlain(doc()));
      toast(t('Đã sao chép'));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const dl = async (format: 'docx' | 'md' | 'html' | 'txt') => {
    await saveNow();
    try {
      await download(`/articles/${a.id}/export?format=${format}${withMeta ? '&meta=1' : ''}`, `bai-viet.${format}`);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <>
      <Card title={t('Sao chép')}>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={() => copy('rich')} title={t('Dán vào Word, Google Docs, WordPress giữ định dạng')}>
            <Copy size={14} /> {t('Có định dạng')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy('social')} title={t('Cho Facebook, Zalo: tiêu đề viết hoa, không thẻ HTML')}>
            <Copy size={14} /> Facebook / Zalo
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy('md')}>
            <Copy size={14} /> Markdown
          </Button>
          <Button variant="outline" size="sm" onClick={() => copy('plain')}>
            <Copy size={14} /> {t('Văn bản thuần')}
          </Button>
        </div>
      </Card>
      <Card title={t('Tải file')}>
        <div className="grid grid-cols-2 gap-2">
          {(['docx', 'md', 'html', 'txt'] as const).map((f) => (
            <Button key={f} variant={f === 'docx' ? 'primary' : 'outline'} size="sm" onClick={() => dl(f)}>
              <Download size={14} /> {f === 'docx' ? 'Word (.docx)' : f.toUpperCase()}
            </Button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={withMeta} onChange={(e) => setWithMeta(e.target.checked)} /> {t('Word: kèm thông tin bài (từ khóa, meta) ở đầu file')}
        </label>
      </Card>
      <Card
        title={
          <span className="flex items-center gap-2">
            <History size={16} /> {t('Lịch sử phiên bản')}
          </span>
        }
        actions={
          <Button size="sm" variant="outline" onClick={() => setShowVersions(true)}>
            {t('Xem')}
          </Button>
        }
      >
        <p className="text-sm text-slate-500">{t('Tự lưu một phiên bản mỗi 30 phút và mỗi lần AI viết. Có thể xem và khôi phục bản cũ.')}</p>
        {canWrite && (
          <Button className="mt-2" size="sm" variant="ghost" onClick={async () => (await saveNow(t('Lưu tay'))) && toast(t('Đã lưu phiên bản'))}>
            {t('Lưu thành phiên bản')}
          </Button>
        )}
      </Card>
      {showVersions && <Versions a={a} editor={editor} canWrite={canWrite} onClose={() => setShowVersions(false)} />}
    </>
  );
}

async function copyText(s: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(s);
  const ta = document.createElement('textarea');
  ta.value = s;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

function Versions({ a, editor, canWrite, onClose }: { a: ArticleDto; editor: Editor; canWrite: boolean; onClose: () => void }) {
  const q = useQuery({ queryKey: ['versions', a.id], queryFn: () => api.get<VersionDto[]>(`/articles/${a.id}/versions`) });
  const [sel, setSel] = useState<VersionDto | null>(null);
  const [doc, setDoc] = useState<DocNode | null>(null);
  const open = async (v: VersionDto) => {
    setSel(v);
    setDoc((await api.get<{ doc: DocNode }>(`/articles/${a.id}/versions/${v.id}`)).doc);
  };
  const restore = async () => {
    if (!sel || !confirm(t('Khôi phục phiên bản này? Bản hiện tại vẫn được giữ trong lịch sử.'))) return;
    try {
      await api.post(`/articles/${a.id}/versions/${sel.id}/restore`);
      toast(t('Đã khôi phục'));
      location.reload();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  void editor;
  return (
    <Modal open wide onClose={onClose} title={t('Lịch sử phiên bản')} footer={sel && canWrite && <Button onClick={restore}>{t('Khôi phục bản này')}</Button>}>
      <div className="grid gap-4 md:grid-cols-[240px_1fr]">
        <div className="space-y-1">
          {(q.data ?? []).map((v) => (
            <button key={v.id} onClick={() => open(v)} className={cx('block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100', sel?.id === v.id && 'bg-brand-50 ring-1 ring-brand-300')}>
              <div className="font-medium">{v.label ?? t('Tự lưu')}</div>
              <div className="text-xs text-slate-500">
                {fmtDateTime(v.createdAt)} · {v.wordCount} {t('chữ')}
                {v.createdBy && ` · ${v.createdBy}`}
              </div>
            </button>
          ))}
          {q.data?.length === 0 && <div className="text-sm text-slate-400">{t('Chưa có phiên bản')}</div>}
        </div>
        <div className="min-h-60 rounded-lg border border-slate-200 p-4">
          {doc ? <div className="prose-ch" dangerouslySetInnerHTML={{ __html: docToHtml(doc) }} /> : <div className="text-sm text-slate-400">{t('Chọn một phiên bản để xem')}</div>}
        </div>
      </div>
    </Modal>
  );
}

// ---------- Trạng thái
function StatusActions({ a, onChange, beforeSubmit }: { a: ArticleDto; onChange: (x: ArticleDto) => void; beforeSubmit: () => Promise<boolean> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const go = async (to: string, note?: string) => {
    setBusy(true);
    try {
      await beforeSubmit();
      const r = await api.post<ArticleDto>(`/articles/${a.id}/transition`, { to, note });
      onChange(r);
      qc.invalidateQueries({ queryKey: ['articles'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast(t('Đã cập nhật trạng thái'));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CHECK_ERRORS') {
        const n = prompt(`${errMsg(e)}\n\n${t('Lý do vẫn gửi duyệt:')}`);
        if (n?.trim()) {
          setBusy(false);
          return go(to, n.trim());
        }
      } else toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const can = (x: string) => a.can.includes(x as any);
  const s = a.status;
  return (
    <>
      {['idea', 'drafting', 'changes_requested'].includes(s) && can('write') && (
        <Button size="sm" loading={busy} onClick={() => go('in_review')}>
          {t('Gửi duyệt')}
        </Button>
      )}
      {s === 'in_review' && can('review') && (
        <>
          <Button size="sm" variant="outline" loading={busy} onClick={() => go('changes_requested', prompt(t('Ghi chú cần sửa (không bắt buộc)')) ?? undefined)}>
            {t('Yêu cầu sửa')}
          </Button>
          <Button size="sm" loading={busy} onClick={() => go('approved')}>
            {t('Duyệt')}
          </Button>
        </>
      )}
      {s === 'approved' && can('review') && (
        <Button size="sm" loading={busy} onClick={() => go('delivered')}>
          {t('Đánh dấu đã giao')}
        </Button>
      )}
      {ACCEPTABLE_STATUSES.includes(s) && can('accept') && (
        <Button size="sm" variant="outline" loading={busy} onClick={() => confirm(t('Nghiệm thu bài này? Sau khi nghiệm thu chỉ Quản lý dự án mới sửa được.')) && go('accepted')}>
          <BadgeCheck size={14} /> {t('Nghiệm thu')}
        </Button>
      )}
      {s === 'accepted' && can('accept') && (
        <Button size="sm" variant="ghost" loading={busy} onClick={() => go('delivered')}>
          {t('Bỏ nghiệm thu')}
        </Button>
      )}
      {['delivered', 'approved'].includes(s) && can('write') && (
        <Button size="sm" variant="ghost" loading={busy} onClick={() => go('drafting')}>
          {t('Mở lại để sửa')}
        </Button>
      )}
    </>
  );
}

// ---------- AI tự động đang viết bài này (chạy nền trên máy chủ): xem tiến độ, bài bị khóa sửa
const AUTO_STAGES = [
  { id: 'outline', label: 'Lập dàn ý' },
  { id: 'write', label: 'Viết bài' },
  { id: 'fix', label: 'Sửa lỗi quy tắc' },
  { id: 'meta', label: 'Meta title & description' },
  { id: 'finish', label: 'Gửi Chờ duyệt' },
] as const;

function AutoRunView({ a: initial, job }: { a: ArticleDto; job: AiJobDto }) {
  const qc = useQueryClient();
  const live = useQuery({ queryKey: ['article-live', initial.id], queryFn: () => api.get<ArticleDto>(`/articles/${initial.id}`), refetchInterval: 3000, initialData: initial });
  const a = live.data;
  const stages = job.until === 'outline' ? AUTO_STAGES.slice(0, 1) : AUTO_STAGES;
  const cur = stages.findIndex((s) => s.id === job.stage);
  const act = async (url: string) => {
    try {
      await api.post(url, {});
      await qc.invalidateQueries({ queryKey: ['ai-jobs'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const hasText = docText(a.doc).trim().length > 0;
  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/projects/${a.projectId}`} className="truncate text-sm text-brand-700 hover:underline">
            ← {a.companyName} / {a.projectName}
          </Link>
          <StatusBadge status={a.status} />
        </div>
        <div className="mt-1 text-xl font-bold text-slate-900">{a.title}</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Card title={hasText ? t('Bài AI đang viết') : t('Dàn ý')}>
            {hasText ? (
              <div className="prose-ch" dangerouslySetInnerHTML={{ __html: docToHtml(a.doc) }} />
            ) : a.outline.trim() ? (
              <div className="prose-ch text-sm" dangerouslySetInnerHTML={{ __html: mdToHtml(a.outline) }} />
            ) : (
              <div className="text-sm text-slate-400">{t('AI đang chuẩn bị…')}</div>
            )}
          </Card>
          <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <Card
              title={
                <span className="flex items-center gap-2">
                  <Bot size={18} className="text-violet-600" />
                  {job.status === 'paused' ? t('AI tự động tạm dừng') : job.status === 'queued' ? t('Đang chờ đến lượt AI viết') : t('AI đang tự động viết bài này')}
                </span>
              }
            >
              <ol className="space-y-2">
                {stages.map((s, i) => {
                  const done = cur > i;
                  const now = cur === i && job.status === 'running';
                  return (
                    <li key={s.id} className={cx('flex items-center gap-2 text-sm', done ? 'text-emerald-700' : now ? 'font-semibold text-violet-900' : 'text-slate-400')}>
                      {done ? (
                        <Check size={16} />
                      ) : now ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
                      ) : (
                        <span className="h-4 w-4 rounded-full border-2 border-slate-200" />
                      )}
                      {t(s.label)}
                      {now && job.progress && ['write', 'fix'].includes(s.id) && <span className="font-normal text-violet-700">· {jobLabel(job)}</span>}
                    </li>
                  );
                })}
              </ol>
              {job.status === 'paused' && job.error && <div className="mt-3 rounded bg-amber-50 p-2 text-sm text-amber-900">{job.error}</div>}
              <p className="mt-3 text-xs text-slate-500">{t('AI chạy trên máy chủ: đóng trang vẫn tiếp tục. Trong lúc AI viết, bài bị khóa sửa; xong sẽ tự mở lại trình soạn thảo.')}</p>
              <div className="mt-3 flex gap-2">
                {job.status === 'paused' && (
                  <Button size="sm" onClick={() => act(`/ai/jobs/${job.id}/retry`)}>
                    {t('Chạy tiếp')}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => confirm(t('Dừng AI? Phần đã viết vẫn được giữ.')) && act(`/ai/jobs/${job.id}/cancel`)}>
                  <CircleStop size={14} /> {t('Dừng')}
                </Button>
              </div>
            </Card>
          </aside>
        </div>
      </div>
    </div>
  );
}
