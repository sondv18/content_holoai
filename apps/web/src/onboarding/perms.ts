// SPDX-License-Identifier: GPL-3.0-or-later
// Quyền dùng cho module Hướng dẫn (lọc tour, checklist). HOLO Content không có mảng quyền như POS:
// vai trò hệ thống (owner/admin/member) quyết định màn quản trị; quyền trong từng dự án do vai trò thành viên
// quyết định và máy chủ kiểm tra từng thao tác, nên tour trong dự án dùng bước optional thay vì lọc quyền.
// File thuần (không React) để unit test nạp được.

export function permissionsOf(role: string): string[] {
  const base = ['articles.read', 'companies.read', 'settings.personal'];
  return role === 'owner' || role === 'admin' ? [...base, 'settings.manage', 'companies.manage', 'ai.manage', 'users.manage'] : base;
}
