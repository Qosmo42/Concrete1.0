import { useCallback, useEffect, useState } from "react";
import type { Mode } from "../charts/theme";

const KEY = "chri-theme";

function systemMode(): Mode {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme(): [Mode, () => void] {
  const [mode, setMode] = useState<Mode>(() => {
    const stored = typeof localStorage !== "undefined" ? (localStorage.getItem(KEY) as Mode | null) : null;
    return stored ?? systemMode();
  });
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);
  const toggle = useCallback(() => {
    setMode((m) => {
      const next = m === "light" ? "dark" : "light";
      try { localStorage.setItem(KEY, next); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);
  return [mode, toggle];
}
