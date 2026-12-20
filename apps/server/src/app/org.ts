// SPDX-License-Identifier: GPL-3.0-or-later
// Công ty, dự án, người dùng, thành viên.
import type { z } from 'zod';
import {
  isSystemAdmin,
  normalizeSearch,
  type CompanyDto,
  type CompanyInput,
  type MemberDto,
  type MemberInput,
  type MemberRole,
  type ProjectDto,
  type ProjectInput,
  type UserDto,
  type UserInput,
} from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { badRequest, conflict, forbidden, notFound } from '../core/errors.ts';
import { uuidv7 } from '../core/ids.ts';
import { hashSecret } from '../core/security.ts';
import { allowedActions, companyRole, projectRole, requireAdmin, requireCompany, requireProject, visibleProjectsSql } from './access.ts';

// ---------- công ty
function companyDto(r: Row): CompanyDto {
  return {
    id: r.id,
    name: r.name,
    industry: r.industry,
    website: r.website,
    note: r.note,
    archived: !!r.archived,
    projectCount: r.project_count ?? 0,
    articleCount: r.article_count ?? 0,
    createdAt: r.created_at,
  };
}

export function listCompanies(ctx: AppContext, actor: Actor, q?: string, archived = false): CompanyDto[] {
  const vis = visibleProjectsSql(actor);
  const admin = isSystemAdmin(actor.role);
  const rows = ctx.db.all<Row>(
    `SELECT c.*,
       (SELECT COUNT(*) FROM projects p WHERE p.company_id = c.id AND p.archived = 0 AND ${vis.where}) AS project_count,
       (SELECT COUNT(*) FROM articles a JOIN projects p ON p.id = a.project_id WHERE p.company_id = c.id AND a.status <> 'archived' AND ${vis.where}) AS article_count
     FROM companies c
     WHERE c.archived = ? AND (? = '' OR c.search_text LIKE ?)
       AND (? = 1 OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = ? AND m.scope = 'company' AND m.scope_id = c.id)
            OR EXISTS (SELECT 1 FROM memberships m JOIN projects p ON p.id = m.scope_id WHERE m.user_id = ? AND m.scope = 'project' AND p.company_id = c.id))
     ORDER BY c.name COLLATE NOCASE`,
    ...vis.params,
    ...vis.params,
    archived ? 1 : 0,
    normalizeSearch(q ?? ''),
    `%${normalizeSearch(q ?? '')}%`,
    admin ? 1 : 0,
    actor.userId,
    actor.userId,
  );
  return rows.map(companyDto);
}

export function getCompany(ctx: AppContext, actor: Actor, id: string): CompanyDto & { myRole: MemberRole } {
  const { company, role } = requireCompany(ctx, actor, id, 'view');
  return { ...companyDto(company), myRole: role };
}

export function createCompany(ctx: AppContext, actor: Actor, input: z.infer<typeof CompanyInput>): CompanyDto {
  requireAdmin(actor);
  const id = uuidv7();
  const now = ctx.now();
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO companies(id, name, industry, website, note, search_text, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id,
      input.name,
      input.industry,
      input.website,
      input.note,
      normalizeSearch(input.name),
      actor.userId,
      now,
      now,
    );
    ctx.audit(actor, 'company.create', 'company', id, { name: input.name });
  });
  return getCompany(ctx, actor, id);
}

export function updateCompany(ctx: AppContext, actor: Actor, id: string, input: z.infer<typeof CompanyInput> & { archived?: boolean }): CompanyDto {
  requireCompany(ctx, actor, id, 'edit_brand');
  ctx.db.tx(() => {
    ctx.db.run(
      'UPDATE companies SET name = ?, industry = ?, website = ?, note = ?, search_text = ?, archived = COALESCE(?, archived), updated_at = ? WHERE id = ?',
      input.name,
      input.industry,
      input.website,
      input.note,
      normalizeSearch(input.name),
      input.archived === undefined ? null : input.archived ? 1 : 0,
      ctx.now(),
      id,
    );
    ctx.audit(actor, 'company.update', 'company', id);
  });
  return getCompany(ctx, actor, id);
}

