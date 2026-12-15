// SPDX-License-Identifier: GPL-3.0-or-later
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Send, Trash2, Undo2, X } from 'lucide-react';
import { ACCEPTABLE_STATUSES, contentType, type ArticleListItemDto, type BulkResultDto, type ProjectDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDate, fmtNum, todayIso } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Button, cx, StatusBadge } from './ui.tsx';
import { AiJobBadge } from './AiJobs.tsx';

const COLS = 'md:grid-cols-[28px_minmax(0,1fr)_200px_170px_150px_80px_110px]';

/** Danh sách bài: tích chọn nhiều bài để gửi duyệt / nghiệm thu / xóa hàng loạt. */
export function ArticleTable({ rows, showProject = true }: { rows: ArticleListItemDto[]; showProject?: boolean }) {
  const today = todayIso();
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Chỉ tính các bài còn trong danh sách (đã xóa, đổi bộ lọc thì tự bỏ)
  const selected = useMemo(() => rows.filter((r) => sel.has(r.id)), [rows, sel]);
  const all = rows.length > 0 && selected.length === rows.length;
  const toggle = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div>
      {selected.length > 0 && <BulkBar rows={selected} onDone={() => setSel(new Set())} />}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className={cx('hidden gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase text-slate-500 md:grid', COLS)}>
          <div className="flex items-center">
            <input
              type="checkbox"
              className="cursor-pointer"
              checked={all}
              onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
              aria-label={t('Chọn tất cả')}
            />
          </div>
          <div>{t('Bài viết')}</div>
          <div>{showProject ? t('Công ty / dự án') : t('Từ khóa chính')}</div>
          <div>{t('Trạng thái')}</div>
          <div>{t('Người viết')}</div>
          <div className="text-right">{t('Số chữ')}</div>
          <div>{t('Hạn / cập nhật')}</div>
        </div>
        {rows.map((a) => {
          const on = sel.has(a.id);
          return (
            <Link
              key={a.id}
              to={`/articles/${a.id}`}
              className={cx(
                'grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-slate-100 px-4 py-3 last:border-0 hover:bg-brand-50/40 md:items-center',
                COLS,
                on && 'bg-brand-50/70',
              )}
            >
              <div
                className="row-span-6 flex cursor-pointer items-start pt-1 md:row-span-1 md:items-center md:pt-0"
                onClick={(e) => {
                  // Tích chọn không mở bài
                  e.preventDefault();
                  e.stopPropagation();
                  toggle(a.id);
                }}
              >
                <input type="checkbox" checked={on} readOnly aria-label={t('Chọn')} className="pointer-events-none" />
              </div>
              <div className="min-w-0">
                <div className="truncate font-medium text-slate-900">{a.title}</div>
                <div className="truncate text-xs text-slate-500">{t(contentType(a.contentType).name)}</div>
              </div>
              <div className="min-w-0 truncate text-sm text-slate-600" title={showProject ? `${a.companyName} / ${a.projectName}` : (a.primaryKeyword ?? '')}>
                {showProject ? (
                  <>
                    <span className="text-slate-400">{a.companyName} / </span>
                    {a.projectName}
                  </>
                ) : (
                  (a.primaryKeyword ?? '—')
                )}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                <StatusBadge status={a.status} />
                <AiJobBadge job={a.aiJob} aiAuto={a.aiAuto} />
              </div>
              <div className="truncate text-sm text-slate-600">{a.assigneeName ?? '—'}</div>
              <div className="text-sm text-slate-600 md:text-right">{fmtNum(a.wordCount)}</div>
              <div className="text-xs text-slate-500">
                {a.dueDate ? (
                  <span className={cx(a.dueDate < today && !['delivered', 'approved', 'accepted', 'archived'].includes(a.status) && 'font-semibold text-red-600')}>{fmtDate(a.dueDate)}</span>
                ) : (
                  fmtAgo(a.updatedAt)
                )}
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Thanh hành động cho các bài đã chọn. Mỗi nút đếm số bài làm được (đúng trạng thái + có quyền). */
function BulkBar({ rows, onDone }: { rows: ArticleListItemDto[]; onDone: () => void }) {
  const qc = useQueryClient();
  const projects = useQuery({ queryKey: ['projects', 'all'], queryFn: () => api.get<ProjectDto[]>('/projects') });
  const [busy, setBusy] = useState('');
  const can = (projectId: string, action: string) => !!projects.data?.find((p) => p.id === projectId)?.can.includes(action as any);

  const toSubmit = rows.filter((r) => ['idea', 'drafting', 'changes_requested'].includes(r.status) && can(r.projectId, 'write'));
  const toAccept = rows.filter((r) => ACCEPTABLE_STATUSES.includes(r.status) && can(r.projectId, 'accept'));
  const toUnaccept = rows.filter((r) => r.status === 'accepted' && can(r.projectId, 'accept'));
  const toDelete = rows.filter((r) => can(r.projectId, r.status === 'accepted' ? 'accept' : 'create_article'));

  const run = async (key: string, items: ArticleListItemDto[], body: Record<string, unknown>, doneMsg: string) => {
    setBusy(key);
    try {
      const r = await api.post<BulkResultDto>('/articles/bulk-action', { ids: items.map((x) => x.id), ...body });
      await Promise.all([qc.invalidateQueries({ queryKey: ['articles'] }), qc.invalidateQueries({ queryKey: ['dashboard'] }), qc.invalidateQueries({ queryKey: ['report'] })]);
      if (r.failed.length) {
        toast(`${t(doneMsg, { n: r.done.length })}. ${t('{n} bài không làm được', { n: r.failed.length })}: ${r.failed.map((f) => `${f.title} (${f.message})`).join('; ')}`, 'error');
      } else toast(t(doneMsg, { n: r.done.length }));
      onDone();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy('');
    }
  };

  const skipped = rows.length > Math.max(toSubmit.length, toAccept.length, toUnaccept.length, toDelete.length);
  return (
    <div className="sticky top-0 z-20 mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 shadow-sm">
      <span className="text-sm font-semibold text-brand-900">{t('Đã chọn {n} bài', { n: rows.length })}</span>
      <button className="text-xs text-slate-500 hover:underline" onClick={onDone}>
        <X size={12} className="inline" /> {t('Bỏ chọn')}
      </button>
      <span className="ml-auto flex flex-wrap gap-2">
        {toSubmit.length > 0 && (
          <Button size="sm" variant="outline" loading={busy === 'submit'} disabled={!!busy} onClick={() => run('submit', toSubmit, { action: 'status', to: 'in_review' }, 'Đã gửi duyệt {n} bài')}>
            <Send size={14} /> {t('Gửi duyệt')} ({toSubmit.length})
          </Button>
        )}
        {toAccept.length > 0 && (
          <Button
            size="sm"
            loading={busy === 'accept'}
            disabled={!!busy}
            onClick={() =>
              confirm(t('Nghiệm thu {n} bài? Sau khi nghiệm thu chỉ Quản lý dự án mới sửa được.', { n: toAccept.length })) &&
              run('accept', toAccept, { action: 'status', to: 'accepted' }, 'Đã nghiệm thu {n} bài')
            }
          >
            <BadgeCheck size={14} /> {t('Nghiệm thu')} ({toAccept.length})
          </Button>
        )}
        {toUnaccept.length > 0 && (
          <Button size="sm" variant="outline" loading={busy === 'unaccept'} disabled={!!busy} onClick={() => run('unaccept', toUnaccept, { action: 'status', to: 'delivered' }, 'Đã bỏ nghiệm thu {n} bài')}>
            <Undo2 size={14} /> {t('Bỏ nghiệm thu')} ({toUnaccept.length})
          </Button>
        )}
        {toDelete.length > 0 && (
          <Button
            size="sm"
            variant="danger"
            loading={busy === 'delete'}
            disabled={!!busy}
            onClick={() =>
              confirm(t('Xóa hẳn {n} bài đã chọn, kể cả lịch sử phiên bản? Không khôi phục được.', { n: toDelete.length })) && run('delete', toDelete, { action: 'delete' }, 'Đã xóa {n} bài')
            }
          >
            <Trash2 size={14} /> {t('Xóa')} ({toDelete.length})
          </Button>
        )}
      </span>
      {skipped && <div className="w-full text-xs text-slate-500">{t('Số trong ngoặc là số bài làm được; bài không đúng trạng thái hoặc bạn không có quyền sẽ được bỏ qua.')}</div>}
    </div>
  );
}
