// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệm thu (khóa sửa, chỉ quản lý), thao tác hàng loạt, báo cáo theo nhân viên / dự án.
import { describe, expect, it } from 'vitest';
import { Client, makeApp, setupOwner } from './helpers.ts';

describe('accept, bulk actions, reports', () => {
  it('locks accepted articles for everyone but managers; bulk actions report per item; reports group by user and project', async () => {
    const t = await makeApp();
    const owner = await setupOwner(t.app);
    try {
      const companyId = (await owner.ok('POST', '/companies', { name: 'An Phú' })).id;
      const projectId = (await owner.ok('POST', '/projects', { companyId, name: 'Blog' })).id;
      const mkUser = async (username: string, role: string) => {
        const u = await owner.ok('POST', '/users', { username, fullName: username.toUpperCase(), role: 'member', password: `${username}12345678` });
        await owner.ok('PUT', `/members/project/${projectId}`, { userId: u.id, role });
        const c = new Client(t.app);
        await c.login(username, `${username}12345678`);
        return { id: u.id as string, c };
      };
      const lan = await mkUser('lan', 'writer');
      const minh = await mkUser('minh', 'editor');
      const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Nội dung bài viết đủ dài. '.repeat(10) }] }] };

      const ids: string[] = [];
      for (const title of ['Bài 1', 'Bài 2', 'Bài 3']) {
        const a = await owner.ok('POST', '/articles', { projectId, title, assigneeId: lan.id });
        await lan.c.ok('PUT', `/articles/${a.id}/content`, { doc });
        ids.push(a.id);
      }

      // Hàng loạt: người viết gửi duyệt 3 bài
      const sub = await lan.c.ok('POST', '/articles/bulk-action', { ids, action: 'status', to: 'in_review' });
      expect(sub.done).toHaveLength(3);
      // Biên tập không nghiệm thu được (chỉ quản lý); người viết cũng không
      const noAcc = await minh.c.ok('POST', '/articles/bulk-action', { ids, action: 'status', to: 'accepted' });
      expect(noAcc.done).toHaveLength(0);
      expect(noAcc.failed[0].message).toMatch(/quyền/);
      // Quản lý (chủ hệ thống) nghiệm thu 2 bài; bài nháp không nghiệm thu được
      const idea = await owner.ok('POST', '/articles', { projectId, title: 'Bài nháp', assigneeId: lan.id, dueDate: '2020-01-01' });
      const acc = await owner.ok('POST', '/articles/bulk-action', { ids: [ids[0], ids[1], idea.id], action: 'status', to: 'accepted' });
      expect(acc.done).toEqual([ids[0], ids[1]]);
      expect(acc.failed[0]).toMatchObject({ title: 'Bài nháp', message: expect.stringMatching(/viết xong/) });

      // Đã nghiệm thu: người viết, biên tập chỉ xem; quản lý vẫn sửa được
      const a1 = await lan.c.ok('GET', `/articles/${ids[0]}`);
      expect(a1.status).toBe('accepted');
      expect(a1.can).not.toContain('write');
      expect((await lan.c.req('PUT', `/articles/${ids[0]}/content`, { doc })).statusCode).toBe(403);
      expect((await minh.c.req('PATCH', `/articles/${ids[0]}`, { title: 'Đổi' })).statusCode).toBe(403);
      expect((await minh.c.req('DELETE', `/articles/${ids[0]}`)).statusCode).toBe(403);
      expect((await minh.c.req('POST', `/articles/${ids[0]}/transition`, { to: 'drafting' })).statusCode).toBe(403);
      await owner.ok('PATCH', `/articles/${ids[0]}`, { title: 'Bài 1 (quản lý sửa)' });
      expect((await owner.ok('GET', `/articles/${ids[0]}`)).can).toContain('write');

      // Xóa hàng loạt: biên tập xóa được bài chưa nghiệm thu, bài đã nghiệm thu bị bỏ qua
      const del = await minh.c.ok('POST', '/articles/bulk-action', { ids: [ids[1], ids[2]], action: 'delete' });
      expect(del.done).toEqual([ids[2]]);
      expect(del.failed.map((f: any) => f.id)).toEqual([ids[1]]);

      // Báo cáo theo ngày (kỳ chứa thời điểm hiện tại)
      const now = Date.now();
      const from = now - 3600_000;
      const to = now + 3600_000;
      const q = (by: string) => `/reports?by=${by}&from=${from}&to=${to}&today=2099-01-01&edges=${from - 7200_000},${from},${to}`;
      const byUser = await owner.ok('GET', q('user'));
      const lanRow = byUser.rows.find((r: any) => r.label === 'LAN');
      // Bài 3 đã xóa nên không còn trong báo cáo
      expect(lanRow).toMatchObject({ created: 3, submitted: 2, accepted: 2, open: 1, overdue: 1 });
      expect(lanRow.acceptedWords).toBeGreaterThan(0);
      expect(byUser.showCost).toBe(true);
      expect(byUser.trend).toHaveLength(2);
      expect(byUser.trend[1]).toMatchObject({ created: 3, accepted: 2 });
      const byProject = await owner.ok('GET', q('project'));
      expect(byProject.rows[0]).toMatchObject({ label: 'An Phú / Blog', accepted: 2 });
      // Người viết chỉ thấy số liệu của mình, không thấy chi phí
      const mine = await lan.c.ok('GET', q('user'));
      expect(mine.rows.map((r: any) => r.label)).toEqual(['LAN']);
      expect(mine.showCost).toBe(false);
      expect((await owner.req('GET', `/reports?by=user&from=${to}&to=${from}&today=2099-01-01`)).statusCode).toBe(422);
    } finally {
      await t.app.close();
    }
  });
});
