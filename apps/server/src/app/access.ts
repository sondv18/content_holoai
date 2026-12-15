// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm tra quyền theo công ty / dự án. Mọi API đi qua đây; giao diện ẩn nút chỉ để tiện dùng.
import { higherRole, isSystemAdmin, roleAllows, MEMBER_ROLES, type MemberRole, type ProjectAction } from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { forbidden, notFound } from '../core/errors.ts';

function membership(ctx: AppContext, userId: string, scope: 'company' | 'project', id: string): MemberRole | null {
  return (ctx.db.get<Row>('SELECT role FROM memberships WHERE user_id = ? AND scope = ? AND scope_id = ?', userId, scope, id)?.role as MemberRole) ?? null;
}

/** Vai trò của actor trong dự án (null = không thuộc dự án). Admin hệ thống = manager. */
export function projectRole(ctx: AppContext, actor: Actor, project: { id: string; company_id: string }): MemberRole | null {
  if (isSystemAdmin(actor.role)) return 'manager';
  return higherRole(membership(ctx, actor.userId, 'company', project.company_id), membership(ctx, actor.userId, 'project', project.id));
}

export function allowedActions(role: MemberRole): ProjectAction[] {
  const all: ProjectAction[] = ['view', 'edit_brand', 'create_article', 'write', 'use_ai', 'review', 'comment', 'export', 'manage_members', 'view_cost', 'accept'];
  return all.filter((a) => roleAllows(role, a));
}

/** Lấy dự án và kiểm tra quyền. Không thuộc dự án → 404 (không lộ dự án tồn tại). */
export function requireProject(ctx: AppContext, actor: Actor, projectId: string, action: ProjectAction): { project: Row; role: MemberRole } {
  const project = ctx.db.get<Row>('SELECT * FROM projects WHERE id = ?', projectId);
  if (!project) throw notFound('Dự án');
  const role = projectRole(ctx, actor, project as any);
  if (!role) throw notFound('Dự án');
  if (!roleAllows(role, action)) throw forbidden();
  return { project, role };
}

/** Vai trò trong công ty: admin = manager; thành viên công ty; người chỉ thuộc một dự án của công ty = viewer (chỉ thấy tên). */
export function companyRole(ctx: AppContext, actor: Actor, companyId: string): MemberRole | null {
  if (isSystemAdmin(actor.role)) return 'manager';
  const direct = membership(ctx, actor.userId, 'company', companyId);
  if (direct) return direct;
  const viaProject = ctx.db.get(
    `SELECT 1 FROM memberships m JOIN projects p ON p.id = m.scope_id WHERE m.user_id = ? AND m.scope = 'project' AND p.company_id = ? LIMIT 1`,
    actor.userId,
    companyId,
  );
  return viaProject ? 'viewer' : null;
}

export function requireCompany(ctx: AppContext, actor: Actor, companyId: string, action: ProjectAction): { company: Row; role: MemberRole } {
  const company = ctx.db.get<Row>('SELECT * FROM companies WHERE id = ?', companyId);
  if (!company) throw notFound('Công ty');
  const role = companyRole(ctx, actor, companyId);
  if (!role) throw notFound('Công ty');
  // Người chỉ thuộc dự án con không được sửa cấp công ty
  const direct = isSystemAdmin(actor.role) ? 'manager' : membership(ctx, actor.userId, 'company', companyId);
  if (action !== 'view' && (!direct || !roleAllows(direct, action))) throw forbidden();
  return { company, role };
}

export function requireAdmin(actor: Actor): void {
  if (!isSystemAdmin(actor.role)) throw forbidden();
}

/** Điều kiện SQL lọc dự án actor được thấy (alias bảng dự án là p). */
export function visibleProjectsSql(actor: Actor): { where: string; params: string[] } {
  if (isSystemAdmin(actor.role)) return { where: '1=1', params: [] };
  return {
    where: `(EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = ? AND m.scope = 'project' AND m.scope_id = p.id)
          OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = ? AND m.scope = 'company' AND m.scope_id = p.company_id))`,
    params: [actor.userId, actor.userId],
  };
}

export const isMemberRole = (v: unknown): v is MemberRole => MEMBER_ROLES.includes(v as MemberRole);
