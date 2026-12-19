// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần giao diện module Hướng dẫn cần mà ui.tsx của HOLO Content không có (Alert, Switch) hoặc có kiểu khác
// (PageHeader nhận children, Badge màu 'green'). Dùng lại Button, Card, cx của app.
import type { ReactNode } from 'react';
import { Badge as AppBadge, Button, Card, cx } from '../components/ui.tsx';

export { Button, Card, cx };

export function Badge({ children, color = 'slate' }: { children: ReactNode; color?: 'slate' | 'green' | 'red' | 'amber' | 'blue' }) {
  return <AppBadge color={color === 'green' ? 'emerald' : color}>{children}</AppBadge>;
}

export function PageHeader({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="truncate text-2xl font-bold text-slate-900">{title}</h1>
        {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode }) {
  const c = {
    info: 'border-sky-200 bg-sky-50 text-sky-800',
    warn: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-800',
    ok: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  }[kind];
  return <div className={cx('rounded-lg border px-4 py-3 text-sm', c)}>{children}</div>;
}

export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-slate-300')}
      >
        <span className={cx('inline-block h-5 w-5 rounded-full shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-1')} style={{ backgroundColor: '#fff' }} />
      </button>
    </label>
  );
}
