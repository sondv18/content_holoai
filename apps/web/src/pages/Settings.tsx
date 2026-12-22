// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, KeyRound, X } from 'lucide-react';
import { AI_PRESETS, AI_PROVIDER_KINDS, ROLE_LABELS, type AiProviderDto, type AiProviderKind, type UsageRowDto, type UserDto } from '@ch/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtNum, fmtUsd, monthStartMs } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Appearance } from '../components/Appearance.tsx';
import { LegalSummary } from '../components/Terms.tsx';
import { useAutoSettings } from '../components/AiJobs.tsx';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '../components/ui.tsx';

type Tab = 'ai' | 'users' | 'usage' | 'appearance' | 'account' | 'about';

export default function Settings() {
  const isAdmin = useApp((s) => s.isAdmin)();
  // Giữ tab trên địa chỉ (?tab=): đổi ngôn ngữ vẽ lại cả ứng dụng nhưng vẫn ở đúng tab
  const [sp, setSp] = useSearchParams();
  const items: { id: Tab; label: string }[] = [
    ...(isAdmin
      ? [
          { id: 'ai' as Tab, label: t('AI & API key') },
          { id: 'users' as Tab, label: t('Người dùng') },
        ]
      : []),
    { id: 'usage', label: t('Chi phí AI') },
    { id: 'appearance', label: t('Giao diện & ngôn ngữ') },
    { id: 'account', label: t('Tài khoản') },
    { id: 'about', label: t('Giới thiệu & điều khoản') },
  ];
  const tab: Tab = items.find((i) => i.id === sp.get('tab'))?.id ?? (isAdmin ? 'ai' : 'account');
  const setTab = (v: Tab) => setSp({ tab: v }, { replace: true });
  return (
    <div>
      <PageHeader title={t('Cài đặt')} />
      <div data-tour="settings-tabs">
        <Tabs value={tab} onChange={setTab} items={items} />
      </div>
      {tab === 'ai' && <AiProviders />}
      {tab === 'users' && <Users />}
      {tab === 'usage' && <Usage />}
      {tab === 'appearance' && <Appearance />}
      {tab === 'account' && <Account />}
      {tab === 'about' && (
        <Card title={t('Điều khoản sử dụng và miễn trừ trách nhiệm')}>
          <LegalSummary />
        </Card>
      )}
    </div>
  );
}

