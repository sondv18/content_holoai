// SPDX-License-Identifier: GPL-3.0-or-later
// Chặn gọi ra địa chỉ nội bộ (chống SSRF) khi chạy trên VPS.
import dns from 'node:dns/promises';
import net from 'node:net';
import { badRequest } from './errors.ts';

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  if (s.startsWith('::ffff:')) return isPrivateIp(s.slice(7));
  return s === '::1' || s === '::' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80');
}

/** Kiểm tra URL http(s) và (nếu không cho phép) chặn host trỏ vào mạng nội bộ. */
export async function assertPublicUrl(url: string, allowPrivate: boolean): Promise<URL> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw badRequest('Địa chỉ không hợp lệ');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw badRequest('Chỉ hỗ trợ địa chỉ http/https');
  if (allowPrivate) return u;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw badRequest('Không phân giải được tên miền');
  if (addrs.some((a) => isPrivateIp(a.address))) throw badRequest('Không được gọi tới địa chỉ mạng nội bộ');
  return u;
}
