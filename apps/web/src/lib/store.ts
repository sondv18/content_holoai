// SPDX-License-Identifier: GPL-3.0-or-later
import { create } from 'zustand';
import { DEFAULT_LANG, isLang, isSystemAdmin, type Lang, type MeDto } from '@ch/shared';

interface Toast {
  id: number;
  kind: 'ok' | 'error' | 'info';
  text: string;
}

interface AppState {
  mode: 'desktop' | 'server';
  setMode: (m: 'desktop' | 'server') => void;
  version: string;
  setVersion: (v: string) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  me: MeDto | null;
  setMe: (m: MeDto | null) => void;
  isAdmin: () => boolean;
  toasts: Toast[];
  toast: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
}

let seq = 0;
export const useApp = create<AppState>((set, get) => ({
  mode: 'desktop',
  setMode: (mode) => set({ mode }),
  version: '',
  setVersion: (version) => set({ version }),
  lang: (() => {
    try {
      const v = localStorage.getItem('ch.lang');
      return isLang(v) ? v : DEFAULT_LANG;
    } catch {
      return DEFAULT_LANG;
    }
  })(),
  setLang: (lang) => set({ lang }),
  me: null,
  setMe: (me) => set({ me }),
  isAdmin: () => !!get().me && isSystemAdmin(get().me!.role),
  toasts: [],
  toast: (text, kind = 'ok') => {
    const id = ++seq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => get().dismiss(id), kind === 'error' ? 6000 : 3000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, kind?: Toast['kind']) => useApp.getState().toast(text, kind);
