// SPDX-License-Identifier: GPL-3.0-or-later
// AI tự động chạy nền: theo dõi tiến độ, dừng / chạy tiếp, nhãn trạng thái trong danh sách bài.
import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CircleStop, Play, RotateCw, X } from 'lucide-react';
import type { AiAutoSettings, AiAutoUntil, AiJobBrief, AiJobDto, AiProviderDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { Button, cx } from './ui.tsx';

const ACTIVE = ['queued', 'running', 'paused'];

/** Bắt đầu AI tự động cho các bài, dùng AI đang chọn ở ô "AI viết bài". */
export async function startAiJobs(articleIds: string[], until: AiAutoUntil): Promise<{ batchId: string; jobs: AiJobBrief[] }> {
  const [providerId, model] = useApp.getState().aiChoice.split('|');
  return api.post('/ai/jobs', { articleIds, until, ...(providerId && model ? { providerId, model } : {}) });
}

export const useAutoSettings = () => useQuery({ queryKey: ['ai-auto-settings'], queryFn: () => api.get<AiAutoSettings>('/ai/auto-settings'), staleTime: 60_000 });

/** Việc AI (đang chạy + xong trong 24 giờ); tự hỏi lại khi còn việc đang chạy, làm mới danh sách bài khi có bài xong. */
export function useAiJobs(f: { projectId?: string; articleId?: string } = {}) {
  const qc = useQueryClient();
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const q = useQuery({
    queryKey: ['ai-jobs', qs],
    queryFn: () => api.get<AiJobDto[]>(`/ai/jobs?${qs}`),
    refetchInterval: (query) => ((query.state.data ?? []).some((j) => j.status === 'queued' || j.status === 'running') ? 3000 : false),
  });
  // Chữ ký trạng thái: đổi là có bài vừa xong một chặng → làm mới danh sách / bài đang mở
  const sig = (q.data ?? []).map((j) => `${j.id}:${j.status}:${j.stage}:${j.progress}`).join(',');
  const prev = useRef(sig);
  useEffect(() => {
    if (prev.current && prev.current !== sig) void qc.invalidateQueries({ queryKey: ['articles'] });
    prev.current = sig;
  }, [sig, qc]);
  return q;
}

const STAGE: Record<string, string> = { outline: 'Lập dàn ý', write: 'Viết bài', fix: 'Sửa lỗi quy tắc', meta: 'Viết meta', finish: 'Hoàn tất' };

export function jobLabel(j: AiJobBrief): string {
  if (j.status === 'queued') return t('Chờ AI');
  if (j.status === 'paused') return t('AI tạm dừng');
  if (j.status === 'failed') return t('AI lỗi');
  const p = j.progress ?? '';
  let m: RegExpExecArray | null;
  if ((m = /^Viết mục (\d+)\/(\d+)$/.exec(p))) return t('Viết mục {i}/{n}', { i: m[1]!, n: m[2]! });
  if ((m = /^Sửa (\d+) lỗi quy tắc$/.exec(p))) return t('Sửa {n} lỗi quy tắc', { n: m[1]! });
  if (p) return t(p);
  return t(STAGE[j.stage ?? ''] ?? 'AI đang viết');
}

/** Nhãn nhỏ trong danh sách bài. */
export function AiJobBadge({ job, aiAuto }: { job: AiJobBrief | null; aiAuto: boolean }) {
  if (job) {
    const tone = job.status === 'failed' ? 'bg-red-100 text-red-800' : job.status === 'paused' ? 'bg-amber-100 text-amber-800' : 'bg-violet-100 text-violet-800';
    return (
      <span className={cx('inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-xs font-medium', tone)} title={job.error ?? undefined}>
        {job.status === 'running' ? <span className="h-2.5 w-2.5 shrink-0 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" /> : <Bot size={12} />}
        <span className="truncate">{jobLabel(job)}</span>
      </span>
    );
  }
  if (aiAuto)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700" title={t('Bài do AI tự động viết: đọc kỹ trước khi duyệt')}>
        <Bot size={12} /> {t('AI tự động')}
      </span>
    );
  return null;
}

