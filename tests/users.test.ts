// SPDX-License-Identifier: GPL-3.0-or-later
// Phân quyền tài khoản: quản trị không được sửa tài khoản chủ hệ thống (đổi mật khẩu / tên = chiếm quyền chủ).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { UserDto } from '@ch/shared';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

let t: TestApp;
let owner: Client;
beforeEach(async () => {
  t = await makeApp();
  owner = await setupOwner(t.app);
});
afterEach(async () => {
  await t.app.close();
});

async function login(username: string, password: string): Promise<Client> {
  const c = new Client(t.app);
  await c.login(username, password);
  return c;
}

describe('sửa người dùng', () => {
  it('quản trị không đổi được mật khẩu, tên đăng nhập của chủ hệ thống; chủ vẫn tự sửa được', async () => {
    await owner.ok('POST', '/users', { username: 'quantri', fullName: 'Quản trị', role: 'admin', password: 'quantri123' });
    const qt = await login('quantri', 'quantri123');
    const users: UserDto[] = await owner.ok('GET', '/users');
    const o = users.find((u) => u.role === 'owner')!;
    const r = await qt.req('PUT', `/users/${o.id}`, { username: o.username, fullName: o.fullName, role: 'admin', active: true, password: 'chiemquyen1' });
    expect(r.statusCode).toBe(403);
    const r2 = await qt.req('PUT', `/users/${o.id}`, { username: 'doiten', fullName: o.fullName, role: 'admin', active: true });
    expect(r2.statusCode).toBe(403);
    // mật khẩu chủ không đổi
    await login('owner', 'owner12345');
    // chủ tự sửa tên hiển thị của mình
    await owner.ok('PUT', `/users/${o.id}`, { username: o.username, fullName: 'Chủ mới', role: 'admin', active: true });
    expect(((await owner.ok('GET', '/users')) as UserDto[]).find((u) => u.id === o.id)).toMatchObject({ fullName: 'Chủ mới', role: 'owner', active: true });
  });

  it('quản trị vẫn sửa được thành viên; thành viên không sửa được ai', async () => {
    await owner.ok('POST', '/users', { username: 'quantri', fullName: 'Quản trị', role: 'admin', password: 'quantri123' });
    const gv: UserDto = await owner.ok('POST', '/users', { username: 'thanhvien', fullName: 'Thành viên', role: 'member', password: 'thanhvien123' });
    const qt = await login('quantri', 'quantri123');
    await qt.ok('PUT', `/users/${gv.id}`, { username: 'thanhvien', fullName: 'TV đổi tên', role: 'member', active: true });
    const g = await login('thanhvien', 'thanhvien123');
    expect((await g.req('PUT', `/users/${gv.id}`, { username: 'thanhvien', fullName: 'x', role: 'admin', active: true })).statusCode).toBe(403);
  });
});
