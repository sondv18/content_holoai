// SPDX-License-Identifier: GPL-3.0-or-later
// AI tự động chạy nền: dàn ý → viết từng mục → sửa lỗi quy tắc → meta → Chờ duyệt; dừng cả đợt khi lỗi key.
import { describe, expect, it } from 'vitest';
import { mdToDoc, docText } from '@ch/shared';
import { writerOf } from '../apps/server/src/ai/auto.ts';
import { fakeOpenAI, makeApp, setupOwner } from './helpers.ts';

const OUTLINE = '# Máy lọc nước RO là gì\n## Công nghệ RO\n- màng lọc\n## Ưu điểm\n- sạch\n## Nhược điểm\n- nước thải\n## Kết luận';

function reply(body: any): string {
  const u: string = body.messages.at(-1).content;
  if (u.includes('Lập dàn ý')) return OUTLINE;
  if (u.includes('Viết nội dung cho mục')) {
    const sec = /mục: "([^"]+)"/.exec(u)![1]!;
    // Cố tình dùng từ cấm để bước sửa lỗi phải chạy
    return `${sec}\n\n${'Máy lọc nước RO lọc sạch tạp chất cho cả nhà. '.repeat(30)}Đây là loại tốt nhất.`;
  }
  if (u.includes('# Lỗi cần sửa')) return u.split('# Bài viết (Markdown)\n')[1]!.split('\n\n# Lỗi cần sửa')[0]!.replaceAll('tốt nhất', 'phù hợp');
  if (u.includes('meta title')) return JSON.stringify({ metaTitle: 'Máy lọc nước RO là gì? Ưu nhược điểm', metaDescription: 'Mô tả', sapo: '' });
  return '# Bài\n\nNội dung ngắn.';
}

