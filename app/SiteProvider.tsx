"use client";

// Shares the current language with every component, and switches
// the page direction (left-to-right for English, right-to-left for Arabic).

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { content, type Lang, type SiteText } from "./content";

type SiteContextValue = {
  lang: Lang;
  t: SiteText; // "t" = the text for the current language
  toggleLang: () => void;
  toggleTheme: () => void;
};

const SiteContext = createContext<SiteContextValue | null>(null);

export function SiteProvider({ children }: { children: ReactNode }) {
  // The site always opens in English, the language most recruiters read first.
  const [lang, setLang] = useState<Lang>("en");

  // Whenever the language changes, update <html lang> and <html dir>.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);

  function toggleLang() {
    setLang((current) => (current === "en" ? "ar" : "en"));
  }

  // Dark mode is a "dark" class on <html>. The choice is saved in the browser,
  // and a small script in layout.tsx applies it before the page appears.
  function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("theme", isDark ? "dark" : "light");
    } catch {
      // Saving can fail in private browsing; the toggle still works for this visit.
    }
  }

  return (
    <SiteContext.Provider value={{ lang, t: content[lang], toggleLang, toggleTheme }}>
      {children}
    </SiteContext.Provider>
  );
}

// Use this in any component: const { t, lang } = useSite();
export function useSite() {
  const value = useContext(SiteContext);
  if (!value) throw new Error("useSite must be used inside <SiteProvider>");
  return value;
}
