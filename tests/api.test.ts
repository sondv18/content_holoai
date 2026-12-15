// SPDX-License-Identifier: GPL-3.0-or-later
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, fakeOpenAI, makeApp, setupOwner, sseEvents, type TestApp } from './helpers.ts';

const DOC = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Cách chọn máy lọc nước' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Máy lọc nước là sản phẩm tốt nhất cho gia đình. Dùng Iphone để đặt hàng.' }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ý một', marks: [{ type: 'bold' }] }] }] }] },
  ],
};

describe('API', () => {
  let t: TestApp;
  let owner: Client;
  let companyId = '';
  let projectId = '';
  let articleId = '';

  beforeAll(async () => {
    t = await makeApp();
    owner = await setupOwner(t.app);
  });
  afterAll(async () => {
    await t.app.close();
  });

  it('khởi tạo một lần, chặn khởi tạo lại, chặn sai CSRF, sai Host', async () => {
    const again = await t.app.inject({ method: 'POST', url: '/api/v1/setup', headers: { host: '127.0.0.1' }, payload: { fullName: 'X', username: 'xxx', password: 'xxxxxxxx1' } });
    expect(again.statusCode).toBe(409);
    const me = await owner.ok('GET', '/auth/me');
    expect(me.role).toBe('owner');
    const noCsrf = await t.app.inject({ method: 'POST', url: '/api/v1/companies', headers: { host: '127.0.0.1', cookie: owner.cookie }, payload: { name: 'A' } });
    expect(noCsrf.statusCode).toBe(403);
    const badHost = await t.app.inject({ method: 'GET', url: '/api/v1/health', headers: { host: 'evil.com' } });
    expect(badHost.statusCode).toBe(421);
  });

  it('công ty, dự án, Brand Kit kế thừa', async () => {
    companyId = (await owner.ok('POST', '/companies', { name: 'Nước Sạch An Phú', industry: 'Thiết bị gia dụng' })).id;
    projectId = (await owner.ok('POST', '/projects', { companyId, name: 'Blog SEO 2027' })).id;
    await owner.ok('PUT', `/brand/company/${companyId}`, { voice: 'Ấm áp, tin cậy', pronoun: 'An Phú – bạn', formality: 4 });
    await owner.ok('PUT', `/brand/project/${projectId}`, { pronoun: 'chúng mình – bạn' });
    await owner.ok('POST', `/brand/company/${companyId}/rules`, { kind: 'banned_word', content: 'tốt nhất, số 1', severity: 'error' });
    await owner.ok('POST', `/brand/project/${projectId}/terms`, { term: 'iPhone', wrong: 'Iphone, iphone' });
    const b = await owner.ok('GET', `/brand/project/${projectId}`);
    expect(b.kit.pronoun).toBe('chúng mình – bạn');
    expect(b.parentKit.voice).toBe('Ấm áp, tin cậy');
    expect(b.rules).toHaveLength(1);
    expect(b.rules[0].scope).toBe('company');
    expect(b.glossary[0].term).toBe('iPhone');
  });

  it('bài viết: tạo, lưu nội dung, phiên bản, kiểm tra quy tắc, chặn gửi duyệt khi còn lỗi', async () => {
    const a = await owner.ok('POST', '/articles', { projectId, title: 'Cách chọn máy lọc nước', primaryKeyword: 'máy lọc nước' });
    articleId = a.id;
    expect(a.status).toBe('idea');
    expect(a.brief.targetWords).toBeGreaterThan(0);
    await owner.ok('PATCH', `/articles/${articleId}`, { brief: { goal: 'Giúp chọn máy' }, outline: '## Mở đầu\n## Tiêu chí' });
    const s = await owner.ok('PUT', `/articles/${articleId}/content`, { doc: DOC, baseRevision: 0, versionLabel: 'Bản đầu' });
    expect(s.revision).toBe(1);
    expect(s.wordCount).toBeGreaterThan(10);
    const conflict = await owner.req('PUT', `/articles/${articleId}/content`, { doc: DOC, baseRevision: 0 });
    expect(conflict.statusCode).toBe(409);
    const got = await owner.ok('GET', `/articles/${articleId}`);
    expect(got.status).toBe('drafting');
    expect(got.brief.goal).toBe('Giúp chọn máy');
    const issues = await owner.ok('GET', `/articles/${articleId}/check`);
    expect(issues.find((i: any) => i.code === 'banned_word')?.severity).toBe('error');
    expect(issues.some((i: any) => i.code === 'glossary')).toBe(true);
    const blocked = await owner.req('POST', `/articles/${articleId}/transition`, { to: 'in_review' });
    expect(blocked.statusCode).toBe(409);
    const forced = await owner.ok('POST', `/articles/${articleId}/transition`, { to: 'in_review', note: 'Khách đồng ý dùng' });
    expect(forced.status).toBe('in_review');
    const versions = await owner.ok('GET', `/articles/${articleId}/versions`);
    expect(versions[0].label).toBe('Bản đầu');
  });

  it('xuất file docx / md / html', async () => {
    const d = await owner.req('GET', `/articles/${articleId}/export?format=docx&meta=1`);
    expect(d.statusCode).toBe(200);
    expect(d.rawPayload.subarray(0, 2).toString()).toBe('PK');
    const md = await owner.req('GET', `/articles/${articleId}/export?format=md`);
    expect(md.body).toContain('# Cách chọn máy lọc nước');
    expect(md.body).toContain('- **Ý một**');
    const html = await owner.req('GET', `/articles/${articleId}/export?format=html`);
    expect(html.body).toContain('<ul><li><strong>Ý một</strong></li></ul>');
  });

  it('phân quyền: thành viên chỉ thấy dự án được giao, người viết không sửa Brand Kit', async () => {
    const u = await owner.ok('POST', '/users', { username: 'lan', fullName: 'Lan', role: 'member', password: 'lan12345678' });
    const lan = new Client(t.app);
    await lan.login('lan', 'lan12345678');
    expect(await lan.ok('GET', '/projects')).toHaveLength(0);
    expect((await lan.req('GET', `/projects/${projectId}`)).statusCode).toBe(404);
    expect((await lan.req('GET', `/articles/${articleId}`)).statusCode).toBe(404);

    await owner.ok('PUT', `/members/project/${projectId}`, { userId: u.id, role: 'writer' });
    const ps = await lan.ok('GET', '/projects');
    expect(ps).toHaveLength(1);
    expect(ps[0].myRole).toBe('writer');
    expect((await lan.req('PUT', `/brand/project/${projectId}`, { voice: 'x' })).statusCode).toBe(403);
    // Bài không giao cho Lan: xem được, không sửa được
    expect((await lan.req('GET', `/articles/${articleId}`)).statusCode).toBe(200);
    expect((await lan.req('PATCH', `/articles/${articleId}`, { title: 'Đổi' })).statusCode).toBe(403);
    // Lan tự tạo bài thì bài giao cho Lan
    const mine = await lan.ok('POST', '/articles', { projectId, title: 'Bài của Lan', assigneeId: 'ai-do-khac' });
    expect(mine.assigneeId).toBe(u.id);
    expect((await lan.req('PATCH', `/articles/${mine.id}`, { title: 'Bài của Lan (sửa)' })).statusCode).toBe(200);
    // Người viết không giao bài cho người khác, không duyệt
    expect((await lan.req('PATCH', `/articles/${mine.id}`, { assigneeId: null })).statusCode).toBe(403);
    expect((await lan.req('POST', `/articles/${mine.id}/transition`, { to: 'approved' })).statusCode).toBe(403);
    // Không thấy danh sách nhà cung cấp AI có key, không thêm được
    expect((await lan.req('POST', '/ai/providers', { kind: 'openai', name: 'x', apiKey: 'k', defaultModel: 'm' })).statusCode).toBe(403);
  });

  it('AI: key được mã hóa, không trả về; chạy streaming; ghi chi phí', async () => {
    const fake = await fakeOpenAI((body) => (body.response_format ? '{"metaTitle":"Máy lọc nước: cách chọn","metaDescription":"Mô tả","sapo":"Sapo"}' : '## Mở đầu\nNội dung **AI** viết.'));
    try {
      const p = await owner.ok('POST', '/ai/providers', {
        kind: 'openai_compatible',
        name: 'Fake',
        apiKey: 'sk-test-123456',
        baseUrl: fake.url,
        defaultModel: 'fake-large',
        fastModel: 'fake-mini',
        extraModels: ['fake-xl', 'fake-mini'],
        priceIn: 1,
        priceOut: 4,
      });
      expect(p.keyHint).toBe('sk-…3456');
      expect(p.extraModels).toEqual(['fake-xl']);
      expect(p.models).toEqual(['fake-large', 'fake-mini', 'fake-xl']);
      expect(JSON.stringify(p)).not.toContain('sk-test-123456');
      const row = t.ctx.db.get<any>('SELECT key_enc FROM ai_providers WHERE id = ?', p.id);
      expect(row.key_enc).not.toContain('sk-test');
      expect(JSON.stringify(await owner.ok('GET', '/ai/providers'))).not.toContain('sk-test-123456');

      const test = await owner.ok('POST', '/ai/providers/test', { id: p.id });
      expect(test.models).toEqual(['fake-large', 'fake-mini']);

      const r = await owner.req('POST', '/ai/run', { task: 'write_all', articleId });
      expect(r.statusCode).toBe(200);
      const ev = sseEvents(r.body);
      expect(ev[0]).toMatchObject({ type: 'start', model: 'fake-large' });
      const done = ev.find((e) => e.type === 'done');
      expect(done.text).toBe('## Mở đầu\nNội dung **AI** viết.');
      expect(ev.filter((e) => e.type === 'delta').map((e) => e.text).join('')).toBe(done.text);
      // Prompt có giọng văn, quy tắc, thuật ngữ, dàn ý
      const sys = fake.calls[0].messages[0].content as string;
      expect(sys).toContain('chúng mình – bạn');
      expect(sys).toContain('"tốt nhất"');
      expect(sys).toContain('Viết "iPhone"');
      expect(fake.calls[0].messages[1].content).toContain('## Tiêu chí');

      // Người viết chọn model cụ thể: chỉ trong danh sách quản trị cho phép
      const xl = sseEvents((await owner.req('POST', '/ai/run', { task: 'outline', articleId, providerId: p.id, model: 'fake-xl' })).body);
      expect(xl[0]).toMatchObject({ type: 'start', provider: 'Fake', model: 'fake-xl' });
      const notAllowed = await owner.req('POST', '/ai/run', { task: 'outline', articleId, providerId: p.id, model: 'fake-ultra' });
      expect(notAllowed.statusCode).toBe(422);

      const meta = sseEvents((await owner.req('POST', '/ai/run', { task: 'meta', articleId })).body).find((e) => e.type === 'done');
      expect(meta.model).toBe('fake-mini');
      expect(meta.json.metaTitle).toBe('Máy lọc nước: cách chọn');

      const usage = await owner.ok('GET', `/ai/usage?by=model&from=0&to=${Date.now() + 1000}`);
      const large = usage.find((u: any) => u.key === 'fake-large');
      expect(large.calls).toBe(1);
      expect(usage.find((u: any) => u.key === 'fake-xl').calls).toBe(1);
      expect(large.cost).toBeCloseTo((120 * 1 + 30 * 4) / 1e6, 10);

      // Key sai → lỗi rõ ràng qua SSE
      await owner.ok('PUT', `/ai/providers/${p.id}`, { kind: 'openai_compatible', name: 'Fake', apiKey: 'sk-wrong-0000', baseUrl: fake.url, defaultModel: 'fake-large', isDefault: true });
      const bad = sseEvents((await owner.req('POST', '/ai/run', { task: 'outline', articleId })).body);
      const err = bad.find((e) => e.type === 'error');
      expect(err.message).toContain('401');
      expect(err.message).toContain('API key');
    } finally {
      await fake.close();
    }
  });

  it('chưa cấu hình AI thì báo rõ', async () => {
    const t2 = await makeApp();
    const c = await setupOwner(t2.app);
    const co = await c.ok('POST', '/companies', { name: 'C' });
    const pr = await c.ok('POST', '/projects', { companyId: co.id, name: 'P' });
    const a = await c.ok('POST', '/articles', { projectId: pr.id, title: 'T' });
    const r = await c.req('POST', '/ai/run', { task: 'outline', articleId: a.id });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('NO_AI_PROVIDER');
    await t2.app.close();
  });
});
