// SPDX-License-Identifier: GPL-3.0-or-later
// Sửa Brand Kit: giọng văn, quy tắc, thuật ngữ, bài mẫu. Dùng chung cho công ty và dự án.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, Trash2 } from 'lucide-react';
import {
  CONTENT_TYPES,
  contentType,
  RULE_KIND_LABELS,
  SCALE_LABELS,
  type BrandBundleDto,
  type BrandKit,
  type RuleDto,
  type SampleDto,
} from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { runAi } from '../lib/ai.ts';
import { AiPicker } from './AiPicker.tsx';
import { t } from '../lib/i18n.ts';
import { toast } from '../lib/store.ts';
import { Badge, Button, Card, Field, Input, Loading, Modal, Scale, Select, Textarea, cx } from './ui.tsx';

type Scope = 'company' | 'project';

export function BrandKitEditor({ scope, scopeId, canEdit }: { scope: Scope; scopeId: string; canEdit: boolean }) {
  const key = ['brand', scope, scopeId];
  const q = useQuery({ queryKey: key, queryFn: () => api.get<BrandBundleDto>(`/brand/${scope}/${scopeId}`) });
  if (q.error) return <div className="text-red-600">{errMsg(q.error)}</div>;
  if (!q.data) return <Loading />;
  return (
    <div className="space-y-5">
      <VoiceCard b={q.data} canEdit={canEdit} />
      <RulesCard b={q.data} canEdit={canEdit} />
      <TermsCard b={q.data} canEdit={canEdit} />
      <SamplesCard b={q.data} canEdit={canEdit} />
    </div>
  );
}

function useRefresh(b: BrandBundleDto) {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['brand', b.scope, b.scopeId] });
}

const TEXT_FIELDS: { k: keyof BrandKit; label: string; rows: number; ph: string }[] = [
  { k: 'voice', label: 'Giọng văn', rows: 3, ph: 'vd. Ấm áp, gần gũi như người bạn am hiểu; câu ngắn, dễ đọc; tránh từ Hán Việt khó.' },
  { k: 'audience', label: 'Chân dung khách hàng', rows: 3, ph: 'vd. Mẹ bỉm 25-35 tuổi ở thành phố, quan tâm sức khỏe gia đình, ngại sản phẩm hóa chất…' },
  { k: 'usp', label: 'Thông điệp chính / điểm khác biệt', rows: 2, ph: 'vd. Lọc RO 10 lõi, giữ khoáng tự nhiên, bảo hành 5 năm' },
  { k: 'ctas', label: 'CTA được dùng', rows: 2, ph: 'vd. Gọi hotline 1900 xxxx; Đặt lịch tư vấn miễn phí' },
  { k: 'disclaimer', label: 'Câu miễn trừ / pháp lý', rows: 2, ph: 'vd. Sản phẩm này không phải là thuốc và không có tác dụng thay thế thuốc chữa bệnh.' },
  { k: 'channelRules', label: 'Quy tắc định dạng theo kênh', rows: 3, ph: 'vd. Facebook: dưới 200 chữ, tối đa 3 emoji, 3 hashtag cuối bài. Blog: H2 mỗi 300 chữ.' },
];

