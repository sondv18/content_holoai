// SPDX-License-Identifier: GPL-3.0-or-later
// AI tự động: hàng đợi việc chạy nền trên máy chủ. Mỗi việc đưa một bài đi qua các chặng
// dàn ý → viết (từng mục với bài dài) → sửa lỗi quy tắc → meta → Chờ duyệt.
// Không bao giờ tự giao / xuất bản: bài dừng ở Chờ duyệt (hoặc Đang viết nếu còn lỗi) cho người đọc.
import type { z } from 'zod';
import {
  AiAutoSettingsSchema,
  BriefSchema,
  docText,
  docToMarkdown,
  EMPTY_DOC,
  isSystemAdmin,
  mdToDoc,
  countWords,
  type AiAutoSettings,
  type AiJobBrief,
  type AiJobCreateInput,
  type AiJobDto,
  type AiJobStage,
  type AiTask,
  type DocNode,
  type SystemRole,
} from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { checkArticle, requireArticle } from '../app/articles.ts';
import { callAi, pickModel, prepare } from './run.ts';
import { resolveProvider } from './providers.ts';

const SETTINGS_KEY = 'ai_auto';
/** Bài từ chừng này chữ và dàn ý từ 3 mục trở lên: viết từng mục cho đủ dài, ít lặp ý. */
const SECTION_MODE_WORDS = 700;
const ACTIVE = ['queued', 'running', 'paused'];

export function getAutoSettings(ctx: AppContext): AiAutoSettings {
  return AiAutoSettingsSchema.parse(ctx.getSetting(SETTINGS_KEY, {}));
}

export function saveAutoSettings(ctx: AppContext, actor: Actor, body: unknown): AiAutoSettings {
  if (!isSystemAdmin(actor.role)) throw forbidden();
  const s = AiAutoSettingsSchema.parse(body);
  ctx.setSetting(SETTINGS_KEY, s);
  ctx.audit(actor, 'ai_auto.settings', null, null, s);
  writerOf(ctx)?.kick();
  return s;
}

