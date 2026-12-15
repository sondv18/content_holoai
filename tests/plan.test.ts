// SPDX-License-Identifier: GPL-3.0-or-later
// Lập kế hoạch nội dung bằng AI: prompt đủ ngữ cảnh, chuẩn hóa kết quả, tạo bài hàng loạt.
import { describe, expect, it } from 'vitest';
import { CONTENT_TYPES, normalizePlan } from '@ch/shared';
import { fakeOpenAI, makeApp, setupOwner, sseEvents } from './helpers.ts';

const PLAN = {
  summary: 'Hai nhóm chủ đề: chọn mua và bảo dưỡng.',
  articles: [
    { title: 'Máy lọc nước RO là gì?', primaryKeyword: 'máy lọc nước RO', secondaryKeywords: ['lọc RO', 'màng RO'], contentType: 'blog_seo', intent: 'thông tin', pillar: 'Chọn mua', angle: 'Giải thích dễ hiểu', goal: 'Hiểu công nghệ', priority: 1 },
    { title: 'Khi nào thay lõi lọc', primaryKeyword: 'thay lõi lọc nước', secondaryKeywords: 'lõi lọc, thời gian thay', contentType: 'loai-la', priority: 9 },
    { title: '', primaryKeyword: 'bỏ' },
  ],
};

describe('content plan', () => {
  it('normalizes AI output: missing fields, wrong types, empty titles', () => {
    const p = normalizePlan(PLAN, CONTENT_TYPES.map((c) => c.id));
    expect(p.summary).toContain('Hai nhóm');
    expect(p.items).toHaveLength(2);
    expect(p.items[1]).toMatchObject({ secondaryKeywords: ['lõi lọc', 'thời gian thay'], contentType: 'blog_seo', priority: 2, intent: '' });
    expect(normalizePlan(null, ['blog_seo']).items).toEqual([]);
  });

  it('builds the prompt with request, count, brand and existing articles; bulk-creates with brief', async () => {
    const t = await makeApp();
    const owner = await setupOwner(t.app);
    const fake = await fakeOpenAI(() => JSON.stringify(PLAN));
    try {
      const companyId = (await owner.ok('POST', '/companies', { name: 'Nước Sạch An Phú' })).id;
      const projectId = (await owner.ok('POST', '/projects', { companyId, name: 'Blog SEO', goal: 'Tăng đơn online' })).id;
      await owner.ok('PUT', `/brand/company/${companyId}`, { voice: 'Ấm áp, tin cậy' });
      await owner.ok('POST', '/articles', { projectId, title: 'Bài đã có sẵn', primaryKeyword: 'máy lọc nước' });
      await owner.ok('POST', '/ai/providers', { kind: 'openai_compatible', name: 'Fake', apiKey: 'sk-test-123456', baseUrl: fake.url, defaultModel: 'fake-large', fastModel: 'fake-mini' });

      // Thiếu dự án → lỗi rõ ràng
      expect((await owner.req('POST', '/ai/run', { task: 'plan', count: 5 })).statusCode).toBe(422);

      const r = await owner.req('POST', '/ai/run', { task: 'plan', scope: 'project', scopeId: projectId, instruction: 'Từ khóa: máy lọc nước RO', count: 7, contentType: 'blog_seo' });
      const done = sseEvents(r.body).find((e) => e.type === 'done');
      expect(done.model).toBe('fake-large'); // kế hoạch dùng model chính
      expect(done.json.articles).toHaveLength(3);
      const [sys, user] = fake.calls[0].messages.map((m: any) => m.content as string);
      expect(sys).toContain('Ấm áp, tin cậy');
      expect(user).toContain('Từ khóa: máy lọc nước RO');
      expect(user).toContain('ĐÚNG 7 bài');
      expect(user).toContain('Bài đã có sẵn (từ khóa: máy lọc nước)');
      expect(user).toContain('Mục tiêu: Tăng đơn online');
      expect(user).toContain('blog_seo');
      expect(user).not.toContain('- facebook');
      expect(fake.calls[0].response_format).toBeTruthy();

      const items = normalizePlan(done.json, CONTENT_TYPES.map((c) => c.id)).items.map((x) => ({
        title: x.title,
        contentType: x.contentType,
        primaryKeyword: x.primaryKeyword,
        brief: { secondaryKeywords: x.secondaryKeywords.join(', '), angle: x.angle, goal: x.goal },
      }));
      const res = await owner.ok('POST', '/articles/bulk', { projectId, items });
      expect(res.ids).toHaveLength(2);
      const a = await owner.ok('GET', `/articles/${res.ids[0]}`);
      expect(a).toMatchObject({ title: 'Máy lọc nước RO là gì?', primaryKeyword: 'máy lọc nước RO', status: 'idea' });
      expect(a.brief).toMatchObject({ secondaryKeywords: 'lọc RO, màng RO', angle: 'Giải thích dễ hiểu', goal: 'Hiểu công nghệ' });
      expect(a.brief.targetWords).toBeGreaterThan(0);
      expect(await owner.ok('GET', `/articles?projectId=${projectId}`)).toHaveLength(3);
    } finally {
      await fake.close();
      await t.app.close();
    }
  });
});
