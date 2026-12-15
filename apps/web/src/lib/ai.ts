// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi AI qua server và nhận chữ dần (SSE trên fetch POST).
import type { AiTask, AiUsage } from '@ch/shared';
import type { AiProviderDto } from '@ch/shared';
import { ApiError, apiHeaders, toError } from './api.ts';
import { useApp } from './store.ts';

/** Lưu lựa chọn AI trên máy này ('' = tự động). */
export function setAiChoice(v: string): void {
  try {
    localStorage.setItem('ch.ai', v);
  } catch {
    /* bỏ qua */
  }
  useApp.getState().setAiChoiceState(v);
}

export interface ResolvedAi {
  /** Lựa chọn còn hợp lệ ('' nếu tự động hoặc lựa chọn cũ không còn) */
  choice: string;
  provider: AiProviderDto | null;
  /** Model cụ thể; null = tự động (model chính, bước phụ dùng model nhanh) */
  model: string | null;
}

/** Tìm AI sẽ dùng theo lựa chọn đã lưu. Lựa chọn cũ không còn (AI tắt, model bị bỏ) thì về tự động. */
export function resolveAi(providers: AiProviderDto[] | undefined, choice: string): ResolvedAi {
  const on = (providers ?? []).filter((p) => p.enabled && p.usable);
  const [pid, model] = choice.split('|');
  const p = on.find((x) => x.id === pid);
  if (p && model && p.models.includes(model)) return { choice, provider: p, model };
  return { choice: '', provider: on.find((x) => x.isDefault) ?? on[0] ?? null, model: null };
}

export interface AiRunParams {
  task: AiTask;
  articleId?: string;
  scope?: 'company' | 'project';
  scopeId?: string;
  providerId?: string;
  model?: string;
  selection?: string;
  instruction?: string;
  count?: number;
  contentType?: string;
}

export interface AiDone {
  text: string;
  json?: any;
  usage: AiUsage;
  model: string;
}

export async function runAi(p: AiRunParams, onDelta: (full: string, delta: string) => void, signal?: AbortSignal, onStart?: (info: { provider: string; model: string }) => void): Promise<AiDone> {
  // Không chỉ định AI thì dùng AI người dùng đã chọn ở ô "AI viết bài"
  if (!p.providerId && !p.model) {
    const [pid, model] = useApp.getState().aiChoice.split('|');
    if (pid && model) p = { ...p, providerId: pid, model };
  }
  let res: Response;
  try {
    res = await fetch('/api/v1/ai/run', { method: 'POST', headers: apiHeaders(), body: JSON.stringify(p), credentials: 'same-origin', signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK', 'Không kết nối được máy chủ');
  }
  if (!res.ok) throw await toError(res);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let full = '';
  let done: AiDone | null = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i).trim();
      buf = buf.slice(i + 2);
      if (!block.startsWith('data:')) continue;
      const ev = JSON.parse(block.slice(5));
      if (ev.type === 'start') onStart?.(ev);
      else if (ev.type === 'delta') {
        full += ev.text;
        onDelta(full, ev.text);
      } else if (ev.type === 'done') done = ev;
      else if (ev.type === 'error') throw new ApiError(502, ev.code ?? 'AI_ERROR', ev.message);
    }
  }
  if (!done) throw new ApiError(502, 'AI_ERROR', 'AI dừng giữa chừng');
  return done;
}
