// SPDX-License-Identifier: GPL-3.0-or-later
// Chạy một nhiệm vụ AI và truyền chữ về trình duyệt bằng SSE.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AiRunInput, BriefSchema, docText, EMPTY_DOC, isSystemAdmin, type AiTask, type DocNode, type UsageRowDto } from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, badRequest } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requireArticle } from '../app/articles.ts';
import { getBundle, resolvedBrand } from '../app/brand.ts';
import { requireCompany, requireProject } from '../app/access.ts';
import { chat, extractJson } from './clients.ts';
import { FAST_TASKS, systemPrompt, taskPrompt, type ArticleCtx } from './prompts.ts';
import { allowedModels, resolveProvider, type ResolvedProvider } from './providers.ts';

export interface Prepared {
  system: string;
  user: string;
  json: boolean;
  projectId: string | null;
  articleId: string | null;
}

export function prepare(ctx: AppContext, actor: Actor, i: ReturnType<typeof AiRunInput.parse>): Prepared {
  if (i.task === 'brand_from_samples') {
    if (!i.scope || !i.scopeId) throw badRequest('Thiếu phạm vi Brand Kit');
    if (i.scope === 'company') requireCompany(ctx, actor, i.scopeId, 'edit_brand');
    else requireProject(ctx, actor, i.scopeId, 'edit_brand');
    const bundle = getBundle(ctx, actor, i.scope, i.scopeId);
    const own = bundle.samples.filter((s) => s.scope === i.scope);
    const text = (own.length ? own : bundle.samples).map((s, n) => `--- Bài ${n + 1}: ${s.title} ---\n${s.content}`).join('\n\n');
    const pasted = i.selection?.trim() ?? '';
    const samplesText = [pasted, text].filter(Boolean).join('\n\n');
    if (samplesText.length < 200) throw badRequest('Cần ít nhất một bài mẫu (hoặc dán nội dung bài cũ) để AI phân tích');
    const t = taskPrompt({ task: i.task, samplesText });
    return {
      system: 'Bạn là chuyên gia chiến lược nội dung và thương hiệu, phân tích văn phong tiếng Việt.',
      ...t,
      projectId: i.scope === 'project' ? i.scopeId : null,
      articleId: null,
    };
  }
  if (i.task === 'plan') {
    if (i.scope !== 'project' || !i.scopeId) throw badRequest('Chọn dự án để lập kế hoạch');
    const { project: proj } = requireProject(ctx, actor, i.scopeId, 'use_ai');
    const brand = resolvedBrand(ctx, proj.id);
    const existing = ctx.db
      .all<Row>("SELECT title, primary_keyword FROM articles WHERE project_id = ? AND status <> 'archived' ORDER BY created_at DESC LIMIT 150", proj.id)
      .map((r) => (r.primary_keyword ? `${r.title} (từ khóa: ${r.primary_keyword})` : r.title));
    const projectInfo = [`Tên: ${proj.name}`, proj.description && `Mô tả: ${proj.description}`, proj.goal && `Mục tiêu: ${proj.goal}`].filter(Boolean).join('\n');
    const t = taskPrompt({ task: 'plan', instruction: i.instruction, plan: { count: i.count ?? 10, contentType: i.contentType || undefined, projectInfo, existing } });
    return { system: systemPrompt(brand, null, { samples: false }), ...t, projectId: proj.id, articleId: null };
  }
  if (!i.articleId) throw badRequest('Thiếu bài viết');
  const { row } = requireArticle(ctx, actor, i.articleId, 'use_ai');
  if (['write_section', 'rewrite', 'fix'].includes(i.task) && !i.selection?.trim()) throw badRequest('Chọn đoạn văn hoặc mục cần viết');
  const brand = resolvedBrand(ctx, row.project_id);
  const doc = row.doc_json ? (JSON.parse(row.doc_json) as DocNode) : EMPTY_DOC;
  const article: ArticleCtx = {
    title: row.title,
    contentType: row.content_type,
    primaryKeyword: row.primary_keyword,
    brief: BriefSchema.parse(JSON.parse(row.brief_json || '{}')),
    outline: row.outline,
    text: docText(doc),
  };
  if (['meta', 'review'].includes(i.task) && article.text.trim().length < 100) throw badRequest('Bài chưa có nội dung');
  const t = taskPrompt({ task: i.task, article, selection: i.selection, instruction: i.instruction });
  // Viết lại đoạn ngắn / meta không cần bài mẫu dài
  const system = systemPrompt(brand, row.content_type, { samples: !['meta'].includes(i.task) });
  return { system, ...t, projectId: row.project_id, articleId: row.id };
}

