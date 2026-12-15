// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi API AI trực tiếp bằng fetch (không phụ thuộc SDK). Hỗ trợ streaming SSE.
import { AI_PROVIDER_KINDS, type AiProviderKind, type AiUsage } from '@ch/shared';
import { AppError } from '../core/errors.ts';

export interface ProviderConn {
  kind: AiProviderKind;
  name: string;
  baseUrl: string | null;
  apiKey: string | null;
}

export interface ChatRequest {
  model: string;
  system: string;
  user: string;
  /** Yêu cầu trả JSON */
  json?: boolean;
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
}

export interface ChatResult {
  text: string;
  usage: AiUsage;
}

export function baseUrlOf(c: ProviderConn): string {
  const def = AI_PROVIDER_KINDS.find((k) => k.id === c.kind)!.defaultBaseUrl;
  return (c.baseUrl?.trim() || def).replace(/\/+$/, '');
}

async function failure(c: ProviderConn, res: Response): Promise<AppError> {
  let detail = '';
  try {
    const txt = await res.text();
    try {
      const j = JSON.parse(txt);
      detail = j?.error?.message ?? j?.message ?? txt;
    } catch {
      detail = txt;
    }
  } catch {
    /* bỏ qua */
  }
  const hint =
    res.status === 401 || res.status === 403
      ? ' Kiểm tra lại API key.'
      : res.status === 429
        ? ' Hết hạn mức hoặc gọi quá nhanh, thử lại sau.'
        : res.status === 404
          ? ' Kiểm tra tên model hoặc địa chỉ API.'
          : '';
  return new AppError(502, 'AI_ERROR', `${c.name} báo lỗi (${res.status}): ${String(detail).slice(0, 400)}${hint}`);
}

async function doFetch(c: ProviderConn, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new AppError(502, 'AI_UNREACHABLE', `Không kết nối được ${c.name}: ${e?.cause?.code ?? e?.message ?? e}`);
  }
}

/** Đọc luồng SSE, gọi onData với chuỗi sau "data:". */
async function readSse(res: Response, onData: (data: string) => void): Promise<void> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, idx);
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, '');
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (data) onData(data);
    }
  }
  if (buf.trim().startsWith('data:')) onData(buf.trim().slice(5).trimStart());
}

async function chatOpenAI(c: ProviderConn, r: ChatRequest): Promise<ChatResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (c.apiKey) headers.Authorization = `Bearer ${c.apiKey}`;
  const body: Record<string, unknown> = {
    model: r.model,
    messages: [
      { role: 'system', content: r.system },
      { role: 'user', content: r.user },
    ],
    stream: true,
    stream_options: { include_usage: true },
  };
  if (r.json) body.response_format = { type: 'json_object' };
  const res = await doFetch(c, `${baseUrlOf(c)}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: r.signal });
  if (!res.ok) throw await failure(c, res);
  let text = '';
  const usage: AiUsage = { inputTokens: 0, outputTokens: 0 };
  await readSse(res, (data) => {
    if (data === '[DONE]') return;
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      return;
    }
    if (j.error) throw new AppError(502, 'AI_ERROR', `${c.name}: ${j.error.message ?? 'lỗi'}`);
    const d = j.choices?.[0]?.delta?.content;
    if (typeof d === 'string' && d) {
      text += d;
      r.onDelta?.(d);
    }
    if (j.usage) {
      usage.inputTokens = j.usage.prompt_tokens ?? usage.inputTokens;
      usage.outputTokens = j.usage.completion_tokens ?? usage.outputTokens;
    }
  });
  return { text, usage };
}

async function chatGemini(c: ProviderConn, r: ChatRequest): Promise<ChatResult> {
  const model = r.model.replace(/^models\//, '');
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: r.system }] },
    contents: [{ role: 'user', parts: [{ text: r.user }] }],
  };
  if (r.json) body.generationConfig = { responseMimeType: 'application/json' };
  const res = await doFetch(c, `${baseUrlOf(c)}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.apiKey ?? '' },
    body: JSON.stringify(body),
    signal: r.signal,
  });
  if (!res.ok) throw await failure(c, res);
  let text = '';
  const usage: AiUsage = { inputTokens: 0, outputTokens: 0 };
  await readSse(res, (data) => {
    let j: any;
    try {
      j = JSON.parse(data);
    } catch {
      return;
    }
    if (j.error) throw new AppError(502, 'AI_ERROR', `${c.name}: ${j.error.message ?? 'lỗi'}`);
    for (const p of j.candidates?.[0]?.content?.parts ?? []) {
      if (typeof p.text === 'string' && p.text && !p.thought) {
        text += p.text;
        r.onDelta?.(p.text);
      }
    }
    const reason = j.candidates?.[0]?.finishReason;
    if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT') throw new AppError(502, 'AI_BLOCKED', `${c.name} từ chối nội dung này (bộ lọc an toàn)`);
    if (j.usageMetadata) {
      usage.inputTokens = j.usageMetadata.promptTokenCount ?? usage.inputTokens;
      usage.outputTokens = (j.usageMetadata.candidatesTokenCount ?? 0) + (j.usageMetadata.thoughtsTokenCount ?? 0);
    }
  });
  return { text, usage };
}

export function chat(c: ProviderConn, r: ChatRequest): Promise<ChatResult> {
  return c.kind === 'gemini' ? chatGemini(c, r) : chatOpenAI(c, r);
}

const NON_CHAT = /(embed|whisper|tts|dall-e|moderation|image|audio|realtime|transcribe|search|computer-use|sora|davinci|babbage|aqa)/i;

/** Danh sách model lấy trực tiếp từ nhà cung cấp (không cố định trong mã nguồn). */
export async function listModels(c: ProviderConn, signal?: AbortSignal): Promise<string[]> {
  if (c.kind === 'gemini') {
    const res = await doFetch(c, `${baseUrlOf(c)}/models?pageSize=1000`, { headers: { 'x-goog-api-key': c.apiKey ?? '' }, signal });
    if (!res.ok) throw await failure(c, res);
    const j = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
    return (j.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent') && !NON_CHAT.test(m.name))
      .map((m) => m.name.replace(/^models\//, ''))
      .sort();
  }
  const headers: Record<string, string> = {};
  if (c.apiKey) headers.Authorization = `Bearer ${c.apiKey}`;
  const res = await doFetch(c, `${baseUrlOf(c)}/models`, { headers, signal });
  if (!res.ok) throw await failure(c, res);
  const j = (await res.json()) as { data?: { id: string }[] };
  return (j.data ?? [])
    .map((m) => m.id)
    .filter((id) => c.kind !== 'openai' || !NON_CHAT.test(id))
    .sort();
}

/** Lấy đối tượng JSON đầu tiên trong văn bản AI trả về (có thể bọc trong ```json). */
export function extractJson<T = any>(text: string): T | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const src = fenced ? fenced[1]! : text;
  const start = src.search(/[[{]/);
  if (start < 0) return null;
  const open = src[start]!;
  const close = open === '{' ? '}' : ']';
  const end = src.lastIndexOf(close);
  if (end <= start) return null;
  try {
    return JSON.parse(src.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
