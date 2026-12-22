// SPDX-License-Identifier: GPL-3.0-or-later
import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { BookOpen, Building2, ExternalLink, FileText, LayoutDashboard, LogOut, Menu, PenLine, Settings, X } from 'lucide-react';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { toast, useApp } from '../lib/store.ts';
import { cx } from './ui.tsx';
import { LangSwitch } from './LangSwitch.tsx';
import { UpdateNotice } from './UpdateNotice.tsx';
import { ot } from '../onboarding/i18n.ts';

export function Layout({ children }: { children: ReactNode }) {
  const me = useApp((s) => s.me)!;
  const version = useApp((s) => s.version);
  const navLayout = useApp((s) => s.navLayout);
  const horizontal = navLayout === 'horizontal';
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  // Màn hình viết bài dùng toàn bộ chiều rộng
  const full = /^\/articles\/[^/]+$/.test(loc.pathname);
  // Danh sách bài, dự án, tổng quan: dùng hết chiều ngang
  const wide = /^\/(articles\/?|projects\/[^/]+|)$/.test(loc.pathname);

  const items = [
    { to: '/', label: t('Tổng quan'), icon: <LayoutDashboard size={18} />, end: true },
    { to: '/articles', label: t('Bài viết'), icon: <FileText size={18} /> },
    { to: '/companies', label: t('Công ty & dự án'), icon: <Building2 size={18} /> },
    { to: '/settings', label: t('Cài đặt'), icon: <Settings size={18} /> },
    { to: '/guide', label: ot('Hướng dẫn'), icon: <BookOpen size={18} /> },
  ];

  const logout = async () => {
    await api.post('/auth/logout').catch(() => undefined);
    location.href = '/';
  };

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 p-3" data-tour="nav-main">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white')
          }
        >
          {it.icon}
          {it.label}
        </NavLink>
      ))}
    </nav>
  );

  const footer = (
    <div className="border-t border-white/10 p-3 text-sm text-white/80">
      <div className="truncate font-semibold text-white">{me.fullName}</div>
      <div className="truncate text-xs text-white/60">@{me.username}</div>
      <div className="mt-3 flex items-center gap-2">
        <LangSwitch dark up />
        <button
          className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-white/10"
          onClick={logout}
        >
          <LogOut size={14} /> {t('Đăng xuất')}
        </button>
      </div>
      <OpenInBrowser className="mt-2 w-full" label />
      {version && <div className="mt-2 text-[11px] text-white/50">HOLO Content {version}</div>}
    </div>
  );

  const brand = (
    <div className="flex items-center gap-2 px-4 py-4">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/15">
        <PenLine size={20} className="text-white" />
      </div>
      <div className="leading-tight">
        <div className="font-bold text-white">HOLO Content</div>
        <div className="text-[11px] text-white/60">{t('Viết nội dung cùng AI')}</div>
      </div>
    </div>
  );

  // Giao diện ngang (máy tính): thanh menu trên cùng thay cho cột trái
  const topBar = (
    <header className="hidden items-center gap-4 bg-gradient-to-r from-menu-950 to-menu-900 px-4 text-white shadow-sm lg:flex">
      <div className="flex shrink-0 items-center gap-2 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
          <PenLine size={18} />
        </div>
        <span className="font-bold">HOLO Content</span>
      </div>
      <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-2" data-tour="nav-main">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            className={({ isActive }) =>
              cx('flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium', isActive ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white')
            }
          >
            {it.icon}
            {it.label}
          </NavLink>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-3 text-sm">
        <OpenInBrowser />
        <LangSwitch dark />
        <div className="text-right leading-tight">
          <div className="max-w-40 truncate font-semibold">{me.fullName}</div>
          <div className="max-w-40 truncate text-[11px] text-white/60">@{me.username}</div>
        </div>
        <button
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-white/80 hover:bg-white/10 hover:text-white"
          onClick={logout}
          title={t('Đăng xuất')}
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );

  return (
    <div className="flex h-full">
      <aside className={cx('hidden w-60 shrink-0 flex-col', !horizontal && 'lg:flex', 'bg-gradient-to-b from-menu-900 to-menu-950')}>
        {brand}
        {nav}
        {footer}
      </aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-gradient-to-b from-menu-900 to-menu-950" onClick={(e) => e.stopPropagation()}>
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
        {horizontal && topBar}
        <header className="flex items-center gap-2 bg-menu-900 px-3 py-2 text-white lg:hidden">
          <button className="rounded p-2 hover:bg-white/10" onClick={() => setOpen(true)} aria-label={t('Mở menu')} data-tour="nav-mobile-menu">
            <Menu size={20} />
          </button>
          <span className="font-bold">HOLO Content</span>
          <LangSwitch dark className="ml-auto" />
        </header>
        <main className={cx('min-h-0 flex-1 overflow-y-auto', full ? '' : 'p-4 sm:p-6')}>
          {full ? (
            children
          ) : (
            <div className={cx('mx-auto', wide ? 'max-w-[1800px]' : 'max-w-6xl')}>
              <UpdateNotice />
              {children}
              {version && (
                <div className="mt-8 pb-1 text-center text-xs text-slate-400 print:hidden">
                  HOLO Content · {t('Phiên bản')} {version}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

/** Bản chạy trên máy: mở trang đang xem trong trình duyệt mặc định (Chrome, Edge…) thay cho cửa sổ ứng dụng. */
function OpenInBrowser({ className, label }: { className?: string; label?: boolean }) {
  const mode = useApp((s) => s.mode);
  const loc = useLocation();
  if (mode !== 'desktop') return null;
  const open = async () => {
    try {
      await api.post('/system/open-browser', { path: loc.pathname + loc.search });
      toast(t('Đã mở trong trình duyệt'));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <button
      className={cx('flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-white/80 hover:bg-white/10 hover:text-white', className)}
      onClick={() => void open()}
      title={t('Mở trang này bằng trình duyệt (Chrome, Edge…)')}
    >
      <ExternalLink size={14} />
      {label && t('Mở bằng trình duyệt')}
    </button>
  );
}
