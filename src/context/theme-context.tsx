import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  colorsByMode,
  type ThemeColors,
  type ThemeMode,
} from '@/constants/theme';
import { loadThemePreference, saveThemePreference } from '@/services/storage';

export type ThemeContextValue = {
  mode: ThemeMode;
  colors: ThemeColors;
  setTheme: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

type ThemeProviderProps = {
  children: ReactNode;
};

export function ThemeProvider({ children }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const [savedMode, setSavedMode] = useState<ThemeMode | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadTheme() {
      const storedMode = await loadThemePreference();

      if (!isMounted) {
        return;
      }

      setSavedMode(storedMode);
      setHasLoaded(true);
    }

    loadTheme();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!hasLoaded) {
    // The root layout keeps the splash screen visible until this finishes,
    // so the wrong theme never flashes on startup.
    return null;
  }

  const systemMode: ThemeMode = systemScheme === 'dark' ? 'dark' : 'light';
  const mode: ThemeMode = savedMode ?? systemMode;
  const colors = colorsByMode[mode];

  function setTheme(nextMode: ThemeMode) {
    setSavedMode(nextMode);
    saveThemePreference(nextMode);
  }

  return (
    <ThemeContext.Provider value={{ mode, colors, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);

  if (value === null) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }

  return value;
}