/** Xem prompt sẽ gửi (nút "Xem prompt đã gửi"). */
export function previewPrompt(ctx: AppContext, actor: Actor, body: unknown): { system: string; user: string } {
  const i = AiRunInput.parse(body);
  const p = prepare(ctx, actor, i);
  return { system: p.system, user: p.user };
}

export async function runAi(ctx: AppContext, actor: Actor, req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const i = AiRunInput.parse(req.body);
  const p = prepare(ctx, actor, i);
  const prov = resolveProvider(ctx, i.providerId);
  // Chọn model cụ thể: phải nằm trong danh sách quản trị cho phép (tránh tự ý dùng model đắt).
  // Để trống = tự động: model chính, riêng bước phụ (gợi ý tiêu đề, meta) dùng model nhanh nếu có.
  const model = pickModel(prov, i.task, i.model);

  const ac = new AbortController();
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
    Connection: 'keep-alive',
  });
  res.on('close', () => {
    if (!res.writableFinished) ac.abort();
  });
  const send = (o: unknown) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(o)}\n\n`);
  };
  send({ type: 'start', provider: prov.row.name, model });
  const ping = setInterval(() => res.writableEnded || res.write(': ping\n\n'), 15_000);

  const started = ctx.now();
  let ok = true;
  let error: string | null = null;
  let usage = { inputTokens: 0, outputTokens: 0 };
  let text = '';
  try {
    const r = await chat(prov.conn, { model, system: p.system, user: p.user, json: p.json, signal: ac.signal, onDelta: (d) => send({ type: 'delta', text: d }) });
    text = r.text;
    usage = r.usage;
    // Nhà cung cấp không trả số token: ước lượng ~4 ký tự / token
    if (!usage.inputTokens) usage.inputTokens = Math.ceil((p.system.length + p.user.length) / 4);
    if (!usage.outputTokens) usage.outputTokens = Math.ceil(text.length / 4);
    send({ type: 'done', text, json: p.json ? extractJson(text) : undefined, usage, model });
  } catch (e: any) {
    ok = false;
    if (e?.name === 'AbortError' || ac.signal.aborted) {
      error = 'Đã dừng';
      usage.outputTokens = Math.ceil(text.length / 4);
    } else {
      error = e instanceof AppError ? e.message : String(e?.message ?? e);
      req.log.warn({ err: e }, 'ai run failed');
      send({ type: 'error', code: e?.code ?? 'AI_ERROR', message: error });
    }
  } finally {
    clearInterval(ping);
    logUsage(ctx, { userId: actor.userId, prov, model, task: i.task, p, usage, ok, error, started });
    res.end();
  }
}

/** Model dùng cho một nhiệm vụ: model chọn phải được quản trị cho phép; trống = model chính, bước phụ dùng model nhanh. */
export function pickModel(prov: ResolvedProvider, task: AiTask, picked?: string | null): string {
  const m = picked?.trim();
  if (m && !allowedModels(prov.row).includes(m)) throw badRequest('Model này chưa được quản trị cho phép dùng');
  return m || (FAST_TASKS.includes(task) && prov.row.fast_model ? prov.row.fast_model : prov.row.default_model);
}

interface UsageLog {
  userId: string;
  prov: ResolvedProvider;
  model: string;
  task: string;
  p: Pick<Prepared, 'projectId' | 'articleId'>;
  usage: { inputTokens: number; outputTokens: number };
  ok: boolean;
  error: string | null;
  started: number;
}

function logUsage(ctx: AppContext, u: UsageLog): void {
  const cost = (u.usage.inputTokens / 1e6) * u.prov.row.price_in + (u.usage.outputTokens / 1e6) * u.prov.row.price_out;
  ctx.db.run(
    `INSERT INTO ai_usage(id, user_id, project_id, article_id, provider_id, provider_kind, model, task, input_tokens, output_tokens, cost, ok, error, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    uuidv7(),
    u.userId,
    u.p.projectId,
    u.p.articleId,
    u.prov.row.id,
    u.prov.row.kind,
    u.model,
    u.task,
    u.usage.inputTokens,
    u.usage.outputTokens,
    cost,
    u.ok ? 1 : 0,
    u.error,
    u.started,
  );
}