function outlineSections(outline: string): string[] {
  return outline
    .split('\n')
    .map((l) => /^(#{2,3})\s+(.+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => `${m[1]} ${m[2]!.trim()}`);
}

const brief = (r: Row): AiJobBrief => ({ id: r.id, status: r.status, stage: r.stage, until: r.until, progress: r.progress, error: r.error });

/** Việc gần nhất còn cần chú ý (đang chờ / chạy / tạm dừng / lỗi) của từng bài. */
export function latestJobs(ctx: AppContext, articleIds: string[]): Map<string, AiJobBrief> {
  const out = new Map<string, AiJobBrief>();
  if (!articleIds.length) return out;
  for (let i = 0; i < articleIds.length; i += 500) {
    const ids = articleIds.slice(i, i + 500);
    const rows = ctx.db.all<Row>(
      `SELECT * FROM ai_jobs WHERE article_id IN (${ids.map(() => '?').join(',')}) AND status IN ('queued','running','paused','failed') ORDER BY created_at`,
      ...ids,
    );
    for (const r of rows) out.set(r.article_id, brief(r));
  }
  return out;
}

function startOfToday(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function createJobs(ctx: AppContext, actor: Actor, i: z.infer<typeof AiJobCreateInput>): { batchId: string; jobs: AiJobBrief[] } {
  const ids = [...new Set(i.articleIds)];
  const rows = ids.map((id) => requireArticle(ctx, actor, id, 'use_ai').row);
  // Kiểm tra AI và model ngay khi bấm, không để lỗi nằm chờ trong hàng đợi
  const prov = resolveProvider(ctx, i.providerId);
  pickModel(prov, 'write_all', i.model);
  const busy = rows.filter((r) => ctx.db.get('SELECT 1 FROM ai_jobs WHERE article_id = ? AND status IN (?,?,?)', r.id, ...ACTIVE));
  if (busy.length) throw conflict('AI_JOB_ACTIVE', `AI đang tự động viết bài "${busy[0]!.title}"`);
  const set = getAutoSettings(ctx);
  if (set.dailyLimit && !isSystemAdmin(actor.role)) {
    const used = ctx.db.get<Row>('SELECT COUNT(*) AS n FROM ai_jobs WHERE user_id = ? AND created_at >= ?', actor.userId, startOfToday(ctx.now()))!.n as number;
    if (used + rows.length > set.dailyLimit) {
      throw new AppError(429, 'AI_AUTO_LIMIT', `Mỗi ngày mỗi người được AI tự động tối đa ${set.dailyLimit} bài (hôm nay còn ${Math.max(0, set.dailyLimit - used)}). Quản trị đổi giới hạn trong Cài đặt → AI`);
    }
  }
  const batchId = uuidv7();
  const now = ctx.now();
  const jobs: AiJobBrief[] = [];
  ctx.db.tx(() => {
    for (const r of rows) {
      const id = uuidv7();
      ctx.db.run(
        `INSERT INTO ai_jobs(id, batch_id, article_id, project_id, user_id, provider_id, model, until, status, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,'queued',?,?)`,
        id,
        batchId,
        r.id,
        r.project_id,
        actor.userId,
        i.providerId ?? null,
        i.model?.trim() || null,
        i.until,
        now,
        now,
      );
      jobs.push({ id, status: 'queued', stage: null, until: i.until, progress: null, error: null });
    }
    ctx.audit(actor, 'ai_auto.start', 'project', rows[0]!.project_id, { batchId, count: rows.length, until: i.until });
  });
  writerOf(ctx)?.kick();
  return { batchId, jobs };
}

/** Việc AI của các dự án người dùng xem được: đang chạy + xong trong 24 giờ. */
export function listJobs(ctx: AppContext, actor: Actor, f: { projectId?: string; articleId?: string }): AiJobDto[] {
  const since = ctx.now() - 24 * 3600_000;
  const rows = ctx.db.all<Row>(
    `SELECT j.*, a.title AS article_title, u.full_name AS user_name FROM ai_jobs j JOIN articles a ON a.id = j.article_id LEFT JOIN users u ON u.id = j.user_id
     WHERE (? IS NULL OR j.project_id = ?) AND (? IS NULL OR j.article_id = ?) AND (j.status IN ('queued','running','paused') OR j.updated_at >= ?)
     ORDER BY j.created_at DESC LIMIT 300`,
    f.projectId ?? null,
    f.projectId ?? null,
    f.articleId ?? null,
    f.articleId ?? null,
    since,
  );
  const seen = new Map<string, boolean>();
  return rows
    .filter((r) => {
      if (!seen.has(r.article_id)) {
        try {
          requireArticle(ctx, actor, r.article_id, 'view');
          seen.set(r.article_id, true);
        } catch {
          seen.set(r.article_id, false);
        }
      }
      return seen.get(r.article_id);
    })
    .map((r) => ({
      ...brief(r),
      batchId: r.batch_id,
      articleId: r.article_id,
      articleTitle: r.article_title,
      projectId: r.project_id,
      userName: r.user_name,
      createdAt: r.created_at,
      finishedAt: r.finished_at,
    }));
}

function jobFor(ctx: AppContext, actor: Actor, id: string): Row {
  const j = ctx.db.get<Row>('SELECT * FROM ai_jobs WHERE id = ?', id);
  if (!j) throw notFound('Việc AI');
  if (j.user_id !== actor.userId) requireArticle(ctx, actor, j.article_id, 'review');
  else requireArticle(ctx, actor, j.article_id, 'view');
  return j;
}

/** Dừng một việc (đang chạy thì ngắt ngay; phần đã viết được giữ) hoặc ẩn việc lỗi. */
export function cancelJob(ctx: AppContext, actor: Actor, id: string): void {
  const j = jobFor(ctx, actor, id);
  if (!['queued', 'running', 'paused', 'failed'].includes(j.status)) return;
  ctx.db.run("UPDATE ai_jobs SET status = 'canceled', finished_at = COALESCE(finished_at, ?), updated_at = ? WHERE id = ?", ctx.now(), ctx.now(), id);
  writerOf(ctx)?.abort(id);
}

export function cancelBatch(ctx: AppContext, actor: Actor, batchId: string): void {
  for (const j of ctx.db.all<Row>("SELECT id FROM ai_jobs WHERE batch_id = ? AND status IN ('queued','running','paused')", batchId)) cancelJob(ctx, actor, j.id);
}

/** Chạy lại việc lỗi / tạm dừng (sau khi sửa key, nạp thêm hạn mức…). */
export function retryJob(ctx: AppContext, actor: Actor, id: string): void {
  const j = jobFor(ctx, actor, id);
  if (!['paused', 'failed'].includes(j.status)) return;
  ctx.db.run("UPDATE ai_jobs SET status = 'queued', error = NULL, updated_at = ? WHERE id = ?", ctx.now(), id);
  writerOf(ctx)?.kick();
}

export function resumeBatch(ctx: AppContext, actor: Actor, batchId: string): void {
  for (const j of ctx.db.all<Row>("SELECT id FROM ai_jobs WHERE batch_id = ? AND status = 'paused'", batchId)) retryJob(ctx, actor, j.id);
}

// ---------- Bộ chạy nền

class Canceled extends Error {}

/** Lỗi do key / hạn mức / mạng: dừng cả đợt thay vì đốt tiếp từng bài. */
function stopsBatch(e: any): boolean {
  const m = String(e?.message ?? '');
  return ['AI_NO_KEY', 'AI_UNREACHABLE', 'NO_AI_PROVIDER', 'AI_KEY_UNREADABLE'].includes(e?.code) || /\((401|402|403|429)\)/.test(m);
}

export class AutoWriter {
  private readonly running = new Map<string, AbortController>();
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private idle: Promise<void> = Promise.resolve();

  constructor(
    private readonly ctx: AppContext,
    private readonly log: (msg: string, err?: unknown) => void,
  ) {}

  start(): void {
    // Việc đang chạy khi máy chủ tắt: chạy lại từ chặng còn dở
    this.ctx.db.run("UPDATE ai_jobs SET status = 'queued', updated_at = ? WHERE status = 'running'", this.ctx.now());
    this.timer = setInterval(() => this.kick(), 5000);
    this.timer.unref?.();
    this.kick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    for (const ac of this.running.values()) ac.abort();
    await this.idle;
  }

  /** Chờ mọi việc đang chạy xong (dùng trong kiểm thử). */
  async drain(): Promise<void> {
    for (let i = 0; i < 400; i++) {
      this.kick();
      const pending = this.ctx.db.get("SELECT 1 FROM ai_jobs WHERE status IN ('queued','running')");
      if (!pending && !this.running.size) return;
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  abort(id: string): void {
    this.running.get(id)?.abort();
  }

  kick(): void {
    if (this.stopped) return;
    const max = getAutoSettings(this.ctx).concurrency;
    while (this.running.size < max) {
      const busy = [...this.running.keys()];
      const j = this.ctx.db.get<Row>(
        `SELECT * FROM ai_jobs WHERE status = 'queued' ${busy.length ? `AND id NOT IN (${busy.map(() => '?').join(',')})` : ''} ORDER BY created_at, id LIMIT 1`,
        ...busy,
      );
      if (!j) return;
      const ac = new AbortController();
      this.running.set(j.id, ac);
      this.ctx.db.run("UPDATE ai_jobs SET status = 'running', started_at = COALESCE(started_at, ?), updated_at = ? WHERE id = ?", this.ctx.now(), this.ctx.now(), j.id);
      const p = this.process(j, ac.signal)
        .catch((e) => this.log('ai auto job crashed', e))
        .finally(() => {
          this.running.delete(j.id);
          this.kick();
        });
      this.idle = Promise.all([this.idle, p]).then(() => undefined);
    }
  }

  private set(id: string, fields: Record<string, unknown>): void {
    const keys = Object.keys(fields);
    this.ctx.db.run(`UPDATE ai_jobs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((k) => fields[k] as any), this.ctx.now(), id);
  }

  private async process(job: Row, signal: AbortSignal): Promise<void> {
    const { ctx } = this;
    const id = job.id as string;
    const stage = (s: AiJobStage, progress: string | null = null) => {
      if (signal.aborted || ctx.db.get<Row>('SELECT status FROM ai_jobs WHERE id = ?', id)?.status !== 'running') throw new Canceled();
      this.set(id, { stage: s, progress });
    };
    try {
      const u = ctx.db.get<Row>('SELECT * FROM users WHERE id = ? AND active = 1', job.user_id);
      if (!u) throw new AppError(403, 'FORBIDDEN', 'Người bật AI tự động đã bị khóa tài khoản');
      const actor: Actor = { userId: u.id, username: u.username, fullName: u.full_name, role: u.role as SystemRole, sessionId: 'ai-auto' };
      const prov = resolveProvider(ctx, job.provider_id);
      const ask = async (task: AiTask, extra: { selection?: string; instruction?: string } = {}) => {
        const p = prepare(ctx, actor, { task, articleId: job.article_id, ...extra });
        return callAi(ctx, actor.userId, prov, pickModel(prov, task, job.model), task, p, signal);
      };
      const article = () => requireArticle(ctx, actor, job.article_id, 'use_ai').row;
      const docOf = (r: Row): DocNode => (r.doc_json ? JSON.parse(r.doc_json) : EMPTY_DOC);

      // 1. Dàn ý
      let a = article();
      if (!a.outline.trim()) {
        stage('outline', 'Lập dàn ý');
        const r = await ask('outline');
        this.patchArticle(a.id, { outline: r.text.trim(), step: 'outline' });
      }
      if (job.until === 'outline') {
        this.patchArticle(a.id, { step: 'outline' });
        return this.finish(id, null);
      }

      // 2. Viết (bỏ qua nếu bài đã có nội dung)
      a = article();
      if (docText(docOf(a)).trim().length < 200) {
        const b = BriefSchema.parse(JSON.parse(a.brief_json || '{}'));
        const sections = outlineSections(a.outline);
        let md: string;
        if (sections.length >= 3 && b.targetWords >= SECTION_MODE_WORDS) {
          const h1 = /^#\s+(.+)$/m.exec(a.outline)?.[1]?.trim() || a.title;
          md = `# ${h1}\n`;
          for (const [n, sec] of sections.entries()) {
            stage('write', `Viết mục ${n + 1}/${sections.length}`);
            const r = await ask('write_section', { selection: sec });
            md += `\n${r.text.trim()}\n`;
            this.saveDoc(actor, a.id, md, null);
          }
        } else {
          stage('write', 'Viết cả bài');
          md = (await ask('write_all')).text.trim();
        }
        this.saveDoc(actor, a.id, md, 'AI tự động: Viết bài');
      }

      // 3. Sửa lỗi quy tắc bắt buộc (một lần)
      // Lỗi bắt buộc + thuật ngữ viết sai (Brand Kit)
      const fixable = checkArticle(ctx, actor, a.id).filter((x) => x.severity === 'error' || x.code === 'glossary');
      if (fixable.length) {
        stage('fix', `Sửa ${fixable.length} lỗi quy tắc`);
        const cur = article();
        const r = await ask('fix', {
          selection: docToMarkdown(docOf(cur)),
          instruction: fixable.map((x) => `- ${x.message}`).join('\n'),
        });
        if (r.text.trim().length > 100) this.saveDoc(actor, a.id, r.text.trim(), 'AI tự động: Sửa lỗi quy tắc');
      }

      // 4. Meta
      stage('meta', 'Viết meta title & description');
      const meta = (await ask('meta')).json;
      if (meta && typeof meta === 'object') {
        this.patchArticle(a.id, {
          meta_title: typeof meta.metaTitle === 'string' ? meta.metaTitle.slice(0, 300) : undefined,
          meta_description: typeof meta.metaDescription === 'string' ? meta.metaDescription.slice(0, 500) : undefined,
        });
      }

      // 5. Kết thúc: hết lỗi bắt buộc thì gửi Chờ duyệt, còn lỗi thì để Đang viết cho người sửa
      stage('finish');
      const errors = checkArticle(ctx, actor, a.id).filter((x) => x.severity === 'error');
      const cur = article();
      const to = errors.length ? 'drafting' : 'in_review';
      ctx.db.tx(() => {
        this.patchArticle(a.id, { step: 'check', ai_auto: 1, status: ['idea', 'drafting', 'changes_requested'].includes(cur.status) ? to : undefined });
        if (cur.status !== to && to === 'in_review') ctx.audit(actor, 'article.status', 'article', a.id, { from: cur.status, to, note: 'AI tự động' });
      });
      return this.finish(id, errors.length ? `Còn ${errors.length} lỗi bắt buộc, cần người sửa trước khi gửi duyệt` : null);
    } catch (e: any) {
      if (e instanceof Canceled || signal.aborted) {
        // Đã hủy (hoặc máy chủ tắt): giữ nguyên phần đã viết
        if (this.stopped) this.set(id, { status: 'queued' });
        return;
      }
      const msg = e instanceof AppError ? e.message : String(e?.message ?? e);
      if (stopsBatch(e)) {
        this.set(id, { status: 'paused', error: msg });
        ctx.db.run("UPDATE ai_jobs SET status = 'paused', error = ?, updated_at = ? WHERE batch_id = ? AND status = 'queued'", msg, ctx.now(), job.batch_id);
      } else {
        this.set(id, { status: 'failed', error: msg, finished_at: ctx.now() });
      }
      this.log(`ai auto job ${id} ${stopsBatch(e) ? 'paused' : 'failed'}: ${msg}`);
    }
  }

  private finish(id: string, note: string | null): void {
    this.set(id, { status: 'done', stage: null, progress: null, error: note, finished_at: this.ctx.now() });
  }

  private patchArticle(id: string, f: Record<string, unknown>): void {
    const keys = Object.keys(f).filter((k) => f[k] !== undefined);
    if (!keys.length) return;
    this.ctx.db.run(`UPDATE articles SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((k) => f[k] as any), this.ctx.now(), id);
  }

  /** Lưu nội dung bài (tăng revision để trình soạn thảo đang mở biết có bản mới); label = tạo phiên bản. */
  private saveDoc(actor: Actor, id: string, md: string, label: string | null): void {
    const doc = mdToDoc(md);
    const json = JSON.stringify(doc);
    const words = countWords(docText(doc));
    const now = this.ctx.now();
    this.ctx.db.tx(() => {
      this.ctx.db.run(
        `UPDATE articles SET doc_json = ?, word_count = ?, revision = revision + 1, updated_at = ?, step = 'write',
           status = CASE WHEN status = 'idea' THEN 'drafting' ELSE status END WHERE id = ?`,
        json,
        words,
        now,
        id,
      );
      if (label) {
        this.ctx.db.run(
          'INSERT INTO article_versions(id, article_id, label, doc_json, word_count, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
          uuidv7(),
          id,
          label,
          json,
          words,
          actor.userId,
          now,
        );
      }
    });
  }
}

const writers = new WeakMap<AppContext, AutoWriter>();
export const writerOf = (ctx: AppContext): AutoWriter | undefined => writers.get(ctx);

export function startAutoWriter(ctx: AppContext, log: (msg: string, err?: unknown) => void): AutoWriter {
  const w = new AutoWriter(ctx, log);
  writers.set(ctx, w);
  w.start();
  return w;
}
