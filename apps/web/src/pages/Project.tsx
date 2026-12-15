// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { ARTICLE_STATUSES, ROLE_LABELS, type ArticleListItemDto, type ProjectDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { ArticleTable } from '../components/ArticleTable.tsx';
import { BrandKitEditor } from '../components/BrandKitEditor.tsx';
import { MembersPanel } from '../components/MembersPanel.tsx';
import { NewArticleButton } from '../components/NewArticle.tsx';
import { ContentPlanButton } from '../components/ContentPlan.tsx';
import { AiJobsBanner } from '../components/AiJobs.tsx';
import { Badge, Button, Empty, Loading, PageHeader, Tabs, cx } from '../components/ui.tsx';
import { ProjectDialog } from './Company.tsx';

export default function Project() {
  const { id = '' } = useParams();
  const [tab, setTab] = useState<'articles' | 'board' | 'brand' | 'members'>('articles');
  const [edit, setEdit] = useState(false);
  const p = useQuery({ queryKey: ['project', id], queryFn: () => api.get<ProjectDto>(`/projects/${id}`) });
  const arts = useQuery({ queryKey: ['articles', 'project', id], queryFn: () => api.get<ArticleListItemDto[]>(`/articles?projectId=${id}`) });
  if (p.error) return <Empty title={errMsg(p.error)} />;
  if (!p.data) return <Loading />;
  const can = (a: string) => p.data.can.includes(a as any);
  return (
    <div>
      <PageHeader
        back={
          <Link className="text-brand-700 hover:underline" to={`/companies/${p.data.companyId}`}>
            ← {p.data.companyName}
          </Link>
        }
        title={p.data.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {p.data.description}
            <Badge color="brand">{t(ROLE_LABELS[p.data.myRole])}</Badge>
          </span>
        }
        actions={
          <>
            {can('manage_members') && (
              <Button variant="outline" onClick={() => setEdit(true)}>
                {t('Sửa')}
              </Button>
            )}
            {can('write') && can('use_ai') && <ContentPlanButton projectId={id} />}
            {can('write') && <NewArticleButton projectId={id} />}
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'articles', label: t('Bài viết') },
          { id: 'board', label: t('Bảng tiến độ') },
          { id: 'brand', label: t('Brand Kit của dự án') },
          { id: 'members', label: t('Thành viên') },
        ]}
      />
      {(tab === 'articles' || tab === 'board') && <AiJobsBanner projectId={id} />}
      {tab === 'articles' &&
        (!arts.data ? (
          <Loading />
        ) : arts.data.length ? (
          <ArticleTable rows={arts.data} showProject={false} />
        ) : (
          <Empty icon={<FileText size={32} />} title={t('Dự án chưa có bài viết')}>
            {can('write') && can('use_ai') && t('Bấm Lập kế hoạch bằng AI để AI đề xuất danh sách bài cần viết từ mong muốn và từ khóa của bạn.')}
          </Empty>
        ))}
      {tab === 'board' && <Board rows={arts.data ?? []} />}
      {tab === 'brand' && (
        <>
          <p className="mb-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
            {t('Dự án dùng Brand Kit của công ty. Chỉ điền mục nào dự án khác công ty; mục để trống sẽ lấy theo công ty (chữ mờ).')}
          </p>
          <BrandKitEditor scope="project" scopeId={id} canEdit={can('edit_brand')} />
        </>
      )}
      {tab === 'members' && <MembersPanel scope="project" scopeId={id} canManage={can('manage_members')} />}
      {edit && <ProjectDialog companyId={p.data.companyId} project={p.data} onClose={() => setEdit(false)} />}
    </div>
  );
}

function Board({ rows }: { rows: ArticleListItemDto[] }) {
  const cols = ARTICLE_STATUSES.filter((s) => s.id !== 'archived');
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {cols.map((c) => {
        const items = rows.filter((r) => r.status === c.id);
        return (
          <div key={c.id} className="w-64 shrink-0 rounded-xl bg-slate-200/60 p-2">
            <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
              {t(c.label)} <span className="text-slate-500">{items.length}</span>
            </div>
            <div className="space-y-2">
              {items.map((a) => (
                <Link key={a.id} to={`/articles/${a.id}`} className={cx('block rounded-lg bg-white p-3 text-sm shadow-sm hover:ring-2 hover:ring-brand-300')}>
                  <div className="font-medium text-slate-900">{a.title}</div>
                  <div className="mt-1 text-xs text-slate-500">
                    {a.assigneeName ?? '—'} · {a.wordCount} {t('chữ')}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
