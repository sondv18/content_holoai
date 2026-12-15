// SPDX-License-Identifier: GPL-3.0-or-later
// Ô "AI viết bài": chọn nhà cung cấp + model dùng cho mọi nút AI. Lưu trên máy này.
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import type { AiProviderDto } from '@ch/shared';
import { api } from '../lib/api.ts';
import { resolveAi, setAiChoice } from '../lib/ai.ts';
import { t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { cx } from './ui.tsx';

export const useProviders = () => useQuery({ queryKey: ['providers'], queryFn: () => api.get<AiProviderDto[]>('/ai/providers'), staleTime: 60_000 });

/** Tên ngắn của AI đang dùng, vd. "OpenAI · gpt-5". */
export function useCurrentAi(): { label: string; auto: boolean } | null {
  const q = useProviders();
  const choice = useApp((s) => s.aiChoice);
  const r = resolveAi(q.data, choice);
  if (!r.provider) return null;
  return { label: `${r.provider.name} · ${r.model ?? r.provider.defaultModel}`, auto: !r.model };
}

export function AiPicker({ className, compact }: { className?: string; compact?: boolean }) {
  const q = useProviders();
  const choice = useApp((s) => s.aiChoice);
  const r = resolveAi(q.data, choice);
  // Lựa chọn cũ không còn hợp lệ (AI bị tắt, model bị bỏ): về tự động
  useEffect(() => {
    if (q.data && choice && r.choice !== choice) setAiChoice('');
  }, [q.data, choice, r.choice]);

  if (!q.data) return null;
  // Hiện mọi AI đang bật; AI chưa có key xếp cuối, không chọn được
  const shown = q.data.filter((p) => p.enabled).sort((a, b) => Number(b.usable) - Number(a.usable));
  if (shown.length === 0) return <span className={cx('text-xs text-amber-700', className)}>{t('Chưa cấu hình AI')}</span>;
  const on = shown.filter((p) => p.usable);
  const def = on.find((p) => p.isDefault) ?? on[0];
  const tag = (p: AiProviderDto, m: string) => (m === p.defaultModel ? ` (${t('chính')})` : m === p.fastModel ? ` (${t('nhanh')})` : '');

  return (
    <label
      className={cx('inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 pl-2 text-sm text-violet-900', className)}
      title={t('AI dùng cho mọi nút AI (gợi ý, dàn ý, viết, sửa, kiểm tra). Lưu trên máy này.')}
    >
      <Sparkles size={15} className="shrink-0 text-violet-600" />
      {!compact && <span className="shrink-0 font-medium">{t('AI viết bài')}:</span>}
      <select
        value={r.choice}
        onChange={(e) => setAiChoice(e.target.value)}
        className="h-8 min-w-0 max-w-72 cursor-pointer truncate rounded-r-lg bg-transparent pr-1 text-sm font-semibold outline-none"
      >
        <option value="">{def ? `${t('Tự động')}: ${def.name} · ${def.defaultModel}` : t('Chưa có AI nào có key')}</option>
        {shown.map((p) => (
          <optgroup key={p.id} label={p.usable ? p.name : `${p.name} — ${t('chưa có key')}`}>
            {p.models.map((m) => (
              <option key={m} value={`${p.id}|${m}`} disabled={!p.usable}>
                {p.name} · {m}
                {tag(p, m)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
