// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo năng suất theo nhân viên / dự án trong một kỳ (ngày, tuần, tháng) + xu hướng các kỳ gần đây.
// Mốc thời gian do trình duyệt gửi (giờ địa phương của người xem), máy chủ không tự giả định múi giờ.
import { isSystemAdmin, roleAllows, type ReportDto, type ReportRowDto } from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest } from '../core/errors.ts';
import { projectRole, visibleProjectsSql } from './access.ts';

const OPEN = ['idea', 'drafting', 'in_review', 'changes_requested'];
const MILESTONES = ['in_review', 'approved', 'accepted'] as const;

export interface ReportQuery {
  by: 'user' | 'project';
  from: number;
  to: number;
  /** Ngày hôm nay của người xem (YYYY-MM-DD) để tính bài quá hạn */
  today: string;
  /** Mốc các kỳ cho biểu đồ xu hướng (n+1 mốc = n kỳ) */
  edges: number[];
}

export function report(ctx: AppContext, actor: Actor, q: ReportQuery): ReportDto {
  if (q.to <= q.from) throw badRequest('Khoảng thời gian không hợp lệ');
  const edges = [...q.edges].sort((a, b) => a - b).slice(0, 41);
  const admin = isSystemAdmin(actor.role);
  const vis = visibleProjectsSql(actor);
  const projects = ctx.db.all<Row>(
    `SELECT p.id, p.name, p.company_id, c.name AS company_name FROM projects p JOIN companies c ON c.id = p.company_id WHERE ${vis.where}`,
    ...vis.params,
  );
  // Quản lý / biên tập: xem số liệu cả dự án. Người viết, người xem: chỉ số liệu của chính mình.
  const full = new Set<string>();
  const costOk = new Set<string>();
  const projName = new Map<string, string>();
  for (const p of projects) {
    projName.set(p.id, `${p.company_name} / ${p.name}`);
    const role = projectRole(ctx, actor, { id: p.id, company_id: p.company_id });
    if (role && roleAllows(role, 'review')) full.add(p.id);
    if (role && roleAllows(role, 'view_cost')) costOk.add(p.id);
  }

  const arts = ctx.db
    .all<Row>(
      `SELECT a.id, a.assignee_id, a.project_id, a.created_at, a.word_count, a.status, a.due_date FROM articles a JOIN projects p ON p.id = a.project_id WHERE ${vis.where}`,
      ...vis.params,
    )
    .filter((a) => full.has(a.project_id) || a.assignee_id === actor.userId);
  const byId = new Map(arts.map((a) => [a.id as string, a]));
  const keyOf = (a: Row): string => (q.by === 'user' ? (a.assignee_id ?? '') : a.project_id);

  const lo = Math.min(q.from, edges[0] ?? q.from);
  const hi = Math.max(q.to, edges.at(-1) ?? q.to);
  // Mỗi bài chỉ tính một lần cho mỗi mốc (gửi duyệt / duyệt / nghiệm thu) trong một kỳ
  const events = ctx.db
    .all<Row>(
      `SELECT entity_id, json_extract(meta_json, '$.to') AS st, created_at FROM audit_log
       WHERE action = 'article.status' AND created_at >= ? AND created_at < ?`,
      lo,
      hi,
    )
    .filter((e) => byId.has(e.entity_id) && (MILESTONES as readonly string[]).includes(e.st));

  const rows = new Map<string, ReportRowDto>();
  const row = (key: string): ReportRowDto => {
    let r = rows.get(key);
    if (!r) {
      r = { key, label: '', created: 0, submitted: 0, approved: 0, accepted: 0, acceptedWords: 0, open: 0, overdue: 0, aiCalls: 0, aiCost: 0 };
      rows.set(key, r);
    }
    return r;
  };

  for (const a of arts) {
    if (a.created_at >= q.from && a.created_at < q.to) row(keyOf(a)).created++;
    if (OPEN.includes(a.status)) {
      const r = row(keyOf(a));
      r.open++;
      if (a.due_date && a.due_date < q.today) r.overdue++;
    }
  }
  const seen = new Set<string>();
  for (const e of events) {
    if (e.created_at < q.from || e.created_at >= q.to) continue;
    const k = `${e.entity_id}:${e.st}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const a = byId.get(e.entity_id)!;
    const r = row(keyOf(a));
    if (e.st === 'in_review') r.submitted++;
    else if (e.st === 'approved') r.approved++;
    else {
      r.accepted++;
      r.acceptedWords += a.word_count;
    }
  }

  // Chi phí AI: dự án mình quản lý (được xem chi phí) + lượt gọi của chính mình
  const usage = ctx.db
    .all<Row>('SELECT user_id, project_id, cost FROM ai_usage WHERE created_at >= ? AND created_at < ?', q.from, q.to)
    .filter((u) => admin || (u.project_id && costOk.has(u.project_id)) || u.user_id === actor.userId);
  for (const u of usage) {
    const key = q.by === 'user' ? (u.user_id ?? '') : u.project_id;
    if (!key || (q.by === 'project' && !projName.has(key))) continue;
    const r = row(key);
    r.aiCalls++;
    r.aiCost += u.cost;
  }

  const userIds = q.by === 'user' ? [...rows.keys()].filter(Boolean) : [];
  const names = new Map(
    userIds.length ? ctx.db.all<Row>(`SELECT id, full_name FROM users WHERE id IN (${userIds.map(() => '?').join(',')})`, ...userIds).map((u) => [u.id, u.full_name]) : [],
  );
  const list = [...rows.values()]
    .map((r) => ({ ...r, label: q.by === 'user' ? (r.key ? (names.get(r.key) ?? '?') : 'Chưa giao') : (projName.get(r.key) ?? '?') }))
    .filter((r) => r.created || r.submitted || r.approved || r.accepted || r.open || r.aiCalls)
    .sort((a, b) => b.accepted - a.accepted || b.approved - a.approved || b.submitted - a.submitted || b.created - a.created || a.label.localeCompare(b.label));

  // Xu hướng: mỗi kỳ đếm bài mới, gửi duyệt, duyệt, nghiệm thu
  const trend = edges.slice(0, -1).map((start, i) => {
    const end = edges[i + 1]!;
    const created = arts.filter((a) => a.created_at >= start && a.created_at < end).length;
    const uniq = (st: string) => new Set(events.filter((e) => e.st === st && e.created_at >= start && e.created_at < end).map((e) => e.entity_id)).size;
    return { start, end, created, submitted: uniq('in_review'), approved: uniq('approved'), accepted: uniq('accepted') };
  });

  return { rows: list, trend, showCost: admin || costOk.size > 0 };
}