export function deleteCompany(ctx: AppContext, actor: Actor, id: string): void {
  requireAdmin(actor);
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS c FROM projects WHERE company_id = ?', id)!.c;
  if (n > 0) throw conflict('HAS_PROJECTS', 'Công ty còn dự án. Hãy xóa hoặc lưu trữ dự án trước');
  ctx.db.tx(() => {
    ctx.db.run("DELETE FROM brand_kits WHERE scope = 'company' AND scope_id = ?", id);
    for (const t of ['brand_rules', 'brand_terms', 'brand_samples']) ctx.db.run(`DELETE FROM ${t} WHERE scope = 'company' AND scope_id = ?`, id);
    ctx.db.run("DELETE FROM memberships WHERE scope = 'company' AND scope_id = ?", id);
    if (ctx.db.run('DELETE FROM companies WHERE id = ?', id).changes === 0) throw notFound('Công ty');
    ctx.audit(actor, 'company.delete', 'company', id);
  });
}

// ---------- dự án
function projectDto(ctx: AppContext, actor: Actor, r: Row): ProjectDto {
  const role = projectRole(ctx, actor, r as any) ?? 'viewer';
  return {
    id: r.id,
    companyId: r.company_id,
    companyName: r.company_name ?? '',
    name: r.name,
    description: r.description,
    goal: r.goal,
    dueDate: r.due_date,
    archived: !!r.archived,
    articleCount: r.article_count ?? 0,
    myRole: role,
    can: allowedActions(role),
    createdAt: r.created_at,
  };
}

const PROJECT_SELECT = `SELECT p.*, c.name AS company_name,
  (SELECT COUNT(*) FROM articles a WHERE a.project_id = p.id AND a.status <> 'archived') AS article_count
  FROM projects p JOIN companies c ON c.id = p.company_id`;

export function listProjects(ctx: AppContext, actor: Actor, f: { companyId?: string; q?: string; archived?: boolean }): ProjectDto[] {
  const vis = visibleProjectsSql(actor);
  const q = normalizeSearch(f.q ?? '');
  const rows = ctx.db.all<Row>(
    `${PROJECT_SELECT}
     WHERE ${vis.where} AND p.archived = ? AND (? IS NULL OR p.company_id = ?) AND (? = '' OR p.search_text LIKE ? OR c.search_text LIKE ?)
     ORDER BY c.name COLLATE NOCASE, p.name COLLATE NOCASE`,
    ...vis.params,
    f.archived ? 1 : 0,
    f.companyId ?? null,
    f.companyId ?? null,
    q,
    `%${q}%`,
    `%${q}%`,
  );
  return rows.map((r) => projectDto(ctx, actor, r));
}

export function getProject(ctx: AppContext, actor: Actor, id: string): ProjectDto {
  requireProject(ctx, actor, id, 'view');
  return projectDto(ctx, actor, ctx.db.get<Row>(`${PROJECT_SELECT} WHERE p.id = ?`, id)!);
}

export function createProject(ctx: AppContext, actor: Actor, input: z.infer<typeof ProjectInput>): ProjectDto {
  const role = isSystemAdmin(actor.role) ? 'manager' : companyRole(ctx, actor, input.companyId);
  const direct = isSystemAdmin(actor.role)
    ? 'manager'
    : ctx.db.get<Row>("SELECT role FROM memberships WHERE user_id = ? AND scope = 'company' AND scope_id = ?", actor.userId, input.companyId)?.role;
  if (!role) throw notFound('Công ty');
  if (direct !== 'manager') throw forbidden('Chỉ quản lý công ty mới tạo được dự án');
  const id = uuidv7();
  const now = ctx.now();
  ctx.db.tx(() => {
    ctx.db.run(
      'INSERT INTO projects(id, company_id, name, description, goal, due_date, search_text, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id,
      input.companyId,
      input.name,
      input.description,
      input.goal,
      input.dueDate,
      normalizeSearch(input.name),
      actor.userId,
      now,
      now,
    );
    ctx.audit(actor, 'project.create', 'project', id, { name: input.name });
  });
  return getProject(ctx, actor, id);
}

