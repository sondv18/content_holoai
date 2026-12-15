// SPDX-License-Identifier: GPL-3.0-or-later
// Chạy một nhiệm vụ AI và truyền chữ về trình duyệt bằng SSE.
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AiRunInput, BriefSchema, docText, EMPTY_DOC, isSystemAdmin, type DocNode, type UsageRowDto } from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, badRequest } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { requireArticle } from '../app/articles.ts';
import { getBundle, resolvedBrand } from '../app/brand.ts';
import { requireCompany, requireProject } from '../app/access.ts';
import { chat, extractJson } from './clients.ts';
import { FAST_TASKS, systemPrompt, taskPrompt, type ArticleCtx } from './prompts.ts';
import { resolveProvider } from './providers.ts';

interface Prepared {
  system: string;
  user: string;
  json: boolean;
  projectId: string | null;
  articleId: string | null;
}

function prepare(ctx: AppContext, actor: Actor, i: ReturnType<typeof AiRunInput.parse>): Prepared {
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
  if (!i.articleId) throw badRequest('Thiếu bài viết');
  const { row } = requireArticle(ctx, actor, i.articleId, 'use_ai');
  if (['write_section', 'rewrite'].includes(i.task) && !i.selection?.trim()) throw badRequest('Chọn đoạn văn hoặc mục cần viết');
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
  const model = i.model?.trim() || (FAST_TASKS.includes(i.task) && prov.row.fast_model ? prov.row.fast_model : prov.row.default_model);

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
    const cost = (usage.inputTokens / 1e6) * prov.row.price_in + (usage.outputTokens / 1e6) * prov.row.price_out;
    ctx.db.run(
      `INSERT INTO ai_usage(id, user_id, project_id, article_id, provider_id, provider_kind, model, task, input_tokens, output_tokens, cost, ok, error, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      uuidv7(),
      actor.userId,
      p.projectId,
      p.articleId,
      prov.row.id,
      prov.row.kind,
      model,
      i.task,
      usage.inputTokens,
      usage.outputTokens,
      cost,
      ok ? 1 : 0,
      error,
      started,
    );
    res.end();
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
