// SPDX-License-Identifier: GPL-3.0-or-later
// Phân quyền: vai trò hệ thống + vai trò theo công ty/dự án (xem docs/02-dac-ta.md mục 3).

export type SystemRole = 'owner' | 'admin' | 'member';
export type MemberRole = 'manager' | 'editor' | 'writer' | 'viewer';
export type MemberScope = 'company' | 'project';

export const SYSTEM_ROLES: SystemRole[] = ['owner', 'admin', 'member'];
export const MEMBER_ROLES: MemberRole[] = ['manager', 'editor', 'writer', 'viewer'];

export const ROLE_LABELS: Record<SystemRole | MemberRole, string> = {
  owner: 'Chủ hệ thống',
  admin: 'Quản trị',
  member: 'Thành viên',
  manager: 'Quản lý dự án',
  editor: 'Biên tập',
  writer: 'Người viết',
  viewer: 'Người xem',
};

/** Hành động trong một dự án. */
export type ProjectAction =
  | 'view'
  | 'edit_brand'
  | 'create_article'
  | 'write'
  | 'use_ai'
  | 'review'
  | 'comment'
  | 'export'
  | 'manage_members'
  | 'view_cost'
  | 'accept'; // nghiệm thu: sau khi nghiệm thu chỉ quản lý mới sửa / xóa được bài

const MATRIX: Record<MemberRole, ProjectAction[]> = {
  manager: ['view', 'edit_brand', 'create_article', 'write', 'use_ai', 'review', 'comment', 'export', 'manage_members', 'view_cost', 'accept'],
  editor: ['view', 'edit_brand', 'create_article', 'write', 'use_ai', 'review', 'comment', 'export'],
  writer: ['view', 'write', 'use_ai', 'comment', 'export'],
  viewer: ['view', 'comment', 'export'],
};

const RANK: Record<MemberRole, number> = { viewer: 1, writer: 2, editor: 3, manager: 4 };

export function roleAllows(role: MemberRole, action: ProjectAction): boolean {
  return MATRIX[role].includes(action);
}

/** Vai trò cao hơn trong hai vai trò (khi người dùng vừa thuộc công ty vừa thuộc dự án). */
export function higherRole(a: MemberRole | null, b: MemberRole | null): MemberRole | null {
  if (!a) return b;
  if (!b) return a;
  return RANK[a] >= RANK[b] ? a : b;
}

export const isSystemAdmin = (r: SystemRole) => r === 'owner' || r === 'admin';