export function updateProject(ctx: AppContext, actor: Actor, id: string, input: Omit<z.infer<typeof ProjectInput>, 'companyId'> & { archived?: boolean }): ProjectDto {
  requireProject(ctx, actor, id, 'manage_members');
  ctx.db.tx(() => {
    ctx.db.run(
      'UPDATE projects SET name = ?, description = ?, goal = ?, due_date = ?, search_text = ?, archived = COALESCE(?, archived), updated_at = ? WHERE id = ?',
      input.name,
      input.description,
      input.goal,
      input.dueDate,
      normalizeSearch(input.name),
      input.archived === undefined ? null : input.archived ? 1 : 0,
      ctx.now(),
      id,
    );
    ctx.audit(actor, 'project.update', 'project', id);
  });
  return getProject(ctx, actor, id);
}

export function deleteProject(ctx: AppContext, actor: Actor, id: string): void {
  requireAdmin(actor);
  const n = ctx.db.get<Row>('SELECT COUNT(*) AS c FROM articles WHERE project_id = ?', id)!.c;
  if (n > 0) throw conflict('HAS_ARTICLES', 'Dự án còn bài viết. Hãy lưu trữ dự án thay vì xóa');
  ctx.db.tx(() => {
    ctx.db.run("DELETE FROM brand_kits WHERE scope = 'project' AND scope_id = ?", id);
    for (const t of ['brand_rules', 'brand_terms', 'brand_samples']) ctx.db.run(`DELETE FROM ${t} WHERE scope = 'project' AND scope_id = ?`, id);
    ctx.db.run("DELETE FROM memberships WHERE scope = 'project' AND scope_id = ?", id);
    if (ctx.db.run('DELETE FROM projects WHERE id = ?', id).changes === 0) throw notFound('Dự án');
    ctx.audit(actor, 'project.delete', 'project', id);
  });
}

// ---------- thành viên
export function listMembers(ctx: AppContext, actor: Actor, scope: 'company' | 'project', id: string): MemberDto[] {
  if (scope === 'project') {
    const { project } = requireProject(ctx, actor, id, 'view');
    const rows = ctx.db.all<Row>(
      `SELECT u.id, u.username, u.full_name, m.role, m.scope FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE (m.scope = 'project' AND m.scope_id = ?) OR (m.scope = 'company' AND m.scope_id = ?)
       ORDER BY u.full_name COLLATE NOCASE`,
      id,
      project.company_id,
    );
    return rows.map((r) => ({ userId: r.id, username: r.username, fullName: r.full_name, role: r.role, inherited: r.scope === 'company' }));
  }
  requireCompany(ctx, actor, id, 'view');
  return ctx.db
    .all<Row>(
      `SELECT u.id, u.username, u.full_name, m.role FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.scope = 'company' AND m.scope_id = ? ORDER BY u.full_name COLLATE NOCASE`,
      id,
    )
    .map((r) => ({ userId: r.id, username: r.username, fullName: r.full_name, role: r.role, inherited: false }));
}

export function setMember(ctx: AppContext, actor: Actor, scope: 'company' | 'project', id: string, input: z.infer<typeof MemberInput>): void {
  if (scope === 'project') requireProject(ctx, actor, id, 'manage_members');
  else requireCompany(ctx, actor, id, 'manage_members');
  const u = ctx.db.get<Row>('SELECT id FROM users WHERE id = ?', input.userId);
  if (!u) throw notFound('Người dùng');
  ctx.db.tx(() => {
    ctx.db.run(
      `INSERT INTO memberships(user_id, scope, scope_id, role, created_at) VALUES (?,?,?,?,?)
       ON CONFLICT(user_id, scope, scope_id) DO UPDATE SET role = excluded.role`,
      input.userId,
      scope,
      id,
      input.role,
      ctx.now(),
    );
    ctx.audit(actor, 'member.set', scope, id, input);
  });
}

