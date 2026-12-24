"use client";

import { createContext, useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import {
  getLanguageSnapshot,
  getInvoiceLayoutSnapshot,
  getServerPreference,
  getThemeSnapshot,
  setPreference,
  subscribeToInvoiceLayout,
  subscribeToLanguage,
  subscribeToTheme,
} from "@/lib/preference-store";
import ar from "@/i18n/ar";
import en from "@/i18n/en";

export const PreferencesContext = createContext(null);

function applyTheme(theme) {
  const systemPrefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = theme === "system" ? (systemPrefersDark ? "dark" : "light") : theme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.classList.toggle("dark", resolved === "dark");
}

export function PreferencesProvider({ children }) {
  const language = useSyncExternalStore(
    subscribeToLanguage,
    getLanguageSnapshot,
    () => getServerPreference("language"),
  );
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    () => getServerPreference("theme"),
  );
  const invoiceLayout = useSyncExternalStore(
    subscribeToInvoiceLayout,
    getInvoiceLayoutSnapshot,
    () => getServerPreference("invoiceLayout"),
  );

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language]);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => applyTheme("system");
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, [theme]);

  const choose = useCallback((key, value) => {
    setPreference(key, value);
  }, []);

  const value = useMemo(
    () => ({
      language,
      theme,
      invoiceLayout,
      t: language === "ar" ? ar : en,
      choose,
    }),
    [language, theme, invoiceLayout, choose],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}
