// SPDX-License-Identifier: GPL-3.0-or-later
import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Building2, FileText, LayoutDashboard, LogOut, Menu, PenLine, Settings, X } from 'lucide-react';
import { LANGS } from '@ch/shared';
import { api } from '../lib/api.ts';
import { setLang, t } from '../lib/i18n.ts';
import { useApp } from '../lib/store.ts';
import { cx } from './ui.tsx';

export function Layout({ children }: { children: ReactNode }) {
  const me = useApp((s) => s.me)!;
  const lang = useApp((s) => s.lang);
  const version = useApp((s) => s.version);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  // Màn hình viết bài dùng toàn bộ chiều rộng
  const full = /^\/articles\/[^/]+$/.test(loc.pathname);

  const items = [
    { to: '/', label: t('Tổng quan'), icon: <LayoutDashboard size={18} />, end: true },
    { to: '/articles', label: t('Bài viết'), icon: <FileText size={18} /> },
    { to: '/companies', label: t('Công ty & dự án'), icon: <Building2 size={18} /> },
    { to: '/settings', label: t('Cài đặt'), icon: <Settings size={18} /> },
  ];

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 p-3">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-white/15 text-white' : 'text-indigo-100 hover:bg-white/10 hover:text-white')
          }
        >
          {it.icon}
          {it.label}
        </NavLink>
      ))}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 p-3 text-sm text-indigo-100">
      <div className="truncate font-semibold text-white">{me.fullName}</div>
      <div className="truncate text-xs text-indigo-200">@{me.username}</div>
      <div className="mt-3 flex items-center gap-2">
        <select
          value={lang}
          onChange={(e) => setLang(e.target.value as any)}
          className="h-8 rounded-md border border-white/20 bg-transparent px-1 text-xs text-white"
          aria-label={t('Ngôn ngữ')}
        >
          {LANGS.map((l) => (
            <option key={l.code} value={l.code} className="text-slate-800">
              {l.label}
            </option>
          ))}
        </select>
        <button
          className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-white/10"
          onClick={async () => {
            await api.post('/auth/logout').catch(() => undefined);
            location.href = '/';
          }}
        >
          <LogOut size={14} /> {t('Đăng xuất')}
        </button>
      </div>
      {version && <div className="mt-2 text-[11px] text-indigo-300">Content HoloAI {version}</div>}
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2 px-4 py-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15">
        <PenLine size={20} className="text-white" />
      </div>
      <div className="leading-tight">
        <div className="font-bold text-white">Content HoloAI</div>
        <div className="text-[11px] text-indigo-200">{t('Viết nội dung cùng AI')}</div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-60 shrink-0 flex-col bg-gradient-to-b from-indigo-900 to-indigo-950 lg:flex">
        {brand}
        {nav}
        {footer}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-gradient-to-b from-indigo-900 to-indigo-950" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pr-2">
              {brand}
              <button className="rounded p-2 text-white" onClick={() => setOpen(false)} aria-label={t('Đóng')}>
                <X size={20} />
              </button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 bg-indigo-900 px-3 py-2 text-white lg:hidden">
          <button className="rounded p-2 hover:bg-white/10" onClick={() => setOpen(true)} aria-label={t('Mở menu')}>
            <Menu size={20} />
          </button>
          <span className="font-bold">Content HoloAI</span>
        </header>
        <main className={cx('min-h-0 flex-1 overflow-y-auto', full ? '' : 'p-4 sm:p-6')}>{full ? children : <div className="mx-auto max-w-6xl">{children}</div>}</main>
      </div>
    </div>
  );
}
