"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { answersSchema, type Draft } from "@/lib/questions";
import { buildTheme, themeVars, type Look, type Theme, type ThemeAge } from "@/lib/theme";
import type { Result } from "@/lib/engine";

interface Prefs { themeAge: ThemeAge; look: Look; motion: "auto" | "calm" | "full"; bigText: boolean }
interface Store {
  ready: boolean;
  draft: Draft; setDraft: (d: Draft) => void;
  result: Result | null; setResult: (r: Result | null) => void;
  prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void;
  theme: Theme; calm: boolean; reset: () => void;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error("Store missing"); return s; };

const KEY = { draft: "mgg:draft", result: "mgg:result", prefs: "mgg:prefs", css: "mgg:css" };
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: the app still works, it just won't remember */ } };
const START: Prefs = { themeAge: "a20", look: "neutral", motion: "auto", bigText: false };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [draft, setD] = useState<Draft>({});
  const [result, setR] = useState<Result | null>(null);
  const [prefs, setP] = useState<Prefs>(START);
  const [systemCalm, setSystemCalm] = useState(false);

  useEffect(() => {
    const saved = answersSchema.partial().safeParse(read(KEY.draft) ?? {});
    if (saved.success) setD(saved.data as Draft);
    setR(read<Result>(KEY.result));
    setP({ ...START, ...read<Partial<Prefs>>(KEY.prefs) });
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setSystemCalm(mq.matches);
    on(); mq.addEventListener("change", on);
    setReady(true);
    return () => mq.removeEventListener("change", on);
  }, []);

  const theme = useMemo(() => buildTheme(prefs.themeAge, prefs.look), [prefs.themeAge, prefs.look]);
  const calm = prefs.motion === "calm" || systemCalm || (prefs.motion === "auto" && theme.animationIntensity === "still");

  useEffect(() => {
    if (!ready) return;
    const el = document.documentElement, vars = themeVars(theme);
    if (prefs.bigText) vars["--base"] = `${Math.max(theme.typographyScale.base + 3, 21) / 16}rem`;
    const data = { style: theme.illustrationStyle, look: theme.presentationPreference, calm: String(calm) };
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
    Object.assign(el.dataset, data);
    write(KEY.css, { vars, data }); // read by the inline script in layout.tsx so the right theme paints first
  }, [theme, calm, ready, prefs.bigText]);

  const setDraft = useCallback((d: Draft) => { setD(d); write(KEY.draft, d); }, []);
  const setResult = useCallback((r: Result | null) => { setR(r); write(KEY.result, r); }, []);
  const setPrefs = useCallback((p: Partial<Prefs>) => setP((old) => { const n = { ...old, ...p }; write(KEY.prefs, n); return n; }), []);
  const reset = useCallback(() => { setD({}); setR(null); write(KEY.draft, null); write(KEY.result, null); }, []);

  return (
    <Ctx.Provider value={{ ready, draft, setDraft, result, setResult, prefs, setPrefs, theme, calm, reset }}>
      <MotionConfig reducedMotion={calm ? "always" : "never"} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>{children}</MotionConfig>
    </Ctx.Provider>
  );
}
