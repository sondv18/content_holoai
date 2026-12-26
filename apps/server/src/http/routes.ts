// SPDX-License-Identifier: GPL-3.0-or-later
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import {
  AiProviderInput,
  ArticleContentInput,
  AiJobCreateInput,
  ArticleBulkActionInput,
  ArticleBulkCreateInput,
  ArticleCreateInput,
  ArticlePatchInput,
  ChangePasswordInput,
  CompanyInput,
  docToHtml,
  docToMarkdown,
  docToPlain,
  EMPTY_DOC,
  LoginInput,
  MemberInput,
  ProjectInput,
  RuleInput,
  SampleInput,
  SetupInput,
  TermInput,
  TransitionInput,
  UserInput,
  type DocNode,
} from '@ch/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import * as auth from '../app/auth.ts';
import { resetTopPassword, topAccounts } from '../app/recovery.ts';
import * as org from '../app/org.ts';
import * as brand from '../app/brand.ts';
import * as articles from '../app/articles.ts';
import * as reports from '../app/reports.ts';
import { checkForUpdate } from '../app/updateCheck.ts';
import { EXIT_INSTALL_UPDATE, prepareInstall, startUpdate, updateState } from '../app/selfUpdate.ts';
import * as providers from '../ai/providers.ts';
import { previewPrompt, runAi, usageReport } from '../ai/run.ts';
import * as auto from '../ai/auto.ts';
import { docToDocx } from '../export/docx.ts';
import { SESSION_COOKIE } from './app.ts';
import { backupOptions, createBackup } from '../core/backup.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });
const ScopeParams = z.object({ scope: z.enum(['company', 'project']), id: z.string().min(1).max(64) });
const bool = z.enum(['0', '1', 'true', 'false']).optional().transform((v) => v === '1' || v === 'true');

function fileName(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'bai-viet';
  const ascii = base.replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return `attachment; filename="${ascii}.${ext}"; filename*=UTF-8''${encodeURIComponent(base)}.${ext}`;
}

