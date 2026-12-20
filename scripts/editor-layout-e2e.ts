// SPDX-License-Identifier: GPL-3.0-or-later
// Kiểm thử bố cục màn viết bài trên ứng dụng đang chạy (Playwright + Edge/Chrome có sẵn, không tải trình duyệt):
// panel "Viết từng mục" (bước Viết bài): mọi nút mục, kể cả mục con H3 thụt vào, phải nằm gọn trong khung,
// không tràn ra bên phải. Lỗi cũ: nút H3 có cả w-full lẫn ml-4 nên tràn đúng 1rem.
// Tạo một bài thử (dàn ý có H2 + H3 tên dài) trong dự án đầu tiên, đo trên máy tính + điện thoại, rồi xóa bài đó.
//
//   CH_E2E_URL=http://127.0.0.1:<cổng> CH_E2E_USER=<quản trị> CH_E2E_PASS=<mk> [CH_E2E_SHOTS=thu-muc] node scripts/editor-layout-e2e.ts
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = (process.env.CH_E2E_URL ?? 'http://127.0.0.1:47900').replace(/\/$/, '');
const USER = process.env.CH_E2E_USER;
const PASS = process.env.CH_E2E_PASS;
const SHOTS = process.env.CH_E2E_SHOTS ?? '';
if (!USER || !PASS) {
  console.error('Cần CH_E2E_USER và CH_E2E_PASS (tài khoản quản trị thử).');
  process.exit(2);
}

const OUTLINE = [
  '## Vì sao cà phê phin vẫn được yêu thích',
  '### Hương vị đậm đà và quá trình nhỏ giọt chậm giúp chiết xuất trọn vẹn tinh dầu trong hạt rang mộc',
  '### Dụng cụ rẻ, dễ mua',
  '## Các bước pha phin ngon tại nhà cho người mới bắt đầu, từ chọn hạt tới rót nước',
  '### Bước một: tráng phin bằng nước sôi để giữ nhiệt ổn định trong suốt thời gian chiết xuất',
].join('\n');

const errors: string[] = [];
const b = process.env.CH_E2E_BROWSER ?? 'msedge';
const browser = await chromium.launch({ ...(b === 'msedge' || b === 'chrome' ? { channel: b } : { executablePath: b }), headless: true, args: ['--lang=vi-VN'] });
let articleId = '';
let csrf = '';
const api = await (await browser.newContext()).request;
try {
  const r = await api.post(`${BASE}/api/v1/auth/login`, { data: { username: USER, password: PASS } });
  if (!r.ok()) throw new Error(`Đăng nhập lỗi ${r.status()}`);
  const me = (await (await api.get(`${BASE}/api/v1/auth/me`)).json()) as { id: string; csrfToken: string };
  csrf = me.csrfToken;
  const h = { 'x-csrf-token': csrf };
  const projects = (await (await api.get(`${BASE}/api/v1/projects`)).json()) as { id: string }[];
  if (!projects.length) throw new Error('Cần ít nhất một dự án');
  const created = await api.post(`${BASE}/api/v1/articles`, { data: { projectId: projects[0]!.id, title: 'Bài thử bố cục (tự xóa)', contentType: 'blog_seo' }, headers: h });
  if (!created.ok()) throw new Error(`Tạo bài thử lỗi ${created.status()} ${await created.text()}`);
  articleId = ((await created.json()) as { id: string }).id;
  const patched = await api.patch(`${BASE}/api/v1/articles/${articleId}`, { data: { outline: OUTLINE, step: 'write' }, headers: h });
  if (!patched.ok()) throw new Error(`Ghi dàn ý lỗi ${patched.status()}`);

  for (const vp of [
    { name: 'desktop', viewport: { width: 1366, height: 800 } },
    { name: 'mobile', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  ]) {
    const ctx = await browser.newContext({ ...vp, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.request.post(`${BASE}/api/v1/auth/login`, { data: { username: USER, password: PASS } });
    // không để hướng dẫn tự bật (đánh dấu đã xem hành trình), tắt AI tự động
    await ctx.addInitScript((key) => {
      localStorage.setItem(key, JSON.stringify({ seen: { 'journey-full': { at: 1, v: 1 } }, lastVersion: '999.0.0' }));
      localStorage.setItem('ch.aiAuto', '0');
    }, `holo.onb.v1:content:main:${me.id}`);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`[${vp.name}] lỗi trang: ${e.message}`));
    await page.goto(`${BASE}/articles/${articleId}`);
    const list = page.locator('div.mt-4', { has: page.getByText(/Viết từng mục|Write section by section/) }).locator('div.space-y-1').first();
    await list.waitFor({ state: 'visible', timeout: 15000 });
    // đóng popover hướng dẫn nếu có
    await page.locator('.driver-popover-close-btn').click({ timeout: 1500 }).catch(() => {});
    await list.scrollIntoViewIfNeeded();
    const res = await list.evaluate((box) => {
      const outer = box.getBoundingClientRect();
      return [...box.querySelectorAll('button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { text: (b.textContent ?? '').trim().slice(0, 40), left: r.left - outer.left, overflow: r.right - outer.right, width: r.width };
      });
    });
    if (res.length !== 5) errors.push(`[${vp.name}] có ${res.length} nút mục, mong 5`);
    for (const x of res) if (x.overflow > 0.5) errors.push(`[${vp.name}] nút "${x.text}" tràn ra ngoài khung ${x.overflow.toFixed(1)}px`);
    const h3 = res.filter((_, i) => i === 1 || i === 2 || i === 4);
    for (const x of h3) if (x.left < 8) errors.push(`[${vp.name}] mục con "${x.text}" không thụt vào (lệch ${x.left.toFixed(1)}px)`);
    console.log(`  ${vp.name}: ${res.map((x) => `${x.left.toFixed(0)}..${x.overflow.toFixed(1)}`).join(' · ')}`);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await list.screenshot({ path: path.join(SHOTS, `editor-viet-tung-muc-${vp.name}.png`) });
    }
    await ctx.close();
  }
} finally {
  if (articleId) await api.delete(`${BASE}/api/v1/articles/${articleId}`, { headers: { 'x-csrf-token': csrf } }).catch(() => {});
  await browser.close();
}
if (errors.length) {
  console.error(`\n${errors.length} lỗi:\n` + errors.map((e) => '  ✗ ' + e).join('\n'));
  process.exit(1);
}
console.log('\nPanel "Viết từng mục": mọi nút nằm gọn trong khung, mục con thụt vào.');
