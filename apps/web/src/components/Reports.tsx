// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo trên Tổng quan: theo nhân viên / dự án, xem theo ngày / tuần / tháng, kèm xu hướng 12 kỳ gần nhất.
// Mốc thời gian tính theo giờ của máy người xem rồi gửi lên máy chủ.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReportDto, ReportTrendDto } from '@ch/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtNum, fmtUsd, loc, todayIso } from '../lib/format.ts';
import { Button, Card, cx, Empty, Loading } from './ui.tsx';

type Period = 'day' | 'week' | 'month';
type By = 'user' | 'project';
const TREND_N = 12;

/** Đầu kỳ chứa thời điểm d (giờ địa phương). Tuần bắt đầu thứ Hai. */
function startOf(d: Date, p: Period): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), p === 'month' ? 1 : d.getDate());
  if (p === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
/** Dời n kỳ (dùng setDate/setMonth để đúng cả khi đổi giờ mùa hè). */
function shift(d: Date, p: Period, n: number): Date {
  const x = new Date(d);
  if (p === 'month') x.setMonth(x.getMonth() + n);
  else x.setDate(x.getDate() + n * (p === 'week' ? 7 : 1));
  return x;
}

function periodLabel(start: Date, p: Period, short = false): string {
  const f = (o: Intl.DateTimeFormatOptions, d = start) => new Intl.DateTimeFormat(loc(), o).format(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (short) return p === 'month' ? `${pad(start.getMonth() + 1)}/${String(start.getFullYear()).slice(2)}` : `${pad(start.getDate())}/${pad(start.getMonth() + 1)}`;
  if (p === 'month') return f({ month: 'long', year: 'numeric' });
  if (p === 'day') return f({ weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  const end = shift(start, 'day', 6);
  return `${f({ day: '2-digit', month: '2-digit' })} – ${f({ day: '2-digit', month: '2-digit', year: 'numeric' }, end)}`;
}

// Hai màu phân loại cố định (thứ tự 1, 2 của bảng màu biểu đồ), không theo màu chủ đạo người dùng chọn
const SERIES = [
  { key: 'created', label: 'Bài mới', color: '#257de0' },
  { key: 'accepted', label: 'Nghiệm thu', color: '#f47230' },
] as const;

export function Reports() {
  const [by, setBy] = useState<By>('user');
  const [period, setPeriod] = useState<Period>('month');
  const [offset, setOffset] = useState(0);
  const [asTable, setAsTable] = useState(false);

  const { start, end, edges } = useMemo(() => {
    const cur = shift(startOf(new Date(), period), period, offset);
    const edges = Array.from({ length: TREND_N + 1 }, (_, i) => shift(cur, period, i - TREND_N + 1).getTime());
    return { start: cur, end: shift(cur, period, 1), edges };
  }, [period, offset]);

  const q = useQuery({
    queryKey: ['report', by, period, start.getTime()],
    queryFn: () => api.get<ReportDto>(`/reports?by=${by}&from=${start.getTime()}&to=${end.getTime()}&today=${todayIso()}&edges=${edges.join(',')}`),
    placeholderData: (prev) => prev,
  });
  const d = q.data;
  const total = useMemo(
    () => (d?.rows ?? []).reduce((s, r) => ({ created: s.created + r.created, submitted: s.submitted + r.submitted, approved: s.approved + r.approved, accepted: s.accepted + r.accepted }), { created: 0, submitted: 0, approved: 0, accepted: 0 }),
    [d],
  );

  const seg = <T extends string>(v: T, set: (x: T) => void, items: [T, string][]) => (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {items.map(([id, label]) => (
        <button
          key={id}
          onClick={() => {
            set(id);
            setOffset(0);
          }}
          className={cx('rounded-md px-3 py-1 text-sm font-medium', v === id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100')}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 font-semibold text-slate-900">{t('Báo cáo')}</h2>
        {seg(by, setBy, [
          ['user', t('Nhân viên')],
          ['project', t('Dự án')],
        ])}
        {seg(period, setPeriod, [
          ['day', t('Ngày')],
          ['week', t('Tuần')],
          ['month', t('Tháng')],
        ])}
        <div className="ml-auto flex items-center gap-1">
          <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-200" onClick={() => setOffset((o) => o - 1)} aria-label={t('Kỳ trước')}>
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-44 text-center text-sm font-semibold capitalize text-slate-800">{periodLabel(start, period)}</span>
          <button className="rounded-md p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-30" disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} aria-label={t('Kỳ sau')}>
            <ChevronRight size={18} />
          </button>
          {offset !== 0 && (
            <Button size="xs" variant="ghost" onClick={() => setOffset(0)}>
              {period === 'day' ? t('Hôm nay') : period === 'week' ? t('Tuần này') : t('Tháng này')}
            </Button>
          )}
        </div>
      </div>

      {!d ? (
        <Loading />
      ) : (
        <div className={cx('grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]', q.isFetching && 'opacity-70')}>
          <Card title={by === 'user' ? t('Theo nhân viên') : t('Theo dự án')}>
            {d.rows.length === 0 ? (
              <Empty title={t('Chưa có số liệu trong kỳ này')} />
            ) : (
              <div className="-mx-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-right text-xs uppercase text-slate-500">
                      <th className="px-4 py-2 text-left">{by === 'user' ? t('Nhân viên') : t('Dự án')}</th>
                      <th className="px-2 py-2" title={t('Bài mới tạo trong kỳ')}>{t('Bài mới')}</th>
                      <th className="px-2 py-2">{t('Gửi duyệt')}</th>
                      <th className="px-2 py-2">{t('Đã duyệt')}</th>
                      <th className="px-2 py-2">{t('Nghiệm thu')}</th>
                      <th className="px-2 py-2" title={t('Tổng số chữ các bài nghiệm thu trong kỳ')}>{t('Chữ nghiệm thu')}</th>
                      <th className="px-2 py-2" title={t('Hiện tại: bài đang làm (trong ngoặc: quá hạn)')}>{t('Đang làm')}</th>
                      <th className="px-4 py-2">{d.showCost ? t('AI (lượt · chi phí)') : t('AI (lượt)')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => (
                      <tr key={r.key || '-'} className="border-b border-slate-100 text-right tabular-nums last:border-0 hover:bg-slate-50">
                        <td className="max-w-72 truncate px-4 py-2 text-left font-medium text-slate-900" title={r.label}>
                          {r.key ? r.label : t(r.label)}
                        </td>
                        <td className="px-2 py-2">{fmtNum(r.created)}</td>
                        <td className="px-2 py-2">{fmtNum(r.submitted)}</td>
                        <td className="px-2 py-2">{fmtNum(r.approved)}</td>
                        <td className="px-2 py-2 font-semibold text-slate-900">{fmtNum(r.accepted)}</td>
                        <td className="px-2 py-2">{fmtNum(r.acceptedWords)}</td>
                        <td className="px-2 py-2">
                          {fmtNum(r.open)}
                          {r.overdue > 0 && <span className="ml-1 font-semibold text-red-600">({fmtNum(r.overdue)})</span>}
                        </td>
                        <td className="px-4 py-2 text-slate-600">
                          {fmtNum(r.aiCalls)}
                          {d.showCost && r.aiCalls > 0 && ` · ${fmtUsd(r.aiCost)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 text-right font-semibold tabular-nums text-slate-900">
                      <td className="px-4 py-2 text-left">{t('Tổng')}</td>
                      <td className="px-2 py-2">{fmtNum(total.created)}</td>
                      <td className="px-2 py-2">{fmtNum(total.submitted)}</td>
                      <td className="px-2 py-2">{fmtNum(total.approved)}</td>
                      <td className="px-2 py-2">{fmtNum(total.accepted)}</td>
                      <td colSpan={3} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
          <Card
            title={t('Xu hướng {n} kỳ gần nhất', { n: TREND_N })}
            actions={
              <button className="text-xs text-slate-500 underline" onClick={() => setAsTable((v) => !v)}>
                {asTable ? t('Xem biểu đồ') : t('Xem dạng bảng')}
              </button>
            }
          >
            {asTable ? <TrendTable trend={d.trend} period={period} /> : <TrendChart trend={d.trend} period={period} current={start.getTime()} />}
          </Card>
        </div>
      )}
    </section>
  );
}

/** Cột nhóm 2 chuỗi (bài mới, nghiệm thu) theo kỳ. Một trục, rê chuột xem số. */
function TrendChart({ trend, period, current }: { trend: ReportTrendDto[]; period: Period; current: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...trend.flatMap((x) => [x.created, x.accepted]));
  // Trục số nguyên chia đôi đều: 4, 10, 20...
  const nice = max <= 4 ? 4 : Math.ceil(max / 10) * 10;
  const H = 160;
  const h = trend[hover ?? -1];
  return (
    <div>
      <div className="mb-2 flex items-center gap-4 text-xs text-slate-600">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {t(s.label)}
          </span>
        ))}
        <span className="ml-auto min-h-4 text-slate-700">
          {h && (
            <>
              <b className="capitalize">{periodLabel(new Date(h.start), period)}</b>: {t('Bài mới')} {h.created} · {t('Nghiệm thu')} {h.accepted} · {t('Đã duyệt')} {h.approved}
            </>
          )}
        </span>
      </div>
      <div className="relative" style={{ height: H + 22 }} onMouseLeave={() => setHover(null)}>
        {/* lưới ngang mờ */}
        {[0, 0.5, 1].map((f) => (
          <div key={f} className="absolute left-6 right-0 border-t border-slate-100" style={{ top: H - f * H }}>
            <span className="absolute -left-6 -top-2 w-5 text-right text-[10px] text-slate-400">{Math.round(nice * f)}</span>
          </div>
        ))}
        <div className="absolute bottom-[22px] left-6 right-0 top-0 flex items-end">
          {trend.map((x, i) => (
            <div
              key={x.start}
              className={cx('flex h-full flex-1 items-end justify-center gap-[2px] rounded-sm', hover === i && 'bg-slate-100')}
              onMouseEnter={() => setHover(i)}
              title={`${periodLabel(new Date(x.start), period)}: ${t('Bài mới')} ${x.created}, ${t('Nghiệm thu')} ${x.accepted}`}
            >
              {SERIES.map((s) => (
                <div key={s.key} className="w-[38%] max-w-3 rounded-t" style={{ height: `${(x[s.key] / nice) * 100}%`, minHeight: x[s.key] ? 2 : 0, background: s.color }} />
              ))}
            </div>
          ))}
        </div>
        <div className="absolute bottom-0 left-6 right-0 flex">
          {trend.map((x, i) => (
            <div key={x.start} className={cx('flex-1 text-center text-[10px]', x.start === current ? 'font-semibold text-slate-900' : 'text-slate-400', i % 2 === 1 && trend.length > 8 && 'invisible sm:visible')}>
              {periodLabel(new Date(x.start), period, true)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TrendTable({ trend, period }: { trend: ReportTrendDto[]; period: Period }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="border-b border-slate-200 text-right text-xs uppercase text-slate-500">
          <th className="py-1 text-left">{t('Kỳ')}</th>
          <th className="py-1">{t('Bài mới')}</th>
          <th className="py-1">{t('Gửi duyệt')}</th>
          <th className="py-1">{t('Đã duyệt')}</th>
          <th className="py-1">{t('Nghiệm thu')}</th>
        </tr>
      </thead>
      <tbody>
        {[...trend].reverse().map((x) => (
          <tr key={x.start} className="border-b border-slate-100 text-right last:border-0">
            <td className="py-1 text-left capitalize">{periodLabel(new Date(x.start), period)}</td>
            <td>{x.created}</td>
            <td>{x.submitted}</td>
            <td>{x.approved}</td>
            <td>{x.accepted}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
