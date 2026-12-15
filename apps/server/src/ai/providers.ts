// SPDX-License-Identifier: GPL-3.0-or-later
// Quản lý nhà cung cấp AI + key (mã hóa AES-256-GCM, không bao giờ trả key về trình duyệt).
import type { z } from 'zod';
import type { AiProviderDto, AiProviderInput } from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { AppError, badRequest, notFound } from '../core/errors.ts';
import { decryptSecret, encryptSecret, keyHint } from '../core/crypto.ts';
import { uuidv7 } from '../core/ids.ts';
import { assertPublicUrl } from '../core/net.ts';
import { requireAdmin } from '../app/access.ts';
import { baseUrlOf, chat, listModels, type ProviderConn } from './clients.ts';

function dto(r: Row): AiProviderDto {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    keyHint: r.key_hint,
    baseUrl: r.base_url,
    defaultModel: r.default_model,
    fastModel: r.fast_model,
    enabled: !!r.enabled,
    isDefault: !!r.is_default,
    priceIn: r.price_in,
    priceOut: r.price_out,
  };
}

/** Danh sách cho mọi người dùng (để chọn AI khi viết); không có key. */
export function listProviders(ctx: AppContext): AiProviderDto[] {
  return ctx.db.all<Row>('SELECT * FROM ai_providers ORDER BY is_default DESC, name COLLATE NOCASE').map(dto);
}

