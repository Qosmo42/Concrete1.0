export const STORAGE_KEYS = {
  TOKEN: 'edusage_jwt_token',
  USER: 'edusage_user',
  ROLE: 'edusage_user_role',
  THEME: 'edusage_theme',
  DASHBOARD_PREFS: 'edusage_dashboard_prefs',
  APPLICATION_DRAFT: 'edusage_application_draft',
  RECENTLY_VIEWED: 'edusage_recently_viewed',
} as const;

export interface DashboardPrefs {
  compactTables: boolean;
  defaultIntake: string;
}

export interface RecentlyViewedApp {
  id: number;
  application_number: string;
  program_name: string;
  applicant_name?: string;
  viewedAt: string;
}

export interface ApplicationDraft {
  program_id: string;
  intake_term: string;
  statement_of_purpose: string;
  extracurriculars: string;
  academic_highlights: string;
  fee_waiver_requested: boolean;
  fee_waiver_reason: string;
  savedAt: string;
}

export function setStorageItem<T>(key: string, value: T): void {
  try {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    window.localStorage.setItem(key, serialized);
  } catch {
    // Ignore storage quota errors safely
  }
}

export function getStorageItem<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as unknown as T;
    }
  } catch {
    return fallback;
  }
}

export function getRawToken(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.TOKEN);
  } catch {
    return null;
  }
}

export function clearAuthStorage(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.TOKEN);
    window.localStorage.removeItem(STORAGE_KEYS.USER);
    window.localStorage.removeItem(STORAGE_KEYS.ROLE);
    window.localStorage.removeItem(STORAGE_KEYS.RECENTLY_VIEWED);
  } catch {
    // noop
  }
}

export function saveApplicationDraft(draft: Omit<ApplicationDraft, 'savedAt'>): void {
  setStorageItem(STORAGE_KEYS.APPLICATION_DRAFT, {
    ...draft,
    savedAt: new Date().toISOString(),
  });
}

export function getApplicationDraft(): ApplicationDraft | null {
  return getStorageItem<ApplicationDraft | null>(STORAGE_KEYS.APPLICATION_DRAFT, null);
}

export function clearApplicationDraft(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.APPLICATION_DRAFT);
  } catch {
    // noop
  }
}

export function addRecentlyViewedApplication(item: Omit<RecentlyViewedApp, 'viewedAt'>): void {
  const existing = getStorageItem<RecentlyViewedApp[]>(STORAGE_KEYS.RECENTLY_VIEWED, []);
  const filtered = existing.filter((x) => x.id !== item.id);
  const next = [{ ...item, viewedAt: new Date().toISOString() }, ...filtered].slice(0, 6);
  setStorageItem(STORAGE_KEYS.RECENTLY_VIEWED, next);
}

export function getRecentlyViewedApplications(): RecentlyViewedApp[] {
  return getStorageItem<RecentlyViewedApp[]>(STORAGE_KEYS.RECENTLY_VIEWED, []);
}
