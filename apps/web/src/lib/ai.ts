// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi AI qua server và nhận chữ dần (SSE trên fetch POST).
import type { AiTask, AiUsage } from '@ch/shared';
import { ApiError, apiHeaders, toError } from './api.ts';

export interface AiRunParams {
  task: AiTask;
  articleId?: string;
  scope?: 'company' | 'project';
  scopeId?: string;
  providerId?: string;
  model?: string;
  selection?: string;
  instruction?: string;
}

export interface AiDone {
  text: string;
  json?: any;
  usage: AiUsage;
  model: string;
}

export async function runAi(p: AiRunParams, onDelta: (full: string, delta: string) => void, signal?: AbortSignal, onStart?: (info: { provider: string; model: string }) => void): Promise<AiDone> {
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
