// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import type { CompanyDto } from '@ch/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { Button, Empty, Input, Loading, PageHeader } from '../components/ui.tsx';
import { CompanyDialog } from './Company.tsx';

export default function Companies() {
  const isAdmin = useApp((s) => s.isAdmin)();
  const [q, setQ] = useState('');
  const [archived, setArchived] = useState(false);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const list = useQuery({ queryKey: ['companies', q, archived], queryFn: () => api.get<CompanyDto[]>(`/companies?q=${encodeURIComponent(q)}&archived=${archived ? 1 : 0}`) });
  return (
    <div>
      <PageHeader
        title={t('Công ty & dự án')}
        subtitle={t('Mỗi công ty (khách hàng) có giọng văn, quy tắc, bài mẫu riêng. Dự án kế thừa từ công ty.')}
        actions={
          isAdmin && (
            <span data-tour="companies-add">
              <Button onClick={() => setOpen(true)}>{t('+ Thêm công ty')}</Button>
            </span>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input className="max-w-sm" placeholder={t('Tìm công ty…')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> {t('Đã lưu trữ')}
        </label>
      </div>
      {!list.data ? (
        <Loading />
      ) : list.data.length === 0 ? (
        <Empty icon={<Building2 size={32} />} title={t('Chưa có công ty nào')}>
          {isAdmin ? t('Thêm công ty đầu tiên (khách hàng hoặc thương hiệu bạn viết nội dung cho).') : t('Bạn chưa được thêm vào công ty hoặc dự án nào.')}
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-tour="companies-list">
          {list.data.map((c) => (
            <Link key={c.id} to={`/companies/${c.id}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-lg font-bold text-brand-700">{c.name.slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">{c.name}</div>
                  <div className="truncate text-sm text-slate-500">{c.industry || '—'}</div>
                </div>
              </div>
              <div className="mt-3 flex gap-4 text-sm text-slate-600">
                <span>
                  <b>{c.projectCount}</b> {t('dự án')}
                </span>
                <span>
                  <b>{c.articleCount}</b> {t('bài viết')}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
      {open && <CompanyDialog onClose={() => setOpen(false)} onSaved={(c) => nav(`/companies/${c.id}`)} />}
    </div>
  );
}
