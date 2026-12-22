import type { AppData } from '../types';

const STORAGE_KEY = 'maelia:data:v1';

export const emptyData: AppData = {
  projects: [],
  grids: [],
  favoriteStitches: [],
  guidedMode: true,
};

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyData;
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      grids: Array.isArray(parsed.grids) ? parsed.grids : [],
      favoriteStitches: Array.isArray(parsed.favoriteStitches) ? parsed.favoriteStitches : [],
      guidedMode: typeof parsed.guidedMode === 'boolean' ? parsed.guidedMode : true,
    };
  } catch {
    return emptyData;
  }
}

export function saveData(data: AppData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
