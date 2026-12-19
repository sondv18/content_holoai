// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { ARTICLE_STATUSES, type ArticleListItemDto, type ProjectDto } from '@ch/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { ArticleTable } from '../components/ArticleTable.tsx';
import { NewArticleButton } from '../components/NewArticle.tsx';
import { ContentPlanButton } from '../components/ContentPlan.tsx';
import { AiJobsBanner } from '../components/AiJobs.tsx';
import { Empty, Input, Loading, PageHeader, Select } from '../components/ui.tsx';

export default function Articles() {
  const [f, setF] = useState({ q: '', status: '', projectId: '', mine: false });
  const projects = useQuery({ queryKey: ['projects', 'all'], queryFn: () => api.get<ProjectDto[]>('/projects') });
  const params = new URLSearchParams();
  if (f.q) params.set('q', f.q);
  if (f.status) params.set('status', f.status);
  if (f.projectId) params.set('projectId', f.projectId);
  if (f.mine) params.set('mine', '1');
  const q = useQuery({ queryKey: ['articles', params.toString()], queryFn: () => api.get<ArticleListItemDto[]>(`/articles?${params}`) });
  return (
    <div>
      <PageHeader
        title={t('Bài viết')}
        actions={
          <>
            <span data-tour="articles-plan">
              <ContentPlanButton projectId={f.projectId || undefined} />
            </span>
            <span data-tour="articles-new">
              <NewArticleButton />
            </span>
          </>
        }
      />
      <AiJobsBanner projectId={f.projectId || undefined} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_240px_auto]" data-tour="articles-filter">
        <Input placeholder={t('Tìm theo tiêu đề, từ khóa…')} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="">{t('Mọi trạng thái (trừ lưu trữ)')}</option>
          {ARTICLE_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {t(s.label)}
            </option>
          ))}
        </Select>
        <Select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}>
          <option value="">{t('Mọi dự án')}</option>
          {(projects.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.companyName} / {p.name}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} /> {t('Của tôi')}
        </label>
      </div>
      {!q.data ? (
        <Loading />
      ) : q.data.length ? (
        <div data-tour="articles-table">
          <ArticleTable rows={q.data} />
        </div>
      ) : (
        <Empty icon={<FileText size={32} />} title={t('Chưa có bài viết')}>
          {t('Tạo bài viết mới trong một dự án để bắt đầu.')}
        </Empty>
      )}
    </div>
  );
}
