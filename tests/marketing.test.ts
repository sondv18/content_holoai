// SPDX-License-Identifier: GPL-3.0-or-later
// Bài đăng quảng cáo phải ghi đúng tên file cài của phiên bản hiện tại (installer/ContentHoloAI.nsi đặt tên theo package.json).
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');

describe('docs/marketing', () => {
  it('bài đăng Facebook ghi tên bộ cài đúng số phiên bản', () => {
    const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
    const post = fs.readFileSync(path.join(root, 'docs/marketing/facebook/bai-dang.md'), 'utf8');
    const names = [...post.matchAll(/ContentHoloAI-([\d.]+)-Setup\.exe/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((v) => v === version)).toBe(true);
  });
});