function VoiceCard({ b, canEdit }: { b: BrandBundleDto; canEdit: boolean }) {
  const refresh = useRefresh(b);
  const [kit, setKit] = useState<BrandKit>(b.kit);
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState(false);
  useEffect(() => setKit(b.kit), [b.kit]);
  const parent = b.parentKit;
  const dirty = JSON.stringify(kit) !== JSON.stringify(b.kit);
  const save = async () => {
    setBusy(true);
    try {
      await api.put(`/brand/${b.scope}/${b.scopeId}`, kit);
      await refresh();
      toast(t('Đã lưu Brand Kit'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const set = (k: keyof BrandKit, v: any) => setKit({ ...kit, [k]: v });
  return (
    <Card
      title={t('Giọng văn & thông điệp')}
      actions={
        canEdit && (
          <>
            <Button size="sm" variant="ai" onClick={() => setAi(true)}>
              <Sparkles size={14} /> {t('AI phân tích từ bài mẫu')}
            </Button>
            <Button size="sm" onClick={save} loading={busy} disabled={!dirty}>
              {t('Lưu')}
            </Button>
          </>
        )
      }
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {TEXT_FIELDS.slice(0, 1).map((f) => (
          <Field key={f.k} label={t(f.label)} className="lg:col-span-2">
            <Textarea rows={f.rows} disabled={!canEdit} value={kit[f.k] as string} placeholder={(parent?.[f.k] as string) || t(f.ph)} onChange={(e) => set(f.k, e.target.value)} />
          </Field>
        ))}
        <Field label={t('Mức độ trang trọng')}>
          <Scale disabled={!canEdit} value={kit.formality} onChange={(v) => set('formality', v)} labels={SCALE_LABELS.formality} />
          {!kit.formality && parent?.formality ? <Inherit text={t(SCALE_LABELS.formality[parent.formality]!)} /> : null}
        </Field>
        <Field label={t('Mức độ chuyên môn')}>
          <Scale disabled={!canEdit} value={kit.expertise} onChange={(v) => set('expertise', v)} labels={SCALE_LABELS.expertise} />
          {!kit.expertise && parent?.expertise ? <Inherit text={t(SCALE_LABELS.expertise[parent.expertise]!)} /> : null}
        </Field>
        <Field label={t('Sắc thái')}>
          <Scale disabled={!canEdit} value={kit.humor} onChange={(v) => set('humor', v)} labels={SCALE_LABELS.humor} />
          {!kit.humor && parent?.humor ? <Inherit text={t(SCALE_LABELS.humor[parent.humor]!)} /> : null}
        </Field>
        <Field label={t('Xưng hô')}>
          <Input disabled={!canEdit} value={kit.pronoun} placeholder={parent?.pronoun || t('vd. chúng tôi – bạn; An Phú – quý khách')} onChange={(e) => set('pronoun', e.target.value)} />
        </Field>
        {TEXT_FIELDS.slice(1).map((f) => (
          <Field key={f.k} label={t(f.label)}>
            <Textarea rows={f.rows} disabled={!canEdit} value={kit[f.k] as string} placeholder={(parent?.[f.k] as string) || t(f.ph)} onChange={(e) => set(f.k, e.target.value)} />
          </Field>
        ))}
      </div>
      {ai && <BrandFromSamples b={b} onClose={() => setAi(false)} onApply={(k) => setKit({ ...kit, ...k })} />}
    </Card>
  );
}

const Inherit = ({ text }: { text: string }) => (
  <span className="mt-1 block text-xs text-slate-400">
    {t('Theo công ty')}: {text}
  </span>
);

function BrandFromSamples({ b, onClose, onApply }: { b: BrandBundleDto; onClose: () => void; onApply: (k: Partial<BrandKit>) => void }) {
  const refresh = useRefresh(b);
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState('');
  const [res, setRes] = useState<any>(null);
  const hasSamples = b.samples.length > 0;
  const go = async () => {
    setBusy(true);
    setRes(null);
    setStream('');
    try {
      const d = await runAi({ task: 'brand_from_samples', scope: b.scope, scopeId: b.scopeId, selection: pasted }, (full) => setStream(full));
      if (!d.json) throw new Error(t('AI trả về không đúng định dạng, hãy thử lại'));
      setRes(d.json);
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const apply = async () => {
    const num = (v: any) => Math.max(0, Math.min(5, Math.round(Number(v) || 0)));
    onApply({
      voice: String(res.voice ?? ''),
      formality: num(res.formality),
      expertise: num(res.expertise),
      humor: num(res.humor),
      pronoun: String(res.pronoun ?? ''),
      audience: String(res.audience ?? ''),
      usp: String(res.usp ?? ''),
      ctas: String(res.ctas ?? ''),
    });
    try {
      for (const r of (res.rules ?? []) as string[]) await api.post(`/brand/${b.scope}/${b.scopeId}/rules`, { kind: 'instruction', content: String(r), severity: 'info' });
      for (const term of (res.terms ?? []) as string[]) await api.post(`/brand/${b.scope}/${b.scopeId}/terms`, { term: String(term), wrong: '' });
      await refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
    toast(t('Đã điền vào form. Kiểm tra lại rồi bấm Lưu.'), 'info');
    onClose();
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('AI phân tích giọng văn')}
      footer={
        res ? (
          <>
            <Button variant="ghost" onClick={() => setRes(null)}>
              {t('Làm lại')}
            </Button>
            <Button onClick={apply}>{t('Dùng kết quả này')}</Button>
          </>
        ) : (
          <>
            <AiPicker className="mr-auto" />
            <Button variant="ai" onClick={go} loading={busy}>
              <Sparkles size={14} /> {t('Phân tích')}
            </Button>
          </>
        )
      }
    >
      {!res ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            {hasSamples
              ? t('AI sẽ đọc {n} bài mẫu đã lưu. Có thể dán thêm bài cũ của khách vào ô dưới.', { n: b.samples.length })
              : t('Dán 2-5 bài viết cũ của khách (bài trên website, fanpage) để AI rút ra giọng văn.')}
          </p>
          <Textarea rows={10} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={t('Dán nội dung bài viết cũ…')} />
          {busy && <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-500">{stream || t('Đang phân tích…')}</pre>}
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <Row k={t('Giọng văn')} v={res.voice} />
          <Row k={t('Xưng hô')} v={res.pronoun} />
          <Row k={t('Khách hàng')} v={res.audience} />
          <Row k={t('Thông điệp')} v={res.usp} />
          <Row k="CTA" v={res.ctas} />
          {Array.isArray(res.rules) && res.rules.length > 0 && <Row k={t('Quy tắc rút ra (sẽ thêm vào danh sách)')} v={res.rules.map((r: string) => '• ' + r).join('\n')} />}
          {Array.isArray(res.terms) && res.terms.length > 0 && <Row k={t('Thuật ngữ (sẽ thêm)')} v={res.terms.join(', ')} />}
        </div>
      )}
    </Modal>
  );
}

const Row = ({ k, v }: { k: string; v: unknown }) =>
  v ? (
    <div>
      <div className="font-semibold text-slate-700">{k}</div>
      <div className="whitespace-pre-wrap text-slate-600">{String(v)}</div>
    </div>
  ) : null;

const SEV_COLOR = { error: 'red', warning: 'amber', info: 'slate' } as const;
const SEV_LABEL = { error: 'Bắt buộc', warning: 'Cảnh báo', info: 'Gợi ý' } as const;

function RulesCard({ b, canEdit }: { b: BrandBundleDto; canEdit: boolean }) {
  const refresh = useRefresh(b);
  const [f, setF] = useState<{ kind: RuleDto['kind']; content: string; severity: RuleDto['severity'] }>({ kind: 'banned_word', content: '', severity: 'error' });
  const add = async () => {
    try {
      await api.post(`/brand/${b.scope}/${b.scopeId}/rules`, f);
      setF({ ...f, content: '' });
      await refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  const toggle = async (r: RuleDto) => {
    await api.put(`/brand-rules/${r.id}`, { kind: r.kind, content: r.content, severity: r.severity, enabled: !r.enabled }).catch((e) => toast(errMsg(e), 'error'));
    await refresh();
  };
  const del = async (r: RuleDto) => {
    await api.del(`/brand-rules/${r.id}`).catch((e) => toast(errMsg(e), 'error'));
    await refresh();
  };
  return (
    <Card title={t('Quy tắc')}>
      <p className="mb-3 text-sm text-slate-500">{t('Từ cấm và câu bắt buộc được máy kiểm tra tự động. Quy tắc viết được đưa cho AI làm theo khi viết và khi kiểm tra bài.')}</p>
      <div className="divide-y divide-slate-100">
        {b.rules.map((r) => {
          const inherited = r.scope !== b.scope;
          return (
            <div key={r.id} className={cx('flex flex-wrap items-start gap-2 py-2', !r.enabled && 'opacity-50')}>
              <Badge color={SEV_COLOR[r.severity]}>{t(SEV_LABEL[r.severity])}</Badge>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-500">
                  {t(RULE_KIND_LABELS[r.kind])}
                  {inherited && ` · ${t('từ công ty')}`}
                </div>
                <div className="whitespace-pre-wrap text-sm">{r.content}</div>
              </div>
              {canEdit && !inherited && (
                <>
                  <Button size="xs" variant="ghost" onClick={() => toggle(r)}>
                    {r.enabled ? t('Tắt') : t('Bật')}
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => del(r)} aria-label={t('Xóa')}>
                    <Trash2 size={14} />
                  </Button>
                </>
              )}
            </div>
          );
        })}
        {b.rules.length === 0 && <div className="py-2 text-sm text-slate-400">{t('Chưa có quy tắc')}</div>}
      </div>
      {canEdit && (
        <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[180px_1fr_130px_auto]">
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as RuleDto['kind'], severity: e.target.value === 'instruction' ? 'info' : 'error' })}>
            {Object.entries(RULE_KIND_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </Select>
          <Input
            value={f.content}
            onChange={(e) => setF({ ...f, content: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && f.content.trim() && add()}
            placeholder={
              f.kind === 'banned_word' ? t('vd. tốt nhất, số 1, cam kết 100% (cách nhau dấu phẩy)') : f.kind === 'required_phrase' ? t('Câu phải có trong bài') : t('vd. Không so sánh trực tiếp với đối thủ')
            }
          />
          <Select value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value as RuleDto['severity'] })}>
            {Object.entries(SEV_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </Select>
          <Button onClick={add} disabled={!f.content.trim()}>
            {t('Thêm')}
          </Button>
        </div>
      )}
    </Card>
  );
}

function TermsCard({ b, canEdit }: { b: BrandBundleDto; canEdit: boolean }) {
  const refresh = useRefresh(b);
  const [f, setF] = useState({ term: '', wrong: '' });
  const add = async () => {
    try {
      await api.post(`/brand/${b.scope}/${b.scopeId}/terms`, f);
      setF({ term: '', wrong: '' });
      await refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Card title={t('Thuật ngữ & tên riêng')}>
      <div className="flex flex-wrap gap-2">
        {b.glossary.map((g) => (
          <span key={g.id} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm">
            <b>{g.term}</b>
            {g.wrong && <span className="text-slate-400 line-through">{g.wrong}</span>}
            {canEdit && g.scope === b.scope && (
              <button
                className="ml-1 text-slate-400 hover:text-red-600"
                aria-label={t('Xóa')}
                onClick={async () => {
                  await api.del(`/brand-terms/${g.id}`);
                  await refresh();
                }}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {b.glossary.length === 0 && <span className="text-sm text-slate-400">{t('Chưa có thuật ngữ')}</span>}
      </div>
      {canEdit && (
        <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_1fr_auto]">
          <Input value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })} placeholder={t('Cách viết đúng, vd. iPhone')} />
          <Input value={f.wrong} onChange={(e) => setF({ ...f, wrong: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && f.term.trim() && add()} placeholder={t('Cách viết sai hay gặp, vd. Iphone, ip')} />
          <Button onClick={add} disabled={!f.term.trim()}>
            {t('Thêm')}
          </Button>
        </div>
      )}
    </Card>
  );
}

function SamplesCard({ b, canEdit }: { b: BrandBundleDto; canEdit: boolean }) {
  const [edit, setEdit] = useState<SampleDto | 'new' | null>(null);
  return (
    <Card
      title={t('Bài mẫu')}
      actions={
        canEdit && (
          <Button size="sm" onClick={() => setEdit('new')}>
            {t('+ Thêm bài mẫu')}
          </Button>
        )
      }
    >
      <p className="mb-3 text-sm text-slate-500">{t('Bài viết tốt của khách. AI học giọng văn từ tối đa 3 bài mẫu cùng loại nội dung khi viết (không chép nội dung).')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {b.samples.map((s) => (
          <button key={s.id} className="rounded-lg border border-slate-200 p-3 text-left hover:border-brand-300" onClick={() => setEdit(s)}>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">{s.title}</span>
              {s.useForAi && <Badge color="violet">AI</Badge>}
              {s.scope !== b.scope && <Badge>{t('từ công ty')}</Badge>}
            </div>
            <div className="text-xs text-slate-500">{t(contentType(s.contentType).name)}</div>
            <div className="mt-1 line-clamp-2 text-sm text-slate-600">{s.content}</div>
          </button>
        ))}
        {b.samples.length === 0 && <div className="text-sm text-slate-400">{t('Chưa có bài mẫu')}</div>}
      </div>
      {edit && <SampleDialog b={b} sample={edit === 'new' ? null : edit} canEdit={canEdit && (edit === 'new' || edit.scope === b.scope)} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function SampleDialog({ b, sample, canEdit, onClose }: { b: BrandBundleDto; sample: SampleDto | null; canEdit: boolean; onClose: () => void }) {
  const refresh = useRefresh(b);
  const [f, setF] = useState({
    title: sample?.title ?? '',
    contentType: sample?.contentType ?? 'blog_seo',
    content: sample?.content ?? '',
    note: sample?.note ?? '',
    useForAi: sample?.useForAi ?? true,
  });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (sample) await api.put(`/brand-samples/${sample.id}`, f);
      else await api.post(`/brand/${b.scope}/${b.scopeId}/samples`, f);
      await refresh();
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!sample || !confirm(t('Xóa bài mẫu này?'))) return;
    await api.del(`/brand-samples/${sample.id}`);
    await refresh();
    onClose();
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={sample ? t('Bài mẫu') : t('Thêm bài mẫu')}
      footer={
        canEdit && (
          <>
            {sample && (
              <Button variant="ghost" className="mr-auto text-red-600" onClick={del}>
                {t('Xóa')}
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              {t('Hủy')}
            </Button>
            <Button onClick={save} loading={busy} disabled={!f.title.trim() || !f.content.trim()}>
              {t('Lưu')}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
          <Field label={t('Tiêu đề')}>
            <Input disabled={!canEdit} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </Field>
          <Field label={t('Loại nội dung')}>
            <Select disabled={!canEdit} value={f.contentType} onChange={(e) => setF({ ...f, contentType: e.target.value })}>
              {CONTENT_TYPES.map((c) => (
                <option key={c.id} value={c.id}>
                  {t(c.name)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('Nội dung')}>
          <Textarea disabled={!canEdit} rows={14} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
        </Field>
        <Field label={t('Vì sao đây là bài mẫu tốt (AI đọc)')}>
          <Input disabled={!canEdit} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={t('vd. mở bài kể chuyện, CTA tự nhiên')} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" disabled={!canEdit} checked={f.useForAi} onChange={(e) => setF({ ...f, useForAi: e.target.checked })} />
          {t('Đưa cho AI làm ví dụ khi viết')}
        </label>
      </div>
    </Modal>
  );
}
