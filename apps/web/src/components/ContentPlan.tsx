// SPDX-License-Identifier: GPL-3.0-or-later
// Lập kế hoạch nội dung bằng AI: nhập mong muốn / từ khóa / số bài → AI đề xuất danh sách bài
// (tiêu đề, từ khóa chính, từ khóa phụ, loại nội dung, ý định tìm kiếm, nhóm chủ đề) → chọn và tạo hàng loạt.
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CircleStop, Eye, ListPlus, Sparkles } from 'lucide-react';
import { CONTENT_TYPES, contentType, normalizePlan, type AiAutoUntil, type AiProviderDto, type PlanItem, type ProjectDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { resolveAi, runAi, type AiRunParams } from '../lib/ai.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { AiPicker, useProviders } from './AiPicker.tsx';
import { estimateAuto, startAiJobs, useAutoSettings } from './AiJobs.tsx';
import { Badge, Button, Field, Input, Modal, Select, Textarea, cx } from './ui.tsx';

const PRIORITY: Record<number, { label: string; color: string }> = {
  1: { label: 'Cao', color: 'red' },
  2: { label: 'Vừa', color: 'amber' },
  3: { label: 'Thấp', color: 'slate' },
};

/** projectId: mở sẵn cho một dự án (trang Dự án). Bỏ trống: chọn dự án trong hộp (trang Bài viết). */
export function ContentPlanButton({ projectId }: { projectId?: string }) {
  const [open, setOpen] = useState(false);
  const projects = usePlanProjects();
  // Ẩn nút khi không có dự án nào được tạo bài + dùng AI
  if (!projectId && !projects.length) return null;
  return (
    <>
      <Button variant="ai" onClick={() => setOpen(true)}>
        <Sparkles size={16} /> {t('Lập kế hoạch bằng AI')}
      </Button>
      {open && <ContentPlanDialog projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Dự án người dùng được tạo bài và dùng AI. */
function usePlanProjects(): ProjectDto[] {
  const q = useQuery({ queryKey: ['projects', 'all'], queryFn: () => api.get<ProjectDto[]>('/projects') });
  return (q.data ?? []).filter((p) => p.can.includes('write') && p.can.includes('use_ai'));
}

interface Row extends PlanItem {
  on: boolean;
  kw2: string;
}

function ContentPlanDialog({ projectId: fixedProject, onClose }: { projectId?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const projects = usePlanProjects();
  const [pickedProject, setPickedProject] = useState('');
  const projectId = fixedProject ?? (pickedProject || projects[0]?.id || '');
  const [req, setReq] = useState('');
  const [count, setCount] = useState(10);
  const [type, setType] = useState('');
  const [running, setRunning] = useState(false);
  const [chars, setChars] = useState(0);
  const [summary, setSummary] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<{ system: string; user: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [auto, setAuto] = useState(() => localStorage.getItem('ch.planAuto') === '1');
  const [until, setUntil] = useState<AiAutoUntil>(() => (localStorage.getItem('ch.planUntil') === 'draft' ? 'draft' : 'outline'));
  const providers = useProviders();
  const aiChoice = useApp((st) => st.aiChoice);
  const prov = resolveAi(providers.data, aiChoice).provider;

  const params = (): AiRunParams => ({ task: 'plan', scope: 'project', scopeId: projectId, instruction: req, count, contentType: type || undefined });
  const selected = useMemo(() => (rows ?? []).filter((r) => r.on), [rows]);

  const run = async () => {
    abort.current = new AbortController();
    setRunning(true);
    setChars(0);
    try {
      const d = await runAi(params(), (full) => setChars(full.length), abort.current.signal);
      const plan = normalizePlan(d.json, CONTENT_TYPES.map((c) => c.id));
      if (!plan.items.length) throw new Error(t('AI trả về không đúng định dạng, hãy thử lại'));
      setSummary(plan.summary);
      setRows(plan.items.map((x) => ({ ...x, on: true, kw2: x.secondaryKeywords.join(', ') })));
    } catch (e: any) {
      if (e?.name !== 'AbortError') toast(errMsg(e), 'error');
    } finally {
      setRunning(false);
      abort.current = null;
    }
  };

  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const create = async () => {
    setCreating(true);
    try {
      const items = selected.map((r) => ({
        title: r.title.trim(),
        contentType: r.contentType,
        primaryKeyword: r.primaryKeyword.trim() || null,
        brief: {
          secondaryKeywords: r.kw2,
          angle: r.angle,
          goal: r.goal,
          notes: [r.pillar && `${t('Nhóm chủ đề')}: ${r.pillar}`, r.intent && `${t('Ý định tìm kiếm')}: ${r.intent}`].filter(Boolean).join('\n'),
        },
      }));
      const res = await api.post<{ ids: string[] }>('/articles/bulk', { projectId, items });
      await qc.invalidateQueries({ queryKey: ['articles'] });
      try {
        localStorage.setItem('ch.planAuto', auto ? '1' : '0');
        localStorage.setItem('ch.planUntil', until);
      } catch {
        /* bỏ qua */
      }
      if (auto) {
        try {
          await startAiJobs(res.ids, until);
          await qc.invalidateQueries({ queryKey: ['ai-jobs'] });
          toast(t('Đã tạo {n} bài, AI đang viết nền. Bạn có thể đóng trang, AI vẫn chạy trên máy chủ.', { n: res.ids.length }));
        } catch (e) {
          toast(t('Đã tạo {n} bài viết', { n: res.ids.length }) + '. ' + errMsg(e), 'error');
        }
      } else toast(t('Đã tạo {n} bài viết', { n: res.ids.length }));
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setCreating(false);
    }
  };

  const showPrompt = async () => {
    try {
      setPreview(await api.post('/ai/preview', params()));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <Modal
      open
      wide="xl"
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      title={
        <span className="flex items-center gap-2">
          <Sparkles size={18} className="text-violet-600" /> {t('Lập kế hoạch nội dung bằng AI')}
        </span>
      }
      footer={
        rows ? (
          <>
            <span className="mr-auto self-center text-sm text-slate-600">{t('Đã chọn {n}/{total} bài', { n: selected.length, total: rows.length })}</span>
            <Button variant="ghost" onClick={() => setRows(null)}>
              {t('Làm lại')}
            </Button>
            <Button onClick={create} loading={creating} disabled={!selected.length || selected.some((r) => !r.title.trim())}>
              {auto ? <Bot size={16} /> : <ListPlus size={16} />} {auto ? t('Tạo & AI viết {n} bài', { n: selected.length }) : t('Tạo {n} bài', { n: selected.length })}
            </Button>
          </>
        ) : (
          <>
            <button className="mr-auto text-xs text-slate-500 underline" onClick={showPrompt}>
              <Eye size={12} className="inline" /> {t('Xem prompt')}
            </button>
            {running ? (
              <Button variant="outline" onClick={() => abort.current?.abort()}>
                <CircleStop size={16} /> {t('Dừng')}
              </Button>
            ) : (
              <Button variant="ai" onClick={run} disabled={!projectId}>
                <Sparkles size={16} /> {t('Phân tích & đề xuất')}
              </Button>
            )}
          </>
        )
      }
    >
      {!rows ? (
        <div className="space-y-3">
          <Field
            label={t('Mong muốn, chủ đề, từ khóa')}
            hint={t('AI dùng thêm Brand Kit của dự án (khách hàng, thông điệp, quy tắc) và tránh trùng các bài đã có trong dự án.')}
          >
            <Textarea
              rows={6}
              autoFocus
              value={req}
              onChange={(e) => setReq(e.target.value)}
              placeholder={t('vd. Tăng khách hàng tìm mua máy lọc nước cho gia đình ở Hà Nội. Từ khóa: máy lọc nước RO, máy lọc nước nóng lạnh, lõi lọc nước. Ưu tiên bài so sánh và hướng dẫn chọn mua.')}
            />
          </Field>
          <div className="flex flex-wrap items-end gap-3">
            {!fixedProject && (
              <Field label={t('Dự án')} className="w-72">
                <Select value={projectId} onChange={(e) => setPickedProject(e.target.value)}>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.companyName} / {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label={t('Số bài')} className="w-28">
              <Input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
            </Field>
            <Field label={t('Loại nội dung')} className="w-64">
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">{t('AI tự chọn phù hợp từng bài')}</option>
                {CONTENT_TYPES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {t(c.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <AiPicker className="mb-0.5" />
          </div>
          {running && (
            <div className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
              {t('AI đang phân tích và lập danh sách bài…')} <span className="text-violet-700">{t('{n} ký tự', { n: chars })}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {summary && <div className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">{summary}</div>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                  <th className="w-8 py-2">
                    <input
                      type="checkbox"
                      checked={selected.length === rows.length}
                      onChange={(e) => setRows(rows.map((r) => ({ ...r, on: e.target.checked })))}
                      aria-label={t('Chọn tất cả')}
                    />
                  </th>
                  <th className="py-2 pr-2">{t('Bài viết')}</th>
                  <th className="w-56 py-2 pr-2">{t('Từ khóa')}</th>
                  <th className="w-44 py-2 pr-2">{t('Loại / ý định')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={cx('border-b border-slate-100 align-top', !r.on && 'opacity-50')}>
                    <td className="py-2">
                      <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} aria-label={t('Chọn')} />
                    </td>
                    <td className="py-2 pr-2">
                      <div className="flex items-start gap-2">
                        <span className="mt-1.5 w-5 shrink-0 text-right text-xs text-slate-400">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <Input className="h-8 font-medium" value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                            <Badge color={PRIORITY[r.priority]!.color}>{t(PRIORITY[r.priority]!.label)}</Badge>
                            {r.pillar && <Badge color="brand">{r.pillar}</Badge>}
                            {r.angle && <span>{r.angle}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 pr-2">
                      <Input className="h-8" value={r.primaryKeyword} onChange={(e) => set(i, { primaryKeyword: e.target.value })} placeholder={t('Từ khóa chính')} />
                      <Textarea
                        rows={2}
                        className="mt-1 text-xs"
                        value={r.kw2}
                        onChange={(e) => set(i, { kw2: e.target.value })}
                        placeholder={t('Từ khóa phụ')}
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <Select className="h-8 text-xs" value={r.contentType} onChange={(e) => set(i, { contentType: e.target.value })}>
                        {CONTENT_TYPES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {t(c.name)}
                          </option>
                        ))}
                      </Select>
                      {r.intent && <div className="mt-1 text-xs text-slate-500">{t('Ý định')}: {r.intent}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">{t('Sửa trực tiếp tiêu đề, từ khóa trước khi tạo. Bài tạo ra ở trạng thái Ý tưởng, đã điền sẵn từ khóa phụ, góc tiếp cận và mục tiêu trong bước Định hướng.')}</p>
          <AutoBox auto={auto} setAuto={setAuto} until={until} setUntil={setUntil} rows={selected} prov={prov} />
        </div>
      )}
      {preview && (
        <Modal open wide onClose={() => setPreview(null)} title={t('Prompt sẽ gửi cho AI')}>
          <div className="space-y-3 text-xs">
            <pre className="whitespace-pre-wrap rounded bg-slate-50 p-2">{preview.system}</pre>
            <pre className="whitespace-pre-wrap rounded bg-slate-50 p-2">{preview.user}</pre>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

/** Ô "AI viết luôn": chọn dừng ở dàn ý hay viết đến bản nháp, kèm ước tính số lần gọi + chi phí. */
function AutoBox({
  auto,
  setAuto,
  until,
  setUntil,
  rows,
  prov,
}: {
  auto: boolean;
  setAuto: (v: boolean) => void;
  until: AiAutoUntil;
  setUntil: (v: AiAutoUntil) => void;
  rows: Row[];
  prov: AiProviderDto | null;
}) {
  const settings = useAutoSettings();
  const est = rows.reduce(
    (s, r) => {
      const e = estimateAuto(1, until, contentType(r.contentType).words, prov);
      return { calls: s.calls + e.calls, tokens: s.tokens + e.tokens, cost: e.cost === null || s.cost === null ? null : s.cost + e.cost };
    },
    { calls: 0, tokens: 0, cost: 0 as number | null },
  );
  const limit = settings.data?.dailyLimit ?? 0;
  return (
    <div className={cx('rounded-lg border p-3', auto ? 'border-violet-300 bg-violet-50/60' : 'border-slate-200')}>
      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900">
        <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        <Bot size={16} className="text-violet-600" /> {t('AI viết luôn các bài đã chọn (chạy nền trên máy chủ)')}
      </label>
      {auto && (
        <div className="mt-2 space-y-2 pl-6 text-sm">
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['outline', t('Đến dàn ý'), t('AI lập dàn ý, bạn duyệt dàn ý rồi mới viết. Nên chọn khi mới bắt đầu.')],
                ['draft', t('Đến bản nháp hoàn chỉnh'), t('AI viết đủ bài, tự sửa lỗi quy tắc Brand Kit, điền meta, rồi để Chờ duyệt.')],
              ] as const
            ).map(([id, label, hint]) => (
              <button
                key={id}
                type="button"
                onClick={() => setUntil(id)}
                className={cx('max-w-xs flex-1 rounded-lg border px-3 py-2 text-left', until === id ? 'border-violet-500 bg-white ring-2 ring-violet-200' : 'border-slate-200 bg-white/60 hover:border-violet-300')}
              >
                <div className="font-medium text-slate-900">{label}</div>
                <div className="text-xs text-slate-500">{hint}</div>
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-600">
            {t('Ước tính: khoảng {calls} lần gọi AI, ~{tokens} nghìn token', { calls: est.calls, tokens: Math.round(est.tokens / 1000) })}
            {est.cost !== null ? ` · ~$${est.cost.toFixed(2)}` : ` · ${t('AI này chưa khai giá nên chưa tính được tiền')}`}
            {prov && ` · ${prov.name}`}
            {limit > 0 && ` · ${t('giới hạn {n} bài/người/ngày', { n: limit })}`}
          </div>
          <div className="text-xs text-slate-500">{t('Bài không bao giờ tự xuất bản. Bài AI viết có nhãn AI tự động để người duyệt đọc kỹ; mỗi chặng đều lưu phiên bản để quay lại.')}</div>
        </div>
      )}
    </div>
  );
}
