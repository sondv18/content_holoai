// SPDX-License-Identifier: GPL-3.0-or-later
import { Link } from 'react-router';
import { contentType, type ArticleListItemDto } from '@ch/shared';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDate, fmtNum, todayIso } from '../lib/format.ts';
import { cx, StatusBadge } from './ui.tsx';

export function ArticleTable({ rows, showProject = true }: { rows: ArticleListItemDto[]; showProject?: boolean }) {
  const today = todayIso();
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="hidden grid-cols-[1fr_120px_110px_100px_110px] gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase text-slate-500 md:grid">
        <div>{t('Bài viết')}</div>
        <div>{t('Trạng thái')}</div>
        <div>{t('Người viết')}</div>
        <div className="text-right">{t('Số chữ')}</div>
        <div>{t('Hạn / cập nhật')}</div>
      </div>
      {rows.map((a) => (
        <Link key={a.id} to={`/articles/${a.id}`} className="grid gap-1 border-b border-slate-100 px-4 py-3 last:border-0 hover:bg-brand-50/40 md:grid-cols-[1fr_120px_110px_100px_110px] md:items-center md:gap-3">
          <div className="min-w-0">
            <div className="truncate font-medium text-slate-900">{a.title}</div>
            <div className="truncate text-xs text-slate-500">
              {showProject && `${a.companyName} / ${a.projectName} · `}
              {t(contentType(a.contentType).name)}
              {a.primaryKeyword && ` · ${a.primaryKeyword}`}
            </div>
          </div>
          <div>
            <StatusBadge status={a.status} />
          </div>
          <div className="truncate text-sm text-slate-600">{a.assigneeName ?? '—'}</div>
          <div className="text-sm text-slate-600 md:text-right">{fmtNum(a.wordCount)}</div>
          <div className="text-xs text-slate-500">
            {a.dueDate ? (
              <span className={cx(a.dueDate < today && !['delivered', 'approved', 'archived'].includes(a.status) && 'font-semibold text-red-600')}>{fmtDate(a.dueDate)}</span>
            ) : (
              fmtAgo(a.updatedAt)
            )}
          </div>
        </Link>
      ))}
    </div>
  );
}
