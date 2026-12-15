// SPDX-License-Identifier: GPL-3.0-or-later
// Bài viết: tạo, sửa, lưu nội dung + phiên bản, chuyển trạng thái, kiểm tra quy tắc.
import type { z } from 'zod';
import {
  ACCEPTABLE_STATUSES,
  BriefSchema,
  contentType,
  countWords,
  docHeadings,
  docText,
  EMPTY_DOC,
  normalizeSearch,
  roleAllows,
  runChecks,
  type AiJobBrief,
  type ArticleBulkActionInput,
  type ArticleBulkCreateInput,
  type BulkResultDto,
  type ArticleContentInput,
  type ArticleCreateInput,
  type ArticleDto,
  type ArticleListItemDto,
  type ArticlePatchInput,
  type ArticleStatus,
  type CheckIssue,
  type DocNode,
  type MemberRole,
  type ProjectAction,
  type TransitionInput,
  type VersionDto,
} from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { allowedActions, projectRole, requireProject, visibleProjectsSql } from './access.ts';
import { resolvedBrand } from './brand.ts';
import { latestJobs, writerOf } from '../ai/auto.ts';

const SELECT = `SELECT a.*, p.name AS project_name, p.company_id, c.name AS company_name, u.full_name AS assignee_name
  FROM articles a JOIN projects p ON p.id = a.project_id JOIN companies c ON c.id = p.company_id
  LEFT JOIN users u ON u.id = a.assignee_id`;

function listItem(r: Row, job?: AiJobBrief | null): ArticleListItemDto {
  return {
    id: r.id,
    projectId: r.project_id,
    projectName: r.project_name,
    companyName: r.company_name,
    title: r.title,
    contentType: r.content_type,
    status: r.status,
    step: r.step,
    primaryKeyword: r.primary_keyword,
    assigneeId: r.assignee_id,
    assigneeName: r.assignee_name,
    dueDate: r.due_date,
    wordCount: r.word_count,
    updatedAt: r.updated_at,
    aiAuto: !!r.ai_auto,
    aiJob: job ?? null,
  };
}

/** AI đang tự động viết bài này: chặn sửa tay để hai bên không ghi đè nhau. */
function blockIfAiRunning(ctx: AppContext, id: string): void {
  if (ctx.db.get("SELECT 1 FROM ai_jobs WHERE article_id = ? AND status = 'running'", id)) {
    throw conflict('AI_JOB_RUNNING', 'AI đang tự động viết bài này. Chờ AI xong hoặc bấm Dừng rồi sửa');
  }
}

const LOCKED_ACTIONS: ProjectAction[] = ['write', 'use_ai', 'create_article'];

/** Lấy bài + kiểm tra quyền. Người viết chỉ sửa được bài giao cho mình hoặc mình tạo. */
export function requireArticle(ctx: AppContext, actor: Actor, id: string, action: ProjectAction): { row: Row; role: MemberRole } {
  const row = ctx.db.get<Row>(`${SELECT} WHERE a.id = ?`, id);
  if (!row) throw notFound('Bài viết');
  const { role } = requireProject(ctx, actor, row.project_id, action);
  if (role === 'writer' && (action === 'write' || action === 'use_ai') && row.assignee_id !== actor.userId && row.created_by !== actor.userId) {
    throw forbidden('Bài này không được giao cho bạn');
  }
  // Đã nghiệm thu: chỉ quản lý dự án được sửa / dùng AI / xóa / lưu trữ
  if (row.status === 'accepted' && LOCKED_ACTIONS.includes(action) && !roleAllows(role, 'accept')) {
    throw forbidden('Bài đã nghiệm thu: chỉ Quản lý dự án mới sửa được');
  }
  return { row, role };
}

function toDto(ctx: AppContext, actor: Actor, r: Row): ArticleDto {
  const role = projectRole(ctx, actor, { id: r.project_id, company_id: r.company_id }) ?? 'viewer';
  let can = allowedActions(role);
  if (role === 'writer' && r.assignee_id !== actor.userId && r.created_by !== actor.userId) can = can.filter((a) => a !== 'write' && a !== 'use_ai');
  if (r.status === 'accepted' && !roleAllows(role, 'accept')) can = can.filter((a) => !LOCKED_ACTIONS.includes(a));
  return {
    ...listItem(r, latestJobs(ctx, [r.id]).get(r.id)),
    companyId: r.company_id,
    metaTitle: r.meta_title,
    metaDescription: r.meta_description,
    reviewerId: r.reviewer_id,
    brief: BriefSchema.parse(JSON.parse(r.brief_json || '{}')),
    outline: r.outline,
    doc: r.doc_json ? (JSON.parse(r.doc_json) as DocNode) : EMPTY_DOC,
    revision: r.revision,
    can,
    createdAt: r.created_at,
  };
}