describe('AI auto', () => {
  it('converts AI markdown to editor JSON', () => {
    const d = mdToDoc('# Tiêu đề\n\nĐoạn **đậm** và *nghiêng*, `mã`, [link](https://a.vn).\ndòng 2\n\n- a\n- b\n\n1. x\n\n> trích');
    expect(d.content!.map((n) => n.type)).toEqual(['heading', 'paragraph', 'bulletList', 'orderedList', 'blockquote']);
    const p = d.content![1]!.content!;
    expect(p.find((n) => n.text === 'đậm')!.marks).toEqual([{ type: 'bold' }]);
    expect(p.find((n) => n.text === 'nghiêng')!.marks).toEqual([{ type: 'italic' }]);
    expect(p.find((n) => n.text === 'link')!.marks![0]!.attrs!.href).toBe('https://a.vn');
    expect(p.some((n) => n.type === 'hardBreak')).toBe(true);
    expect(docText(d)).toContain('Tiêu đề');
  });

  it('writes articles in the background up to review, pauses the batch on key errors', async () => {
    const t = await makeApp();
    const owner = await setupOwner(t.app);
    const fake = await fakeOpenAI(reply);
    const w = writerOf(t.ctx)!;
    try {
      const companyId = (await owner.ok('POST', '/companies', { name: 'An Phú' })).id;
      const projectId = (await owner.ok('POST', '/projects', { companyId, name: 'Blog' })).id;
      await owner.ok('POST', `/brand/company/${companyId}/rules`, { kind: 'banned_word', content: 'tốt nhất', severity: 'error' });
      const prov = await owner.ok('POST', '/ai/providers', { kind: 'openai_compatible', name: 'Fake', apiKey: 'sk-test-123456', baseUrl: fake.url, defaultModel: 'fake-large', fastModel: 'fake-mini' });
      const { ids } = await owner.ok('POST', '/articles/bulk', {
        projectId,
        items: [
          { title: 'Máy lọc nước RO là gì', contentType: 'blog_seo', primaryKeyword: 'máy lọc nước RO' },
          { title: 'Bài chỉ cần dàn ý', contentType: 'blog_seo' },
        ],
      });

      // Bản nháp hoàn chỉnh
      const r = await owner.ok('POST', '/ai/jobs', { articleIds: [ids[0]], until: 'draft' });
      expect(r.jobs[0].status).toBe('queued');
      // Không chạy trùng hai việc trên một bài
      expect((await owner.req('POST', '/ai/jobs', { articleIds: [ids[0]], until: 'draft' })).statusCode).toBe(409);
      await w.drain();
      const a = await owner.ok('GET', `/articles/${ids[0]}`);
      expect(a.status).toBe('in_review');
      expect(a.aiAuto).toBe(true);
      expect(a.aiJob).toBeNull();
      expect(a.step).toBe('check');
      expect(a.outline).toBe(OUTLINE);
      expect(a.metaTitle).toContain('Máy lọc nước RO');
      const text = docText(a.doc);
      expect(text).toContain('Ưu điểm');
      expect(text).not.toContain('tốt nhất'); // đã sửa lỗi quy tắc
      expect(a.wordCount).toBeGreaterThan(300);
      const versions = await owner.ok('GET', `/articles/${ids[0]}/versions`);
      expect(versions.map((v: any) => v.label)).toEqual(expect.arrayContaining(['AI tự động: Viết bài', 'AI tự động: Sửa lỗi quy tắc']));
      // 1 dàn ý + 4 mục + 1 sửa lỗi + 1 meta
      expect(fake.calls).toHaveLength(7);
      expect(fake.calls.at(-1).model).toBe('fake-mini'); // meta dùng model nhanh
      const jobs = await owner.ok('GET', `/ai/jobs?projectId=${projectId}`);
      expect(jobs[0]).toMatchObject({ status: 'done', articleTitle: 'Máy lọc nước RO là gì', error: null });

      // Chỉ đến dàn ý
      await owner.ok('POST', '/ai/jobs', { articleIds: [ids[1]], until: 'outline' });
      await w.drain();
      const b = await owner.ok('GET', `/articles/${ids[1]}`);
      expect(b).toMatchObject({ step: 'outline', status: 'idea', outline: OUTLINE, aiAuto: false });

      // Key sai: việc đầu tạm dừng, cả đợt tạm dừng, không gọi tiếp
      await owner.ok('PUT', `/ai/providers/${prov.id}`, { kind: 'openai_compatible', name: 'Fake', apiKey: 'sk-wrong-000000', baseUrl: fake.url, defaultModel: 'fake-large', fastModel: 'fake-mini' });
      const more = await owner.ok('POST', '/articles/bulk', { projectId, items: [{ title: 'Bài 3', contentType: 'blog_seo' }, { title: 'Bài 4', contentType: 'blog_seo' }] });
      const batch = await owner.ok('POST', '/ai/jobs', { articleIds: more.ids, until: 'draft' });
      await w.drain();
      const list = await owner.ok('GET', '/articles?projectId=' + projectId);
      const paused = list.filter((x: any) => more.ids.includes(x.id)).map((x: any) => x.aiJob);
      expect(paused.map((j: any) => j.status)).toEqual(['paused', 'paused']);
      expect(paused[0].error).toMatch(/401/);

      // Sửa key rồi chạy tiếp cả đợt
      await owner.ok('PUT', `/ai/providers/${prov.id}`, { kind: 'openai_compatible', name: 'Fake', apiKey: 'sk-test-123456', baseUrl: fake.url, defaultModel: 'fake-large', fastModel: 'fake-mini' });
      await owner.ok('POST', `/ai/batches/${batch.batchId}/resume`);
      await w.drain();
      for (const id of more.ids) expect((await owner.ok('GET', `/articles/${id}`)).aiJob).toBeNull();

      // Giới hạn mỗi ngày (quản trị đặt) không áp cho quản trị nhưng lưu được
      const s = await owner.ok('PUT', '/ai/auto-settings', { dailyLimit: 1, concurrency: 1 });
      expect(s).toEqual({ dailyLimit: 1, concurrency: 1 });
      expect(await owner.ok('GET', '/ai/auto-settings')).toEqual(s);
    } finally {
      await fake.close();
      await t.app.close();
    }
  });
});