/** Khung tiến độ các đợt AI tự động (trang Bài viết / Dự án). */
export function AiJobsBanner({ projectId }: { projectId?: string }) {
  const qc = useQueryClient();
  const q = useAiJobs({ projectId });
  const batches = useMemo(() => {
    const m = new Map<string, AiJobDto[]>();
    for (const j of q.data ?? []) m.set(j.batchId, [...(m.get(j.batchId) ?? []), j]);
    // Chỉ hiện đợt còn việc đang chạy / tạm dừng / lỗi
    return [...m.entries()].filter(([, js]) => js.some((j) => ACTIVE.includes(j.status) || j.status === 'failed'));
  }, [q.data]);
  if (!batches.length) return null;
  const act = async (url: string) => {
    try {
      await api.post(url, {});
      await qc.invalidateQueries({ queryKey: ['ai-jobs'] });
      await qc.invalidateQueries({ queryKey: ['articles'] });
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <div className="mb-4 space-y-2">
      {batches.map(([batchId, js]) => {
        const done = js.filter((j) => j.status === 'done').length;
        const running = js.filter((j) => j.status === 'running');
        const paused = js.find((j) => j.status === 'paused');
        const failed = js.filter((j) => j.status === 'failed');
        const active = js.some((j) => ACTIVE.includes(j.status));
        const pct = Math.round((done / js.length) * 100);
        return (
          <div key={batchId} className={cx('rounded-xl border px-4 py-3 text-sm', paused ? 'border-amber-200 bg-amber-50' : 'border-violet-200 bg-violet-50')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Bot size={18} className={paused ? 'text-amber-700' : 'text-violet-700'} />
              <span className="font-semibold text-slate-900">
                {paused ? t('AI tự động tạm dừng') : active ? t('AI đang tự động viết') : t('AI tự động đã xong')} · {done}/{js.length} {t('bài')}
              </span>
              {running.map((j) => (
                <span key={j.id} className="min-w-0 truncate text-violet-900">
                  {j.articleTitle}: {jobLabel(j)}
                </span>
              ))}
              <span className="ml-auto flex gap-2">
                {paused && (
                  <Button size="sm" variant="outline" onClick={() => act(`/ai/batches/${batchId}/resume`)}>
                    <Play size={14} /> {t('Chạy tiếp')}
                  </Button>
                )}
                {active ? (
                  <Button size="sm" variant="outline" onClick={() => confirm(t('Dừng các bài AI chưa viết xong? Phần đã viết vẫn được giữ.')) && act(`/ai/batches/${batchId}/cancel`)}>
                    <CircleStop size={14} /> {t('Dừng')}
                  </Button>
                ) : (
                  failed.map((j) => (
                    <span key={j.id} className="flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => act(`/ai/jobs/${j.id}/retry`)} title={j.articleTitle}>
                        <RotateCw size={14} /> {t('Thử lại')}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => act(`/ai/jobs/${j.id}/cancel`)} aria-label={t('Ẩn')}>
                        <X size={14} />
                      </Button>
                    </span>
                  ))
                )}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
              <div className={cx('h-full rounded-full transition-all', paused ? 'bg-amber-500' : 'bg-violet-600')} style={{ width: `${Math.max(pct, 3)}%` }} />
            </div>
            {paused?.error && <div className="mt-2 text-amber-900">{paused.error}</div>}
            {failed.map((j) => (
              <div key={j.id} className="mt-1 text-red-700">
                {j.articleTitle}: {j.error}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Ước lượng số lần gọi AI và chi phí cho N bài. */
export function estimateAuto(n: number, until: AiAutoUntil, targetWords: number, prov: AiProviderDto | null): { calls: number; tokens: number; cost: number | null } {
  const sections = targetWords >= 700 ? 6 : 0;
  const perCalls = until === 'outline' ? 1 : 1 + (sections || 1) + 1 + 0.5;
  // ~3.000 token ngữ cảnh (Brand Kit, brief) mỗi lần gọi; tiếng Việt ~2 token / chữ
  const inTok = perCalls * 3000 + (until === 'outline' ? 0 : sections * targetWords);
  const outTok = until === 'outline' ? 500 : targetWords * 2 * 1.5 + 600;
  const calls = Math.ceil(perCalls * n);
  const tokens = Math.round((inTok + outTok) * n);
  const priced = prov && (prov.priceIn > 0 || prov.priceOut > 0);
  const cost = priced ? ((inTok * prov.priceIn + outTok * prov.priceOut) / 1e6) * n : null;
  return { calls, tokens, cost };
}