export async function saveProvider(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof AiProviderInput>): Promise<AiProviderDto> {
  requireAdmin(actor);
  if (i.kind !== 'openai_compatible' && !id && !i.apiKey) throw badRequest('Nhập API key');
  if (i.baseUrl) await assertPublicUrl(i.baseUrl, allowPrivate(ctx));
  const now = ctx.now();
  const pid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (i.isDefault) ctx.db.run('UPDATE ai_providers SET is_default = 0');
    if (!id) {
      ctx.db.run(
        `INSERT INTO ai_providers(id, kind, name, key_enc, key_hint, base_url, default_model, fast_model, enabled, is_default, price_in, price_out, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        pid,
        i.kind,
        i.name,
        i.apiKey ? encryptSecret(ctx.opts.masterKey, i.apiKey) : null,
        i.apiKey ? keyHint(i.apiKey) : null,
        i.baseUrl,
        i.defaultModel,
        i.fastModel,
        i.enabled,
        i.isDefault,
        i.priceIn,
        i.priceOut,
        now,
        now,
      );
    } else {
      const cur = ctx.db.get<Row>('SELECT id FROM ai_providers WHERE id = ?', id);
      if (!cur) throw notFound('Nhà cung cấp AI');
      ctx.db.run(
        `UPDATE ai_providers SET kind = ?, name = ?, base_url = ?, default_model = ?, fast_model = ?, enabled = ?, is_default = ?, price_in = ?, price_out = ?, updated_at = ? WHERE id = ?`,
        i.kind,
        i.name,
        i.baseUrl,
        i.defaultModel,
        i.fastModel,
        i.enabled,
        i.isDefault,
        i.priceIn,
        i.priceOut,
        now,
        id,
      );
      if (i.apiKey) ctx.db.run('UPDATE ai_providers SET key_enc = ?, key_hint = ? WHERE id = ?', encryptSecret(ctx.opts.masterKey, i.apiKey), keyHint(i.apiKey), id);
    }
    // Luôn có đúng một nhà cung cấp mặc định nếu còn nhà cung cấp đang bật
    if (!ctx.db.get('SELECT 1 FROM ai_providers WHERE is_default = 1 AND enabled = 1')) {
      ctx.db.run('UPDATE ai_providers SET is_default = 0');
      ctx.db.run('UPDATE ai_providers SET is_default = 1 WHERE id = (SELECT id FROM ai_providers WHERE enabled = 1 ORDER BY created_at LIMIT 1)');
    }
    ctx.audit(actor, id ? 'ai_provider.update' : 'ai_provider.create', 'ai_provider', pid, { kind: i.kind, name: i.name, keyChanged: !!i.apiKey });
  });
  return dto(ctx.db.get<Row>('SELECT * FROM ai_providers WHERE id = ?', pid)!);
}

export function deleteProvider(ctx: AppContext, actor: Actor, id: string): void {
  requireAdmin(actor);
  ctx.db.tx(() => {
    if (ctx.db.run('DELETE FROM ai_providers WHERE id = ?', id).changes === 0) throw notFound('Nhà cung cấp AI');
    if (!ctx.db.get('SELECT 1 FROM ai_providers WHERE is_default = 1'))
      ctx.db.run('UPDATE ai_providers SET is_default = 1 WHERE id = (SELECT id FROM ai_providers WHERE enabled = 1 ORDER BY created_at LIMIT 1)');
    ctx.audit(actor, 'ai_provider.delete', 'ai_provider', id);
  });
}

export function allowPrivate(ctx: AppContext): boolean {
  return ctx.opts.allowPrivateAi ?? !ctx.isServer;
}

export interface ResolvedProvider {
  row: Row;
  conn: ProviderConn;
}

/** Nhà cung cấp theo id, hoặc mặc định. Giải mã key ở đây, chỉ dùng trong server. */
export function resolveProvider(ctx: AppContext, id?: string | null): ResolvedProvider {
  const row = id
    ? ctx.db.get<Row>('SELECT * FROM ai_providers WHERE id = ? AND enabled = 1', id)
    : ctx.db.get<Row>('SELECT * FROM ai_providers WHERE enabled = 1 ORDER BY is_default DESC, created_at LIMIT 1');
  if (!row) throw new AppError(409, 'NO_AI_PROVIDER', 'Chưa cấu hình AI. Vào Cài đặt → AI để nhập key OpenAI hoặc Gemini');
  let apiKey: string | null = null;
  if (row.key_enc) {
    try {
      apiKey = decryptSecret(ctx.opts.masterKey, row.key_enc);
    } catch {
      throw new AppError(409, 'AI_KEY_UNREADABLE', 'Không giải mã được API key (khóa bí mật đã đổi). Hãy nhập lại key trong Cài đặt → AI');
    }
  }
  return { row, conn: { kind: row.kind, name: row.name, baseUrl: row.base_url, apiKey } };
}

/** Thử kết nối + lấy danh sách model. Cho phép thử key chưa lưu (form đang nhập). */
export async function testProvider(
  ctx: AppContext,
  actor: Actor,
  i: { id?: string; kind?: ProviderConn['kind']; apiKey?: string; baseUrl?: string | null; model?: string },
): Promise<{ models: string[]; reply?: string }> {
  requireAdmin(actor);
  let conn: ProviderConn;
  if (i.id) {
    const r = resolveProviderAny(ctx, i.id);
    conn = { ...r, apiKey: i.apiKey || r.apiKey, baseUrl: i.baseUrl === undefined ? r.baseUrl : i.baseUrl, kind: i.kind ?? r.kind };
  } else {
    if (!i.kind) throw badRequest('Chọn loại nhà cung cấp');
    conn = { kind: i.kind, name: i.kind, baseUrl: i.baseUrl ?? null, apiKey: i.apiKey ?? null };
  }
  await assertPublicUrl(baseUrlOf(conn), allowPrivate(ctx));
  const signal = AbortSignal.timeout(20_000);
  const models = await listModels(conn, signal);
  let reply: string | undefined;
  if (i.model) {
    const r = await chat(conn, { model: i.model, system: 'Trả lời thật ngắn.', user: 'Chào bạn, hãy trả lời: OK', signal: AbortSignal.timeout(30_000) });
    reply = r.text.trim().slice(0, 200);
  }
  return { models, reply };
}

function resolveProviderAny(ctx: AppContext, id: string): ProviderConn {
  const row = ctx.db.get<Row>('SELECT * FROM ai_providers WHERE id = ?', id);
  if (!row) throw notFound('Nhà cung cấp AI');
  let apiKey: string | null = null;
  if (row.key_enc) {
    try {
      apiKey = decryptSecret(ctx.opts.masterKey, row.key_enc);
    } catch {
      apiKey = null;
    }
  }
  return { kind: row.kind, name: row.name, baseUrl: row.base_url, apiKey };
}
