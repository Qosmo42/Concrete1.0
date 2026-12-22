import { create } from 'zustand';
import {
  NavView,
  SortDirection,
  SortField,
  ThemeMode,
  ToastMessage,
  ToastType,
} from '../types';
import { loadThemePreference, saveThemePreference } from '../lib/storage';

type NowPlayingTab = 'queue' | 'lyrics';

interface UIState {
  theme: ThemeMode;
  activeView: NavView;
  activePlaylistId: string | null;
  sidebarOpen: boolean;
  nowPlayingOpen: boolean;
  nowPlayingTab: NowPlayingTab;
  equalizerOpen: boolean;
  searchQuery: string;
  sortField: SortField;
  sortDirection: SortDirection;
  toasts: ToastMessage[];

  initTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setActiveView: (view: NavView, playlistId?: string | null) => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  openNowPlaying: (tab?: NowPlayingTab) => void;
  closeNowPlaying: () => void;
  setNowPlayingTab: (tab: NowPlayingTab) => void;
  setEqualizerOpen: (open: boolean) => void;
  toggleEqualizer: () => void;
  setSearchQuery: (query: string) => void;
  toggleSort: (field: SortField) => void;
  addToast: (message: string, type?: ToastType) => void;
  dismissToast: (id: string) => void;
}

function applyThemeToDOM(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.style.colorScheme = theme;
}

export const useUIStore = create<UIState>((set, get) => ({
  theme: loadThemePreference(),
  activeView: 'library',
  activePlaylistId: null,
  sidebarOpen: false,
  nowPlayingOpen: false,
  nowPlayingTab: 'queue',
  equalizerOpen: false,
  searchQuery: '',
  sortField: 'dateAdded',
  sortDirection: 'desc',
  toasts: [],

  initTheme: () => {
    const saved = loadThemePreference();
    applyThemeToDOM(saved);
    set({ theme: saved });
  },

  setTheme: (theme) => {
    applyThemeToDOM(theme);
    saveThemePreference(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setActiveView: (view, playlistId = null) => {
    set({
      activeView: view,
      activePlaylistId: view === 'playlist' ? playlistId : null,
      sidebarOpen: false,
    });
  },

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),

  openNowPlaying: (tab) =>
    set((state) => ({
      nowPlayingOpen: true,
      nowPlayingTab: tab ?? state.nowPlayingTab,
    })),

  closeNowPlaying: () => set({ nowPlayingOpen: false }),
  setNowPlayingTab: (tab) => set({ nowPlayingTab: tab }),

  setEqualizerOpen: (open) => set({ equalizerOpen: open }),
  toggleEqualizer: () => set((state) => ({ equalizerOpen: !state.equalizerOpen })),

  setSearchQuery: (query) => set({ searchQuery: query }),

  toggleSort: (field) => {
    const { sortField, sortDirection } = get();
    if (sortField === field) {
      set({ sortDirection: sortDirection === 'asc' ? 'desc' : 'asc' });
    } else {
      set({ sortField: field, sortDirection: 'asc' });
    }
  },

  addToast: (message, type = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-4), { id, message, type }],
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast: (id) => {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
