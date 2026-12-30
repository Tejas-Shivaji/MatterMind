import { create } from 'zustand';
import type { SystemStatusResponse } from '../types/api';
import { api } from '../lib/api';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}

export type StudioTheme = 'obsidian' | 'blueprint';
export type LightingPreset = 'studio' | 'key_rim' | 'high_contrast' | 'warm_inspection';
export type ViewportBg = 'obsidian' | 'slate_grid' | 'carbon' | 'light_cad';

interface AppState {
  theme: StudioTheme;
  defaultLighting: LightingPreset;
  defaultBackground: ViewportBg;
  showGridByDefault: boolean;
  systemStatus: SystemStatusResponse | null;
  loadingSystemStatus: boolean;
  toasts: ToastMessage[];
  setTheme: (theme: StudioTheme) => void;
  setViewportDefaults: (prefs: Partial<{
    defaultLighting: LightingPreset;
    defaultBackground: ViewportBg;
    showGridByDefault: boolean;
  }>) => void;
  refreshSystemStatus: () => Promise<void>;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const getInitialTheme = (): StudioTheme => {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      const saved = window.localStorage.getItem('mm_theme');
      if (saved === 'obsidian' || saved === 'blueprint') return saved;
    }
  } catch {
    // ignore storage access issues
  }
  return 'obsidian';
};

export const useAppStore = create<AppState>((set, get) => ({
  theme: getInitialTheme(),
  defaultLighting: 'studio',
  defaultBackground: 'obsidian',
  showGridByDefault: true,
  systemStatus: null,
  loadingSystemStatus: false,
  toasts: [],

  setTheme: (theme) => {
    try {
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', theme);
      }
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        typeof window.localStorage.setItem === 'function'
      ) {
        window.localStorage.setItem('mm_theme', theme);
      }
    } catch {
      // ignore storage access issues
    }
    set({ theme });
  },

  setViewportDefaults: (prefs) => set((s) => ({ ...s, ...prefs })),

  refreshSystemStatus: async () => {
    set({ loadingSystemStatus: true });
    try {
      const status = await api.getSystemStatus();
      set({ systemStatus: status, loadingSystemStatus: false });
    } catch {
      set({ loadingSystemStatus: false });
    }
  },

  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4800);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
