import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { currentMonth } from '@/utils/date';

export type ThemeMode = 'light' | 'dark' | 'system';

interface UIState {
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  /** 看板当前查看的月份（不持久化） */
  month: string;
  quickAddOpen: boolean;
  setTheme: (t: ThemeMode) => void;
  toggleSidebar: () => void;
  setMonth: (m: string) => void;
  setQuickAddOpen: (open: boolean) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      theme: 'system',
      sidebarCollapsed: false,
      month: currentMonth(),
      quickAddOpen: false,
      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMonth: (month) => set({ month }),
      setQuickAddOpen: (quickAddOpen) => set({ quickAddOpen }),
    }),
    {
      name: 'finflow-ui',
      // 只持久化用户偏好，临时 UI 状态不落盘
      partialize: (s) => ({ theme: s.theme, sidebarCollapsed: s.sidebarCollapsed }),
    },
  ),
);
