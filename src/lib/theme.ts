import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'db-study-theme';

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function readThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return isThemePreference(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export function applyTheme(pref: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(pref);
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', resolved === 'dark');
  }
  return resolved;
}

export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
  cycleTheme: () => void;
} {
  const [preference, setPrefState] = useState<ThemePreference>(
    readThemePreference,
  );
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    applyTheme(readThemePreference()),
  );

  useEffect(() => {
    setResolved(applyTheme(preference));
    try {
      localStorage.setItem(STORAGE_KEY, preference);
    } catch {
      // Ignore storage errors in private browsing contexts.
    }
  }, [preference]);

  useEffect(() => {
    if (preference !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setResolved(applyTheme('system'));
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPrefState(next);
  }, []);

  const cycleTheme = useCallback(() => {
    setPrefState((curr) =>
      curr === 'system' ? 'light' : curr === 'light' ? 'dark' : 'system',
    );
  }, []);

  return { preference, resolved, setPreference, cycleTheme };
}