export function listArticles(
  ctx: AppContext,
  actor: Actor,
  f: { projectId?: string; status?: string; mine?: boolean; q?: string; limit?: number },
): ArticleListItemDto[] {
  const vis = visibleProjectsSql(actor);
  const q = normalizeSearch(f.q ?? '');
  const rows = ctx.db.all<Row>(
    `${SELECT}
     WHERE ${vis.where} AND (? IS NULL OR a.project_id = ?)
       AND (? IS NULL AND a.status <> 'archived' OR a.status = ?)
       AND (? = 0 OR a.assignee_id = ? OR a.reviewer_id = ?)
       AND (? = '' OR a.search_text LIKE ?)
     ORDER BY a.updated_at DESC LIMIT ?`,
    ...vis.params,
    f.projectId ?? null,
    f.projectId ?? null,
    f.status ?? null,
    f.status ?? null,
    f.mine ? 1 : 0,
    actor.userId,
    actor.userId,
    q,
    `%${q}%`,
    Math.min(f.limit ?? 500, 2000),
  );
  const jobs = latestJobs(ctx, rows.map((r) => r.id));
  return rows.map((r) => listItem(r, jobs.get(r.id)));
}

export function getArticle(ctx: AppContext, actor: Actor, id: string): ArticleDto {
  const { row } = requireArticle(ctx, actor, id, 'view');
  return toDto(ctx, actor, row);
}

function searchText(title: string, kw: string | null): string {
  return normalizeSearch(`${title} ${kw ?? ''}`);
}

export function createArticle(ctx: AppContext, actor: Actor, i: z.infer<typeof ArticleCreateInput>): ArticleDto {
  const { role } = requireProject(ctx, actor, i.projectId, 'write');
  // Người viết tự tạo bài thì bài giao cho chính mình
  const assignee = role === 'writer' ? actor.userId : (i.assigneeId ?? actor.userId);
  const id = uuidv7();
  const now = ctx.now();
  // Độ dài mặc định theo loại nội dung nếu brief điền sẵn không ghi
  const brief = BriefSchema.parse({ ...i.brief, targetWords: i.brief?.targetWords || contentType(i.contentType).words });
  ctx.db.tx(() => {
    ctx.db.run(
      `INSERT INTO articles(id, project_id, title, content_type, status, step, primary_keyword, assignee_id, due_date, brief_json, search_text, created_by, created_at, updated_at)
       VALUES (?,?,?,?,'idea','brief',?,?,?,?,?,?,?,?)`,
      id,
      i.projectId,
      i.title,
      i.contentType,
      i.primaryKeyword,
      assignee,
      i.dueDate,
      JSON.stringify(brief),
      searchText(i.title, i.primaryKeyword),
      actor.userId,
      now,
      now,
    );
    ctx.audit(actor, 'article.create', 'article', id, { title: i.title });
  });
  return getArticle(ctx, actor, id);
}

export function patchArticle(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ArticlePatchInput>): ArticleDto {
  const { row, role } = requireArticle(ctx, actor, id, 'write');
  if (i.outline !== undefined || i.title !== undefined) blockIfAiRunning(ctx, id);
  const assigning = i.assigneeId !== undefined || i.reviewerId !== undefined;
  if (assigning && !['manager', 'editor'].includes(role)) throw forbidden('Chỉ quản lý hoặc biên tập mới giao được bài');
  const brief = i.brief ? BriefSchema.parse({ ...JSON.parse(row.brief_json || '{}'), ...i.brief }) : null;
  const title = i.title ?? row.title;
  const kw = i.primaryKeyword === undefined ? row.primary_keyword : i.primaryKeyword;
  ctx.db.run(
    `UPDATE articles SET title = ?, content_type = ?, primary_keyword = ?,
       meta_title = ?, meta_description = ?, assignee_id = ?, reviewer_id = ?, due_date = ?,
       brief_json = ?, outline = ?, step = ?, search_text = ?, updated_at = ?
     WHERE id = ?`,
    title,
    i.contentType ?? row.content_type,
    kw,
    i.metaTitle === undefined ? row.meta_title : i.metaTitle,
    i.metaDescription === undefined ? row.meta_description : i.metaDescription,
    i.assigneeId === undefined ? row.assignee_id : i.assigneeId,
    i.reviewerId === undefined ? row.reviewer_id : i.reviewerId,
    i.dueDate === undefined ? row.due_date : i.dueDate,
    brief ? JSON.stringify(brief) : row.brief_json,
    i.outline ?? row.outline,
    i.step ?? row.step,
    searchText(title, kw),
    ctx.now(),
    id,
  );
  return getArticle(ctx, actor, id);
}

