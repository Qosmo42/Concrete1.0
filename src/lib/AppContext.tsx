import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import type { AppData, GridPattern, Project } from '../types';
import { loadData, saveData } from './storage';

interface AppContextValue {
  data: AppData;
  addProject: (project: Project) => void;
  updateProject: (id: string, updates: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  saveGrid: (grid: GridPattern) => void;
  deleteGrid: (id: string) => void;
  toggleFavorite: (stitchId: string) => void;
  setGuidedMode: (enabled: boolean) => void;
  notify: (message: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(loadData);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    try {
      saveData(data);
    } catch {
      setToast('Le stockage local est plein. Exportez vos patrons puis libérez de l’espace.');
    }
  }, [data]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 3500);
  }, []);

  const value: AppContextValue = {
    data,
    addProject: (project) => setData((current) => ({
      ...current,
      projects: [project, ...current.projects],
    })),
    updateProject: (id, updates) => setData((current) => ({
      ...current,
      projects: current.projects.map((project) => project.id === id
        ? { ...project, ...updates, updatedAt: new Date().toISOString() }
        : project),
    })),
    deleteProject: (id) => setData((current) => ({
      ...current,
      projects: current.projects.filter((project) => project.id !== id),
    })),
    saveGrid: (grid) => setData((current) => {
      const exists = current.grids.some((item) => item.id === grid.id);
      return {
        ...current,
        grids: exists
          ? current.grids.map((item) => item.id === grid.id ? grid : item)
          : [grid, ...current.grids],
      };
    }),
    deleteGrid: (id) => setData((current) => ({
      ...current,
      grids: current.grids.filter((grid) => grid.id !== id),
    })),
    toggleFavorite: (stitchId) => setData((current) => ({
      ...current,
      favoriteStitches: current.favoriteStitches.includes(stitchId)
        ? current.favoriteStitches.filter((id) => id !== stitchId)
        : [...current.favoriteStitches, stitchId],
    })),
    setGuidedMode: (enabled) => setData((current) => ({ ...current, guidedMode: enabled })),
    notify,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          <span>{toast}</span>
          <button className="icon-button" onClick={() => setToast('')} aria-label="Fermer la notification">
            <X size={16} />
          </button>
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp doit être utilisé dans AppProvider.');
  return context;
}