// ---------- AI
/** Giới hạn AI tự động (chạy nền): số bài mỗi người mỗi ngày, số bài viết cùng lúc. */
function AutoSettingsCard() {
  const qc = useQueryClient();
  const q = useAutoSettings();
  const [f, setF] = useState<{ dailyLimit: number; concurrency: number } | null>(null);
  const v = f ?? q.data;
  if (!v) return null;
  const save = async () => {
    try {
      await api.put('/ai/auto-settings', v);
      await qc.invalidateQueries({ queryKey: ['ai-auto-settings'] });
      setF(null);
      toast(t('Đã lưu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Card title={t('AI tự động')} actions={f && <Button onClick={save}>{t('Lưu')}</Button>}>
      <p className="mb-3 text-sm text-slate-500">{t('AI viết bài chạy nền trên máy chủ (từ Lập kế hoạch hoặc nút Viết tự động đến hết). Giới hạn để kiểm soát chi phí; quản trị không bị giới hạn.')}</p>
      <div className="flex flex-wrap gap-4">
        <Field label={t('Tối đa bài mỗi người mỗi ngày (0 = không giới hạn)')} className="w-72">
          <Input type="number" min={0} max={1000} value={v.dailyLimit} onChange={(e) => setF({ ...v, dailyLimit: Math.max(0, Math.min(1000, Number(e.target.value) || 0)) })} />
        </Field>
        <Field label={t('Số bài AI viết cùng lúc')} className="w-56">
          <Select value={v.concurrency} onChange={(e) => setF({ ...v, concurrency: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Card>
  );
}

function AiProviders() {
  const q = useQuery({ queryKey: ['providers'], queryFn: () => api.get<AiProviderDto[]>('/ai/providers') });
  const [edit, setEdit] = useState<AiProviderDto | 'new' | null>(null);
  if (!q.data) return <Loading />;
  return (
    <div className="space-y-4">
      <div data-tour="settings-ai-providers">
      <Card
        title={t('Nhà cung cấp AI')}
        actions={<Button onClick={() => setEdit('new')}>{t('+ Thêm AI')}</Button>}
      >
        <p className="mb-3 text-sm text-slate-500">
          {t('Key được mã hóa và chỉ nằm trên máy chủ; nhân viên dùng AI mà không thấy key. Nội dung bài được gửi tới nhà cung cấp AI khi bấm các nút AI.')}
        </p>
        {q.data.length === 0 ? (
          <Empty icon={<Bot size={32} />} title={t('Chưa có AI nào')}>
            {t('Thêm OpenAI hoặc Google Gemini bằng API key của bạn.')}
          </Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {q.data.map((p) => (
              <button key={p.id} className="flex w-full flex-wrap items-center gap-3 py-3 text-left hover:bg-slate-50" onClick={() => setEdit(p)}>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                  <Bot size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {p.name} {p.isDefault && <Badge color="brand">{t('Mặc định')}</Badge>} {!p.enabled && <Badge>{t('Đang tắt')}</Badge>} {p.enabled && !p.usable && <Badge color="amber">{t('Chưa có key')}</Badge>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {AI_PROVIDER_KINDS.find((k) => k.id === p.kind)?.label} · {p.defaultModel}
                    {p.fastModel && ` · ${t('model nhanh')}: ${p.fastModel}`}
                    {p.extraModels.length > 0 && ` · ${t('+{n} model khác', { n: p.extraModels.length })}`}
                  </div>
                </div>
                <span className="flex items-center gap-1 font-mono text-xs text-slate-500">
                  <KeyRound size={12} /> {p.keyHint ?? t('không có key')}
                </span>
              </button>
            ))}
          </div>
        )}
      </Card>
      </div>
      <div data-tour="settings-ai-auto">
        <AutoSettingsCard />
      </div>
      {edit && <ProviderDialog p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function ProviderDialog({ p, onClose }: { p: AiProviderDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    kind: (p?.kind ?? 'openai') as AiProviderKind,
    name: p?.name ?? 'OpenAI',
    apiKey: '',
    baseUrl: p?.baseUrl ?? '',
    defaultModel: p?.defaultModel ?? '',
    fastModel: p?.fastModel ?? '',
    extraModels: p?.extraModels ?? [],
    enabled: p?.enabled ?? true,
    isDefault: p?.isDefault ?? !p,
    priceIn: p?.priceIn ?? 0,
    priceOut: p?.priceOut ?? 0,
  });
  const [models, setModels] = useState<string[]>([]);
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const [extra, setExtra] = useState('');
  const addExtra = (m: string) => {
    const v = m.trim();
    if (v && !f.extraModels.includes(v)) setF((x) => ({ ...x, extraModels: [...x.extraModels, v] }));
    setExtra('');
  };
  const kindDef = AI_PROVIDER_KINDS.find((k) => k.id === f.kind)!;
  const keyHintText = AI_PRESETS.find((x) => x.name === f.name)?.hint ?? kindDef.hint;
  const showBase = f.kind === 'openai_compatible' || !!f.baseUrl;

  const fetchModels = async (tryModel?: string) => {
    setTesting(true);
    setReply('');
    try {
      const r = await api.post<{ models: string[]; reply?: string }>('/ai/providers/test', {
        id: p?.id,
        kind: f.kind,
        apiKey: f.apiKey || undefined,
        baseUrl: f.baseUrl || null,
        model: tryModel,
      });
      setModels(r.models);
      if (r.reply !== undefined) setReply(r.reply);
      toast(t('Kết nối được: {n} model', { n: r.models.length }));
      if (!f.defaultModel && r.models.length) setF((x) => ({ ...x, defaultModel: r.models[0]! }));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setTesting(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...f, apiKey: f.apiKey || undefined, baseUrl: f.baseUrl || null, fastModel: f.fastModel || null, priceIn: Number(f.priceIn) || 0, priceOut: Number(f.priceOut) || 0 };
      if (p) await api.put(`/ai/providers/${p.id}`, body);
      else await api.post('/ai/providers', body);
      await qc.invalidateQueries({ queryKey: ['providers'] });
      toast(t('Đã lưu'));
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!p || !confirm(t('Xóa nhà cung cấp AI này?'))) return;
    await api.del(`/ai/providers/${p.id}`).catch((e) => toast(errMsg(e), 'error'));
    await qc.invalidateQueries({ queryKey: ['providers'] });
    onClose();
  };
  const modelInput = (k: 'defaultModel' | 'fastModel') => (
    <>
      <Input list={`models-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={models.length ? t('Chọn hoặc gõ tên model') : t('Bấm "Lấy danh sách model" hoặc gõ tên')} />
      <datalist id={`models-${k}`}>
        {models.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
    </>
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={p ? t('Sửa AI') : t('Thêm AI')}
      footer={
        <>
          {p && (
            <Button variant="ghost" className="mr-auto text-red-600" onClick={del}>
              {t('Xóa')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy} disabled={!f.name.trim() || !f.defaultModel.trim()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Loại')}>
            <Select
              value={f.kind}
              onChange={(e) => {
                const kind = e.target.value as AiProviderKind;
                setF({ ...f, kind, name: AI_PROVIDER_KINDS.find((k) => k.id === kind)!.label.split(' (')[0]!, defaultModel: '', fastModel: '' });
                setModels([]);
              }}
            >
              {AI_PROVIDER_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Tên hiển thị')}>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
        </div>
        <Field label="API key" hint={t(keyHintText)}>
          <Input type="password" autoComplete="off" value={f.apiKey} onChange={(e) => setF({ ...f, apiKey: e.target.value })} placeholder={p?.keyHint ? t('Đang dùng {k} — để trống nếu không đổi', { k: p.keyHint }) : ''} />
        </Field>
        {showBase ? (
          <Field label={t('Địa chỉ API')}>
            <Input value={f.baseUrl} onChange={(e) => setF({ ...f, baseUrl: e.target.value })} placeholder={kindDef.defaultBaseUrl} />
          </Field>
        ) : (
          <button className="text-xs text-brand-700 underline" onClick={() => setF({ ...f, baseUrl: kindDef.defaultBaseUrl })}>
            {t('Đổi địa chỉ API (proxy)')}
          </button>
        )}
        <Button variant="outline" size="sm" onClick={() => fetchModels()} loading={testing}>
          {t('Kiểm tra kết nối & lấy danh sách model')}
        </Button>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Model chính (viết bài)')}>{modelInput('defaultModel')}</Field>
          <Field label={t('Model nhanh (gợi ý tiêu đề, meta)')} hint={t('Không bắt buộc, nên chọn model rẻ')}>
            {modelInput('fastModel')}
          </Field>
        </div>
        <Field
          label={t('Model khác cho người viết chọn')}
          hint={t('Người viết chọn được model chính, model nhanh và các model ở đây khi viết bài. Chi phí ước tính dùng chung giá bên dưới.')}
        >
          {f.extraModels.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {f.extraModels.map((m) => (
                <span key={m} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2.5 pr-1 text-xs font-medium text-brand-800">
                  {m}
                  <button
                    type="button"
                    className="rounded-full p-0.5 hover:bg-brand-100"
                    onClick={() => setF((x) => ({ ...x, extraModels: x.extraModels.filter((y) => y !== m) }))}
                    aria-label={t('Bỏ')}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <Input
              list="models-extra"
              value={extra}
              onChange={(e) => {
                const v = e.target.value;
                // Chọn từ danh sách gợi ý thì thêm luôn
                if (models.includes(v)) addExtra(v);
                else setExtra(v);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addExtra(extra);
                }
              }}
              placeholder={models.length ? t('Chọn hoặc gõ tên model rồi Enter') : t('Bấm "Lấy danh sách model" hoặc gõ tên')}
            />
            <Button variant="outline" onClick={() => addExtra(extra)} disabled={!extra.trim()}>
              {t('Thêm')}
            </Button>
          </div>
          <datalist id="models-extra">
            {models
              .filter((m) => m !== f.defaultModel && m !== f.fastModel && !f.extraModels.includes(m))
              .map((m) => (
                <option key={m} value={m} />
              ))}
          </datalist>
        </Field>
        {f.defaultModel && (
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => fetchModels(f.defaultModel)} loading={testing}>
              {t('Thử gọi model chính')}
            </Button>
            {reply && <span className="text-sm text-emerald-700">{t('AI trả lời')}: “{reply}”</span>}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Giá vào (USD / 1 triệu token)')} hint={t('Để ước tính chi phí; xem bảng giá của nhà cung cấp')}>
            <Input type="number" min={0} step="0.01" value={f.priceIn} onChange={(e) => setF({ ...f, priceIn: e.target.value as any })} />
          </Field>
          <Field label={t('Giá ra (USD / 1 triệu token)')}>
            <Input type="number" min={0} step="0.01" value={f.priceOut} onChange={(e) => setF({ ...f, priceOut: e.target.value as any })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> {t('Dùng mặc định')}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.enabled} onChange={(e) => setF({ ...f, enabled: e.target.checked })} /> {t('Đang bật')}
          </label>
        </div>
      </div>
    </Modal>
  );
}

// ---------- người dùng
function Users() {
  const q = useQuery({ queryKey: ['users'], queryFn: () => api.get<UserDto[]>('/users') });
  const [edit, setEdit] = useState<UserDto | 'new' | null>(null);
  const meRole = useApp((s) => s.me?.role);
  if (!q.data) return <Loading />;
  return (
    <Card title={t('Người dùng')} actions={<Button onClick={() => setEdit('new')}>{t('+ Thêm người dùng')}</Button>}>
      <p className="mb-3 text-sm text-slate-500">{t('Thành viên chỉ thấy công ty / dự án được thêm vào (mục Thành viên trong công ty hoặc dự án).')}</p>
      <div className="divide-y divide-slate-100">
        {q.data.map((u) => {
          // Tài khoản chủ hệ thống: chỉ chính chủ sửa được (máy chủ cũng chặn)
          const locked = u.role === 'owner' && meRole !== 'owner';
          return (
          <button
            key={u.id}
            className="flex w-full flex-wrap items-center gap-3 py-2 text-left hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent"
            onClick={() => setEdit(u)}
            disabled={locked}
            title={locked ? t('Chỉ chủ hệ thống sửa được tài khoản này') : undefined}
          >
            <div className="min-w-0 flex-1">
              <div className="font-medium">
                {u.fullName} {!u.active && <Badge>{t('Đã khóa')}</Badge>}
              </div>
              <div className="text-xs text-slate-500">@{u.username}</div>
            </div>
            <Badge color={u.role === 'member' ? 'slate' : 'brand'}>{t(ROLE_LABELS[u.role])}</Badge>
            <span className="w-32 text-right text-xs text-slate-500">{u.lastLoginAt ? fmtAgo(u.lastLoginAt) : t('chưa đăng nhập')}</span>
          </button>
          );
        })}
      </div>
      {edit && <UserDialog u={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function UserDialog({ u, onClose }: { u: UserDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ username: u?.username ?? '', fullName: u?.fullName ?? '', role: (u?.role === 'owner' ? 'admin' : (u?.role ?? 'member')) as 'admin' | 'member', password: '', active: u?.active ?? true });
  const [busy, setBusy] = useState(false);
  const owner = u?.role === 'owner';
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...f, password: f.password || undefined };
      if (u) await api.put(`/users/${u.id}`, body);
      else await api.post('/users', body);
      await qc.invalidateQueries({ queryKey: ['users'] });
      toast(t('Đã lưu'));
      onClose();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={u ? t('Sửa người dùng') : t('Thêm người dùng')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Hủy')}
          </Button>
          <Button onClick={save} loading={busy}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={t('Họ tên')}>
          <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <Field label={t('Tên đăng nhập')}>
          <Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="off" />
        </Field>
        <Field label={u ? t('Mật khẩu mới (để trống nếu không đổi)') : t('Mật khẩu (tối thiểu 8 ký tự)')}>
          <Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
        </Field>
        {!owner && (
          <>
            <Field label={t('Vai trò')}>
              <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as any })}>
                <option value="member">{t('Thành viên (chỉ thấy dự án được giao)')}</option>
                <option value="admin">{t('Quản trị (thấy mọi thứ, quản lý key AI)')}</option>
              </Select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Cho phép đăng nhập')}
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}

// ---------- chi phí
function Usage() {
  const [by, setBy] = useState<'project' | 'user' | 'model'>('project');
  const from = monthStartMs();
  const q = useQuery({ queryKey: ['usage', by, from], queryFn: () => api.get<UsageRowDto[]>(`/ai/usage?by=${by}&from=${from}&to=${Date.now() + 60_000}`) });
  const total = (q.data ?? []).reduce((s, r) => ({ calls: s.calls + r.calls, tokens: s.tokens + r.inputTokens + r.outputTokens, cost: s.cost + r.cost }), { calls: 0, tokens: 0, cost: 0 });
  return (
    <Card
      title={t('Chi phí AI tháng này')}
      actions={
        <Select className="h-8 w-40" value={by} onChange={(e) => setBy(e.target.value as any)}>
          <option value="project">{t('Theo dự án')}</option>
          <option value="user">{t('Theo người dùng')}</option>
          <option value="model">{t('Theo model')}</option>
        </Select>
      }
    >
      {!q.data ? (
        <Loading />
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2">{by === 'project' ? t('Dự án') : by === 'user' ? t('Người dùng') : 'Model'}</th>
              <th className="py-2 text-right">{t('Lượt')}</th>
              <th className="py-2 text-right">Token</th>
              <th className="py-2 text-right">{t('Chi phí ước tính')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {q.data.map((r) => (
              <tr key={r.key}>
                <td className="py-2">{r.label}</td>
                <td className="py-2 text-right tabular">{fmtNum(r.calls)}</td>
                <td className="py-2 text-right tabular">{fmtNum(r.inputTokens + r.outputTokens)}</td>
                <td className="py-2 text-right tabular">{fmtUsd(r.cost)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="py-2">{t('Tổng')}</td>
              <td className="py-2 text-right tabular">{fmtNum(total.calls)}</td>
              <td className="py-2 text-right tabular">{fmtNum(total.tokens)}</td>
              <td className="py-2 text-right tabular">{fmtUsd(total.cost)}</td>
            </tr>
          </tbody>
        </table>
      )}
    </Card>
  );
}

// ---------- tài khoản
function Account() {
  const me = useApp((s) => s.me)!;
  const [f, setF] = useState({ current: '', next: '', next2: '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (f.next !== f.next2) return toast(t('Hai mật khẩu không khớp'), 'error');
    setBusy(true);
    try {
      await api.post('/auth/password', { current: f.current, next: f.next });
      setF({ current: '', next: '', next2: '' });
      toast(t('Đã đổi mật khẩu'));
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={`${me.fullName} (@${me.username})`}>
      <div className="max-w-sm space-y-3">
        <Field label={t('Mật khẩu hiện tại')}>
          <Input type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label={t('Mật khẩu mới')}>
          <Input type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={t('Nhập lại mật khẩu mới')}>
          <Input type="password" value={f.next2} onChange={(e) => setF({ ...f, next2: e.target.value })} autoComplete="new-password" />
        </Field>
        <Button onClick={save} loading={busy} disabled={!f.current || f.next.length < 8}>
          {t('Đổi mật khẩu')}
        </Button>
      </div>
    </Card>
  );
}