const AUTO_VERSION_GAP = 30 * 60_000;

export function saveContent(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ArticleContentInput>): { revision: number; wordCount: number } {
  const { row } = requireArticle(ctx, actor, id, 'write');
  blockIfAiRunning(ctx, id);
  if (i.baseRevision !== undefined && i.baseRevision !== row.revision) {
    throw conflict('REVISION_CONFLICT', 'Bài đã được sửa ở nơi khác. Hãy tải lại bài trước khi lưu', { revision: row.revision });
  }
  const json = JSON.stringify(i.doc);
  if (json.length > 2_000_000) throw badRequest('Bài quá dài');
  const words = countWords(docText(i.doc));
  const now = ctx.now();
  const rev = row.revision + 1;
  ctx.db.tx(() => {
    ctx.db.run(
      `UPDATE articles SET doc_json = ?, word_count = ?, revision = ?, updated_at = ?,
         status = CASE WHEN status = 'idea' THEN 'drafting' ELSE status END WHERE id = ?`,
      json,
      words,
      rev,
      now,
      id,
    );
    const last = ctx.db.get<Row>('SELECT created_at FROM article_versions WHERE article_id = ? ORDER BY created_at DESC LIMIT 1', id);
    if (i.versionLabel || !last || now - last.created_at > AUTO_VERSION_GAP) {
      ctx.db.run(
        'INSERT INTO article_versions(id, article_id, label, doc_json, word_count, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
        uuidv7(),
        id,
        i.versionLabel ?? null,
        json,
        words,
        actor.userId,
        now,
      );
    }
  });
  return { revision: rev, wordCount: words };
}

export function listVersions(ctx: AppContext, actor: Actor, id: string): VersionDto[] {
  requireArticle(ctx, actor, id, 'view');
  return ctx.db
    .all<Row>(
      `SELECT v.id, v.label, v.word_count, v.created_at, u.full_name FROM article_versions v LEFT JOIN users u ON u.id = v.created_by
       WHERE v.article_id = ? ORDER BY v.created_at DESC LIMIT 200`,
      id,
    )
    .map((r) => ({ id: r.id, label: r.label, wordCount: r.word_count, createdBy: r.full_name, createdAt: r.created_at }));
}

export function getVersion(ctx: AppContext, actor: Actor, id: string, versionId: string): { doc: DocNode } {
  requireArticle(ctx, actor, id, 'view');
  const v = ctx.db.get<Row>('SELECT doc_json FROM article_versions WHERE id = ? AND article_id = ?', versionId, id);
  if (!v) throw notFound('Phiên bản');
  return { doc: JSON.parse(v.doc_json) };
}

export function restoreVersion(ctx: AppContext, actor: Actor, id: string, versionId: string): { revision: number } {
  const { doc } = getVersion(ctx, actor, id, versionId);
  const { row } = requireArticle(ctx, actor, id, 'write');
  // Giữ lại bản hiện tại trước khi khôi phục
  if (row.doc_json) {
    ctx.db.run(
      'INSERT INTO article_versions(id, article_id, label, doc_json, word_count, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      uuidv7(),
      id,
      'Trước khi khôi phục',
      row.doc_json,
      row.word_count,
      actor.userId,
      ctx.now(),
    );
  }
  const r = saveContent(ctx, actor, id, { doc, versionLabel: 'Khôi phục' });
  ctx.audit(actor, 'article.restore', 'article', id, { versionId });
  return { revision: r.revision };
}

/** Ai được chuyển sang trạng thái nào. */
const TRANSITION_NEEDS: Record<ArticleStatus, ProjectAction> = {
  idea: 'write',
  drafting: 'write',
  in_review: 'write',
  changes_requested: 'review',
  approved: 'review',
  delivered: 'review',
  accepted: 'accept',
  archived: 'create_article',
};

export function transition(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof TransitionInput>): ArticleDto {
  const { row } = requireArticle(ctx, actor, id, TRANSITION_NEEDS[i.to]);
  if (row.status === i.to) return getArticle(ctx, actor, id);
  // Bỏ nghiệm thu cũng cần quyền nghiệm thu
  if (row.status === 'accepted') requireArticle(ctx, actor, id, 'accept');
  if (i.to === 'accepted' && !ACCEPTABLE_STATUSES.includes(row.status)) {
    throw conflict('NOT_ACCEPTABLE', 'Chỉ nghiệm thu được bài đã viết xong (Chờ duyệt, Đã duyệt, Đã giao)');
  }
  if (i.to === 'in_review') {
    const errors = checkArticle(ctx, actor, id).filter((x) => x.severity === 'error');
    if (errors.length && !i.note?.trim()) {
      throw conflict('CHECK_ERRORS', `Bài còn ${errors.length} lỗi bắt buộc. Sửa lỗi hoặc ghi lý do để vẫn gửi duyệt`, { errors });
    }
  }
  ctx.db.tx(() => {
    ctx.db.run('UPDATE articles SET status = ?, updated_at = ? WHERE id = ?', i.to, ctx.now(), id);
    ctx.audit(actor, 'article.status', 'article', id, { from: row.status, to: i.to, note: i.note });
  });
  return getArticle(ctx, actor, id);
}