export function removeMember(ctx: AppContext, actor: Actor, scope: 'company' | 'project', id: string, userId: string): void {
  if (scope === 'project') requireProject(ctx, actor, id, 'manage_members');
  else requireCompany(ctx, actor, id, 'manage_members');
  ctx.db.tx(() => {
    ctx.db.run('DELETE FROM memberships WHERE user_id = ? AND scope = ? AND scope_id = ?', userId, scope, id);
    ctx.audit(actor, 'member.remove', scope, id, { userId });
  });
}

// ---------- người dùng
function userDto(r: Row): UserDto {
  return { id: r.id, username: r.username, fullName: r.full_name, role: r.role, active: !!r.active, lastLoginAt: r.last_login_at, createdAt: r.created_at };
}

/** Admin thấy đủ; người khác chỉ thấy danh sách tên (để chọn người viết/duyệt). */
export function listUsers(ctx: AppContext, actor: Actor): UserDto[] {
  const rows = ctx.db.all<Row>('SELECT * FROM users ORDER BY active DESC, full_name COLLATE NOCASE');
  if (isSystemAdmin(actor.role)) return rows.map(userDto);
  return rows.filter((r) => r.active).map((r) => ({ ...userDto(r), lastLoginAt: null }));
}

export function saveUser(ctx: AppContext, actor: Actor, id: string | null, input: z.infer<typeof UserInput>): UserDto {
  requireAdmin(actor);
  const now = ctx.now();
  if (!id) {
    if (!input.password) throw badRequest('Nhập mật khẩu cho tài khoản mới');
    if (ctx.db.get('SELECT 1 FROM users WHERE username = ?', input.username)) throw conflict('USERNAME_TAKEN', 'Tên đăng nhập đã có');
    const nid = uuidv7();
    ctx.db.tx(() => {
      ctx.db.run(
        'INSERT INTO users(id, username, full_name, password_hash, role, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
        nid,
        input.username,
        input.fullName,
        hashSecret(input.password!),
        input.role,
        input.active ? 1 : 0,
        now,
        now,
      );
      ctx.audit(actor, 'user.create', 'user', nid, { username: input.username, role: input.role });
    });
    return userDto(ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', nid)!);
  }
  const cur = ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', id);
  if (!cur) throw notFound('Người dùng');
  // Chỉ chính chủ hệ thống sửa được tài khoản chủ: quản trị đổi mật khẩu / tên đăng nhập của chủ là chiếm quyền chủ
  if (cur.role === 'owner' && actor.role !== 'owner') throw forbidden('Không sửa được tài khoản chủ hệ thống');
  const role = cur.role === 'owner' ? 'owner' : input.role;
  const other = ctx.db.get('SELECT 1 FROM users WHERE username = ? AND id <> ?', input.username, id);
  if (other) throw conflict('USERNAME_TAKEN', 'Tên đăng nhập đã có');
  ctx.db.tx(() => {
    ctx.db.run(
      'UPDATE users SET username = ?, full_name = ?, role = ?, active = ?, updated_at = ? WHERE id = ?',
      input.username,
      input.fullName,
      role,
      cur.role === 'owner' ? 1 : input.active ? 1 : 0,
      now,
      id,
    );
    if (input.password) {
      ctx.db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashSecret(input.password), id);
      ctx.db.run('DELETE FROM sessions WHERE user_id = ?', id);
    }
    if (!input.active && cur.role !== 'owner') ctx.db.run('DELETE FROM sessions WHERE user_id = ?', id);
    ctx.audit(actor, 'user.update', 'user', id, { role, active: input.active, passwordChanged: !!input.password });
  });
  return userDto(ctx.db.get<Row>('SELECT * FROM users WHERE id = ?', id)!);
}