export async function registerRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  /** Đóng máy chủ sau khi trả lời xong; launcher đọc mã thoát để biết việc tiếp theo. */
  const exitSoon = (code: number) => {
    if (ctx.opts.exit) return ctx.opts.exit(code);
    setTimeout(() => {
      app.close().finally(() => {
        ctx.db.close();
        process.exit(code);
      });
    }, 100);
  };
  /** Máy khác trong mạng LAN không được đóng phần mềm và mở bộ cài trên máy này. */
  const onThisPc = (req: FastifyRequest) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip);
  const ownerHere = (req: FastifyRequest) => {
    if (actorOf(req).role !== 'owner') throw forbidden();
    if (!onThisPc(req)) throw forbidden('Chỉ cập nhật được trên chính máy cài phần mềm');
  };
  const P = '/api/v1';

  // ---------- hệ thống / xác thực
  app.get(`${P}/health`, async () => ({ ok: true, version: ctx.opts.version }));

  // ---------- launcher bản Windows (xác thực bằng token trong file cục bộ, xem app.ts)
  app.post(`${P}/launcher/backup`, async () => {
    if (!auth.isSetupDone(ctx)) return { ok: false };
    return { ok: true, file: path.basename(createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thu-cong')) };
  });
  // Đặt lại mật khẩu khi chủ quên (biểu tượng cạnh đồng hồ). Danh sách dạng văn bản: mỗi dòng tên đăng nhập<TAB>họ tên.
  app.get(`${P}/launcher/accounts`, async (_req, reply) => {
    const list = auth.isSetupDone(ctx) ? topAccounts(ctx) : [];
    return reply.type('text/plain; charset=utf-8').send(list.map((a) => `${a.username}\t${a.fullName.replace(/\s+/g, ' ')}\n`).join(''));
  });
  app.post(`${P}/launcher/reset-password`, async (req) => {
    const b = (req.body ?? {}) as { username?: unknown; password?: unknown };
    resetTopPassword(ctx, String(b.username ?? ''), String(b.password ?? ''), 'launcher');
    return { ok: true };
  });
  app.post(`${P}/launcher/shutdown`, async (_req, reply) => {
    if (auth.isSetupDone(ctx)) {
      try {
        createBackup(ctx.db, backupOptions(ctx.opts.dataDir), 'thoat');
      } catch (e) {
        app.log.error(e);
      }
    }
    reply.send({ ok: true });
    exitSoon(0);
    return reply;
  });
  // Mở trang hiện tại trong trình duyệt mặc định (Chrome, Edge…) của máy đang chạy máy chủ.
  // Chỉ bản chạy trên máy, và chỉ khi yêu cầu đến từ chính máy đó (không cho máy khác trong LAN mở trình duyệt ở đây).
  // Có bản phát hành mới hơn không (chỉ báo, không tự tải).
  // Cập nhật ngay (bản cài Windows): tải, sao lưu, rồi thoát để launcher mở bộ cài
  app.post(`${P}/system/update/start`, async (req) => {
    ownerHere(req);
    return startUpdate(ctx);
  });
  app.get(`${P}/system/update/status`, async (req) => {
    ownerHere(req);
    return updateState(ctx);
  });
  app.post(`${P}/system/update/install`, async (req, reply) => {
    ownerHere(req);
    const r = await prepareInstall(ctx, actorOf(req));
    reply.send({ ok: true, ...r });
    exitSoon(EXIT_INSTALL_UPDATE);
    return reply;
  });
  app.get(`${P}/system/update-check`, async (req) => {
    actorOf(req);
    const u = await checkForUpdate(ctx);
    return onThisPc(req) ? u : { ...u, canInstall: false };
  });
  app.post(`${P}/system/open-browser`, async (req) => {
    if (ctx.isServer) throw forbidden('Chức năng này chỉ dùng khi chạy trên một máy');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) throw forbidden('Chỉ mở được trình duyệt trên chính máy chạy HOLO Content');
    const b = z.object({ path: z.string().max(500).regex(/^\/[\w\-/?=&.%]*$/) }).parse(req.body);
    // Host đã được kiểm tra ở app.ts (chỉ localhost khi chạy trên máy)
    const url = `http://${req.headers.host ?? '127.0.0.1'}${b.path}`;
    if (process.env.CH_NO_OPEN !== '1') {
      // Không đi qua cmd: dấu & trong địa chỉ sẽ bị cmd hiểu thành tách lệnh
      if (process.platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
      else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
    return { ok: true, url };
  });
  app.get(`${P}/setup/status`, async () => ({
    setup: auth.isSetupDone(ctx),
    mode: ctx.isServer ? 'server' : 'desktop',
    needsToken: !!ctx.opts.server?.setupToken,
    version: ctx.opts.version,
  }));
  app.post(`${P}/setup`, async (req) => {
    auth.setup(ctx, SetupInput.parse(req.body));
    return { ok: true };
  });
  app.post(`${P}/auth/login`, async (req, reply) => {
    const r = auth.login(ctx, LoginInput.parse(req.body), req.ip, String(req.headers['user-agent'] ?? ''));
    reply.setCookie(SESSION_COOKIE, r.token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: !!ctx.opts.server?.secureCookie,
      maxAge: 30 * 24 * 3600,
    });
    return r.me;
  });
  app.post(`${P}/auth/logout`, async (req, reply) => {
    auth.logout(ctx, actorOf(req));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
  app.get(`${P}/auth/me`, async (req) => {
    const a = actorOf(req);
    return { id: a.userId, username: a.username, fullName: a.fullName, role: a.role, csrfToken: req.csrf };
  });
  app.post(`${P}/auth/password`, async (req) => {
    auth.changePassword(ctx, actorOf(req), ChangePasswordInput.parse(req.body));
    return { ok: true };
  });
  app.get(`${P}/reports`, async (req) => {
    const q = z
      .object({
        by: z.enum(['user', 'project']),
        from: z.coerce.number().int().min(0),
        to: z.coerce.number().int().min(0),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        edges: z
          .string()
          .max(1000)
          .default('')
          .transform((s) => s.split(',').filter(Boolean).map(Number).filter(Number.isFinite)),
      })
      .parse(req.query);
    return reports.report(ctx, actorOf(req), q);
  });
  app.get(`${P}/dashboard`, async (req) => articles.dashboard(ctx, actorOf(req), z.object({ since: z.coerce.number().default(0) }).parse(req.query).since));

  // ---------- người dùng
  app.get(`${P}/users`, async (req) => org.listUsers(ctx, actorOf(req)));
  app.post(`${P}/users`, async (req) => org.saveUser(ctx, actorOf(req), null, UserInput.parse(req.body)));
  app.put(`${P}/users/:id`, async (req) => org.saveUser(ctx, actorOf(req), Id.parse(req.params).id, UserInput.parse(req.body)));

  // ---------- công ty
  app.get(`${P}/companies`, async (req) => {
    const q = z.object({ q: z.string().optional(), archived: bool }).parse(req.query);
    return org.listCompanies(ctx, actorOf(req), q.q, q.archived);
  });
  app.post(`${P}/companies`, async (req) => org.createCompany(ctx, actorOf(req), CompanyInput.parse(req.body)));
  app.get(`${P}/companies/:id`, async (req) => org.getCompany(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/companies/:id`, async (req) =>
    org.updateCompany(ctx, actorOf(req), Id.parse(req.params).id, CompanyInput.extend({ archived: z.boolean().optional() }).parse(req.body)),
  );
  app.delete(`${P}/companies/:id`, async (req) => {
    org.deleteCompany(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });

  // ---------- dự án
  app.get(`${P}/projects`, async (req) => {
    const q = z.object({ companyId: z.string().optional(), q: z.string().optional(), archived: bool }).parse(req.query);
    return org.listProjects(ctx, actorOf(req), q);
  });
  app.post(`${P}/projects`, async (req) => org.createProject(ctx, actorOf(req), ProjectInput.parse(req.body)));
  app.get(`${P}/projects/:id`, async (req) => org.getProject(ctx, actorOf(req), Id.parse(req.params).id));
  app.put(`${P}/projects/:id`, async (req) =>
    org.updateProject(ctx, actorOf(req), Id.parse(req.params).id, ProjectInput.omit({ companyId: true }).extend({ archived: z.boolean().optional() }).parse(req.body)),
  );
  app.delete(`${P}/projects/:id`, async (req) => {
    org.deleteProject(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });

  // ---------- thành viên
  app.get(`${P}/members/:scope/:id`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return org.listMembers(ctx, actorOf(req), p.scope, p.id);
  });
  app.put(`${P}/members/:scope/:id`, async (req) => {
    const p = ScopeParams.parse(req.params);
    org.setMember(ctx, actorOf(req), p.scope, p.id, MemberInput.parse(req.body));
    return { ok: true };
  });
  app.delete(`${P}/members/:scope/:id/:userId`, async (req) => {
    const p = ScopeParams.extend({ userId: z.string() }).parse(req.params);
    org.removeMember(ctx, actorOf(req), p.scope, p.id, p.userId);
    return { ok: true };
  });

  // ---------- Brand Kit
  app.get(`${P}/brand/:scope/:id`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return brand.getBundle(ctx, actorOf(req), p.scope, p.id);
  });
  app.put(`${P}/brand/:scope/:id`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return brand.saveKit(ctx, actorOf(req), p.scope, p.id, req.body);
  });
  app.post(`${P}/brand/:scope/:id/rules`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return brand.addRule(ctx, actorOf(req), p.scope, p.id, RuleInput.parse(req.body));
  });
  app.post(`${P}/brand/:scope/:id/terms`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return brand.addTerm(ctx, actorOf(req), p.scope, p.id, TermInput.parse(req.body));
  });
  app.post(`${P}/brand/:scope/:id/samples`, async (req) => {
    const p = ScopeParams.parse(req.params);
    return brand.addSample(ctx, actorOf(req), p.scope, p.id, SampleInput.parse(req.body));
  });
  app.put(`${P}/brand-rules/:id`, async (req) => {
    brand.updateRule(ctx, actorOf(req), Id.parse(req.params).id, RuleInput.parse(req.body));
    return { ok: true };
  });
  app.put(`${P}/brand-terms/:id`, async (req) => {
    brand.updateTerm(ctx, actorOf(req), Id.parse(req.params).id, TermInput.parse(req.body));
    return { ok: true };
  });
  app.put(`${P}/brand-samples/:id`, async (req) => {
    brand.updateSample(ctx, actorOf(req), Id.parse(req.params).id, SampleInput.parse(req.body));
    return { ok: true };
  });
  for (const [kind, seg] of [
    ['rule', 'brand-rules'],
    ['term', 'brand-terms'],
    ['sample', 'brand-samples'],
  ] as const) {
    app.delete(`${P}/${seg}/:id`, async (req) => {
      brand.deleteBrandItem(ctx, actorOf(req), kind, Id.parse(req.params).id);
      return { ok: true };
    });
  }

  // ---------- bài viết
  app.get(`${P}/articles`, async (req) => {
    const q = z
      .object({ projectId: z.string().optional(), status: z.string().optional(), mine: bool, q: z.string().optional(), limit: z.coerce.number().optional() })
      .parse(req.query);
    return articles.listArticles(ctx, actorOf(req), q);
  });
  app.post(`${P}/articles`, async (req) => articles.createArticle(ctx, actorOf(req), ArticleCreateInput.parse(req.body)));
  app.post(`${P}/articles/bulk-action`, async (req) => articles.bulkAction(ctx, actorOf(req), ArticleBulkActionInput.parse(req.body)));
  app.post(`${P}/articles/bulk`, async (req) => articles.createArticles(ctx, actorOf(req), ArticleBulkCreateInput.parse(req.body)));
  app.get(`${P}/articles/:id`, async (req) => articles.getArticle(ctx, actorOf(req), Id.parse(req.params).id));
  app.patch(`${P}/articles/:id`, async (req) => articles.patchArticle(ctx, actorOf(req), Id.parse(req.params).id, ArticlePatchInput.parse(req.body)));
  app.put(`${P}/articles/:id/content`, async (req) => articles.saveContent(ctx, actorOf(req), Id.parse(req.params).id, ArticleContentInput.parse(req.body)));
  app.post(`${P}/articles/:id/transition`, async (req) => articles.transition(ctx, actorOf(req), Id.parse(req.params).id, TransitionInput.parse(req.body)));
  app.delete(`${P}/articles/:id`, async (req) => {
    articles.deleteArticle(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.get(`${P}/articles/:id/check`, async (req) => articles.checkArticle(ctx, actorOf(req), Id.parse(req.params).id));
  app.get(`${P}/articles/:id/versions`, async (req) => articles.listVersions(ctx, actorOf(req), Id.parse(req.params).id));
  app.get(`${P}/articles/:id/versions/:vid`, async (req) => {
    const p = Id.extend({ vid: z.string() }).parse(req.params);
    return articles.getVersion(ctx, actorOf(req), p.id, p.vid);
  });
  app.post(`${P}/articles/:id/versions/:vid/restore`, async (req) => {
    const p = Id.extend({ vid: z.string() }).parse(req.params);
    return articles.restoreVersion(ctx, actorOf(req), p.id, p.vid);
  });
  app.get(`${P}/articles/:id/export`, async (req, reply: FastifyReply) => {
    const a = articles.getArticle(ctx, actorOf(req), Id.parse(req.params).id);
    const q = z.object({ format: z.enum(['docx', 'md', 'html', 'txt']), meta: bool }).parse(req.query);
    const doc: DocNode = a.doc ?? EMPTY_DOC;
    if (q.format === 'docx') {
      const buf = await docToDocx(
        doc,
        { title: a.title, primaryKeyword: a.primaryKeyword, metaTitle: a.metaTitle, metaDescription: a.metaDescription, company: a.companyName, project: a.projectName },
        q.meta,
      );
      return reply
        .type('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
        .header('Content-Disposition', fileName(a.title, 'docx'))
        .send(buf);
    }
    if (q.format === 'md') return reply.type('text/markdown; charset=utf-8').header('Content-Disposition', fileName(a.title, 'md')).send(docToMarkdown(doc));
    if (q.format === 'txt') return reply.type('text/plain; charset=utf-8').header('Content-Disposition', fileName(a.title, 'txt')).send(docToPlain(doc));
    const html = `<!doctype html>\n<html lang="vi"><head><meta charset="utf-8"><title>${a.title.replace(/</g, '&lt;')}</title>${
      a.metaDescription ? `<meta name="description" content="${a.metaDescription.replace(/"/g, '&quot;')}">` : ''
    }</head><body>\n${docToHtml(doc)}\n</body></html>\n`;
    return reply.type('text/html; charset=utf-8').header('Content-Disposition', fileName(a.title, 'html')).send(html);
  });

  // ---------- AI
  app.get(`${P}/ai/providers`, async (req) => {
    actorOf(req);
    return providers.listProviders(ctx);
  });
  app.post(`${P}/ai/providers`, async (req) => providers.saveProvider(ctx, actorOf(req), null, AiProviderInput.parse(req.body)));
  app.put(`${P}/ai/providers/:id`, async (req) => providers.saveProvider(ctx, actorOf(req), Id.parse(req.params).id, AiProviderInput.parse(req.body)));
  app.delete(`${P}/ai/providers/:id`, async (req) => {
    providers.deleteProvider(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/ai/providers/test`, async (req) => {
    const b = z
      .object({
        id: z.string().optional(),
        kind: z.enum(['openai', 'gemini', 'openai_compatible']).optional(),
        apiKey: z.string().max(500).optional(),
        baseUrl: z.string().max(300).nullish(),
        model: z.string().max(200).optional(),
      })
      .parse(req.body);
    return providers.testProvider(ctx, actorOf(req), { ...b, baseUrl: b.baseUrl === undefined ? undefined : b.baseUrl || null });
  });
  app.post(`${P}/ai/run`, async (req, reply) => runAi(ctx, actorOf(req), req, reply));
  app.post(`${P}/ai/preview`, async (req) => previewPrompt(ctx, actorOf(req), req.body));

  // ---------- AI tự động (chạy nền)
  app.post(`${P}/ai/jobs`, async (req) => auto.createJobs(ctx, actorOf(req), AiJobCreateInput.parse(req.body)));
  app.get(`${P}/ai/jobs`, async (req) => {
    const q = z.object({ projectId: z.string().max(64).optional(), articleId: z.string().max(64).optional() }).parse(req.query);
    return auto.listJobs(ctx, actorOf(req), q);
  });
  app.post(`${P}/ai/jobs/:id/cancel`, async (req) => {
    auto.cancelJob(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/ai/jobs/:id/retry`, async (req) => {
    auto.retryJob(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/ai/batches/:id/cancel`, async (req) => {
    auto.cancelBatch(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.post(`${P}/ai/batches/:id/resume`, async (req) => {
    auto.resumeBatch(ctx, actorOf(req), Id.parse(req.params).id);
    return { ok: true };
  });
  app.get(`${P}/ai/auto-settings`, async (req) => {
    actorOf(req);
    return auto.getAutoSettings(ctx);
  });
  app.put(`${P}/ai/auto-settings`, async (req) => auto.saveAutoSettings(ctx, actorOf(req), req.body));
  app.get(`${P}/ai/usage`, async (req) => {
    const q = z.object({ by: z.enum(['user', 'project', 'model']).default('project'), from: z.coerce.number(), to: z.coerce.number() }).parse(req.query);
    return usageReport(ctx, actorOf(req), q.by, q.from, q.to);
  });
}