export function deleteArticle(ctx: AppContext, actor: Actor, id: string): void {
  requireArticle(ctx, actor, id, 'create_article');
  // AI đang tự động viết bài này: dừng trước khi xóa
  for (const j of ctx.db.all<Row>("SELECT id FROM ai_jobs WHERE article_id = ? AND status = 'running'", id)) writerOf(ctx)?.abort(j.id);
  ctx.db.tx(() => {
    ctx.db.run('DELETE FROM articles WHERE id = ?', id);
    ctx.audit(actor, 'article.delete', 'article', id);
  });
}

export function checkArticle(ctx: AppContext, actor: Actor, id: string): CheckIssue[] {
  const { row } = requireArticle(ctx, actor, id, 'view');
  const brand = resolvedBrand(ctx, row.project_id);
  const doc = row.doc_json ? (JSON.parse(row.doc_json) as DocNode) : EMPTY_DOC;
  const brief = BriefSchema.parse(JSON.parse(row.brief_json || '{}'));
  return runChecks({
    title: row.title,
    text: docText(doc),
    headings: docHeadings(doc),
    metaTitle: row.meta_title,
    metaDescription: row.meta_description,
    primaryKeyword: row.primary_keyword,
    targetWords: brief.targetWords,
    rules: brand.rules,
    glossary: brand.glossary,
  });
}

export function dashboard(ctx: AppContext, actor: Actor, since: number) {
  const vis = visibleProjectsSql(actor);
  const byStatus = ctx.db.all<Row>(
    `SELECT a.status, COUNT(*) AS n FROM articles a JOIN projects p ON p.id = a.project_id WHERE ${vis.where} GROUP BY a.status`,
    ...vis.params,
  );
  const mine = listArticles(ctx, actor, { mine: true, limit: 50 }).filter((a) => !['delivered', 'accepted', 'archived'].includes(a.status));
  const review = listArticles(ctx, actor, { status: 'in_review', limit: 50 });
  const usage = ctx.db.get<Row>(
    'SELECT COUNT(*) AS calls, COALESCE(SUM(input_tokens + output_tokens), 0) AS tokens, COALESCE(SUM(cost), 0) AS cost FROM ai_usage WHERE created_at >= ? AND (? = 1 OR user_id = ?)',
    since,
    vis.params.length ? 0 : 1,
    actor.userId,
  )!;
  return {
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])) as Record<string, number>,
    mine,
    review,
    usage: { calls: usage.calls, tokens: usage.tokens, cost: usage.cost },
  };
}

/** Tạo nhiều bài một lần (kế hoạch nội dung). Kiểm tra quyền một lần, mọi bài trong cùng giao dịch. */
export function createArticles(ctx: AppContext, actor: Actor, i: z.infer<typeof ArticleBulkCreateInput>): { ids: string[] } {
  requireProject(ctx, actor, i.projectId, 'write');
  const ids: string[] = [];
  ctx.db.tx(() => {
    for (const it of i.items) ids.push(createArticle(ctx, actor, { ...it, projectId: i.projectId }).id);
  });
  return { ids };
}

/** Xóa / đổi trạng thái nhiều bài. Từng bài kiểm tra quyền riêng; bài không làm được thì báo lý do, không chặn các bài khác. */
export function bulkAction(ctx: AppContext, actor: Actor, i: z.infer<typeof ArticleBulkActionInput>): BulkResultDto {
  if (i.action === 'status' && !i.to) throw badRequest('Chọn trạng thái');
  const out: BulkResultDto = { done: [], failed: [] };
  for (const id of [...new Set(i.ids)]) {
    try {
      if (i.action === 'delete') deleteArticle(ctx, actor, id);
      else transition(ctx, actor, id, { to: i.to!, note: i.note ?? (i.to === 'in_review' ? 'Gửi duyệt hàng loạt' : undefined) });
      out.done.push(id);
    } catch (e: any) {
      const title = ctx.db.get<Row>('SELECT title FROM articles WHERE id = ?', id)?.title ?? id;
      out.failed.push({ id, title, message: String(e?.message ?? e) });
    }
  }
  return out;
}
