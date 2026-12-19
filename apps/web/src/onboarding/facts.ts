// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

/** Bài đã qua bước viết: đã gửi duyệt ít nhất một lần. */
const REVIEWED = ['in_review', 'changes_requested', 'approved', 'delivered', 'accepted'];

export async function loadFacts(v: Viewer): Promise<Facts> {
  const admin = v.permissions.includes('settings.manage');
  const [providers, companies, projects, articles, users] = await Promise.all([
    admin ? safe(() => apiGet<{ enabled: boolean; usable: boolean }[]>('/ai/providers')) : undefined,
    safe(() => apiGet<unknown[]>('/companies')),
    safe(() => apiGet<unknown[]>('/projects')),
    safe(() => apiGet<{ status: string }[]>('/articles')),
    admin ? safe(() => apiGet<unknown[]>('/users')) : undefined,
  ]);
  return {
    hasAi: Array.isArray(providers) ? providers.some((p) => p.enabled && p.usable) : undefined,
    hasCompany: Array.isArray(companies) ? companies.length > 0 : undefined,
    hasProject: Array.isArray(projects) ? projects.length > 0 : undefined,
    hasArticle: Array.isArray(articles) ? articles.length > 0 : undefined,
    hasReview: Array.isArray(articles) ? articles.some((a) => REVIEWED.includes(a.status)) : undefined,
    hasTeam: Array.isArray(users) ? users.length > 1 : undefined,
  };
}
