// SPDX-License-Identifier: GPL-3.0-or-later
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Bot, ClipboardCheck, FileText, Sparkles } from 'lucide-react';
import { ARTICLE_STATUSES, type AiProviderDto, type ArticleListItemDto } from '@ch/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtNum, fmtUsd, monthStartMs } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { ArticleTable } from '../components/ArticleTable.tsx';
import { Reports } from '../components/Reports.tsx';
import { Card, Empty, Loading, PageHeader } from '../components/ui.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

interface Dash {
  byStatus: Record<string, number>;
  mine: ArticleListItemDto[];
  review: ArticleListItemDto[];
  usage: { calls: number; tokens: number; cost: number };
}

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const isAdmin = useApp((s) => s.isAdmin)();
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>(`/dashboard?since=${monthStartMs()}`) });
  const prov = useQuery({ queryKey: ['providers'], queryFn: () => api.get<AiProviderDto[]>('/ai/providers') });
  const companies = useQuery({ queryKey: ['companies'], queryFn: () => api.get<any[]>('/companies') });
  if (!q.data) return <Loading />;
  const d = q.data;
  const noAi = prov.data && !prov.data.some((p) => p.enabled);
  const noCompany = companies.data && companies.data.length === 0;

  return (
    <div>
      <PageHeader title={t('Chào {name}', { name: me.fullName })} subtitle={t('Việc cần làm hôm nay')} />
      <OnboardingChecklist />

      {(noAi || noCompany) && isAdmin && (
        <Card className="mb-5 border-brand-200 bg-brand-50/50" title={t('Bắt đầu trong 3 bước')}>
          <ol className="space-y-2 text-sm">
            <li className={noAi ? '' : 'text-slate-400 line-through'}>
              1. {t('Nhập key OpenAI hoặc Gemini')} — <Link className="font-semibold text-brand-700 underline" to="/settings">{t('Cài đặt → AI')}</Link>
            </li>
            <li className={noCompany ? '' : 'text-slate-400 line-through'}>
              2. {t('Tạo công ty (khách hàng), khai báo giọng văn, quy tắc, bài mẫu')} — <Link className="font-semibold text-brand-700 underline" to="/companies">{t('Công ty & dự án')}</Link>
            </li>
            <li>3. {t('Tạo dự án và bài viết đầu tiên, để AI viết theo đúng giọng khách')}</li>
          </ol>
        </Card>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-tour="dash-stats">
        <Stat icon={<FileText size={18} />} label={t('Đang viết')} value={fmtNum((d.byStatus.idea ?? 0) + (d.byStatus.drafting ?? 0) + (d.byStatus.changes_requested ?? 0))} />
        <Stat icon={<ClipboardCheck size={18} />} label={t('Chờ duyệt')} value={fmtNum(d.byStatus.in_review ?? 0)} />
        <Stat icon={<Sparkles size={18} />} label={t('Đã duyệt / giao / nghiệm thu')} value={fmtNum((d.byStatus.approved ?? 0) + (d.byStatus.delivered ?? 0) + (d.byStatus.accepted ?? 0))} />
        <Stat icon={<Bot size={18} />} label={t('AI tháng này')} value={`${fmtNum(d.usage.calls)} ${t('lượt')}`} sub={`${fmtNum(d.usage.tokens)} token · ${fmtUsd(d.usage.cost)}`} />
      </div>

      <div className="space-y-5">
        <div data-tour="dash-reports">
          <Reports />
        </div>
        <section data-tour="dash-mine">
          <h2 className="mb-2 font-semibold text-slate-900">{t('Bài của tôi')}</h2>
          {d.mine.length ? <ArticleTable rows={d.mine} /> : <Empty title={t('Chưa có bài nào được giao cho bạn')} />}
        </section>
        {d.review.length > 0 && (
          <section>
            <h2 className="mb-2 font-semibold text-slate-900">{t('Chờ duyệt')}</h2>
            <ArticleTable rows={d.review} />
          </section>
        )}
        <section className="flex flex-wrap gap-2 text-xs text-slate-500">
          {ARTICLE_STATUSES.filter((s) => d.byStatus[s.id]).map((s) => (
            <span key={s.id}>
              {t(s.label)}: <b>{d.byStatus[s.id]}</b>
            </span>
          ))}
        </section>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <span className="text-brand-600">{icon}</span>
        {label}
      </div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
