// SPDX-License-Identifier: GPL-3.0-or-later
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';

export interface TestApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function makeApp(): Promise<TestApp> {
  const db = new Db(':memory:');
  db.migrate();
  const ctx = new AppContext(db, { dataDir: '.', version: 'test', masterKey: randomBytes(32), allowPrivateAi: true });
  const app = await buildApp(ctx);
  return { app, ctx };
}

/** Phiên đăng nhập: giữ cookie + CSRF, gọi API gọn. */
export class Client {
  cookie = '';
  csrf = '';
  constructor(private app: FastifyInstance) {}

  async login(username: string, password: string) {
    const r = await this.app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { host: '127.0.0.1' }, payload: { username, password } });
    if (r.statusCode !== 200) throw new Error(`login ${r.statusCode} ${r.body}`);
    this.cookie = String(r.headers['set-cookie']).split(';')[0]!;
    this.csrf = r.json().csrfToken;
    return r.json();
  }

  async req(method: string, url: string, payload?: unknown) {
    const r = await this.app.inject({
      method: method as any,
      url: '/api/v1' + url,
      headers: { host: '127.0.0.1', cookie: this.cookie, 'x-csrf-token': this.csrf },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
    return r;
  }
  async ok<T = any>(method: string, url: string, payload?: unknown): Promise<T> {
    const r = await this.req(method, url, payload);
    if (r.statusCode >= 300) throw new Error(`${method} ${url} → ${r.statusCode} ${r.body}`);
    return r.json() as T;
  }
}

export async function setupOwner(app: FastifyInstance): Promise<Client> {
  const r = await app.inject({
    method: 'POST',
    url: '/api/v1/setup',
    headers: { host: '127.0.0.1' },
    payload: { fullName: 'Chủ', username: 'owner', password: 'owner12345' },
  });
  if (r.statusCode !== 200) throw new Error(r.body);
  const c = new Client(app);
  await c.login('owner', 'owner12345');
  return c;
}

/** Máy chủ AI giả lập theo chuẩn OpenAI (chat/completions streaming + models). */
export async function fakeOpenAI(reply: (body: any) => string): Promise<{ url: string; close: () => Promise<void>; calls: any[] }> {
  const calls: any[] = [];
  const srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      if (req.url?.endsWith('/models')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'fake-large' }, { id: 'fake-mini' }] }));
        return;
      }
      if (req.headers.authorization !== 'Bearer sk-test-123456') {
        res.writeHead(401, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Incorrect API key' } }));
        return;
      }
      const body = JSON.parse(b);
      calls.push(body);
      const text = reply(body);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      for (const ch of text.match(/[\s\S]{1,7}/g) ?? []) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: ch } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 120, completion_tokens: 30 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, calls, close: () => new Promise((r) => srv.close(() => r())) };
}

/** Đọc các sự kiện SSE từ body trả về. */
export function sseEvents(body: string): any[] {
  return body
    .split(/\n\n/)
    .map((b) => b.trim())
    .filter((b) => b.startsWith('data:'))
    .map((b) => JSON.parse(b.slice(5)));
}