/** Gọi AI không qua trình duyệt (AI tự động chạy nền). Ghi thống kê như mọi lần gọi khác. */
export async function callAi(
  ctx: AppContext,
  userId: string,
  prov: ResolvedProvider,
  model: string,
  task: AiTask,
  p: Prepared,
  signal: AbortSignal,
): Promise<{ text: string; json: any }> {
  const started = ctx.now();
  let usage = { inputTokens: 0, outputTokens: 0 };
  let text = '';
  try {
    const r = await chat(prov.conn, { model, system: p.system, user: p.user, json: p.json, signal, onDelta: (d) => (text += d) });
    text = r.text;
    usage = r.usage;
    if (!usage.inputTokens) usage.inputTokens = Math.ceil((p.system.length + p.user.length) / 4);
    if (!usage.outputTokens) usage.outputTokens = Math.ceil(text.length / 4);
    logUsage(ctx, { userId, prov, model, task: `auto:${task}`, p, usage, ok: true, error: null, started });
    return { text, json: p.json ? extractJson(text) : null };
  } catch (e: any) {
    usage.outputTokens = Math.ceil(text.length / 4);
    const error = e?.name === 'AbortError' || signal.aborted ? 'Đã dừng' : e instanceof AppError ? e.message : String(e?.message ?? e);
    logUsage(ctx, { userId, prov, model, task: `auto:${task}`, p, usage, ok: false, error, started });
    throw e;
  }
}

/** Thống kê dùng AI theo người dùng / dự án / model trong khoảng thời gian. */
export function usageReport(ctx: AppContext, actor: Actor, by: 'user' | 'project' | 'model', from: number, to: number): UsageRowDto[] {
  const admin = isSystemAdmin(actor.role);
  const col = by === 'user' ? 'g.user_id' : by === 'project' ? 'g.project_id' : 'g.model';
  const label =
    by === 'user'
      ? '(SELECT full_name FROM users WHERE id = g.user_id)'
      : by === 'project'
        ? "(SELECT c.name || ' / ' || p.name FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = g.project_id)"
        : 'g.model';
  return ctx.db
    .all<Row>(
      `SELECT ${col} AS k, ${label} AS label, COUNT(*) AS calls, SUM(input_tokens) AS i, SUM(output_tokens) AS o, SUM(cost) AS cost
       FROM ai_usage g WHERE g.created_at >= ? AND g.created_at < ? AND (? = 1 OR g.user_id = ?)
       GROUP BY ${col} ORDER BY cost DESC, calls DESC`,
      from,
      to,
      admin ? 1 : 0,
      actor.userId,
    )
    .map((r) => ({ key: r.k ?? '-', label: r.label ?? '(không rõ)', calls: r.calls, inputTokens: r.i ?? 0, outputTokens: r.o ?? 0, cost: r.cost ?? 0 }));
}
